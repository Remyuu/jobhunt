// 后台的全部数据和保存逻辑，各页面共用
// 选考（selections）和企業分析（companies）按 companyId 关联
import { computed, shallowReactive } from 'vue'
import { ConflictError, load, saveJobs, saveMemos } from './api.js'
import { markOwn } from './changes.js'
import { companyFields, dateMeaning, hasResult, statusLabel } from './config.js'
import { now, today } from './clock.js'
import { DAY, compareStages, hasElapsed, isEnded, isOpen, pendingStages, progress, setStatus, validDay } from './schedule.js'

export { progress, setStatus, today }

// 快照只在读取 / 保存成功时整体替换，表单编辑的是副本，无需给每个环节都套响应式代理。
export const state = shallowReactive({
  snap: null, // { version, selections, companies, memoVersion, memos }
  error: '',
  notice: '',
  busy: false,
  pickedDay: '', // 日历上选中的那天：导航栏「记一件事」默认记在这天（离开日历清空）
})

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const clone = (v) => JSON.parse(JSON.stringify(v))

// 两份数据各自有版本号。旧的刷新结果不能盖掉刚保存的那一部分。
function applySnapshot(next) {
  const prev = state.snap
  if (prev && prev.version > next.version) {
    next = { ...next, version: prev.version, selections: prev.selections, companies: prev.companies }
  }
  if (prev && prev.memoVersion > next.memoVersion) {
    next = { ...next, memoVersion: prev.memoVersion, memos: prev.memos }
  }
  state.snap = next
}

let requestId = 0
export async function reload() {
  if (state.busy) return
  const id = ++requestId
  state.error = ''
  try {
    const next = await load()
    if (id === requestId) applySnapshot(next)
  } catch (e) {
    if (id !== requestId || e.message === 'unauthorized') return
    if (state.snap) state.notice = `刷新失败，仍显示上次的数据（${e.message}）`
    else state.error = `读取失败：${e.message}`
  }
}

async function run(task) {
  if (state.busy || !state.snap) return false
  requestId++
  state.busy = true
  state.notice = ''
  try {
    applySnapshot(await task())
    return true
  } catch (e) {
    if (e instanceof ConflictError) {
      applySnapshot(e.snapshot)
      state.notice = '数据已在别处更新。本次没有保存，请核对后再试。'
    } else if (e.message !== 'unauthorized') {
      state.notice = `保存失败：${e.message}`
    }
    return false
  } finally {
    state.busy = false
  }
}

// 只复制将要写入的部分，避免连备忘正文也拷贝一遍。
export async function commit(mutate) {
  const before = state.snap?.selections
  const ok = await run(() => {
    const { version, selections, companies } = state.snap
    const jobs = clone({ selections, companies })
    mutate(jobs.selections, jobs.companies)
    pruneCompanies(jobs.selections, jobs.companies)
    return saveJobs(version, jobs.selections, jobs.companies)
  })
  if (ok) markOwn(before, state.snap.selections)
  return ok
}

export function commitMemos(mutate) {
  return run(() => {
    const list = clone(state.snap.memos)
    mutate(list)
    return saveMemos(state.snap.memoVersion, list)
  })
}

// 编辑页可能在刷新 / 409 之前就打开了。不能把消失的记录重新插入，或 splice(-1) 删掉别的记录。
export function originalIndex(list, original) {
  if (!original) return -1 // 仅供新建
  const i = list.findIndex((x) => x.id === original.id)
  if (i < 0) throw new Error('这条记录已被删除，请返回列表查看。')
  if (JSON.stringify(list[i]) !== JSON.stringify(original)) {
    throw new Error('这条记录已在别处修改。请先复制需要保留的内容，再重新打开编辑。')
  }
  return i
}

export function removeOriginal(list, original) {
  const i = originalIndex(list, original)
  if (i < 0) throw new Error('找不到要删除的记录。')
  list.splice(i, 1)
}

export const selections = computed(() => state.snap?.selections ?? [])
export const companies = computed(() => state.snap?.companies ?? [])
const selectionById = computed(() => new Map(selections.value.map((s) => [s.id, s])))
const companyById = computed(() => new Map(companies.value.map((c) => [c.id, c])))
const byCompany = computed(() => {
  const map = new Map()
  for (const sel of selections.value) {
    if (!map.has(sel.companyId)) map.set(sel.companyId, [])
    map.get(sel.companyId).push(sel)
  }
  return map
})
export const findSelection = (id) => selectionById.value.get(id)
export const findCompany = (id) => companyById.value.get(id)
export const selectionsOf = (companyId) => byCompany.value.get(companyId) ?? []
export const companyName = (id) => findCompany(id)?.name ?? '（未知公司）'
// 列表里显示用的短名：去掉「株式会社」等
export const shortName = (name) => name.replace(/株式会社|（株）|\(株\)/g, '').trim() || name

