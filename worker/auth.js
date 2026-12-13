// 登录和账户
// - 注册：用 Google 登录（Google 已经确认过邮箱是本人的），新账户还要填邀请码；OWNER_EMAIL 那个邮箱不用邀请码，直接接上原来的数据
// - 注册后设一个密码，之后「邮箱＋密码」或 Google 都能登录；忘了密码就用 Google 登录后重设
// - 每个账户只能读写自己的数据：会话里只有账户 id，数据的键由 adminData.js 的 space(id) 决定
//
// 需要的 Worker secret（npx wrangler secret put …，不写进仓库）：
//   SESSION_SECRET        会话签名用的随机串
//   GOOGLE_CLIENT_ID      Google OAuth 客户端
//   GOOGLE_CLIENT_SECRET
//   OWNER_EMAIL           你自己登录 Google 用的邮箱：这个账户用原来的数据
// 本地开发：.dev.vars 里 DEV_BYPASS_LOGIN=1 跳过登录（当成 owner）；DEV_FAKE_GOOGLE=1 用假的 Google 登录页测试（配了 GOOGLE_CLIENT_SECRET 就不生效）
//
// KV 里的键：
//   account:<id>   { id, email, hash?, ver, createdAt }（hash 是密码的 PBKDF2；ver 改密码时 +1，旧会话全部作废）
//   email:<邮箱>    账户 id
//   invite:<码>     邀请码，7 天有效，用一次就删
//   loginfail:*    试错次数（自动过期）
//
// 会话：HttpOnly + Secure + SameSite=Strict 的 cookie，内容「账户id.ver.过期.登录时间.方式.签名」
// 30 天有效，剩不到 15 天时下次请求自动续；每次请求都核对账户的 ver
import { json, OWNER } from './adminData.js'

const COOKIE = '__Host-jh_session'
const OAUTH_COOKIE = '__Host-jh_oauth'
const DAY = 86400
const SESSION_DAYS = 30
const RENEW_DAYS = 15
const FRESH_GOOGLE = 15 * 60 // Google 登录后 15 分钟内改密码不用输旧密码（忘了密码时用）
const IP_LIMIT = 5
const IP_WINDOW = 15 * 60
const ALL_LIMIT = 30
const ALL_WINDOW = 60 * 60
const INVITE_DAYS = 7
const ITERATIONS = 100000 // Workers 里 PBKDF2 最多 10 万次

const enc = new TextEncoder()
const toB64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const now = () => Math.floor(Date.now() / 1000)
const randomId = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
const normEmail = (s) => String(s ?? '').trim().toLowerCase()

// 长度不同也不提前返回，避免按耗时猜内容
function sameBytes(a, b) {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}
const sameText = (a, b) => sameBytes(enc.encode(a), enc.encode(b))

// ---------- 密码 ----------

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

