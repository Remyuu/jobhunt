import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dateMeaning } from '../src/admin/config.js'
import { clearSchedule, jstDay, pendingStages, setStatus, startTime, validDay, validTime } from '../src/admin/schedule.js'
import { agenda, calendarItems, daysUntil, isPast, nextEvent, selStatus, state, today, urgentCount, waitingSince } from '../src/admin/store.js'
import { dismiss, now, phaseOf, reminder, todayPlan } from '../src/admin/today.js'
import { meetingOf, webLink } from '../src/admin/links.js'
import { parsePrep } from '../src/admin/prep.js'
import { calendar } from '../worker/calendar.js'
import { space } from '../worker/adminData.js'
import { mcp } from '../worker/mcp.js'
import { localEnv } from './helpers.js'

const stage = (id, name, date, time, status = 'todo') => ({ id, name, date, time, status })
const selection = (stages) => ({ id: 'a', companyId: 'c', kind: '本選考', stages })
function show(stages) {
  state.snap = {
    version: 1, memoVersion: 0, memos: [],
    companies: [{ id: 'c', name: '株式会社青空' }],
    selections: [selection(stages)],
  }
}

test('日本时间跨年后，待办、今天、月历和角标无需重新取数据就会更新', () => {
  now.value = Date.parse('2026-12-31T14:59:00Z')
  show([stage('a', 'ES', '2026-12-31'), stage('b', '一次面接', '2027-01-01', '09:00', 'booked')])
  assert.equal(today(), '2026-12-31')
  assert.equal(daysUntil('2027-01-01'), 1)
  assert.equal(urgentCount(agenda.value), 2)
  assert.equal(todayPlan.value.deadlines.length, 1)
  assert.equal(calendarItems.value[0].tone, 'deadline')
  now.value += 60000
  assert.equal(today(), '2027-01-01')
  assert.equal(urgentCount(agenda.value), 1)
  assert.equal(todayPlan.value.events.length, 1)
  assert.equal(calendarItems.value[0].tone, 'past')
  assert.equal(startTime(agenda.value.dated[1].st), Date.parse('2027-01-01T00:00:00Z'))
})

test('逾期的提交不会隐藏已确认活动；结束的选考不再发待办', () => {
  const stages = [
    stage('a', 'ES', '2026-01-01'),
    stage('b', 'SPI', '2026-01-03'),
    stage('c', '面接', '2026-01-04', '10:00', 'booked'),
    { ...stage('d', '说明会', '2026-01-05'), dateKind: 'event' },
  ]
  const day = '2026-01-02'
  assert.deepEqual(pendingStages(selection(stages), day).map((s) => s.id), ['a', 'c', 'd'])
  setStatus(stages[0], 'missed')
  assert.deepEqual(pendingStages(selection(stages), day), [])
})

test('已开始的面试保留入口一小时，过点的截止日从角标扣除，改期后可重新提醒', () => {
  const clock = Date.parse('2026-03-01T01:00:00Z')
  const event = stage('m', '面谈', '2026-03-01', '10:00', 'booked')
  now.value = clock - 15 * 60000
  show([event, stage('b', 'ES', '2026-03-01', '10:00')])
  assert.equal(phaseOf({ st: event }), 'soon15')
  dismiss(reminder.value.key)
  assert.equal(reminder.value, null)
  show([{ ...event, time: '09:59' }])
  assert.equal(reminder.value.phase, 'soon15')
  show([event, stage('b', 'ES', '2026-03-01', '10:00')])
  now.value = clock - 5 * 60000
  assert.equal(reminder.value.phase, 'soon5')
  now.value = clock + 30 * 60000
  assert.equal(isPast({ days: 0, st: event }), false)
  assert.equal(urgentCount(agenda.value), 1)
  now.value = clock + 60 * 60000
  assert.equal(reminder.value.phase, 'after')
  assert.equal(urgentCount(agenda.value), 0)
})

test('同一天先展示有钟点的，提前提交按完成日计算等待天数，重开清除通过标记', () => {
  now.value = Date.parse('2027-03-10T00:00:00Z')
  const dated = stage('spi', 'SPI', '2027-03-11', '19:00')
  assert.equal(nextEvent(selection([stage('a', 'ES', '2027-03-11'), dated])).id, 'spi')
  const early = { ...stage('es', 'ES', '2027-03-11', '', 'done'), doneAt: '2027-03-08' }
  assert.equal(waitingSince([early]), '2027-03-08')
  assert.equal(selStatus(selection([early])), 'active')
  early.passed = true
  setStatus(early, 'todo')
  assert.equal(early.doneAt, undefined)
  assert.equal(early.passed, undefined)
  setStatus(early, 'done')
  assert.equal(early.doneAt, jstDay())
})

