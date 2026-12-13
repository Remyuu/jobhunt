// 内存里的 KV 只实现测试用到的接口，不访问 Cloudflare。
import worker from '../worker/index.js'

export function localEnv(extra = {}) {
  const data = new Map()
  const reads = []
  const writes = []
  const ADMIN_KV = {
    async get(key, type) {
      reads.push(key)
      const v = data.get(key) ?? null
      return type === 'json' && v ? JSON.parse(v) : v
    },
    async put(key, value) {
      writes.push(key)
      data.set(key, value)
    },
    async delete(key) {
      data.delete(key)
    },
  }
  const env = { ADMIN_KV, DEV_BYPASS_LOGIN: '1', ...extra }
  const fetch = (path, init) => worker.fetch(new Request(new URL(path, 'http://localhost'), init), env)
  const put = (path, body, headers) => fetch(path, { method: 'PUT', body: JSON.stringify(body), headers })
  return { data, reads, writes, env, fetch, put }
}