// 存的格式：pbkdf2-sha256$<次数>$<salt>$<hash>（base64url）
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2-sha256$${ITERATIONS}$${toB64url(salt)}$${toB64url(await pbkdf2(password, salt, ITERATIONS))}`
}

// 没有账户 / 没设密码时也照样算一遍，耗时一样
const DUMMY = 'pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
async function checkPassword(password, stored) {
  const [algo, iter, salt, hash] = String(stored || DUMMY).split('$')
  if (algo !== 'pbkdf2-sha256' || !iter || !salt || !hash) return false
  const ok = sameBytes(await pbkdf2(password, fromB64url(salt), Number(iter)), fromB64url(hash))
  return ok && !!stored
}

const passwordProblem = (p) => (typeof p !== 'string' || p.length < 8 ? '密码至少 8 位' : p.length > 200 ? '密码太长了' : '')

// ---------- 账户 ----------

const readAccount = (env, id) => env.ADMIN_KV.get(`account:${id}`, 'json')
const writeAccount = (env, acc) => env.ADMIN_KV.put(`account:${acc.id}`, JSON.stringify(acc))
async function accountByEmail(env, email) {
  const id = email && (await env.ADMIN_KV.get(`email:${email}`))
  return id ? readAccount(env, id) : null
}
async function createAccount(env, id, email) {
  const acc = { id, email, ver: 1, createdAt: new Date().toISOString() }
  await writeAccount(env, acc)
  await env.ADMIN_KV.put(`email:${email}`, id)
  return acc
}

// ---------- 签名和 cookie ----------

async function sign(env, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return toB64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)))
}

const cookieAttrs = (maxAge, sameSite = 'Strict') => `Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=${sameSite}`

// via：g = Google 登录，p = 密码登录；iat = 登录的时间（续期时不变）
async function sessionCookie(env, acc, via, iat = now()) {
  const body = `${acc.id}.${acc.ver}.${now() + SESSION_DAYS * DAY}.${iat}.${via}`
  return `${COOKIE}=${body}.${await sign(env, `s1.${body}`)}; ${cookieAttrs(SESSION_DAYS * DAY)}`
}
const clearCookie = (name) => `${name}=; ${cookieAttrs(0, name === OAUTH_COOKIE ? 'Lax' : 'Strict')}`

function readCookie(request, name) {
  const cookie = request.headers.get('Cookie') || ''
  const hit = cookie.split(/;\s*/).find((c) => c.startsWith(`${name}=`))
  return hit ? hit.slice(name.length + 1) : ''
}

// 改数据的请求必须来自本站页面（防 CSRF；SameSite=Strict 之外再加一层）
function sameOrigin(request) {
  if (request.method === 'GET' || request.method === 'HEAD') return true
  const origin = request.headers.get('Origin')
  return !origin || origin === new URL(request.url).origin
}

// ---------- /api/admin/* 的门禁 ----------

// 通过返回 { acc, via, iat, renew }，不通过返回 { denied: Response }
export async function checkSession(request, env) {
  if (env.DEV_BYPASS_LOGIN === '1') {
    return { acc: (await readAccount(env, OWNER)) ?? { id: OWNER, email: 'dev@localhost', ver: 1, hash: 'dev' }, via: 'p', iat: now() }
  }
  if (!env.SESSION_SECRET) return { denied: json({ error: 'login not configured' }, 500) }
  if (!sameOrigin(request)) return { denied: json({ error: 'forbidden' }, 403) }

  const unauthorized = { denied: json({ error: 'unauthorized' }, 401) }
  const parts = readCookie(request, COOKIE).split('.')
  if (parts.length !== 6) return unauthorized
  const [id, ver, exp, iat, via, sig] = parts
  if (!/^[a-z0-9]+$/.test(id) || Number(exp) <= now()) return unauthorized
  if (!sameText(sig, await sign(env, `s1.${parts.slice(0, 5).join('.')}`))) return unauthorized
  const acc = await readAccount(env, id)
  if (!acc || String(acc.ver) !== ver) return unauthorized // 改过密码 / 账户没了
  return { acc, via, iat: Number(iat), renew: Number(exp) - now() < RENEW_DAYS * DAY }
}

// 快过期的会话换一张新的 cookie
export async function renewSession(response, env, session) {
  response.headers.append('Set-Cookie', await sessionCookie(env, session.acc, session.via, session.iat))
  return response
}

// ---------- 试错限流 ----------

const countOf = async (env, key) => Number(await env.ADMIN_KV.get(key)) || 0
async function limiter(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  const ipKey = `loginfail:ip:${ip}`
  const allKey = 'loginfail:all'
  const [ipFails, allFails] = await Promise.all([countOf(env, ipKey), countOf(env, allKey)])
  return {
    blocked:
      allFails >= ALL_LIMIT ? '最近试错的次数太多，登录暂时锁住了，请 1 小时后再试' : ipFails >= IP_LIMIT ? '试错太多次了，请 15 分钟后再试' : '',
    left: () => IP_LIMIT - ipFails - 1,
    fail: () =>
      Promise.all([
        env.ADMIN_KV.put(ipKey, String(ipFails + 1), { expirationTtl: IP_WINDOW }),
        env.ADMIN_KV.put(allKey, String(allFails + 1), { expirationTtl: ALL_WINDOW }),
      ]),
    clear: () => ipFails && env.ADMIN_KV.delete(ipKey),
  }
}

// ---------- 密码登录 ----------

// POST /api/login ← { user（邮箱）, password }
export async function login(request, env) {
  if (!env.SESSION_SECRET) return json({ error: '登录还没配置好（缺少 Worker secret）' }, 500)
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403)

  const limit = await limiter(request, env)
  if (limit.blocked) return json({ error: limit.blocked }, 429)

  const body = await request.json().catch(() => null)
  const email = normEmail(typeof body?.user === 'string' ? body.user : '')
  const password = typeof body?.password === 'string' ? body.password : ''
  const acc = await accountByEmail(env, email)
  const ok = await checkPassword(password, acc?.hash)

  if (!acc || !ok) {
    await limit.fail()
    const left = limit.left()
    return json({ error: left > 0 ? `邮箱或密码不对（还能再试 ${left} 次）` : '试错太多次了，请 15 分钟后再试' }, 401)
  }
  await limit.clear()
  const res = json({ ok: true, me: accountInfo(acc) })
  res.headers.append('Set-Cookie', await sessionCookie(env, acc, 'p'))
  return res
}

// POST /api/logout：清掉 cookie
export function logout() {
  const res = json({ ok: true })
  res.headers.append('Set-Cookie', clearCookie(COOKIE))
  return res
}

// ---------- 登录后的账户操作（经过 checkSession） ----------

// 只返回页面需要的账户字段。首屏和登录时一并返回，省去单独请求 /me。
export const accountInfo = (acc) => ({ id: acc.id, email: acc.email, owner: acc.id === OWNER, hasPassword: !!acc.hash })

// POST /api/admin/password ← { password, current? }
// 还没设过密码、或者刚用 Google 登录（15 分钟内）不用旧密码；否则要输旧密码
export async function setPassword(request, env, session) {
  if (env.DEV_BYPASS_LOGIN === '1') return json({ error: '本地跳过登录时不能改密码' }, 400)
  const body = await request.json().catch(() => null)
  const problem = passwordProblem(body?.password)
  if (problem) return json({ error: problem }, 400)

  const acc = session.acc
  const fresh = session.via === 'g' && now() - session.iat < FRESH_GOOGLE
  if (acc.hash && !fresh) {
    const limit = await limiter(request, env)
    if (limit.blocked) return json({ error: limit.blocked }, 429)
    if (!(await checkPassword(String(body?.current ?? ''), acc.hash))) {
      await limit.fail()
      return json({ error: '现在的密码不对' }, 400)
    }
  }
  // ver +1：别的设备上的登录全部失效，这台换一张新 cookie
  const next = { ...acc, hash: await hashPassword(body.password), ver: acc.ver + 1 }
  await writeAccount(env, next)
  const res = json({ ok: true })
  res.headers.append('Set-Cookie', await sessionCookie(env, next, session.via, session.iat))
  return res
}

// POST /api/admin/invites → { code, days }：只有 owner 能发邀请码
export async function createInvite(env, session) {
  if (session.acc.id !== OWNER) return json({ error: 'forbidden' }, 403)
  const code = randomId(8).toUpperCase()
  await env.ADMIN_KV.put(`invite:${code}`, JSON.stringify({ by: OWNER, createdAt: new Date().toISOString() }), {
    expirationTtl: INVITE_DAYS * DAY,
  })
  return json({ code, days: INVITE_DAYS })
}

// ---------- Google 登录 ----------

// 假 Google 只给本地测试：要设 DEV_FAKE_GOOGLE=1，而且没配真正的 Google secret（线上一定配了，所以线上永远不会走到这里）
// 本地测试用 --no-infer-origin-from-routes 保留本机地址。
const fakeGoogle = (env) => env.DEV_FAKE_GOOGLE === '1' && !env.GOOGLE_CLIENT_SECRET
const callbackUrl = (url) => `${url.origin}/api/auth/google/callback`

// 回到首页；出错时带上 ?login_error=<原因>，登录页显示对应的提示
// 用一个小页面跳转（而不是 302），这样回到首页是同站跳转，SameSite=Strict 的 cookie 马上能用
function backHome(error, cookies = []) {
  const target = error ? `/?login_error=${encodeURIComponent(error)}` : '/'
  const res = new Response(
    `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><script>location.replace(${JSON.stringify(target)})</script>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  )
  for (const c of [...cookies, clearCookie(OAUTH_COOKIE)]) res.headers.append('Set-Cookie', c)
  return res
}

