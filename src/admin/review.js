// 面试复盘：在「记录」里插小标题、把各场面试的记录按小标题汇总
import { computed } from 'vue'
import { reviewSections } from './config'
import { companyName, selections, shortName } from './store'

const HEADING = /^\s*#{1,6}\s*(.+?)\s*[:：]?\s*$/
const titleOf = (line) => line.match(HEADING)?.[1] ?? null
const BULLET = /^\s*(?:[-*・•]|\d+[.)、．])\s*/

// 点「＋ 被问了什么」：没有这个标题就加在最后；有了就在这段最后加一行「- 」。返回新文字和光标位置
export function insertSection(text, title) {
  // 最后留着一行空的「- 」（写了标题没填）先去掉，免得留下孤零零的「-」
  const src = (text ?? '').replace(/\s+$/, '').replace(/(^|\n)[ \t]*[-*・•][ \t]*$/, '').replace(/\s+$/, '')
  const lines = src ? src.split('\n') : []
  const i = lines.findIndex((l) => titleOf(l) === title)
  if (i < 0) {
    const out = `${src ? `${src}\n\n` : ''}## ${title}\n- `
    return { text: out, caret: out.length }
  }
  let end = i + 1
  while (end < lines.length && titleOf(lines[end]) === null) end++
  while (end > i + 1 && !lines[end - 1].trim()) end--
  // 这段最后已经是一行空的「- 」，光标放过去就好
  if (end > i + 1 && /^\s*[-*・•]\s*$/.test(lines[end - 1])) {
    const caret = lines.slice(0, end).join('\n').length
    return { text: lines.join('\n'), caret }
  }
  lines.splice(end, 0, '- ')
  return { text: lines.join('\n'), caret: lines.slice(0, end + 1).join('\n').length }
}

// 一段记录 → { asked: [...], good: [...], improve: [...] }，每项是一行（去掉「- 」「1.」）
export function parseReview(memo) {
  const out = Object.fromEntries(reviewSections.map((s) => [s.key, []]))
  let cur = null
  for (const line of (memo ?? '').split('\n')) {
    const t = titleOf(line)
    if (t !== null) {
      cur = reviewSections.find((s) => s.title === t)?.key ?? null
      continue
    }
    const item = line.replace(BULLET, '').trim()
    if (cur && item) out[cur].push(item)
  }
  return out
}

// 所有写了复盘的环节，新的在前
export const reviewEntries = computed(() => {
  const list = []
  for (const sel of selections.value) {
    for (const st of sel.stages ?? []) {
      const r = parseReview(st.memo)
      if (!reviewSections.some((s) => r[s.key].length)) continue
      list.push({ key: `${sel.id}/${st.id}`, sel, st, company: shortName(companyName(sel.companyId)), date: st.date || st.doneAt || '', ...r })
    }
  }
  return list.sort((a, b) => b.date.localeCompare(a.date))
})

// 问题去掉空格和标点后一样，就算同一个问题
const norm = (q) => q.toLowerCase().replace(/[\s、。，,.？?！!「」『』（）()・:："'”“]/g, '')

// 被问过的问题合并：同一个问题被几家问过（多的在前）
export const askedQuestions = computed(() => {
  const map = new Map()
  for (const e of reviewEntries.value) {
    for (const q of e.asked) {
      const k = norm(q)
      if (!k) continue
      if (!map.has(k)) map.set(k, { text: q, hits: [] })
      map.get(k).hits.push(e)
    }
  }
  return [...map.values()]
    .map((x) => ({ ...x, companies: [...new Set(x.hits.map((h) => h.company))] }))
    .sort((a, b) => b.companies.length - a.companies.length || b.hits[0].date.localeCompare(a.hits[0].date))
})
