// 登录：账户 + 密码，只有一个账户
// 需要的 Worker secret（用 npx wrangler secret put 设置，不写进仓库）：
//   LOGIN_USER           账户名（用邮箱，登录页上填的就是它；不分大小写）
//   LOGIN_PASSWORD_HASH  密码的哈希，用 node scripts/hash-password.mjs 生成
//   SESSION_SECRET       会话签名用的随机串，脚本也会顺便给一个
// 本地开发可在 .dev.vars 里写 DEV_BYPASS_LOGIN=1 跳过校验
//
// 会话：HttpOnly cookie，内容是「过期时间.签名」，不存在 KV 里
// - 30 天有效；剩不到 15 天时，下次请求自动续成新的 30 天
// - 签名的密钥由 SESSION_SECRET 和密码哈希一起算出来：改了密码，所有旧会话自动失效
// 防暴力破解：KV 里记失败次数（键 loginfail:*，自动过期）
// - 同一个 IP 15 分钟内错 5 次 → 先锁住
// - 所有 IP 加起来 1 小时内错 30 次 → 全部锁 1 小时（防换 IP 猜）
import { json } from './adminData.js'

const COOKIE = '__Host-jh_session'
const DAY = 86400
const SESSION_DAYS = 30
const RENEW_DAYS = 15
const IP_LIMIT = 5
const IP_WINDOW = 15 * 60
const ALL_LIMIT = 30
const ALL_WINDOW = 60 * 60

const enc = new TextEncoder()
const toB64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

// 长度不同也不提前返回，避免按耗时猜内容
function sameBytes(a, b) {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

const configured = (env) => env.LOGIN_USER && env.LOGIN_PASSWORD_HASH && env.SESSION_SECRET

// 存的格式：pbkdf2-sha256$<次数>$<salt>$<hash>（base64url），和 scripts/hash-password.mjs 一致
async function checkPassword(password, stored) {
  const [algo, iter, salt, hash] = String(stored).split('$')
  if (algo !== 'pbkdf2-sha256' || !iter || !salt || !hash) return false
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64url(salt), iterations: Number(iter) },
    key,
    256,
  )
  return sameBytes(new Uint8Array(bits), fromB64url(hash))
}

async function sign(env, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(`${env.SESSION_SECRET}|${env.LOGIN_PASSWORD_HASH}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return toB64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)))
}

const now = () => Math.floor(Date.now() / 1000)

async function sessionCookie(env) {
  const exp = now() + SESSION_DAYS * DAY
  const value = `${exp}.${await sign(env, `v1.${exp}`)}`
  return `${COOKIE}=${value}; Max-Age=${SESSION_DAYS * DAY}; Path=/; HttpOnly; Secure; SameSite=Strict`
}
const clearCookie = `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`

function readCookie(request) {
  const cookie = request.headers.get('Cookie') || ''
  const hit = cookie.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))
  return hit ? hit.slice(COOKIE.length + 1) : ''
}

// 改数据的请求必须来自本站页面（防 CSRF；SameSite=Strict 之外再加一层）
function sameOrigin(request) {
  if (request.method === 'GET' || request.method === 'HEAD') return true
  const origin = request.headers.get('Origin')
  return !origin || origin === new URL(request.url).origin
}

// /api/admin/* 的门禁。通过返回 { renew }（要不要续期），不通过返回 { denied: Response }
export async function checkSession(request, env) {
  if (env.DEV_BYPASS_LOGIN === '1') return {}
  if (!configured(env)) return { denied: json({ error: 'login not configured' }, 500) }
  if (!sameOrigin(request)) return { denied: json({ error: 'forbidden' }, 403) }

  const [exp, sig] = readCookie(request).split('.')
  const ok = exp && sig && Number(exp) > now() && sameBytes(enc.encode(sig), enc.encode(await sign(env, `v1.${exp}`)))
  if (!ok) return { denied: json({ error: 'unauthorized' }, 401) }
  return { renew: Number(exp) - now() < RENEW_DAYS * DAY }
}

// 快过期的会话换一张新的 cookie
export async function renewSession(response, env) {
  response.headers.append('Set-Cookie', await sessionCookie(env))
  return response
}

const countOf = async (env, key) => Number(await env.ADMIN_KV.get(key)) || 0

// POST /api/login ← { user, password }
export async function login(request, env) {
  if (!configured(env)) return json({ error: '登录还没配置好（缺少 Worker secret）' }, 500)
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403)

  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  const ipKey = `loginfail:ip:${ip}`
  const allKey = 'loginfail:all'
  const [ipFails, allFails] = await Promise.all([countOf(env, ipKey), countOf(env, allKey)])
  if (allFails >= ALL_LIMIT) return json({ error: '最近试错的次数太多，登录暂时锁住了，请 1 小时后再试' }, 429)
  if (ipFails >= IP_LIMIT) return json({ error: '试错太多次了，请 15 分钟后再试' }, 429)

  const body = await request.json().catch(() => null)
  const user = typeof body?.user === 'string' ? body.user.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  // 账户名错了也照样算一遍密码，耗时一样
  const userOk = sameBytes(enc.encode(user), enc.encode(env.LOGIN_USER.trim().toLowerCase()))
  const passOk = await checkPassword(password, env.LOGIN_PASSWORD_HASH)

  if (!userOk || !passOk) {
    await Promise.all([
      env.ADMIN_KV.put(ipKey, String(ipFails + 1), { expirationTtl: IP_WINDOW }),
      env.ADMIN_KV.put(allKey, String(allFails + 1), { expirationTtl: ALL_WINDOW }),
    ])
    const left = IP_LIMIT - ipFails - 1
    return json({ error: left > 0 ? `邮箱或密码不对（还能再试 ${left} 次）` : '试错太多次了，请 15 分钟后再试' }, 401)
  }

  if (ipFails) await env.ADMIN_KV.delete(ipKey)
  const res = json({ ok: true })
  res.headers.append('Set-Cookie', await sessionCookie(env))
  return res
}

// POST /api/logout：清掉 cookie
export function logout() {
  const res = json({ ok: true })
  res.headers.append('Set-Cookie', clearCookie)
  return res
}
