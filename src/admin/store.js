// 后台的全部数据和保存逻辑，各页面共用
// 选考（selections）和企業分析（companies）按 companyId 关联
import { computed, reactive } from 'vue'
import { ConflictError, load, saveJobs, saveMemos } from './api'
import { markOwn } from './changes'
import { companyFields, dateMeaning, hasResult, stageStatuses, statusLabel } from './config'

export const state = reactive({
  snap: null, // { version, selections, companies, memoVersion, memos }
  error: '',
  notice: '',
  busy: false,
  pickedDay: '', // 日历上选中的那天：右下角「记一件事」默认记在这天（离开日历清空）
})

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
export const today = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD（本地时区）
const clone = (v) => JSON.parse(JSON.stringify(v))

export async function reload() {
  state.error = ''
  try {
    state.snap = await load()
  } catch (e) {
    state.error = e.message === 'unauthorized' ? '登录过期了（或者网络断了），点「刷新」重新登录' : `读取失败：${e.message}`
  }
}

// 保存；冲突时换成服务器上的最新内容并提示
async function run(task) {
  state.busy = true
  try {
    state.snap = await task()
    return true
  } catch (e) {
    if (e instanceof ConflictError) {
      state.snap = e.snapshot
      state.notice = '在别的设备上改过了，已刷新为最新内容，请再改一次'
    } else {
      state.notice = e.message === 'unauthorized' ? '登录已过期，请刷新页面' : `保存失败：${e.message}`
    }
    return false
  } finally {
    state.busy = false
  }
}

// mutate(selections, companies) 在副本上改，改完整体提交
export async function commit(mutate) {
  const before = state.snap.selections
  const { version, selections, companies } = clone(state.snap)
  mutate(selections, companies)
  pruneCompanies(selections, companies)
  const ok = await run(() => saveJobs(version, selections, companies))
  if (ok) markOwn(before, selections) // 自己改的不算「新变化」
  return ok
}

export function commitMemos(mutate) {
  const list = clone(state.snap.memos)
  mutate(list)
  return run(() => saveMemos(state.snap.memoVersion, list))
}

export const selections = computed(() => state.snap?.selections ?? [])
export const companies = computed(() => state.snap?.companies ?? [])
export const findSelection = (id) => selections.value.find((s) => s.id === id)
export const findCompany = (id) => companies.value.find((c) => c.id === id)
export const companyName = (id) => findCompany(id)?.name ?? '（未知公司）'
// 列表里显示用的短名：去掉「株式会社」等
export const shortName = (name) => name.replace(/株式会社|（株）|\(株\)/g, '').trim() || name
export const selectionsOf = (companyId) => selections.value.filter((s) => s.companyId === companyId)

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
const isBlankCompany = (c) => !c.priority && !filledCount(c) && !c.memos?.length && !c.events?.length && !c.note?.trim() && !c.images?.length

// 自动建的空白公司，没有选考再用它时一起删掉（自己手动建的不删）
function pruneCompanies(selections, companies) {
  for (let i = companies.length - 1; i >= 0; i--) {
    const c = companies[i]
    if (c.auto && isBlankCompany(c) && !selections.some((s) => s.companyId === c.id)) companies.splice(i, 1)
  }
}

// ---------- 备忘 ----------

const ymd = (iso) => new Date(iso).toLocaleDateString('sv-SE').replaceAll('-', '/')
// 「2026/10/31 创建 · 11/02 改过」；以前的备忘没记创建时间，只显示改过的时间
export function memoDates(m) {
  const updated = ymd(m.updatedAt)
  if (!m.createdAt) return `${updated} 改过`
  const created = ymd(m.createdAt)
  return created === updated ? `${created} 创建` : `${created} 创建 · ${updated.slice(5)} 改过`
}

// ---------- 选考的进度 ----------

const isEnded = (st) => stageStatuses.find((s) => s.key === st.status)?.ended

// 当前环节：第一个还没完成的；整体状态：进行中 / 已结束（out、辞退）/ 全部完成
export function progress(sel) {
  const stages = sel.stages ?? []
  const ended = stages.find(isEnded)
  if (ended) return { state: 'ended', current: ended, index: stages.indexOf(ended) }
  const index = stages.findIndex((st) => st.status !== 'done')
  if (index < 0) return { state: stages.length ? 'finished' : 'empty', current: null, index: stages.length }
  return { state: 'active', current: stages[index], index }
}

// 下一个要处理的事：未开始 / 已预约 且有日期的环节里最早的那个（过期没更新的也算，更要紧）
export const OFFER = /内々定|内定/
// 一条选考（不算イベント）现在是什么状态：todo 未开始 / active 选考中 / offer 内定 / out / quit 辞退·错过；'' 不算
export function selStatus(s) {
  if (s.kind === 'イベント') return ''
  const p = progress(s)
  if (p.state === 'ended') return p.current.status === 'fail' ? 'out' : 'quit'
  if (s.stages.some((st) => OFFER.test(st.name) && st.status === 'done')) return 'offer'
  if (p.state === 'finished') return ''
  if (p.state === 'empty' || !s.stages.some((st) => st.status !== 'todo')) return 'todo'
  return 'active'
}

