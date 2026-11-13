// 后台数据的读写，供 worker/index.js 的接口使用，全部存在 KV（绑定名 ADMIN_KV）
// - jobhunt：选考 + 企業分析 { version, selections, companies }
// - memos：备忘 { version, memos }
// - img:<id>：截图等图片，一张一个键（记录里只存 id）
// version 每次保存 +1；提交时带的 version 和服务器上的不一致（别的设备改过）就拒绝

const JOB_KEY = 'jobhunt'
const MEMO_KEY = 'memos'

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

export async function readJobs(env) {
  return (await env.ADMIN_KV.get(JOB_KEY, 'json')) || { version: 0, selections: [], companies: [] }
}

export async function writeJobs(env, version, selections, companies) {
  await env.ADMIN_KV.put(JOB_KEY, JSON.stringify({ version, selections, companies }))
}

export async function readMemos(env) {
  return (await env.ADMIN_KV.get(MEMO_KEY, 'json')) || { version: 0, memos: [] }
}

export async function writeMemos(env, version, memos) {
  await env.ADMIN_KV.put(MEMO_KEY, JSON.stringify({ version, memos }))
}

// 返回给前端的完整数据
export async function snapshot(env) {
  const [jobs, memo] = await Promise.all([readJobs(env), readMemos(env)])
  return { ...jobs, memoVersion: memo.version, memos: memo.memos }
}

export async function writeImage(env, id, body, type) {
  await env.ADMIN_KV.put(`img:${id}`, body, { metadata: { type } })
}

export async function readImage(env, id) {
  const { value, metadata } = await env.ADMIN_KV.getWithMetadata(`img:${id}`, 'arrayBuffer')
  return value && { body: value, type: metadata?.type || 'image/jpeg' }
}
