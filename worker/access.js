// /api/admin/* 的门禁：只放行带有效 Cloudflare Access 令牌的请求
// 需要的变量（写在 wrangler.jsonc 的 vars 里）：
//   ACCESS_TEAM_DOMAIN  例：kittywu.cloudflareaccess.com
//   ACCESS_AUD          Access 应用的 Application Audience (AUD) Tag
// 本地开发可在 .dev.vars 里写 DEV_BYPASS_ACCESS=1 跳过校验

const b64urlToBytes = (s) => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
const b64urlToJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)))

const readCookie = (request, name) => {
  const cookie = request.headers.get('Cookie') || ''
  const hit = cookie.split(/;\s*/).find((c) => c.startsWith(`${name}=`))
  return hit ? hit.slice(name.length + 1) : null
}

async function verifyAccessJwt(token, env) {
  const [h, p, sig] = token.split('.')
  if (!h || !p || !sig) return null
  const header = b64urlToJson(h)
  const payload = b64urlToJson(p)

  const res = await fetch(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`, {
    cf: { cacheTtl: 3600 },
  })
  const { keys } = await res.json()
  const jwk = keys.find((k) => k.kid === header.kid)
  if (!jwk || header.alg !== 'RS256') return null

  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) return null

  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!aud.includes(env.ACCESS_AUD)) return null
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null
  if (payload.exp * 1000 < Date.now()) return null
  return payload
}

// 通过返回 null，不通过返回错误响应
export async function checkAccess(request, env) {
  if (env.DEV_BYPASS_ACCESS === '1') return null

  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    return new Response('Access not configured', { status: 500 })
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion') || readCookie(request, 'CF_Authorization')
  const user = token && (await verifyAccessJwt(token, env).catch(() => null))
  return user ? null : new Response('Unauthorized', { status: 401 })
}
