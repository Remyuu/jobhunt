import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localEnv } from './helpers.js'
import { getToken, space, spaceByToken } from '../worker/adminData.js'
import { commit, commitMemos, findCompany, originalIndex, reload, removeOriginal, selectionsOf, state } from '../src/admin/store.js'

const jobs = { version: 0, selections: [], companies: [] }
const empty = () => ({ ...jobs, memoVersion: 0, memos: [] })
const url = '/api/admin/data'

test('首页一次拿到当前账户的公开字段和完整快照', async () => {
  const { fetch, data } = localEnv()
  data.set('account:owner', JSON.stringify({ id: 'owner', email: 'sample@example.org', hash: 'private', ver: 2 }))
  const { me, ...dataSet } = await (await fetch(url)).json()
  assert.deepEqual(me, { id: 'owner', email: 'sample@example.org', owner: true, hasPassword: true, preview: true })
  assert.deepEqual(dataSet, empty())
})

test('成功和冲突各只读两次业务 KV，写后不依赖立即回读，两个版本独立', async () => {
  const { put, reads, writes } = localEnv()
  const change = { ...jobs, companies: [{ id: 'c1', name: '会社' }] }
  const save = await put(url, change)
  assert.equal(save.status, 200)
  const one = { ...empty(), companies: change.companies, version: 1 }
  assert.deepEqual(await save.json(), one)
  const memos = [{ id: 'm1', body: 'test' }]
  const two = { ...one, memoVersion: 1, memos }
  const savedMemos = await put('/api/admin/memos', { version: 0, memos })
  assert.deepEqual(await savedMemos.json(), two)
  for (const [path, body] of [[url, jobs], ['/api/admin/memos', { version: 0, memos: [] }]]) {
    const stale = await put(path, body)
    assert.equal(stale.status, 409)
    assert.deepEqual(await stale.json(), two)
  }
  assert.deepEqual(reads.filter((k) => k !== 'account:owner'), Array(4).fill(['jobhunt', 'memos']).flat())
  assert.deepEqual(writes, ['jobhunt', 'memos'])
})

test('切换账户后旧表单不能提交，账户标识不能替代会话', async () => {
  const { put, writes } = localEnv()
  const headers = { 'X-Jobhunt-Account': 'other' }
  assert.equal((await put(url, jobs, headers)).status, 412)
  assert.deepEqual(writes, [])
  const guest = localEnv({ DEV_BYPASS_LOGIN: '', SESSION_SECRET: 'test-only' })
  assert.equal((await guest.put(url, jobs, headers)).status, 401)
})

test('账户数据和日历、连接器地址按用户隔离，重新生成后旧地址失效', async () => {
  const { env } = localEnv()
  const user = space('alice')
  const first = await getToken(env, user, 'cal')
  assert.equal((await spaceByToken(env, 'cal', first)).uid, 'alice')
  assert.equal(await spaceByToken(env, 'mcp', first), null)
  const newToken = await getToken(env, user, 'cal', true)
  assert.notEqual(first, newToken)
  assert.equal(await spaceByToken(env, 'cal', first), null)
  assert.equal((await spaceByToken(env, 'cal', newToken)).jobs, 'u:alice:jobhunt')
})

test('删除已消失或已被修改的记录不影响其余条目', () => {
  const saved = { id: 'a', body: 'new' }
  const list = [saved, { id: 'b' }]
  assert.throws(() => removeOriginal(list, { id: 'missing' }), /删除/)
  assert.throws(() => removeOriginal(list, { ...saved, body: 'old' }), /修改/)
  assert.throws(() => removeOriginal(list, null), /找不到/)
  assert.deepEqual(list, [saved, { id: 'b' }])
  assert.equal(originalIndex(list, null), -1)
  removeOriginal(list, { ...saved })
  assert.deepEqual(list, [{ id: 'b' }])
})

test('慢刷新和旧数据不会覆盖保存结果，重复提交只发送一次', async (t) => {
  const { fetch, writes } = localEnv()
  let finish
  const old = new Promise((resolve) => { finish = resolve })
  t.mock.method(globalThis, 'fetch', (path, init) => init.method === 'PUT' ? fetch(path, init) : old)
  state.snap = empty()
  const read = reload()
  const saving = commit((sels, companies) => {
    companies.push({ id: 'c', name: 'Test' })
    sels.push({ id: 's', companyId: 'c', stages: [] })
  })
  assert.equal(await commitMemos(() => assert.fail('不应重复提交')), false)
  assert.equal(await saving, true)
  finish(Response.json(empty()))
  await read
  assert.equal(state.snap.version, 1)
  assert.equal(findCompany('c').name, 'Test')
  assert.equal(selectionsOf('c')[0].id, 's')
  assert.deepEqual(writes, ['jobhunt'])
  assert.equal(state.busy, false)
})

test('刷新失败保留现有数据，非 API 的 HTML 响应不能当作空快照', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html></html>'))
  const before = state.snap = empty()
  await reload()
  assert.equal(state.snap, before)
  assert.match(state.notice, /刷新失败/)
  assert.equal(state.error, '')
  assert.equal(await commitMemos((list) => list.push({ id: 'm' })), false)
  assert.equal(state.snap, before)
  assert.equal(state.snap.memos.length, 0)
})

test('409 后使用新快照，旧草稿不会静默盖掉新记录', async (t) => {
  const { fetch, data, writes } = localEnv()
  t.mock.method(globalThis, 'fetch', fetch)
  const original = { id: 'm', body: 'old' }
  state.snap = { ...empty(), memos: [original] }
  data.set('memos', JSON.stringify({ version: 2, memos: [{ ...original, body: 'new' }] }))
  const save = () => commitMemos((list) => { list[originalIndex(list, original)].body = 'draft' })
  assert.equal(await save(), false)
  assert.equal(state.snap.memoVersion, 2)
  assert.equal(await save(), false)
  assert.equal(state.snap.memos[0].body, 'new')
  assert.match(state.notice, /在别处修改/)
  assert.deepEqual(writes, [])
})

test('本地模拟注册后可用密码登录，登录和首屏返回的账户一致', async () => {
  const { fetch } = localEnv({
    DEV_BYPASS_LOGIN: '', DEV_FAKE_GOOGLE: '1', SESSION_SECRET: crypto.randomUUID(), OWNER_EMAIL: 'owner@example.test',
  })
  const start = await fetch('/api/auth/google')
  const state = new URL(start.headers.get('Location'), 'http://localhost').searchParams.get('state')
  const cookieOf = (response) => response.headers.get('Set-Cookie').split(';')[0]
  const registration = await fetch(`/api/auth/google/callback?state=${state}&code=owner%40example.test`, {
    headers: { Cookie: cookieOf(start) },
  })
  const headers = { Cookie: cookieOf(registration) }
  const password = crypto.randomUUID()
  const setup = await fetch('/api/admin/password', { method: 'POST', headers, body: JSON.stringify({ password }) })
  assert.equal(setup.status, 200)
  assert.equal((await fetch(url, { headers })).status, 401)
  const login = await fetch('/api/login', {
    method: 'POST', body: JSON.stringify({ user: 'owner@example.test', password }),
  })
  assert.equal(login.status, 200)
  const { me } = await login.json()
  assert.deepEqual(me, { id: 'owner', email: 'owner@example.test', owner: true, hasPassword: true })
  const data = await fetch(url, { headers: { Cookie: cookieOf(login), 'X-Jobhunt-Account': me.id } })
  assert.deepEqual((await data.json()).me, me)
})