test('手动切换截止和举办，预约优先于名称推测', () => {
  assert.equal(dateMeaning({ name: '提出', dateKind: 'event' }), 'event')
  assert.equal(dateMeaning({ name: '説明会', dateKind: 'deadline' }), 'unbooked')
  assert.equal(dateMeaning({ name: '自由記入', dateKind: 'deadline' }), 'deadline')
  assert.equal(dateMeaning({ name: '結果通知', status: 'booked' }), 'event')
  assert.equal(dateMeaning({ name: '结果通知' }), 'result')
  assert.equal(dateMeaning({ name: '笔试' }), 'deadline')
  assert.equal(validDay('2028-02-29'), true)
  assert.equal(validDay('2027-02-29'), false)
  assert.equal(validTime('23:59'), true)
  assert.equal(validTime('24:00'), false)
})

test('会议地址按域名匹配，准备文字中的无效地址不影响打开面板', () => {
  assert.equal(webLink('文本而非链接'), '')
  assert.equal(meetingOf({ st: { place: 'https://example.org/zoom.us/test' } }), null)
  assert.equal(meetingOf({ st: { prep: '[参加](https://us02web.zoom.us/j/example)' } }).app, 'Zoom')
  assert.doesNotThrow(() => parsePrep('https://[\n服装：自由'))
})

test('订阅使用相同的可见环节，长中日文和 emoji 折行不损坏，异常日期不影响其余事件', async () => {
  const { env, data } = localEnv()
  const label = '青空・説明会🌸'.repeat(22)
  const date = jstDay()
  const stages = [
    { ...stage('a', label, date, '10:30'), dateKind: 'event', place: '本社', prep: '参加：https://whereby.com/sample' },
    stage('b', 'ES', date, '21:00'),
    stage('c', '过往活动', date, '', 'done'),
    stage('d', 'invalid', '2025-02-30'),
  ]
  show(stages)
  data.set('jobhunt', JSON.stringify(state.snap))
  const result = await calendar(env, space('owner'), 'https://example.org')
  const raw = await result.text()
  for (const line of raw.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75)
  const text = raw.replaceAll('\r\n ', '')
  assert.ok(text.includes(label))
  assert.ok(!text.includes('invalid'))
  assert.equal((text.match(/BEGIN:VEVENT/g) ?? []).length, 3)
  assert.equal((text.match(/BEGIN:VALARM/g) ?? []).length, 6)
  assert.match(text, /SUMMARY:✅ 完成1件/)
  assert.ok(text.includes('URL:https://whereby.com/sample'))
  assert.ok(text.includes('LOCATION:本社'))
  assert.ok(text.includes('https://example.org/#/s/a'))
  assert.ok(text.includes(`DTSTART;TZID=Asia/Tokyo:${date.replaceAll('-', '')}T103000`))
})

test('AI 录入保存和回读日期用途，拒绝不存在的日期或钟点，清除日期时也清除时间', async () => {
  const { env, writes } = localEnv()
  async function call(name, args) {
    const req = new Request('http://localhost/', {
      method: 'POST',
      body: JSON.stringify({ id: 1, method: 'tools/call', params: { name, arguments: args } }),
    })
    const { result } = await (await mcp(req, env, space('owner'))).json()
    return result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text)
  }
  const created = await call('add_company', { name: '青空', stages: [{ name: '説明会', dateKind: 'event', date: '2028-02-29', time: '10:00' }] })
  const args = { selection_id: created.selection.id, stage_id: created.selection.stages[0].id }
  const all = await call('overview', {})
  assert.equal(all.companies[0].selections[0].stages[0].dateKind, 'event')
  for (const invalid of [{ date: '2027-02-29' }, { time: '13:60' }, { dateKind: 'other' }, { passed: 'false' }]) {
    assert.ok((await call('save_stage', { ...args, ...invalid })).error)
  }
  assert.equal(writes.length, 1)
  const cleared = await call('save_stage', { ...args, date: '', dateKind: '' })
  assert.equal(cleared.stage.time, undefined)
  assert.equal(cleared.stage.dateKind, undefined)
})

test('已预约的活动完成后保留举办日含义，改期后清掉旧钟点和状态', () => {
  const st = { ...stage('a', '説明会', '2027-07-18', '15:00'), dateKind: 'deadline' }
  setStatus(st, 'booked')
  setStatus(st, 'done')
  assert.equal(dateMeaning(st), 'event')
  clearSchedule(st)
  assert.equal(st.status, 'todo')
  assert.equal(st.date, '')
  assert.equal(st.time, '')
  assert.equal(st.doneAt, undefined)
  assert.equal(dateMeaning(st), 'unbooked')
})
