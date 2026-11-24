import { reactive } from 'vue'

// 与 worker/index.js 的 /api/admin/* 通信；返回的都是完整快照 { version, selections, companies, memoVersion, memos }
// 版本号不一致（别的设备上改过）时服务器返回 409 和最新快照
export class ConflictError extends Error {
  constructor(snapshot) {
    super('conflict')
    this.snapshot = snapshot
  }
}

// 登录状态：没登录 / 会话过期时接口返回 401，needLogin 变成 true，AdminApp 盖上登录页
export const auth = reactive({ needLogin: false })

const send = async (url, init) => {
  const res = await fetch(url, { cache: 'no-store', ...init }).catch(() => {
    throw new Error('网络连不上')
  })
  if (res.status === 401) {
    auth.needLogin = true
    throw new Error('unauthorized')
  }
  const body = await res.json().catch(() => ({}))
  if (res.status === 409) throw new ConflictError(body)
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
  return body
}

const jsonInit = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const load = () => send('/api/admin/data')

export const saveJobs = (version, selections, companies) =>
  send('/api/admin/data', jsonInit('PUT', { version, selections, companies }))

export const saveMemos = (version, memos) => send('/api/admin/memos', jsonInit('PUT', { version, memos }))

// 图片：上传本体，记录里只存返回的 id
export const uploadImage = (blob) => send('/api/admin/images', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob })
export const imageUrl = (id) => `/api/admin/images/${id}`

// 日历订阅 token；rotate = 重新生成（旧链接失效）
export const calToken = (rotate = false) => send('/api/admin/cal', rotate ? { method: 'POST' } : {})

// AI 连接器（MCP）的 token；rotate = 重新生成（旧地址失效）
export const mcpToken = (rotate = false) => send('/api/admin/mcp', rotate ? { method: 'POST' } : {})

// 登录 / 退出（会话放在 HttpOnly cookie 里，前端碰不到）
export async function login(user, password) {
  const res = await fetch('/api/login', jsonInit('POST', { user, password })).catch(() => null)
  if (!res) throw new Error('网络连不上，请稍后再试')
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `登录失败（HTTP ${res.status}）`)
}

export async function logout() {
  await fetch('/api/logout', { method: 'POST' }).catch(() => null)
  auth.needLogin = true
}
