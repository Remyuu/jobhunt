// 把环节的「要准备的」（prep，一段随手写的文字）拆成参加信息面板里的几块：
//   类型（GD / 面接 / 面談 / 説明会…）、内容、服装、带的东西、链接、其他要点
// 不改数据，只是读的时候认一下：「服装：」「内容：」「持ち物：」「类型：」这样开头的行；
// 一行末尾是网址的（「会社紹介資料：https://…」「[原邮件：…](https://…)」）单独列成链接

import { webLink } from './links.js'

const URL_RE = /https?:\/\/[^\s<)）]+/
const MD_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g

// 行首标签 → 归到哪一块；topic 里这些标签本身没信息量，显示时去掉
const LABELS = [
  ['type', /^(类型|種類|選考形式|选考形式)$/],
  ['dress', /^(服装|服装規定|ドレスコード|着装|穿着)$/],
  ['bring', /^(準備物|持ち物|持参物|持参|带的东西|要带)$/],
  ['topic', /^(内容|テーマ|主题|主題|議題|お題|题目|課題|聞きたいこと|話したいこと|話したい内容|逆質問|想问的)$/],
]
const PLAIN_TOPIC = /^(内容|テーマ|主题|主題|議題|お題|题目)$/

// 没写标签、但一看就是服装 / 带的东西的片段（「服装自由」「持ち物なし」「私服」）
const DRESS_WORD = /服装|私服|普段着|スーツ|オフィスカジュアル/
const BRING_WORD = /持ち物|準備物|持参|筆記用具/
const stripLabel = (s) => s.replace(/^(服装|準備物|持ち物|持参物|持参)\s*[：:\s]\s*/, '').trim() || s.trim()

// 认类型：只看环节名（准备里随口提到的「面談前に…」不算）；名字看不出来的，在准备里写「类型：GD」
const TYPES = [
  ['グループディスカッション', /グループディスカッション|グルディス|\bGD\b/i],
  ['集団面接', /集団面接|面接（集団|面接\(集団|集団・/],
  ['AI 面接', /AI\s*面接/i],
  ['面接', /面接/],
  ['面談', /面談/],
  ['座談会', /座談会/],
  ['説明会', /説明会|セミナー/],
  ['適性検査', /適性検査|適性|SPI|Webテスト|WEBテスト|CAB|玉手箱|TG-WEB|Tech-AT/i],
  ['仕事体験', /仕事体験|ワークショップ|インターン参加/],
  ['選考会', /選考会/],
]
const IMPLIED = { 集団面接: '面接', 'AI 面接': '面接' }

export function detectTypes(name = '') {
  const found = TYPES.filter(([, re]) => re.test(name)).map(([t]) => t)
  // 「集団面接」已经说了是面接，不再另列「面接」
  return found.filter((t) => !found.some((o) => IMPLIED[o] === t))
}

// 一行末尾是网址：拆成 { label, url }；网址在句子中间的（「在 https://… 回答日程」）保持原样
function lineLink(text) {
  const md = [...text.matchAll(MD_LINK)]
  if (md.length === 1 && md[0].index === 0 && md[0][0].length === text.length) return { label: md[0][1], url: md[0][2] }
  const m = text.match(URL_RE)
  if (m && m.index + m[0].length === text.length && !/\[[^\]]+\]\(/.test(text)) {
    const label = text
      .slice(0, m.index)
      .replace(/[：:\s]+$/, '')
      .trim()
    return { label, url: m[0] }
  }
  return null
}

export function parsePrep(prep = '', { name = '', place = '' } = {}) {
  const out = { types: [], topic: [], dress: [], bring: [], links: [], other: [] }
  // 一条 = 一个「- 」开头的行 + 跟在后面的缩进 / 编号行
  const items = []
  for (const raw of String(prep).split(/\r?\n/)) {
    if (!raw.trim()) continue
    const sub = /^\s+\S/.test(raw) || /^\d+\.\s/.test(raw)
    if (sub && items.length) items[items.length - 1].rest.push(raw)
    else items.push({ head: raw.replace(/^\s*[-*]\s+/, '').trim(), rest: [] })
  }

  const seen = new Set([place.trim()])
  const addLink = (l) => {
    if (seen.has(l.url)) return
    seen.add(l.url)
    out.links.push({ label: l.label || new URL(l.url).hostname.replace(/^www\./, ''), url: l.url })
  }

  for (const { head, rest } of items) {
    const tail = rest.length ? `\n${rest.join('\n')}` : ''
    const link = !rest.length && lineLink(head)
    if (link && webLink(link.url)) {
      addLink(link)
      continue
    }
    const m = head.match(/^([^：:]{1,12})[：:]\s*(.+)$/s)
    const key = m && LABELS.find(([, re]) => re.test(m[1].trim()))?.[0]
    if (key === 'type') {
      out.types.push(...m[2].split(/[、,，／/]/).map((s) => s.trim()).filter(Boolean))
      continue
    }
    if (key) {
      // 「準備物：筆記用具／服装：普段着」这种一行写两样的，按「／」拆开再认
      const parts = head.split('／')
      if (parts.length > 1 && parts.every((p) => /^[^：:]{1,12}[：:]/.test(p))) {
        items.push(...parts.map((p) => ({ head: p, rest: [] })))
        continue
      }
      const value = key === 'topic' && !PLAIN_TOPIC.test(m[1].trim()) ? head : m[2]
      out[key].push(value + tail)
      continue
    }
    // 没标签：把「服装自由」「持ち物なし」这种片段摘出来，剩下的留在其他要点
    const bits = head.split(/[，,、；;／]/)
    const dress = bits.filter((b) => DRESS_WORD.test(b))
    const bring = bits.filter((b) => !DRESS_WORD.test(b) && BRING_WORD.test(b))
    if (dress.length || bring.length) {
      out.dress.push(...dress.map(stripLabel))
      out.bring.push(...bring.map(stripLabel))
      const left = bits.filter((b) => !dress.includes(b) && !bring.includes(b)).join('、').trim()
      if (left || tail) out.other.push(`- ${left}${tail}`)
      continue
    }
    out.other.push(`- ${head}${tail}`)
  }

  const types = detectTypes(name)
  out.types = [...new Set([...out.types, ...types])]
  out.other = out.other.join('\n')
  return out
}
