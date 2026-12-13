// 日历订阅：把进行中的选考里有日期的环节输出成 .ics，手机日历订阅后自动出现、自动提醒
// 订阅地址 /api/cal/<token>.ics 不用登录（日历 App 没法登录），靠随机 token 防止别人看到
// token 每个账户一个（见 adminData.js 的 getToken），后台可以重新生成（旧链接立即失效）
import { dateMeaning } from '../src/admin/config.js'
import { meetingOf, webLink } from '../src/admin/links.js'
import { DAY, jstDay, pendingStages, validDay, validTime } from '../src/admin/schedule.js'
import { readJobs } from './adminData.js'

// RFC 5545：文本里的 \ ; , 换行要转义；每行不超过 75 字节，超出折行
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n')
const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { ignoreBOM: true })
function fold(line) {
  // 整行只编码一次。续行要给开头的空格留 1 字节，不能从一个汉字或 emoji 中间截断。
  const bytes = enc.encode(line)
  if (bytes.length <= 75) return line
  const out = []
  let start = 0
  while (start < bytes.length) {
    let end = Math.min(start + (start ? 74 : 75), bytes.length)
    while ((bytes[end] & 0xc0) === 0x80) end--
    out.push(dec.decode(bytes.subarray(start, end)))
    start = end
  }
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
  const lines = ['BEGIN:VEVENT', `UID:${esc(sel.id)}-${esc(st.id)}@kittywu.fyi`, `DTSTAMP:${stamp()}`, `SUMMARY:${esc(title)}`]
  if (validTime(st.time)) {
    lines.push(`DTSTART;TZID=Asia/Tokyo:${ymd(st.date)}T${hm(st.time)}`)
    lines.push(booked ? 'DURATION:PT1H' : 'DURATION:PT0M')
  } else {
    lines.push(`DTSTART;VALUE=DATE:${ymd(st.date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(st.date))}`)
  }
  const desc = [`${sel.kind}${sel.course ? ` · ${sel.course}` : ''}`, st.prep && `准备：\n${st.prep}`, st.memo, `${origin}/#/s/${encodeURIComponent(sel.id)}`]
  lines.push(`DESCRIPTION:${esc(desc.filter(Boolean).join('\n\n'))}`)
  const link = meetingOf({ st })?.url || webLink(st.place)
  if (link) lines.push(`URL:${link}`)
  if (st.place && !webLink(st.place)) lines.push(`LOCATION:${esc(st.place)}`)
  // 截止：前一天 + 当天提前 3 小时；活动：前一天 + 提前 1 小时 + 15 分钟 + 5 分钟（全天的就当天早上 9 点）
  if (validTime(st.time)) {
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
function doneEvents(selections, name, origin, today) {
  const since = jstDay(Date.parse(today) - DONE_DAYS * DAY)
  const days = new Map()
  for (const sel of selections) {
    for (const st of sel.stages ?? []) {
      if (st.status !== 'done') continue
      const day = String(st.doneAt || st.date || '').slice(0, 10)
      // 提前做完、又没记 doneAt 的（日期还在将来）不知道哪天做的，不放
      if (!validDay(day) || day < since || day > today) continue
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
      `DESCRIPTION:${esc(`${desc}\n\n${origin}/#/`)}`,
      'END:VEVENT',
    )
  }
  return out
}

export async function calendar(env, ns, origin) {
  const { selections, companies } = await readJobs(env, ns)
  const today = jstDay()
  const names = new Map(companies.map((c) => [c.id, c.name.replace(/株式会社|（株）|\(株\)/g, '').trim() || c.name]))
  const name = (id) => names.get(id) ?? ''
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
    for (const st of pendingStages(sel, today)) lines.push(...event(sel, st, name(sel.companyId), origin))
  }
  lines.push(...doneEvents(selections, name, origin, today))
  lines.push('END:VCALENDAR')
  return new Response(lines.map(fold).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
