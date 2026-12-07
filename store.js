import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sendRetryWindow } from './public/letter.js'

const DAY = 86_400_000
const TRAFFIC_RETENTION = 90
const visitorPattern = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/
const digest = text => createHash('sha256').update(text).digest()
const token = bytes => randomBytes(bytes).toString('base64url')
const matches = (saved, supplied) => !!supplied && timingSafeEqual(saved, digest(supplied))

export const letterDatabaseFile = process.env.LETTER_DB || 'data/letters.sqlite'
export const letterKeyFile = process.env.LETTER_KEY_FILE || 'secrets/letter.key'

function loadKey(file, databaseFile) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  try {
    if (!existsSync(databaseFile)) writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  const key = readFileSync(file)
  if (key.length !== 32) throw new Error('信件加密密钥文件必须是 32 字节')
  return key
}

export function openLetters(databaseFile, keyFile) {
  const key = loadKey(keyFile, databaseFile)
  const visitorKey = createHmac('sha256', key).update('starry-christmas/visitor/v1').digest()
  mkdirSync(dirname(databaseFile), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(databaseFile)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS letters (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      sender TEXT NOT NULL,
      message TEXT NOT NULL,
      created INTEGER NOT NULL,
      expires INTEGER NOT NULL,
      sent_day TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      revoked INTEGER NOT NULL DEFAULT 0,
      scene_version INTEGER NOT NULL,
      seed INTEGER NOT NULL,
      star INTEGER NOT NULL,
      palette INTEGER NOT NULL,
      read_hash BLOB NOT NULL,
      manage_hash BLOB NOT NULL,
      read_secret BLOB,
      prompt TEXT
    );
    CREATE INDEX IF NOT EXISTS letters_expiry ON letters(expires);
    CREATE TABLE IF NOT EXISTS letter_numbers (
      number INTEGER PRIMARY KEY AUTOINCREMENT,
      letter_id TEXT NOT NULL UNIQUE REFERENCES letters(id) ON DELETE CASCADE
    );
    INSERT INTO letter_numbers (letter_id)
      SELECT id FROM letters
      WHERE NOT EXISTS (SELECT 1 FROM letter_numbers WHERE letter_id = letters.id)
      ORDER BY created, id;
    CREATE TABLE IF NOT EXISTS retries (
      request BLOB PRIMARY KEY,
      letter_id TEXT NOT NULL REFERENCES letters ON DELETE CASCADE,
      expires INTEGER NOT NULL,
      result BLOB
    );
    CREATE INDEX IF NOT EXISTS retries_expiry ON retries(expires);
    CREATE TABLE IF NOT EXISTS lit_visitors (
      visitor_hash BLOB PRIMARY KEY NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS traffic_views (
      day TEXT NOT NULL,
      page TEXT NOT NULL,
      views INTEGER NOT NULL,
      tracked_views INTEGER NOT NULL,
      PRIMARY KEY (day, page)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS traffic_visitors (
      day TEXT NOT NULL,
      visitor_hash BLOB NOT NULL,
      PRIMARY KEY (day, visitor_hash)
    ) WITHOUT ROWID;
  `)

  const signVisitor = id => createHmac('sha256', visitorKey).update(id).digest()

  function readVisitor(value) {
    const match = visitorPattern.exec(value)
    if (!match) return null
    const [, id, signature] = match
    return timingSafeEqual(signVisitor(id), Buffer.from(signature, 'base64url')) ? id : null
  }

  function seal(data, context) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(Buffer.from(context))
    return Buffer.concat([nonce, cipher.update(JSON.stringify(data)), cipher.final(), cipher.getAuthTag()])
  }

  function unseal(bytes, context) {
    const data = Buffer.from(bytes)
    const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
    cipher.setAAD(Buffer.from(context))
    cipher.setAuthTag(data.subarray(-16))
    return JSON.parse(Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]))
  }

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  transaction(() => {
    if (!db.prepare('PRAGMA table_info(letters)').all().some(column => column.name === 'prompt')) {
      db.exec('ALTER TABLE letters ADD COLUMN prompt TEXT')
    }
  })

  const readRow = db.prepare(`
    SELECT letters.*, letter_numbers.number FROM letters
    JOIN letter_numbers ON letter_numbers.letter_id = letters.id
    WHERE letters.id = ?
  `)
  const readRetry = db.prepare('SELECT * FROM retries WHERE request = ?')
  const deleteRetry = db.prepare('DELETE FROM retries WHERE request = ?')
  const insertLetter = db.prepare(`
    INSERT INTO letters (
      id, recipient, sender, message, created, expires, sent_day, scene_version, seed, star, palette,
      read_hash, manage_hash, read_secret, prompt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
  `)
  const insertRetry = db.prepare('INSERT INTO retries VALUES (?, ?, ?, ?)')
  const assignNumber = db.prepare('INSERT INTO letter_numbers (letter_id) VALUES (?)')
  const update = db.prepare(`
    UPDATE letters SET recipient = ?, sender = ?, message = ?, revision = revision + 1 WHERE id = ?
  `)
  const revoke = db.prepare(`
    UPDATE letters SET revoked = 1, recipient = '', sender = '', message = '', read_secret = NULL, prompt = NULL,
      revision = revision + 1 WHERE id = ?
  `)
  const clearRetrySecret = db.prepare('UPDATE retries SET result = NULL WHERE letter_id = ?')
  const deleteStaleRetries = db.prepare('DELETE FROM retries WHERE expires <= ?')
  const deleteExpired = db.prepare('DELETE FROM letters WHERE expires <= ?')
  const markLit = db.prepare('INSERT INTO lit_visitors (visitor_hash) VALUES (?) ON CONFLICT (visitor_hash) DO NOTHING')
  const countLit = db.prepare('SELECT count(*) AS visitors FROM lit_visitors')
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' })
  const incrementViews = db.prepare(`
    INSERT INTO traffic_views (day, page, views, tracked_views) VALUES (?, ?, 1, ?)
    ON CONFLICT (day, page) DO UPDATE SET views = views + 1, tracked_views = tracked_views + excluded.tracked_views
  `)
  const recordVisitor = db.prepare(`
    INSERT INTO traffic_visitors (day, visitor_hash) VALUES (?, ?)
    ON CONFLICT (day, visitor_hash) DO NOTHING
  `)
  const viewsByDay = db.prepare(`
    SELECT day, SUM(views) AS views, SUM(tracked_views) AS trackedViews
    FROM traffic_views WHERE day BETWEEN ? AND ? GROUP BY day
  `)
  const visitorsByDay = db.prepare('SELECT day, COUNT(*) AS visitors FROM traffic_visitors WHERE day BETWEEN ? AND ? GROUP BY day')
  const viewsByPage = db.prepare('SELECT page, SUM(views) AS views FROM traffic_views WHERE day BETWEEN ? AND ? GROUP BY page ORDER BY views DESC, page')
  const uniqueVisitors = db.prepare('SELECT COUNT(DISTINCT visitor_hash) AS visitors FROM traffic_visitors WHERE day BETWEEN ? AND ?')
  const deleteOldViews = db.prepare('DELETE FROM traffic_views WHERE day < ?')
  const deleteOldVisitors = db.prepare('DELETE FROM traffic_visitors WHERE day < ?')

  function summary(row) {
    return {
      to: row.recipient, from: row.sender, message: row.message,
      ...(row.prompt ? { prompt: row.prompt } : {}),
      number: row.number,
      sentDay: row.sent_day, expiresDay: date.format(row.expires), revision: row.revision,
      scene: { version: row.scene_version, seed: row.seed, star: row.star, palette: row.palette },
    }
  }

  function authorize(id, supplied, manage) {
    const row = readRow.get(id)
    if (!row || row.expires <= Date.now()) return null
    const hash = manage ? row.manage_hash : row.read_hash
    return matches(hash, supplied) ? row : null
  }

  return {
    create(input, requestKey, allow) {
      return transaction(() => {
        const now = Date.now()
        const requestHash = digest(requestKey)
        const context = `retry:${requestHash.toString('hex')}`
        const retry = readRetry.get(requestHash)
        const fingerprint = digest(JSON.stringify(input)).toString('hex')
        if (retry && retry.expires > now) {
          if (!retry.result) return { code: 'unavailable' }
          const previous = unseal(retry.result, context)
          if (previous.fingerprint !== fingerprint) return { code: 'retry_conflict' }
          return { result: { ...previous.result, number: readRow.get(retry.letter_id).number } }
        }
        if (!allow()) return { code: 'rate_limit' }
        if (retry) deleteRetry.run(requestHash)

        const id = token(16)
        const read = token(32)
        const manage = token(32)
        const expiry = now + 90 * DAY
        const result = {
          readLink: `/l/${id}#k=${read}`,
          manageLink: `/m/${id}#k=${manage}`,
          expiresDay: date.format(expiry),
        }
        insertLetter.run(id, input.to, input.from, input.message, now, expiry, date.format(now),
          input.sceneVersion ?? 1, input.seed ?? randomBytes(4).readUInt32BE(), input.star,
          digest(read), digest(manage), seal(read, `read:${id}`), input.prompt ?? null)
        const number = assignNumber.run(id).lastInsertRowid
        insertRetry.run(requestHash, id, now + sendRetryWindow, seal({ fingerprint, result }, context))
        return { result: { ...result, number }, created: true }
      })
    },

    get(id, supplied, manage) {
      const row = authorize(id, supplied, manage)
      if (!row || row.revoked) return null
      const result = summary(row)
      if (manage) result.readLink = `/l/${id}#k=${unseal(row.read_secret, `read:${id}`)}`
      return result
    },

    issueVisitor(value) {
      if (readVisitor(value)) return null
      const id = token(16)
      return `${id}.${signVisitor(id).toString('base64url')}`
    },

    light(id, supplied, visitor) {
      return transaction(() => {
        const row = authorize(id, supplied, false)
        if (!row || row.revoked) return null
        const browser = readVisitor(visitor)
        if (browser) markLit.run(digest(browser))
        return summary(row)
      })
    },

    litVisitors() {
      return countLit.get().visitors
    },

    recordView(page, visitor) {
      const day = date.format(Date.now())
      transaction(() => {
        incrementViews.run(day, page, visitor ? 1 : 0)
        if (visitor) recordVisitor.run(day, digest(`traffic:${visitor}`))
      })
    },

    traffic(days) {
      const now = Date.now()
      const start = date.format(now - (days - 1) * DAY)
      const end = date.format(now)
      const counts = viewsByDay.all(start, end)
      const views = new Map(counts.map(row => [row.day, row.views]))
      const visitors = new Map(visitorsByDay.all(start, end).map(row => [row.day, row.visitors]))
      const daily = Array.from({ length: days }, (_, index) => {
        const day = date.format(now - (days - 1 - index) * DAY)
        return { day, views: views.get(day) ?? 0, visitors: visitors.get(day) ?? 0 }
      })
      return {
        start, end, daily, pages: viewsByPage.all(start, end),
        views: daily.reduce((total, row) => total + row.views, 0),
        trackedViews: counts.reduce((total, row) => total + row.trackedViews, 0),
        visitors: uniqueVisitors.get(start, end).visitors,
      }
    },

    edit(id, supplied, input, revision) {
      return transaction(() => {
        const row = authorize(id, supplied, true)
        if (!row || row.revoked) return null
        if (row.revision !== revision) return { code: 'edit_conflict' }
        update.run(input.to, input.from, input.message, id)
        return { revision: revision + 1 }
      })
    },

    remove(id, supplied) {
      return transaction(() => {
        const row = authorize(id, supplied, true)
        if (!row) return false
        if (!row.revoked) {
          revoke.run(id)
          clearRetrySecret.run(id)
        }
        return true
      })
    },

    cleanup() {
      transaction(() => {
        const now = Date.now()
        deleteStaleRetries.run(now)
        deleteExpired.run(now)
        const oldestTrafficDay = date.format(now - (TRAFFIC_RETENTION - 1) * DAY)
        deleteOldViews.run(oldestTrafficDay)
        deleteOldVisitors.run(oldestTrafficDay)
      })
    },
  }
}
