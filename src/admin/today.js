// 今天的日程 + 到点提醒（会前 15 分钟、5 分钟，结束后问一句「参加了吗」）
// 只读数据，不加字段：会议链接从「地点」和「要准备的」里认；找不到就给出去哪里找的线索
import { computed, ref } from 'vue'
import { dateMeaning } from './config'
import { parsePrep } from './prep'
import { agenda, companyName, today } from './store'

// 跟着系统时间走：每 15 秒看一次表
export const now = ref(Date.now())
setInterval(() => (now.value = Date.now()), 15000)
document.addEventListener('visibilitychange', () => (now.value = Date.now()))

const isUrl = (v) => /^https?:\/\//.test(v ?? '')
const URLS = /https?:\/\/[^\s<>)）\]】」]+/g
const APPS = [
  ['Zoom', /zoom\.us\//],
  ['Teams', /teams\.(microsoft|live)\.com\//],
  ['Google Meet', /meet\.google\.com\//],
  ['Webex', /webex\.com\//],
  ['Whereby', /whereby\.com\//],
]
export const meetingApp = (url) => APPS.find(([, re]) => re.test(url))?.[0] ?? ''

// 能直接进会议的链接：先看「地点」，再看「要准备的」里写的网址
export function meetingOf({ st }) {
  const urls = [isUrl(st.place) ? st.place.trim() : '', ...(st.prep?.match(URLS) ?? [])].filter(Boolean)
  const url = urls.find(meetingApp)
  return url ? { url, app: meetingApp(url) } : null
}

// 线下的（写了地址，或形式是线下）不需要会议链接
export const isOffline = ({ st }) => st.format === '线下' || (!!st.place?.trim() && !isUrl(st.place) && st.format !== '线上')
export const needsLink = (x) => !isOffline(x) && !meetingOf(x)

// 没有会议链接时：去哪里找
//   lines：准备里提到链接 / 参加方法的那几行
//   links：入口页、MyPage、原邮件
//   mail：在 Gmail 里搜这家公司
const HINT_LINE = /URL|リンク|链接|Zoom|Teams|Meet|Webex|入室|参加方法|参加 URL|メッセージ|消息|MyPage|マイページ|案内|届く|送付/i
export function linkHints(x) {
  const { st, sel } = x
  const plain = (s) => s.replace(/^\s*[-*]\s*/, '').replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g, '$1').replace(/\*\*/g, '').trim()
  const lines = (st.prep ?? '')
    .split(/\r?\n/)
    .filter((l) => HINT_LINE.test(l) && !/^\s*[-*]?\s*\[[^\]]+\]\(https?:\/\/[^\s)]+\)\s*$/.test(l))
    .map(plain)
    .filter(Boolean)
    .slice(0, 3)
  const links = []
  if (isUrl(st.place)) links.push({ label: '入口页（不是会议直链）', url: st.place.trim() })
  links.push(...parsePrep(st.prep ?? '', { name: st.name, place: st.place ?? '' }).links.filter((l) => !meetingApp(l.url)))
  if (isUrl(sel.mypage)) links.push({ label: 'MyPage', url: sel.mypage })
  const name = companyName(sel.companyId).replace(/株式会社|（株）|\(株\)/g, '').trim()
  return { lines, links, mail: `https://mail.google.com/mail/#search/${encodeURIComponent(name)}`, name }
}

export const startOf = ({ st }) => new Date(`${st.date}T${st.time}`).getTime()
export const minsTo = (x) => (startOf(x) - now.value) / 60000

// 今天的事，分三类：要去的（日程）、今天截止的、今天出结果的
export const todayPlan = computed(() => {
  now.value // 过了零点也会重新算
  const list = agenda.value.dated.filter((x) => x.st.date === today())
  const of = (...kinds) => list.filter((x) => kinds.includes(dateMeaning(x.st)))
  return { events: of('event'), deadlines: of('deadline', 'unbooked'), results: of('result') }
})

// 明天要去的线上日程里，还没有会议链接的（提前一天去确认）
export const tomorrowNoLink = computed(() => {
  now.value
  const d = new Date(`${today()}T00:00`)
  d.setDate(d.getDate() + 1)
  const day = d.toLocaleDateString('sv-SE')
  return agenda.value.dated.filter((x) => x.st.date === day && dateMeaning(x.st) === 'event' && needsLink(x))
})

// 提醒：一件日程在一天里最多弹三次
//   soon15：开始前 15〜5 分钟
//   soon5 ：开始前 5 分钟 〜 开始后 10 分钟（晚打开页面也还来得及进）
//   after ：开始 1 小时后（没有结束时间，按 1 小时算），问参加了没有
const LENGTH = 60
export function phaseOf(x) {
  if (!x.st.time) return ''
  const m = minsTo(x)
  if (m <= 15 && m > 5) return 'soon15'
  if (m <= 5 && m >= -10) return 'soon5'
  if (m <= -LENGTH) return 'after'
  return ''
}

// 点过「知道了」的不再弹；只记今天的
const KEY = 'admin.reminded'
function readSeen() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v.day === today() ? v.keys : []
  } catch {
    return []
  }
}
const seen = ref(readSeen())
export function dismiss(key) {
  seen.value = [...readSeen(), key]
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: today(), keys: seen.value }))
  } catch {
    // 存不了就只在这次有效
  }
}

// 现在该弹哪一个：马上开始的优先，其次 15 分钟内的，最后才是「参加了吗」
const ORDER = ['soon5', 'soon15', 'after']
export const reminder = computed(() => {
  const due = todayPlan.value.events
    .map((x) => ({ x, phase: phaseOf(x) }))
    .filter((r) => r.phase)
    .map((r) => ({ ...r, key: `${r.x.key}/${r.phase}` }))
    .filter((r) => !seen.value.includes(r.key))
  due.sort((a, b) => ORDER.indexOf(a.phase) - ORDER.indexOf(b.phase) || startOf(a.x) - startOf(b.x))
  return due[0] ?? null
})

export const startText = (x) => {
  const m = minsTo(x)
  if (m > 0) return m < 60 ? `${Math.ceil(m)} 分钟后开始` : `${Math.floor(m / 60)} 小时 ${Math.ceil(m % 60)} 分钟后开始`
  return -m < 1 ? '现在开始' : `已经开始 ${Math.floor(-m)} 分钟`
}
