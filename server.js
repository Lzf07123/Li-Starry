import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { openLetters } from './store.js'
import { validateLetter } from './public/letter.js'

process.umask(0o077)
const port = Number(process.env.PORT || 8080)
const publicOrigin = new URL(process.env.PUBLIC_ORIGIN || `http://localhost:${port}`)
if (!['http:', 'https:'].includes(publicOrigin.protocol) || publicOrigin.username || publicOrigin.password) {
  throw new Error('PUBLIC_ORIGIN 必须是 HTTP 或 HTTPS 站点地址')
}

const keyFile = process.env.LETTER_KEY_FILE || 'secrets/letter.key'
const db = openLetters(process.env.LETTER_DB || 'data/letters.sqlite', keyFile)
const root = new URL('./public/', import.meta.url)
const index = (await readFile(new URL('index.html', root), 'utf8')).replaceAll('__SOCIAL_ORIGIN__',
  publicOrigin.origin.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'))
const keyPattern = /^[A-Za-z0-9_-]{43}$/
const requestPattern = /^[a-f0-9]{48}$/
const trafficIdPattern = /^[a-f0-9]{32}$/
const trafficPages = new Set(['home', 'write', 'receive', 'archive', 'manage'])
const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/
const analyticsToken = process.env.ANALYTICS_ADMIN_TOKEN?.trim() || ''
const analyticsKey = /^[\x20-\x7e]{16,}$/.test(analyticsToken)
  ? createHash('sha256').update(analyticsToken).digest()
  : null
if (!analyticsKey) console.warn('ANALYTICS_ADMIN_TOKEN 未配置或格式无效，统计后台已锁定')
const adminPage = await readFile(new URL('admin.html', root))
const letterPath = /^\/api\/letters\/([A-Za-z0-9_-]{22})(?:\/(manage|light))?$/
const appPath = /^\/(?:write|sent|[lm](?:\/[^/]+)?)?\/?$/
const unavailable = '这封信暂时无法打开'
const visitorCookie = 'star_visitor'
const visitorLifetime = 90 * 24 * 60 * 60
const files = new Set(['app.js', 'admin.js', 'letter.js', 'scene.js', 'photo.js', 'qr.js', 'style.css', 'cover.png', 'favicon.svg', 'favicon.ico'])
const mime = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/vnd.microsoft.icon',
}
const rate = new Map()

function allowCreate(address) {
  const now = Date.now()
  let entry = rate.get(address)
  if (!entry || entry.until <= now) {
    entry = { count: 0, until: now + 10 * 60_000 }
    rate.set(address, entry)
  }
  if (entry.count >= 20) return false
  entry.count += 1
  return true
}

function headers(response) {
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
  if (publicOrigin.protocol === 'https:') response.setHeader('Strict-Transport-Security', 'max-age=31536000')
}

function json(response, status, data) {
  response.setHeader('Cache-Control', 'no-store, private')
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(data === undefined ? undefined : JSON.stringify(data))
}

function requestVisitor(request) {
  const prefix = `${visitorCookie}=`
  return (request.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length) || ''
}

async function readBody(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw Object.assign(new Error(), { status: 415 })
  }
  const chunks = []
  let size = 0
  let exceeded = false
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 16_384) {
      exceeded = true
      break
    }
    chunks.push(chunk)
  }
  if (exceeded) {
    request.resume()
    throw Object.assign(new Error(), { status: 413 })
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch {
    throw Object.assign(new Error(), { status: 400 })
  }
}

function validate(response, input, withStar) {
  const { value, errors } = validateLetter(input, withStar)
  if (Object.keys(errors).length === 0) return value
  json(response, 422, { code: 'invalid_fields', message: '请检查填写的内容', errors })
}

