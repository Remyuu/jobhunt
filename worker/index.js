// 网站的 Worker：页面都是 dist 里的静态文件，只有 /api/* 先经过这里
// - GET  /api/admin/data  → 选考 + 企業分析 + 备忘 的全部数据
// - PUT  /api/admin/data  ← { version, selections, companies }
// - PUT  /api/admin/memos ← { version, memos }
// - GET  /api/admin/cal   → { token }（日历订阅用）；POST /api/admin/cal 重新生成
// - POST /api/login  ← { user（邮箱）, password } → 登录，发会话 cookie；POST /api/logout 退出（见 worker/auth.js）
// - GET  /api/auth/google?invite=<码> → Google 登录 / 注册；/api/auth/google/callback 是 Google 跳回来的地方
// - GET  /api/admin/me → { email, owner, hasPassword }；POST /api/admin/password 设 / 改密码；POST /api/admin/invites 发邀请码（只有 owner）
// - GET  /api/cal/<token>.ics → 日历订阅（不用登录，靠 token）
// - GET  /api/admin/mcp   → { token }（AI 连接器用）；POST /api/admin/mcp 重新生成
// - POST /api/cal/mcp/<token> → AI 录入用的 MCP 接口（不用登录，靠 token；见 worker/mcp.js）
// - POST /api/admin/images ← 图片本体（前端已压缩）→ { id }；GET /api/admin/images/<id> 取图
// /api/admin/* 都要先登录，只能读写自己账户的数据（space(账户 id)，见 worker/adminData.js）
// 保存时 version 不一致（别的设备改过）就返回 409 和最新数据
import { checkSession, createInvite, googleCallback, googleFake, googleStart, login, logout, me, renewSession, setPassword } from './auth.js'
import { calendar } from './calendar.js'
import { mcp } from './mcp.js'
import { getToken, json, readImage, readJobs, readMemos, snapshot, space, spaceByToken, writeImage, writeJobs, writeMemos } from './adminData.js'

async function putData(request, env, ns) {
  const body = await request.json().catch(() => null)
  if (!body || !Array.isArray(body.selections) || !Array.isArray(body.companies)) return json({ error: 'bad request' }, 400)

  const current = await readJobs(env, ns)
  if (body.version !== current.version) return json(await snapshot(env, ns), 409)
  await writeJobs(env, ns, current.version + 1, body.selections, body.companies)
  return json(await snapshot(env, ns))
}

async function putMemos(request, env, ns) {
  const body = await request.json().catch(() => null)
  if (!body || !Array.isArray(body.memos)) return json({ error: 'bad request' }, 400)

  const current = await readMemos(env, ns)
  if (body.version !== current.version) return json(await snapshot(env, ns), 409)
  await writeMemos(env, ns, current.version + 1, body.memos)
  return json(await snapshot(env, ns))
}

const MAX_IMAGE = 5 * 1024 * 1024

async function postImage(request, env, ns) {
  const type = request.headers.get('Content-Type') || ''
  if (!type.startsWith('image/')) return json({ error: 'not an image' }, 400)
  const body = await request.arrayBuffer()
  if (!body.byteLength || body.byteLength > MAX_IMAGE) return json({ error: 'image too large' }, 413)
  const id = crypto.randomUUID()
  await writeImage(env, ns, id, body, type)
  return json({ id })
}

async function getImage(env, ns, id) {
  const img = await readImage(env, ns, id)
  if (!img) return new Response('not found', { status: 404 })
  // 图片内容不会变（改图 = 新 id），浏览器可以一直缓存
  return new Response(img.body, {
    headers: { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=31536000, immutable' },
  })
}

async function admin(request, env, path) {
  const session = await checkSession(request, env)
  if (session.denied) return session.denied
  const res = await adminRoute(request, env, path, session)
  // 改密码时已经换过 cookie 了，不再续
  return session.renew && path !== '/api/admin/password' ? renewSession(res, env, session) : res
}

async function adminRoute(request, env, path, session) {
  const ns = space(session.acc.id)
  const route = `${request.method} ${path}`
  if (route === 'GET /api/admin/data') return json(await snapshot(env, ns))
  if (route === 'PUT /api/admin/data') return putData(request, env, ns)
  if (route === 'PUT /api/admin/memos') return putMemos(request, env, ns)
  if (route === 'POST /api/admin/images') return postImage(request, env, ns)
  if (route === 'GET /api/admin/cal') return json({ token: await getToken(env, ns, 'cal') })
  if (route === 'POST /api/admin/cal') return json({ token: await getToken(env, ns, 'cal', true) })
  if (route === 'GET /api/admin/mcp') return json({ token: await getToken(env, ns, 'mcp') })
  if (route === 'POST /api/admin/mcp') return json({ token: await getToken(env, ns, 'mcp', true) })
  if (route === 'GET /api/admin/me') return me(session)
  if (route === 'POST /api/admin/password') return setPassword(request, env, session)
  if (route === 'POST /api/admin/invites') return createInvite(env, session)
  const img = route.match(/^GET \/api\/admin\/images\/([\w-]+)$/)
  if (img) return getImage(env, ns, img[1])
  return json({ error: 'not found' }, 404)
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/api/admin/')) return admin(request, env, pathname)
    if (pathname === '/api/login' && request.method === 'POST') return login(request, env)
    if (pathname === '/api/logout' && request.method === 'POST') return logout()
    if (pathname === '/api/auth/google' && request.method === 'GET') return googleStart(request, env)
    if (pathname === '/api/auth/google/callback' && request.method === 'GET') return googleCallback(request, env)
    if (pathname === '/api/auth/google/fake' && request.method === 'GET') return googleFake(request, env)
    // 日历订阅和 AI 连接器不用登录，靠 token 找到是哪个账户
    const cal = pathname.match(/^\/api\/cal\/([0-9a-f]{40})\.ics$/)
    if (cal && request.method === 'GET') {
      const ns = await spaceByToken(env, 'cal', cal[1])
      if (!ns) return new Response('not found', { status: 404 })
      return calendar(env, ns, new URL(request.url).origin)
    }
    const ai = pathname.match(/^\/api\/cal\/mcp\/([0-9a-f]{40})$/)
    if (ai) {
      const ns = await spaceByToken(env, 'mcp', ai[1])
      if (!ns) return new Response('not found', { status: 404 })
      return mcp(request, env, ns)
    }
    if (pathname.startsWith('/api/')) return json({ error: 'not found' }, 404)
    return env.ASSETS.fetch(request)
  },
}
