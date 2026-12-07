import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { letterDatabaseFile, letterKeyFile } from './store.js'

process.umask(0o077)

const databaseName = 'letters.sqlite'
const keyName = 'letter.key'
const checksumName = 'backup.sha256'
const members = [databaseName, keyName, checksumName]

function archive(args, stdio) {
  return new Promise((resolveArchive, reject) => {
    const child = spawn('tar', args, { stdio })
    child.once('error', reject)
    child.once('close', code => {
      if (code === 0) resolveArchive()
      else reject(new Error('无法写入或读取备份归档。'))
    })
  })
}

async function checksum(database, key) {
  const hash = createHash('sha256').update(key)
  for await (const chunk of createReadStream(database)) hash.update(chunk)
  return hash.digest('hex')
}

async function readKey(file) {
  const key = await readFile(file)
  if (key.length !== 32) throw new Error('信件加密密钥文件必须是 32 字节。')
  return key
}

async function exportBackup() {
  const directory = await mkdtemp(join(tmpdir(), 'starry-backup-'))
  try {
    const key = await readKey(letterKeyFile)
    const snapshot = join(directory, databaseName)
    const source = new DatabaseSync(letterDatabaseFile, { readOnly: true, timeout: 5000 })
    try {
      await backup(source, snapshot)
    } finally {
      source.close()
    }
    await writeFile(join(directory, keyName), key)
    await writeFile(join(directory, checksumName), await checksum(snapshot, key))
    await archive(['-cf', '-', '-C', directory, '--', ...members], ['ignore', 'inherit', 'ignore'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function restoreBackup() {
  const database = resolve(letterDatabaseFile)
  const keyFile = resolve(letterKeyFile)
  const root = dirname(dirname(database))
  if (dirname(dirname(keyFile)) !== root || dirname(keyFile) === dirname(database)) {
    throw new Error('恢复要求数据库与密钥各自位于同一存储目录的两个子目录中。')
  }
  const existing = await lstat(root).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (existing && (!existing.isDirectory() || (await readdir(root)).length)) {
    throw new Error('目标存储目录已有内容，请使用空数据卷。')
  }

  const directory = await mkdtemp(join(dirname(root), '.starry-restore-'))
  try {
    await archive(['-xf', '-', '-C', directory, '--keep-old-files', '--no-same-owner', '--no-same-permissions',
      '--no-recursion', '--', ...members], ['inherit', 'ignore', 'ignore'])
    const snapshot = join(directory, databaseName)
    const archivedKey = join(directory, keyName)
    const manifest = join(directory, checksumName)
    for (const [file, size] of [[snapshot], [archivedKey, 32], [manifest, 64]]) {
      const info = await lstat(file)
      if (!info.isFile() || info.nlink !== 1 || (size !== undefined && info.size !== size)) {
        throw new Error('备份内的文件类型或大小无效。')
      }
    }
    const expected = await readFile(manifest, 'utf8')
    if (expected !== await checksum(snapshot, await readKey(archivedKey))) {
      throw new Error('备份完整性校验失败。')
    }
    const check = new DatabaseSync(snapshot, { readOnly: true })
    try {
      const tables = check.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'letters'").get()
      const result = check.prepare('PRAGMA quick_check(1)').get()
      if (!tables || result?.quick_check !== 'ok') throw new Error('备份中没有可用的信件数据库。')
    } finally {
      check.close()
    }

    const staged = join(directory, 'storage')
    for (const [file, target] of [[snapshot, database], [archivedKey, keyFile]]) {
      const path = join(staged, relative(root, target))
      await mkdir(dirname(path), { recursive: true })
      await chmod(file, 0o600)
      await rename(file, path)
    }
    // Publishing the directory together also prevents overwriting a concurrently initialized store.
    await rename(staged, root)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

try {
  if (process.argv[2] === 'backup' && process.argv.length === 3) {
    await exportBackup()
  } else if (process.argv[2] === 'restore' && process.argv.length === 3) {
    await restoreBackup()
    console.error('信件数据已恢复。')
  } else {
    throw new Error('用法：node storage.js backup > backup.tar 或 node storage.js restore < backup.tar')
  }
} catch (error) {
  console.error(error.code ? `数据操作失败（${error.code}）。` : error.message)
  process.exitCode = 1
}