async function serveApi(request, response, path) {
  const method = request.method
  const origin = request.headers.origin
  const localOrigin = publicOrigin.protocol === 'http:' && origin === `http://${request.headers.host}`
  if (request.headers['sec-fetch-site'] === 'cross-site' || (origin && origin !== publicOrigin.origin && !localOrigin)) {
    return json(response, 403, { message: '请从本站页面操作' })
  }
  const supplied = (request.headers.authorization || '').match(/^Bearer (.+)$/i)?.[1]
  if (method === 'POST' && path === '/api/traffic') {
    const { page, visitor } = await readBody(request)
    if (!trafficPages.has(page) || (visitor !== null && (typeof visitor !== 'string' || !trafficIdPattern.test(visitor)))) {
      return json(response, 422, { message: '无效的访问记录' })
    }
    db.recordView(page, visitor)
    return json(response, 204)
  }
  if (method === 'GET' && path === '/api/admin/traffic') {
    if (publicOrigin.protocol !== 'https:' && !loopbackHost.test(request.headers.host || '')) {
      return json(response, 403, { message: '请通过 HTTPS 访问统计后台' })
    }
    if (!analyticsKey) return json(response, 503, { message: '统计后台尚未配置有效口令' })
    if (!supplied || !timingSafeEqual(analyticsKey, createHash('sha256').update(supplied).digest())) {
      return json(response, 401, { message: '后台口令不正确' })
    }
    const query = new URLSearchParams(request.url.split('?')[1])
    const days = Number(query.get('days') ?? 7)
    if (![7, 30, 90].includes(days)) return json(response, 400, { message: '请选择近 7、30 或 90 天' })
    return json(response, 200, db.traffic(days))
  }
  if (method === 'GET' && path === '/api/stars/stats') {
    return json(response, 200, { visitors: db.litVisitors() })
  }
  if (method === 'POST' && path === '/api/letters') {
    const requestKey = request.headers['idempotency-key']
    if (typeof requestKey !== 'string' || !requestPattern.test(requestKey)) {
      return json(response, 400, { message: '寄信请求已失效，请重新预览' })
    }
    const body = await readBody(request)
    const value = validate(response, body, true)
    if (!value) return
    if (body.seed !== undefined) {
      if (!Number.isInteger(body.seed) || body.seed < 0 || body.seed > 0xffffffff) {
        return json(response, 422, { message: '树景已失效，请重新写信' })
      }
      value.seed = body.seed
    }
    if (body.sceneVersion !== undefined) {
      if (body.sceneVersion !== 1 && body.sceneVersion !== 2) {
        return json(response, 422, { message: '树景版本暂不可用，请重新写信' })
      }
      value.sceneVersion = body.sceneVersion
    }
    const { result, created, code } = db.create(value, requestKey, () => allowCreate(request.socket.remoteAddress))
    if (result) return json(response, created ? 201 : 200, result)
    if (code === 'rate_limit') {
      response.setHeader('Retry-After', '600')
      return json(response, 429, { message: '寄信过于频繁，请稍后重试', code })
    }
    return json(response, code === 'retry_conflict' ? 409 : 404,
      { code, message: code === 'retry_conflict' ? '寄信内容已变更，请重新预览' : unavailable })
  }

  const match = letterPath.exec(path)
  const missing = () => json(response, 404, { message: unavailable })
  if (!match || !supplied || !keyPattern.test(supplied)) return missing()
  const [, id, action] = match

  if (method === 'GET' && action !== 'light') {
    const value = db.get(id, supplied, action === 'manage')
    if (!value) return missing()
    if (!action) {
      const visitor = db.issueVisitor(requestVisitor(request))
      if (visitor) {
        const secure = publicOrigin.protocol === 'https:' ? '; Secure' : ''
        response.setHeader('Set-Cookie', `${visitorCookie}=${visitor}; Path=/api/letters; Max-Age=${visitorLifetime}; HttpOnly; SameSite=Lax${secure}`)
      }
    }
    return json(response, 200, value)
  }
  if (method === 'POST' && action === 'light') {
    const value = db.light(id, supplied, requestVisitor(request))
    return value ? json(response, 200, value) : missing()
  }
  if (!action && method === 'DELETE') {
    return db.remove(id, supplied) ? json(response, 204) : missing()
  }
  if (!action && method === 'PATCH') {
    const input = await readBody(request)
    if (!Number.isSafeInteger(input.revision) || input.revision < 1) {
      return json(response, 400, { message: '请重新打开管理页' })
    }
    const value = validate(response, input, false)
    if (!value) return
    const result = db.edit(id, supplied, value, input.revision)
    if (!result) return missing()
    if (result.code) return json(response, 409, { code: result.code, message: '此信已在另一台设备修改' })
    return json(response, 200, result)
  }
  return missing()
}

function cleanup() {
  db.cleanup()
  for (const [key, entry] of rate) if (entry.until <= Date.now()) rate.delete(key)
}
cleanup()
setInterval(() => {
  try { cleanup() } catch { console.error('信件定时清理失败') }
}, 60_000).unref()

const server = createServer(async (request, response) => {
  headers(response)
  const path = request.url.split('?')[0]
  try {
    if (path === '/api' || path.startsWith('/api/')) {
      await serveApi(request, response, path)
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    if (path === '/admin' || path === '/admin/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      response.end(request.method === 'HEAD' ? undefined : adminPage)
      return
    }
    const file = path.slice(1)
    if (files.has(file)) {
      const bytes = await readFile(new URL(file, root))
      const contentType = mime[extname(file)]
      response.writeHead(200, {
        'Content-Type': contentType, 'Content-Length': bytes.length,
        'Cache-Control': contentType.startsWith('image/') ? 'public, max-age=3600' : 'no-cache',
      })
      response.end(request.method === 'HEAD' ? undefined : bytes)
      return
    }
    if (appPath.test(path)) {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      response.end(request.method === 'HEAD' ? undefined : index)
      return
    }
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('页面暂时无法打开')
  } catch (error) {
    if (!error.status) console.error('信件请求处理失败')
    if (!response.headersSent) {
      const message = error.status === 413 ? '信件内容过长' : error.status ? '信件格式有误' : '服务暂时不可用，请稍后重试'
      json(response, error.status || 500, { message })
    } else response.end()
  }
})

server.requestTimeout = 15_000
server.headersTimeout = 10_000
server.listen(port, process.env.HOST || '0.0.0.0', () => console.log(`星星来信已在端口 ${port} 启动`))