// ---------- 公司 ----------

export const blankCompany = (name) => ({ id: uid(), name, priority: '', fields: {}, hidden: [], events: [], auto: true })

// 按名字找公司，没有就新建一个空白的（选考里填了新公司名时）
export function ensureCompany(companies, name) {
  name = name.trim()
  let c = companies.find((x) => x.name.trim() === name) ?? companies.find((x) => shortName(x.name.trim()) === name) // 「DYM」也认「株式会社DYM」
  if (!c) companies.push((c = blankCompany(name)))
  return c.id
}

export const filledCount = (c) => companyFields.filter((f) => c.fields?.[f.key]?.trim()).length
const isBlankCompany = (c) => !c.priority && !Object.values(c.fields ?? {}).some((v) => String(v ?? '').trim()) && !c.memos?.length && !c.events?.length && !c.note?.trim() && !c.images?.length

// 自动建的空白公司，没有选考再用它时一起删掉（自己手动建的不删）
function pruneCompanies(selections, companies) {
  const used = new Set(selections.map((s) => s.companyId))
  for (let i = companies.length - 1; i >= 0; i--) {
    const c = companies[i]
    if (c.auto && isBlankCompany(c) && !used.has(c.id)) companies.splice(i, 1)
  }
}

// ---------- 备忘 ----------

const ymd = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).replaceAll('-', '/')
// 「2026/10/31 创建 · 11/02 改过」；以前的备忘没记创建时间，只显示改过的时间
export function memoDates(m) {
  const updated = ymd(m.updatedAt)
  if (!m.createdAt) return `${updated} 改过`
  const created = ymd(m.createdAt)
  return created === updated ? `${created} 创建` : `${created} 创建 · ${updated.slice(5)} 改过`
}

// ---------- 选考的进度 ----------

export const OFFER = /内々定|内定/
// 一条选考（不算イベント）现在是什么状态：todo 未开始 / active 选考中 / offer 内定 / out / quit 辞退·错过；'' 不算
export function selStatus(s) {
  if (s.kind === 'イベント') return ''
  const p = progress(s)
  if (p.state === 'ended') return p.current.status === 'fail' ? 'out' : 'quit'
  if (p.state === 'empty') return 'todo'
  if (s.stages.some((st) => OFFER.test(st.name) && st.status === 'done')) return 'offer'
  if (p.state === 'finished') return waitingStages(s).length ? 'active' : ''
  if (!s.stages.some((st) => st.status && st.status !== 'todo')) return 'todo'
  return 'active'
}

export function nextEvent(sel) {
  return pendingStages(sel, today()).sort(compareStages)[0] ?? null
}

export const daysUntil = (day) => (Date.parse(day) - Date.parse(today())) / DAY
export const dueLabel = (n) => (n < 0 ? `过了 ${-n} 天` : n === 0 ? '今天' : n === 1 ? '明天' : `还有 ${n} 天`)
// 紧迫程度：red = 过期 / 今天 / 明天，orange = 3 天内
// 过了日子的（past）一律灰掉，不再标红
export const dueTone = (n) => (n < 0 ? 'past' : n <= 1 ? 'red' : n <= 3 ? 'orange' : '')
export const shortDate = (day, time) => [day.slice(5).replace('-', '/'), time].filter(Boolean).join(' ')

export const stageDate = (st) => (st.doneAt && (st.status === 'done' || isEnded(st)) ? shortDate(st.doneAt) : st.date ? shortDate(st.date, st.time) : '')

// 在等结果的环节：当前环节还没定日期，它前面紧挨着的、有合否又没收到通过的已完成环节
// （ES 和 SPI 常常一起出结果，所以按选考合在一起看；下一步定了日期就说明过了）
export function waitingStages(sel, p = progress(sel)) {
  if (p.state !== 'active' && p.state !== 'finished') return []
  const stages = sel.stages
  if (p.current?.date || p.current?.status === 'booked') return []
  const list = []
  for (let i = p.index - 1; i >= 0 && hasResult(stages[i]) && !stages[i].passed; i--) list.unshift(stages[i])
  return list
}

// 出结果了：通过 = 在等的环节都记上「过了」；out = 记在最后一个在等的环节上（这条选考就此结束）
export const settleWaiting = (selId, stageIds, result) =>
  commit((list) => {
    const waiting = list.find((s) => s.id === selId).stages.filter((st) => stageIds.includes(st.id))
    if (result === 'pass') waiting.forEach((st) => (st.passed = true))
    else setStatus(waiting[waiting.length - 1], 'fail')
  })

