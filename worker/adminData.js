// 后台数据的读写，供 worker/index.js 的接口使用，全部存在 KV（绑定名 ADMIN_KV）
// 每个账户一份，键见 space()：
// - jobhunt：选考 + 企業分析 { version, selections, companies }
// - memos：备忘 { version, memos }
// - img:<id>：截图等图片，一张一个键（记录里只存 id）
// - calToken / mcpToken：日历订阅、AI 连接器的 token
// version 每次保存 +1；提交时带的 version 和服务器上的不一致（别的设备改过）就拒绝

// 最早的账户（owner）用原来那些不带前缀的键，数据不用搬，每天早上的同步也照常；
// 其他账户的键都带 u:<id>: 前缀。所有读写都必须经过 space()，id 只从登录会话或 token 里来
export const OWNER = 'owner'
export function space(uid) {
  if (!uid || !/^[a-z0-9]+$/.test(uid)) throw new Error('bad account id')
  const p = uid === OWNER ? '' : `u:${uid}:`
  return { uid, jobs: `${p}jobhunt`, memos: `${p}memos`, img: `${p}img:`, cal: `${p}calToken`, mcp: `${p}mcpToken` }
}

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

export async function readJobs(env, ns) {
  return (await env.ADMIN_KV.get(ns.jobs, 'json')) || { version: 0, selections: [], companies: [] }
}

export async function writeJobs(env, ns, version, selections, companies) {
  await env.ADMIN_KV.put(ns.jobs, JSON.stringify({ version, selections, companies }))
}

export async function readMemos(env, ns) {
  return (await env.ADMIN_KV.get(ns.memos, 'json')) || { version: 0, memos: [] }
}

export async function writeMemos(env, ns, version, memos) {
  await env.ADMIN_KV.put(ns.memos, JSON.stringify({ version, memos }))
}

// 返回给前端的完整数据
export async function snapshot(env, ns) {
  const [jobs, memo] = await Promise.all([readJobs(env, ns), readMemos(env, ns)])
  return { ...jobs, memoVersion: memo.version, memos: memo.memos }
}

export async function writeImage(env, ns, id, body, type) {
  await env.ADMIN_KV.put(`${ns.img}${id}`, body, { metadata: { type } })
}

export async function readImage(env, ns, id) {
  const { value, metadata } = await env.ADMIN_KV.getWithMetadata(`${ns.img}${id}`, 'arrayBuffer')
  return value && { body: value, type: metadata?.type || 'image/jpeg' }
}

// 日历订阅 / AI 连接器的 token：kind 是 'cal' 或 'mcp'
// owner 的 token 还是存在原来的 calToken / mcpToken；其他账户另记一条 tok:<kind>:<token> → 账户 id，用来反查
export async function getToken(env, ns, kind, rotate = false) {
  const old = await env.ADMIN_KV.get(ns[kind])
  if (old && !rotate) return old
  const token = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await env.ADMIN_KV.put(ns[kind], token)
  if (ns.uid !== OWNER) {
    await env.ADMIN_KV.put(`tok:${kind}:${token}`, ns.uid)
    if (old) await env.ADMIN_KV.delete(`tok:${kind}:${old}`)
  }
  return token
}

// 按 token 找账户，找不到返回 null
export async function spaceByToken(env, kind, token) {
  const legacy = { cal: 'calToken', mcp: 'mcpToken' }[kind]
  if (token === (await env.ADMIN_KV.get(legacy))) return space(OWNER)
  const uid = await env.ADMIN_KV.get(`tok:${kind}:${token}`)
  if (!uid) return null
  // 反查到的账户自己的 token 也得是这个（重新生成过的旧 token 不算）
  const ns = space(uid)
  return token === (await env.ADMIN_KV.get(ns[kind])) ? ns : null
}