// GET /api/auth/google?invite=<码> → 跳到 Google 登录页
export async function googleStart(request, env) {
  const url = new URL(request.url)
  const fake = fakeGoogle(env)
  if (!env.SESSION_SECRET || (!fake && (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET))) return backHome('not_configured')

  const invite = (url.searchParams.get('invite') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
  const state = randomId(24)
  const value = `${state}.${invite}`
  // Google 跳回来是跨站的顶层跳转，这个 cookie 要用 Lax 才带得回来
  const cookie = `${OAUTH_COOKIE}=${value}.${await sign(env, `o1.${value}`)}; ${cookieAttrs(600, 'Lax')}`

  const target = fake
    ? `/api/auth/google/fake?state=${state}`
    : `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: callbackUrl(url),
        response_type: 'code',
        scope: 'openid email',
        state,
        prompt: 'select_account',
      })}`
  return new Response(null, { status: 302, headers: { Location: target, 'Set-Cookie': cookie, 'Cache-Control': 'no-store' } })
}

// 本地测试用的假 Google 登录页：填一个邮箱就当它是 Google 确认过的
export function googleFake(request, env) {
  const url = new URL(request.url)
  if (!fakeGoogle(env)) return json({ error: 'not found' }, 404)
  const state = (url.searchParams.get('state') || '').replace(/[^a-z0-9]/g, '')
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>假 Google（本地测试）</title>
<form action="/api/auth/google/callback" style="font:16px system-ui;max-width:320px;margin:80px auto;display:grid;gap:12px">
<b>假 Google 登录（只在本地测试用）</b><input type="hidden" name="state" value="${state}">
<input name="code" placeholder="邮箱" required style="font-size:16px;padding:8px"><button>登录</button></form>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}

// 用授权码向 Google 换 id_token，返回确认过的邮箱；失败返回 ''
// id_token 是直接从 Google 的接口（HTTPS）拿到的，按 OpenID Connect 的规定可以不再验签，只核对内容
async function googleEmail(env, url, code) {
  if (fakeGoogle(env)) return normEmail(code)
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(url),
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) return ''
  const { id_token } = await res.json()
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(String(id_token).split('.')[1] || '')))
  const issOk = ['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
  if (!issOk || claims.aud !== env.GOOGLE_CLIENT_ID || claims.exp < now() || claims.email_verified !== true) return ''
  return normEmail(claims.email)
}

