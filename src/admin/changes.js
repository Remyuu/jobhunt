// 「上次看过以后的变化」：每天早上 Claude 同步完邮件，一打开就知道改了什么
// 这台设备上记一份「看过的样子」（localStorage，不动线上数据），打开时和现在的数据比
// 自己在这台设备上改的，保存成功后顺手记成「看过」，不会算进变化里
import { computed, shallowRef } from 'vue'
import { dateLabel, dateMeaning, statusLabel } from './config.js'
import { companyName, selections, shortName, state } from './store.js'

const KEY = 'admin.seen'
const read = () => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return value && Object.values(value).every((entry) => entry?.s && typeof entry.s === 'object') ? value : null
  } catch {
    return null
  }
}
const seen = shallowRef(null)
const save = (v) => {
  seen.value = v
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // 存不了就每次都当第一次
  }
}

const stageSig = (st) => ({
  s: st.status || 'todo', d: st.date ?? '', t: st.time ?? '', p: st.passed ? 1 : 0, n: st.name,
  meaning: st.date ? dateMeaning(st) : '',
})
const sigOf = (list) => Object.fromEntries(list.map((sel) => [sel.id, { k: sel.kind, s: Object.fromEntries((sel.stages ?? []).map((st) => [st.id, stageSig(st)])) }]))

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
const when = (x) => [md(x.d), x.t].filter(Boolean).join(' ')

// 一个环节变了什么，一句话；没变化返回 ''
function describe(before, now) {
  if (!before) return `新加了「${now.n}」${now.d ? `（${when(now)}）` : ''}`
  if (before.s !== now.s) {
    if (now.s === 'booked') return `${now.n} 约好了${now.d ? ` ${when(now)}` : ''}`
    if (now.s === 'done') return now.p ? `${now.n} 通过了` : `${now.n} 做完了`
    if (now.s === 'todo') return `${now.n} 改回未开始`
    return `${now.n} ${statusLabel(now.s)}`
  }
  if (!before.p && now.p) return `${now.n} 通过了`
  if (before.d !== now.d || before.t !== now.t) {
    if (!now.d) return `${now.n} 日期清掉了`
    return before.d ? `${now.n} 改到 ${when(now)}` : `${now.n} 定在 ${when(now)}`
  }
  if (before.meaning && now.meaning && before.meaning !== now.meaning) return `${now.n} 改为${dateLabel[now.meaning]}`
  return ''
}

// 和上次看过的比：每条 { key, selId, company, kind, text }
export const changes = computed(() => {
  const base = seen.value
  if (!base || !state.snap) return []
  const out = []
  for (const sel of selections.value) {
    const company = shortName(companyName(sel.companyId))
    const old = base[sel.id]
    const push = (text, k) => out.push({ key: `${sel.id}/${k}`, selId: sel.id, company, kind: sel.kind, text })
    if (!old) {
      push(`新加了${sel.kind}${sel.stages?.length ? `（${sel.stages.length} 个环节）` : ''}`, 'new')
      continue
    }
    for (const st of sel.stages ?? []) {
      const text = describe(old.s?.[st.id], stageSig(st))
      if (text) push(text, st.id)
    }
  }
  return out
})

// 第一次打开（还没记过）：把现在的样子当成「看过」，不显示一大堆
export function initSeen() {
  if (!state.snap || seen.value) return
  seen.value = read()
  if (!seen.value) save(sigOf(selections.value))
}
export const markAllSeen = () => save(sigOf(selections.value))

// 自己保存成功后：只把这次改到的环节记成看过（别人改的、还没看的照样留着）
export function markOwn(before, after) {
  if (!seen.value) return
  const a = sigOf(before)
  const b = sigOf(after)
  const next = JSON.parse(JSON.stringify(seen.value))
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!b[id]) {
      delete next[id]
      continue
    }
    if (!a[id] || !next[id]) {
      if (!a[id]) next[id] = b[id] // 自己新建的选考
      continue
    }
    for (const [stId, sig] of Object.entries(b[id].s)) {
      if (JSON.stringify(a[id].s[stId]) !== JSON.stringify(sig)) next[id].s[stId] = sig
    }
    for (const stId of Object.keys(next[id].s)) if (!b[id].s[stId]) delete next[id].s[stId]
  }
  save(next)
}
