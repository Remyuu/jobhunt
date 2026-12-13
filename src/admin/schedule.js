// 网页、订阅和 AI 录入共用的日程规则。记录里的日期和钟点都是日本时间。
import { dateMeaning, stageStatuses } from './config.js'

export const DAY = 86400000
export const EVENT_MINUTES = 60
export const jstDay = (ms = Date.now()) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
export const validDay = (day) =>
  typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day)
export const validTime = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
export const startTime = (st) => Date.parse(`${st.date}T${st.time}:00+09:00`)
export const dateText = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}（${'日一二三四五六'[new Date(day).getUTCDay()]}）`
export const compareStages = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'))

const ended = new Set(stageStatuses.filter((s) => s.ended).map((s) => s.key))
export const isEnded = (st) => ended.has(st.status)
export const isOpen = (st) => !st.status || st.status === 'todo' || st.status === 'booked'

export function setStatus(st, status) {
  if (status === (st.status || 'todo')) return
  if (status === 'booked' || (st.status === 'booked' && status === 'done')) st.dateKind = 'event'
  st.status = status
  delete st.passed
  if (status === 'done' || isEnded(st)) st.doneAt = jstDay()
  else delete st.doneAt
}

export function clearSchedule(st) {
  setStatus(st, 'todo')
  st.date = ''
  st.time = ''
  delete st.dateKind
}

export function progress(sel) {
  const stages = sel.stages ?? []
  const end = stages.findIndex(isEnded)
  if (end >= 0) return { state: 'ended', current: stages[end], index: end }
  const index = stages.findIndex((st) => st.status !== 'done')
  if (index < 0) return { state: stages.length ? 'finished' : 'empty', current: null, index: stages.length }
  return { state: 'active', current: stages[index], index }
}

// 当前的提交 / 预约已逾期时，暂不列后续未确定的步骤。已经约好的面试和确定的活动仍需提醒。
export function pendingStages(sel, day, p = progress(sel)) {
  if (p.state !== 'active') return []
  const first = p.current
  const stuck = first.date < day && validDay(first.date) && ['deadline', 'unbooked'].includes(dateMeaning(first))
  return sel.stages.filter((st, i) =>
    isOpen(st) && validDay(st.date) && (!stuck || i <= p.index || dateMeaning(st) === 'event'),
  )
}

// 活动开始后的一小时内仍可以进入会议。全天事项到次日才算过期。
export function hasElapsed(st, now) {
  if (!validTime(st.time)) return false
  const end = startTime(st) + (dateMeaning(st) === 'event' ? EVENT_MINUTES * 60000 : 0)
  return now >= end
}