// GET /api/auth/google/callback?code&state
export async function googleCallback(request, env) {
  const url = new URL(request.url)
  if (!env.SESSION_SECRET) return backHome('not_configured')

  // state 要和发出去时记在 cookie 里的一样（防止别人把他的登录塞给你）
  const parts = readCookie(request, OAUTH_COOKIE).split('.')
  const [state, invite, sig] = parts.length === 3 ? parts : []
  const stateOk = state && sameText(sig, await sign(env, `o1.${state}.${invite}`)) && sameText(state, url.searchParams.get('state') || '')
  if (!stateOk) return backHome('expired')
  const code = url.searchParams.get('code')
  if (!code) return backHome('cancelled')

  const email = await googleEmail(env, url, code).catch(() => '')
  if (!email) return backHome('google_failed')

  let acc = await accountByEmail(env, email)
  if (!acc) {
    if (env.OWNER_EMAIL && email === normEmail(env.OWNER_EMAIL)) {
      // 你自己：接上原来的数据（owner 只能有一个）
      if (await readAccount(env, OWNER)) return backHome('owner_taken')
      acc = await createAccount(env, OWNER, email)
    } else {
      // 别人：要有效的邀请码，用掉就删
      const limit = await limiter(request, env)
      if (limit.blocked) return backHome('too_many')
      if (!invite) return backHome('need_invite')
      if (!(await env.ADMIN_KV.get(`invite:${invite}`))) {
        await limit.fail()
        return backHome('bad_invite')
      }
      await env.ADMIN_KV.delete(`invite:${invite}`)
      acc = await createAccount(env, randomId(10), email)
    }
  }
  return backHome('', [await sessionCookie(env, acc, 'g')])
}