// 等了多久：优先按实际完成日算，旧记录没有完成日才用环节日期
export const waitingSince = (stages) => stages.map((st) => st.doneAt || st.date).filter(Boolean).sort().pop() ?? ''

export function progressLabel(sel) {
  const p = progress(sel)
  if (p.state === 'empty') return '还没设流程'
  const waiting = waitingStages(sel, p)
  if (waiting.length) return `等结果：${waiting.map((st) => st.name).join(' · ')}`
  if (p.state === 'finished') return '全部完成'
  if (p.state === 'ended') return `${p.current.name} ${statusLabel(p.current.status)}`
  return p.current.name
}

// ---------- 日程 ----------
// 把所有进行中的选考里「有日期的环节」按时间排好
// - dated：未开始 / 已预约 且有日期（未开始 = 截止日，已预约 = 那天要参加）
// - waiting：做完了、结果未出（一条选考一项，stages 是在等的那几个环节）
// - undated：当前环节未开始、又没日期；还没设流程的选考也放这里提醒补上
export const agenda = computed(() => {
  const dated = []
  const waiting = []
  const undated = []
  for (const sel of selections.value) {
    const p = progress(sel)
    const company = shortName(companyName(sel.companyId))
    if (p.state === 'empty') undated.push({ sel, st: { name: '还没设流程', prep: '去「编辑」里套个模板，或者等知道流程再补' }, company, key: sel.id })
    const done = waitingStages(sel, p)
    if (done.length) waiting.push({ sel, stages: done, since: waitingSince(done), company, key: sel.id })
    if (p.state !== 'active') continue
    for (const st of pendingStages(sel, today(), p)) {
      dated.push({ sel, st, company, key: `${sel.id}/${st.id}`, days: daysUntil(st.date) })
    }
    // 还在等结果的，下一步要看结果，不算「还没定日期」
    if (!done.length && !validDay(p.current.date)) undated.push({ sel, st: p.current, company, key: `${sel.id}/${p.current.id}` })
  }
  waiting.sort((a, b) => (a.since || '9').localeCompare(b.since || '9')) // 等得最久的在前
  dated.sort((a, b) => compareStages(a.st, b.st))
  return { dated, waiting, undated }
})
// 全天事项跨日才过期，带钟点的截止和活动在同一天也要更新状态。
export const isPast = (x) => x.days < 0 || (x.days === 0 && hasElapsed(x.st, now.value))

// 月历复用待办里的开放环节，再加上已完成和已结束的历史记录。
export const calendarItems = computed(() => {
  const list = agenda.value.dated.map((x) => {
    const meaning = dateMeaning(x.st)
    const tone = isPast(x) ? 'past' : meaning === 'unbooked' ? 'deadline' : meaning
    return { ...x, date: x.st.date, time: x.st.time ?? '', meaning, tone }
  })
  for (const sel of selections.value) {
    const company = shortName(companyName(sel.companyId))
    for (const st of sel.stages ?? []) {
      if (isOpen(st) || !validDay(st.date)) continue
      const tone = st.status === 'done' ? 'done' : 'off'
      list.push({ key: `${sel.id}/${st.id}`, sel, st, company, date: st.date, time: st.time ?? '', meaning: dateMeaning(st), tone })
    }
  }
  return list.sort(compareStages)
})

export const urgentCount = (a) => a.dated.filter((x) => x.days <= 3 && !isPast(x)).length

// ---------- 环节格子上的圆点颜色 ----------
// pass = 通过/做完（绿）、wait = 做完了在等结果（黄）、now = 下一步（蓝）
// out = 被刷（红）、quit = 辞退/错过（深灰）、'' = 还没到（浅灰）
export function stageTone(sel, i) {
  const st = sel.stages[i]
  const p = progress(sel)
  if (st.status === 'fail') return 'out'
  if (st.status === 'decline' || st.status === 'missed') return 'quit'
  if (st.status === 'done') return waitingStages(sel).includes(st) ? 'wait' : 'pass'
  // 蓝色只给已经排上的（已预约 / 有日期）；轮到了但还没开始的用空心圈，免得以为已经走到这一步
  if (st.status === 'booked' || (p.state === 'active' && i === p.index && st.date)) return 'now'
  if (p.state === 'active' && i === p.index) return 'next'
  return ''
}
export const toneLabel = { pass: '通过', wait: '等结果', now: '已安排', next: '下一步（还没开始）', out: 'out', quit: '辞退/错过', '': '还没到' }
