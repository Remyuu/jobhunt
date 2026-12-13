import { reactive } from 'vue'

// 与 worker/index.js 的 /api/admin/* 通信。选考和备忘分别用 version 和 memoVersion。
export class ConflictError extends Error {
  constructor(snapshot) {
    super('conflict')
    this.snapshot = snapshot
  }
}

export const auth = reactive({ needLogin: false, me: null })
const ACCOUNT = 'admin.account'

// 这两份本机记录含有环节信息。仅在确认账户后读取，切换账户时先清掉。
function rememberAccount(id) {
  try {
    if (localStorage.getItem(ACCOUNT) !== id) {
      localStorage.removeItem('admin.seen')
      localStorage.removeItem('admin.reminded')
    }
    if (id) localStorage.setItem(ACCOUNT, id)
    else localStorage.removeItem(ACCOUNT)
  } catch {
    // 无痕模式仍可使用
  }
}

// 别的标签页换了账户，不能让旧表单套用新 cookie 继续保存。
function resetPage() {
  auth.needLogin = true
  history.replaceState(null, '', '/')
  location.reload()
}

export function onAccountChange(event) {
  if (event.key === ACCOUNT && auth.me && event.newValue !== auth.me.id) resetPage()
}

const send = async (url, init = {}) => {
  const headers = new Headers(init.headers)
  if (auth.me?.id) headers.set('X-Jobhunt-Account', auth.me.id)
  const res = await fetch(url, { cache: 'no-store', ...init, headers }).catch(() => {
    throw new Error('网络连不上')
  })
  if (res.status === 401 || res.status === 412) {
    auth.needLogin = true
    if (res.status === 412) resetPage()
    throw new Error('unauthorized')
  }
  const body = await res.json().catch(() => null)
  if (res.status === 409 && isSnapshot(body)) throw new ConflictError(body)
  if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`)
  if (!body) throw new Error('没有收到有效数据，请检查 API 服务是否已启动')
  return body
}

const isSnapshot = (v) =>
  Number.isInteger(v?.version) && Number.isInteger(v.memoVersion) && Array.isArray(v.selections) && Array.isArray(v.companies) && Array.isArray(v.memos)

async function snapshot(url, init) {
  const data = await send(url, init)
  if (!isSnapshot(data)) throw new Error('服务器返回的数据不完整，请稍后再试')
  const { me, ...snap } = data
  if (me) {
    rememberAccount(me.id)
    auth.me = me
  }
  return snap
}

const jsonInit = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const load = () => snapshot('/api/admin/data')

export const saveJobs = (version, selections, companies) =>
  snapshot('/api/admin/data', jsonInit('PUT', { version, selections, companies }))

export const saveMemos = (version, memos) => snapshot('/api/admin/memos', jsonInit('PUT', { version, memos }))

// 图片：上传本体，记录里只存返回的 id
export const uploadImage = (blob) => send('/api/admin/images', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob })
export const imageUrl = (id) => `/api/admin/images/${encodeURIComponent(id)}`

// 日历订阅 token；rotate = 重新生成（旧链接失效）
export const calToken = (rotate = false) => send('/api/admin/cal', rotate ? { method: 'POST' } : {})

// AI 连接器（MCP）的 token；rotate = 重新生成（旧地址失效）
export const mcpToken = (rotate = false) => send('/api/admin/mcp', rotate ? { method: 'POST' } : {})

// 重新登录时只有同一账户能保留编辑中的表单。
export async function login(user, password) {
  const res = await fetch('/api/login', jsonInit('POST', { user, password })).catch(() => null)
  if (!res) throw new Error('网络连不上，请稍后再试')
  const body = await res.json().catch(() => null)
  if (!res.ok || !body?.ok) throw new Error(body?.error || `登录失败（HTTP ${res.status}）`)
  if (auth.me && (!body.me || auth.me.id !== body.me.id)) {
    resetPage()
    return false
  }
  auth.me = body.me ?? null
  return true
}

export async function logout() {
  const res = await fetch('/api/logout', { method: 'POST' }).catch(() => null)
  if (!res?.ok || !(await res.json().catch(() => null))?.ok) throw new Error('退出失败，请检查网络后重试')
  rememberAccount(null)
  auth.me = null
  resetPage()
}

export const loadMe = async () => (auth.me = await send('/api/admin/me'))

// 设 / 改密码；current = 现在的密码（第一次设、或刚用 Google 登录时不用）
export async function setPassword(password, current = '') {
  await send('/api/admin/password', jsonInit('POST', { password, current }))
  if (auth.me) auth.me.hasPassword = true
}

// 发一个邀请码（只有 owner 能用）→ { code, days }
export const createInvite = () => send('/api/admin/invites', { method: 'POST' })
