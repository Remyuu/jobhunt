// 概况页用的统计：顶部数字 + 选考漏斗。只读数据，不改任何东西
import { computed } from 'vue'
import { dateMeaning } from './config'
import { OFFER, agenda, companies, progress, selStatus, selections, selectionsOf, waitingStages } from './store'

// ---------- 顶部数字 ----------
export const headline = computed(() => {
  const sels = selections.value
  // 管理中：还没有选考的，或者至少有一条选考没结束的公司
  const managed = companies.value.filter((c) => {
    const ss = selectionsOf(c.id)
    return !ss.length || ss.some((s) => progress(s).state !== 'ended')
  }).length
  const deadlines = agenda.value.dated.filter((x) => dateMeaning(x.st) === 'deadline')
  return {
    managed,
    active: sels.filter((s) => selStatus(s) === 'active').length,
    offer: sels.filter((s) => selStatus(s) === 'offer').length,
    dueWeek: deadlines.filter((x) => x.days >= 0 && x.days <= 7).length,
    overdue: deadlines.filter((x) => x.days < 0).length,
  }
})

// ---------- 漏斗 ----------
// 按环节名归类；一个环节可以同时属于几类（「書類選考＋適性検査」「一次面接＋SPI」）
// 只是登记的「エントリー」「プレエントリー」不算 ES
const DOC = /ES|エントリーシート|書類|テーマ応募|動画提出|課題/
const TEST = /テスト|SPI|検査|CAB|玉手箱|TG-WEB|GAB|適性/i
const INTERVIEW = /面接|(?<!カジュアル)面談|GD|グループディスカッション/

export const funnelSteps = [
  { key: 'doc', label: 'ES・書類' },
  { key: 'test', label: 'Webテスト' },
  { key: 'first', label: '一次面接' },
  { key: 'later', label: '二次〜最終' },
  { key: 'offer', label: '内々定' },
]

// 一条选考里每一步对应哪几个环节（下标）。面试：第一个面试环节算一次，后面的都算二次〜最終
function stepIndexes(sel) {
  const idx = { doc: [], test: [], first: [], later: [], offer: [] }
  let seenInterview = false
  sel.stages.forEach((st, i) => {
    if (OFFER.test(st.name)) return idx.offer.push(i)
    if (DOC.test(st.name)) idx.doc.push(i)
    if (TEST.test(st.name)) idx.test.push(i)
    if (INTERVIEW.test(st.name)) {
      idx[seenInterview ? 'later' : 'first'].push(i)
      seenInterview = true
    }
  })
  return idx
}

// 这条选考在某一步：没这一步 null；没走到 'none'；走到了 → 'pass' / 'fail' / 'quit'（辞退·错过）/ 'open'（进行中或等结果）
function stepResult(sel, key, I) {
  if (!I.length) return null
  const stages = sel.stages
  if (key === 'offer') return I.some((i) => stages[i].status === 'done') ? 'pass' : 'none'
  const p = progress(sel)
  const reached = I[0] < p.index || I.some((i) => stages[i].status !== 'todo')
  if (!reached) return 'none'
  if (p.state === 'ended' && I.includes(p.index)) return p.current.status === 'fail' ? 'fail' : 'quit'
  const waiting = waitingStages(sel)
  if (I.at(-1) < p.index && !I.some((i) => waiting.includes(stages[i]))) return 'pass'
  return 'open'
}

// kind：'' 全部 / '本選考' / 'インターン'（イベント不算选考，不进漏斗）
export function funnel(kind) {
  const sels = selections.value.filter((s) => s.kind !== 'イベント' && (!kind || s.kind === kind) && s.stages?.length)
  const rows = funnelSteps.map((step) => ({ ...step, reached: 0, pass: 0, fail: 0, quit: 0, open: 0 }))
  for (const sel of sels) {
    const idx = stepIndexes(sel)
    for (const row of rows) {
      const r = stepResult(sel, row.key, idx[row.key])
      if (!r || r === 'none') continue
      row.reached++
      row[r]++
    }
  }
  // 通过率 = 通过 /（通过 + out）；还在等结果的、自己辞退或错过的不算进去
  for (const row of rows) row.rate = row.key !== 'offer' && row.pass + row.fail ? row.pass / (row.pass + row.fail) : null
  return { total: sels.length, rows }
}