export function nextEvent(sel) {
  if (progress(sel).state !== 'active') return null
  return (
    (sel.stages ?? [])
      .filter((st) => st.date && ['todo', 'booked'].includes(st.status))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0] ?? null
  )
}

export const daysUntil = (day) => Math.round((new Date(`${day}T00:00`) - new Date(`${today()}T00:00`)) / 86400000)
export const dueLabel = (n) => (n < 0 ? `过了 ${-n} 天` : n === 0 ? '今天' : n === 1 ? '明天' : `还有 ${n} 天`)
// 紧迫程度：red = 过期 / 今天 / 明天，orange = 3 天内
// 过了日子的（past）一律灰掉，不再标红
export const dueTone = (n) => (n < 0 ? 'past' : n <= 1 ? 'red' : n <= 3 ? 'orange' : '')
export const shortDate = (day, time) => [day.slice(5).replace('-', '/'), time].filter(Boolean).join(' ')

// 改状态时记下哪天改成了完成 / out / 辞退 / 错过（doneAt），环节列表上显示这一天，原来的日期留在详情里
export function setStatus(st, status) {
  if (status === (st.status || 'todo')) return
  st.status = status
  if (status === 'done' || isEnded(st)) st.doneAt = today()
  else delete st.doneAt
}
export const stageDate = (st) => (st.doneAt && (st.status === 'done' || isEnded(st)) ? shortDate(st.doneAt) : st.date ? shortDate(st.date, st.time) : '')

// 在等结果的环节：当前环节还没定日期，它前面紧挨着的、有合否又没收到通过的已完成环节
// （ES 和 SPI 常常一起出结果，所以按选考合在一起看；下一步定了日期就说明过了）
export function waitingStages(sel) {
  const p = progress(sel)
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

// 等了多久：从在等的环节里最晚的那天算（没写日期的用点完成的那天）
export const waitingSince = (stages) => stages.map((st) => st.date || st.doneAt).filter(Boolean).sort().pop() ?? ''

export function progressLabel(sel) {
  const p = progress(sel)
  if (p.state === 'empty') return '还没设流程'
  const waiting = waitingStages(sel)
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
    const done = waitingStages(sel)
    if (done.length) waiting.push({ sel, stages: done, since: waitingSince(done), company, key: sel.id })
    if (p.state !== 'active') continue
    // 当前这一步是没做的事、而且已经过了日子（例：ES 没交就过了截止）：后面的环节先不列，
    // 等点了「改期」或「错过了」再说；已预约的活动过了日子不算（可能只是忘了点「已参加」）
    const stuck = p.current.status === 'todo' && p.current.date && daysUntil(p.current.date) < 0
    sel.stages.forEach((st, i) => {
      if (stuck && i > p.index) return
      if (['todo', 'booked'].includes(st.status) && st.date) dated.push({ sel, st, company, key: `${sel.id}/${st.id}`, days: daysUntil(st.date) })
    })
    // 还在等结果的，下一步要看结果，不算「还没定日期」
    if (!done.length && p.current.status === 'todo' && !p.current.date) undated.push({ sel, st: p.current, company, key: `${sel.id}/${p.current.id}` })
  }
  waiting.sort((a, b) => (a.since || '9').localeCompare(b.since || '9')) // 等得最久的在前
  dated.sort((a, b) => (a.st.date + (a.st.time || '99')).localeCompare(b.st.date + (b.st.time || '99')))
  return { dated, waiting, undated }
})
// ---------- 月历 ----------
// 所有写了日期的环节，按日子放进月历。已经做完 / 结束的也留着（回头看哪天做了什么）
// 不放：选考已结束后面没走到的环节；当前一步过期没做时它后面的环节（和待办一样）
// tone：done 做完了 / off out·辞退·错过 / past 过了日子还没处理 / deadline 截止·要预约 / event 参加 / result 出结果
export const calendarItems = computed(() => {
  const list = []
  for (const sel of selections.value) {
    const p = progress(sel)
    const company = shortName(companyName(sel.companyId))
    const stuck = p.state === 'active' && p.current.status === 'todo' && p.current.date && daysUntil(p.current.date) < 0
    sel.stages.forEach((st, i) => {
      if (!st.date) return
      const open = ['todo', 'booked'].includes(st.status || 'todo')
      if (open && (p.state !== 'active' || (stuck && i > p.index))) return
      const meaning = dateMeaning(st)
      const tone = st.status === 'done' ? 'done' : !open ? 'off' : daysUntil(st.date) < 0 ? 'past' : meaning === 'unbooked' ? 'deadline' : meaning
      list.push({ key: `${sel.id}/${st.id}`, sel, st, company, date: st.date, time: st.time ?? '', meaning, tone })
    })
  }
  return list.sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')))
})

// 要马上处理的：今天、3 天内（已过期的灰掉了，不算）
export const urgentCount = (a) => a.dated.filter((x) => x.days >= 0 && x.days <= 3).length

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
