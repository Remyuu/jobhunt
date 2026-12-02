// 日历订阅：把进行中的选考里有日期的环节输出成 .ics，手机日历订阅后自动出现、自动提醒
// 订阅地址 /api/cal/<token>.ics 不用登录（日历 App 没法登录），靠随机 token 防止别人看到
// token 每个账户一个（见 adminData.js 的 getToken），后台可以重新生成（旧链接立即失效）
import { dateMeaning } from '../src/admin/config.js'
import { readJobs } from './adminData.js'

const ENDED = ['fail', 'decline', 'missed']

// RFC 5545：文本里的 \ ; , 换行要转义；每行不超过 75 字节，超出折行
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const enc = new TextEncoder()
function fold(line) {
  const out = []
  let cur = ''
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur)
      cur = ''
    }
    cur += ch
  }
  out.push(cur)
  return out.join('\r\n ')
}

const ymd = (date) => date.replace(/-/g, '')
const hm = (time) => time.replace(':', '') + '00'
const nextDay = (date) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')

const alarm = (trigger, text) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, `TRIGGER:${trigger}`, 'END:VALARM']

function event(sel, st, company, origin) {
  const meaning = dateMeaning(st)
  const booked = meaning === 'event'
  const title = `${{ event: '', deadline: '【截止】', unbooked: '【未预约】', result: '【出结果】' }[meaning]}${company} ${st.name}`
  const lines = ['BEGIN:VEVENT', `UID:${sel.id}-${st.id}@kittywu.fyi`, `DTSTAMP:${stamp()}`, `SUMMARY:${esc(title)}`]
  if (st.time) {
    lines.push(`DTSTART;TZID=Asia/Tokyo:${ymd(st.date)}T${hm(st.time)}`)
    lines.push(meaning === 'deadline' ? 'DURATION:PT0M' : 'DURATION:PT1H')
  } else {
    lines.push(`DTSTART;VALUE=DATE:${ymd(st.date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(st.date))}`)
  }
  const desc = [`${sel.kind}${sel.course ? ` · ${sel.course}` : ''}`, st.prep && `准备：\n${st.prep}`, st.memo, `${origin}/admin#/s/${sel.id}`]
  lines.push(`DESCRIPTION:${esc(desc.filter(Boolean).join('\n\n'))}`)
  const meet = `${st.place || ''}\n${st.prep || ''}`.match(/https?:\/\/[^\s<>)）]*(zoom\.us|teams\.(microsoft|live)\.com|meet\.google\.com|webex\.com)\/[^\s<>)）]*/)?.[0]
  if (meet) lines.push(`URL:${meet}`)
  else if (/^https?:\/\//.test(st.place || '')) lines.push(`URL:${st.place}`)
  else if (st.place) lines.push(`LOCATION:${esc(st.place)}`)
  // 截止：前一天 + 当天提前 3 小时；活动：前一天 + 提前 1 小时 + 15 分钟 + 5 分钟（全天的就当天早上 9 点）
  if (st.time) {
    lines.push(...alarm('-P1D', title), ...alarm(booked ? '-PT1H' : '-PT3H', title))
    // 约好要去的：开始前 15 分钟、5 分钟再各提醒一次
    if (booked) lines.push(...alarm('-PT15M', title), ...alarm('-PT5M', title))
  } else {
    lines.push(...alarm('-PT15H', title), ...alarm('PT9H', title))
  }
  lines.push('END:VEVENT')
  return lines
}

// 每天完成了什么：把标成 done 的环节按完成日（doneAt，没有就用环节日期）归到一天，
// 每天一个全天事件「✅ 完成 N 件」，不带提醒。选考后来挂了也照样算——做过的事就是做过了
const DONE_DAYS = 120
function doneEvents(selections, name, origin) {
  const jst = (ms) => new Date(ms + 9 * 36e5).toISOString().slice(0, 10)
  const since = jst(Date.now() - DONE_DAYS * 864e5)
  const today = jst(Date.now())
  const days = new Map()
  for (const sel of selections) {
    for (const st of sel.stages ?? []) {
      if (st.status !== 'done') continue
      const day = (st.doneAt || st.date || '').slice(0, 10)
      // 提前做完、又没记 doneAt 的（日期还在将来）不知道哪天做的，不放
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < since || day > today) continue
      if (!days.has(day)) days.set(day, [])
      days.get(day).push({ time: st.doneAt ? '' : st.time || '', text: `${name(sel.companyId)} ${st.name}` })
    }
  }
  const out = []
  for (const [day, items] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    items.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
    const head = items.slice(0, 2).map((i) => i.text).join('・')
    const title = `✅ 完成${items.length}件：${head}${items.length > 2 ? ' 等' : ''}`
    const desc = items.map((i) => `✓ ${i.time ? `${i.time} ` : ''}${i.text}`).join('\n')
    out.push(
      'BEGIN:VEVENT',
      `UID:done-${ymd(day)}@kittywu.fyi`,
      `DTSTAMP:${stamp()}`,
      `SUMMARY:${esc(title)}`,
      `DTSTART;VALUE=DATE:${ymd(day)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(day))}`,
      'TRANSP:TRANSPARENT',
      `DESCRIPTION:${esc(`${desc}\n\n${origin}/admin`)}`,
      'END:VEVENT',
    )
  }
  return out
}

export async function calendar(env, ns, origin) {
  const { selections, companies } = await readJobs(env, ns)
  const name = (id) => (companies.find((c) => c.id === id)?.name ?? '').replace(/株式会社|（株）|\(株\)/g, '').trim()
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//kittywu.fyi//jobhunt//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:就活',
    'X-WR-TIMEZONE:Asia/Tokyo',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Tokyo',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0900',
    'TZOFFSETTO:+0900',
    'TZNAME:JST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ]
  for (const sel of selections) {
    const stages = sel.stages ?? []
    if (stages.some((st) => ENDED.includes(st.status))) continue
    for (const st of stages) {
      if (st.date && ['todo', 'booked'].includes(st.status)) lines.push(...event(sel, st, name(sel.companyId), origin))
    }
  }
  lines.push(...doneEvents(selections, name, origin))
  lines.push('END:VCALENDAR')
  return new Response(lines.map(fold).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
