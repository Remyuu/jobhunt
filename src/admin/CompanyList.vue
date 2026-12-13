<script setup>
import { computed, ref, watch } from 'vue'
import { priorities } from './config'
import { companyProfile, metricKeys } from './companyFacts'
import { compareStages } from './schedule'
import OutStamp from './OutStamp.vue'
import { go } from './router'
import { OFFER, companies, daysUntil, dueLabel, dueTone, filledCount, nextEvent, progress, progressLabel, selStatus, selections, selectionsOf, shortName, stageTone, state, today, waitingStages } from './store'

// 「公司」页：一家公司一张卡，按走到哪一步分列（看板），也可以切成表格
// 阶段是从选考的环节自动算出来的，不用手动拖：环节点了完成，卡片就自己往右走
const exporting = ref(false)
async function download() {
  if (exporting.value) return
  exporting.value = true
  try {
    const { exportExcel } = await import('./exportExcel')
    exportExcel()
  } catch {
    state.notice = '导出失败，请稍后重试。'
  } finally {
    exporting.value = false
  }
}
const q = ref('')
const pref = (k, d) => {
  try {
    return localStorage.getItem(k) ?? d
  } catch {
    return d
  }
}
const view = ref(pref('admin.companyView', 'board') === 'table' ? 'table' : 'board')
watch(view, (v) => {
  try {
    localStorage.setItem('admin.companyView', v)
  } catch {}
})
// 看板每列可以收起（只留标题和家数），收起了哪几列记在这台设备上；用状态筛选或搜索时全部展开
const folded = ref(new Set(pref('admin.foldedCols', '').split(',').filter(Boolean)))
const isFolded = (key) => !filter.value && !q.value.trim() && folded.value.has(key) // 筛选、搜索时都先展开
const toggleCol = (key) => {
  const next = new Set(folded.value)
  next.has(key) ? next.delete(key) : next.add(key)
  folded.value = next
  try {
    localStorage.setItem('admin.foldedCols', [...next].join(','))
  } catch {}
}
const rank = (p) => (priorities.includes(p) ? priorities.indexOf(p) : priorities.length)

const columns = [
  { key: 'explore', title: '了解中', hint: '说明会、活动，还没正式投' },
  { key: 'screen', title: 'ES・笔试', hint: '交了 ES / 做了测试，等结果也在这' },
  { key: 'interview', title: '面试中', hint: '进入面试或在等面试结果' },
  { key: 'offer', title: '内定', hint: '' },
]
const order = columns.map((c) => c.key)

const INTERVIEW = /面接|面談|面试|面谈|GD|グループ|最終|最终/
// 真正的筛选：ES、书类、各种测试（只是「エントリー」「プレエントリー」「申込」那种登记不算）
const SCREEN = /ES|エントリーシート|書類|テスト|SPI|検査|CAB|玉手箱|TG-WEB|GAB|課題|動画提出|テーマ応募|笔试|网测|简历|书类/i

// 一条选考走到哪一步
function selPhase(s, p, waiting) {
  if (p.state === 'ended') return 'ended'
  if (p.state === 'finished' && s.stages.some((st) => OFFER.test(st.name))) return 'offer'
  if (s.kind !== 'イベント' && waiting.length) return waiting.some((st) => INTERVIEW.test(st.name)) ? 'interview' : 'screen'
  if (p.state === 'finished') return 'done'
  if (p.state === 'empty' || s.kind === 'イベント') return 'explore'
  const passed = s.stages.slice(0, p.index)
  if (INTERVIEW.test(p.current.name) || OFFER.test(p.current.name) || passed.some((st) => INTERVIEW.test(st.name))) return 'interview'
  if (SCREEN.test(p.current.name) || passed.some((st) => SCREEN.test(st.name) && st.status === 'done')) return 'screen'
  return 'explore'
}

// 在数据改变时计算一次状态。搜索和筛选只用现成结果，不为每个字符重新遍历所有环节。
const summaries = computed(() => selections.value.map((s) => {
  const p = progress(s)
  const waiting = waitingStages(s, p)
  return { s, phase: selPhase(s, p, waiting), status: selStatus(s), waiting: !!waiting.length }
}))
const summaryById = computed(() => new Map(summaries.value.map((row) => [row.s.id, row])))

// 顶部数字按选考条数（不计イベント）统计，下面筛出的列表按公司显示。
const live = (row) => row.status === 'active'
const tiles = [
  { key: 'active', label: '选考中', desc: '正在推进的选考', match: live },
  { key: 'interview', label: '面试中', desc: '走到面试这一步', match: (r) => live(r) && r.phase === 'interview' && !r.waiting },
  { key: 'wait', label: '等结果', desc: '做完了，等通知', match: (r) => live(r) && r.waiting },
  { key: 'offer', label: '内定', desc: '拿到的内定', match: (r) => r.status === 'offer', optional: true },
]
const counts = computed(() => Object.fromEntries(tiles.map((t) => [t.key, summaries.value.filter(t.match).length])))
const filter = ref('')
const shownTiles = computed(() => tiles.filter((t) => !t.optional || counts.value[t.key] || filter.value === t.key))
const pickTile = (k) => (filter.value = filter.value === k ? '' : k)
const clearFilters = () => {
  q.value = ''
  filter.value = ''
}

const sort = ref(null)
const sortLabels = { startingPay: '月薪', annualPay: '年薪', employees: '员工规模', founded: '成立年限' }
const changeSort = (key) => {
  if (sort.value?.key !== key) sort.value = { key, direction: 'descending' }
  else if (sort.value.direction === 'descending') sort.value.direction = 'ascending'
  else sort.value = null
}
const tableRows = computed(() => {
  if (!sort.value) return list.value
  const { key, direction } = sort.value
  const factor = direction === 'ascending' ? 1 : -1
  return [...list.value].sort((a, b) => {
    const x = a.facts[key]?.sort
    const y = b.facts[key]?.sort
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return (x - y) * factor
  })
})
// 日文输入法的全角英数、半角片假名和不同大小写都能搜到。
const normalized = (text) => text.normalize('NFKC').toLowerCase().trim()
const allCompanies = computed(() =>
  companies.value
    .map((c) => {
      const sels = selectionsOf(c.id)
      const rows = sels.map((s) => summaryById.value.get(s.id))
      const liveRows = rows.filter((r) => order.includes(r.phase))
      const lead = liveRows.reduce((best, r) => !best || order.indexOf(r.phase) > order.indexOf(best.phase) ? r : best, null)
      const phase = lead?.phase ?? (sels.length ? 'ended' : 'explore')
      const soon = sels.map(nextEvent).filter(Boolean).sort(compareStages)[0]
      const kinds = [...new Set(liveRows.map((r) => r.s.kind))]
      const facts = companyProfile(c, sels, today())
      const highlights = metricKeys.map((key) => facts[key]).filter((f) => f?.value)
      const terms = normalized([c.name, industry(c), c.fields?.course, facts.location?.value, ...sels.map((s) => s.course)].filter(Boolean).join(' '))
      return {
        c, sels, rows, phase, soon, kinds, terms, facts, highlights, lead: lead?.s, filled: filledCount(c),
        over: phase === 'ended', past: !!soon && daysUntil(soon.date) < 0,
      }
    })
    .sort((a, b) => a.over - b.over || a.past - b.past ||
      (a.soon?.date ?? '9999').localeCompare(b.soon?.date ?? '9999') ||
      rank(a.c.priority) - rank(b.c.priority) || a.c.name.localeCompare(b.c.name, 'ja')),
)
const list = computed(() => {
  const words = normalized(q.value).split(/\s+/).filter(Boolean)
  const match = tiles.find((t) => t.key === filter.value)?.match
  return allCompanies.value.filter((r) => (!match || r.rows.some(match)) && words.every((w) => r.terms.includes(w)))
})
const board = computed(() =>
  columns.map((col) => ({ ...col, items: list.value.filter((x) => x.phase === col.key) }))
    .filter((col) => (!q.value.trim() && !filter.value) || col.items.length),
)
const ended = computed(() => list.value.filter((x) => x.over))

// 都结束了的话，印章上写什么：有 out 就是 OUT～，否则 辞退 / 错过；只是活动参加完了的不盖章
const stampOf = (sels) => {
  const st = sels.map(progress).filter((p) => p.state === 'ended').map((p) => p.current.status)
  return st.includes('fail') ? 'OUT～' : st.includes('decline') ? '辞退' : st.includes('missed') ? '错过' : ''
}
const industry = (c) => !c.hidden?.includes('industry') && c.fields?.industry?.trim()
const factTitle = (f) => [f.label, f.value, f.scope, f.automatic ? '自动提取' : ''].filter(Boolean).join(' · ')
</script>

<template>
  <div class="toolbar">
    <button type="button" class="a-btn a-btn--solid" @click="go('/s/new')">＋ 新增选考</button>
    <button type="button" class="a-btn" @click="go('/c/new')">＋ 新增公司</button>
    <span class="toolbar__space" />
    <div v-if="companies.length" class="seg">
      <button type="button" :aria-pressed="view === 'board'" title="看板" @click="view = 'board'">看板</button>
      <button type="button" :aria-pressed="view === 'table'" title="表格" @click="view = 'table'">表格</button>
    </div>
  </div>
  <div class="searchbar">
    <input v-if="companies.length" v-model="q" aria-label="搜公司、行业、职种、地点" class="input search" type="search" placeholder="搜公司、行业、职种、地点" />
    <button type="button" class="a-link" title="导出所有公司、选考环节和备忘，不含图片" :disabled="exporting" @click="download">{{ exporting ? '导出中…' : '导出 Excel' }}</button>
  </div>

  <div v-if="companies.length" class="tiles">
    <button
      v-for="t in shownTiles"
      :key="t.key"
      type="button"
      class="tile"
      :class="`tile--${t.key}`"
      :aria-pressed="filter === t.key"
      :title="filter === t.key ? '再点一下显示全部' : `${t.desc}：点一下只看这些公司`"
      @click="pickTile(t.key)"
    >
      <span class="tile__dot" aria-hidden="true" />{{ t.label }}<b>{{ counts[t.key] }}</b>
    </button>
  </div>
  <p v-if="(filter || q.trim()) && list.length" class="filter-note" role="status">
    <span><template v-if="filter">「{{ tiles.find((t) => t.key === filter).label }}」</template>匹配 {{ list.length }} 家公司</span>
    <button type="button" class="a-link" @click="clearFilters">显示全部</button>
  </p>

  <p v-if="!companies.length" class="state">还没有公司。点「＋ 新增选考」加第一家</p>

  <div v-else-if="!list.length" class="state" role="status">
    没有符合条件的公司
    <button type="button" class="a-btn" @click="clearFilters">清除筛选</button>
  </div>

  <template v-else-if="view === 'board'">
    <div class="board">
      <section v-for="col in board" :key="col.key" class="col" :class="{ 'is-folded': isFolded(col.key) }">
        <h2 class="col__title">
          <button type="button" class="col__toggle" :aria-expanded="!isFolded(col.key)" @click="toggleCol(col.key)">
            {{ col.title }}
            <span class="count">{{ col.items.length }}</span>
            <span class="chev col__arrow" :class="{ 'is-closed': isFolded(col.key) }" aria-hidden="true">›</span>
          </button>
        </h2>
        <p v-if="col.hint" class="col__hint">{{ col.hint }}</p>
        <p v-if="!col.items.length && !isFolded(col.key)" class="col__empty">—</p>
        <ul v-if="!isFolded(col.key)" class="col__list">
          <li v-for="{ c, sels, soon, past, lead: s, kinds, highlights } in col.items" :key="c.id">
            <article tabindex="0" role="link" @keydown.enter="go(`/c/${c.id}`)" class="card" :class="{ 'card--past': past }" @click="go(`/c/${c.id}`)">
              <div class="card__row">
                <span class="card__name" :title="c.name">{{ shortName(c.name) }}</span>
                <span v-if="c.priority" class="tag">{{ c.priority }}</span>
              </div>
              <p class="card__kinds">
                <span v-for="k in kinds" :key="k" class="tag" :class="`tag--${k}`">{{ k }}</span>
                <span v-if="industry(c)" class="card__sub card__industry">{{ industry(c) }}</span>
              </p>
              <dl v-if="highlights.length" class="highlights">
                <div v-for="f in highlights" :key="f.key" :title="factTitle(f)">
                  <dt>{{ f.label }}<span v-if="f.automatic" class="inferred">✦</span></dt>
                  <dd>{{ f.text }}<small v-if="f.scope === '集团'"> 集团</small></dd>
                </div>
              </dl>
              <p v-if="s?.stages?.length" class="dots" :title="s.stages.map((st) => st.name).join(' → ')">
                <span v-for="(st, i) in s.stages" :key="st.id" class="dots__dot" :class="`dots__dot--${stageTone(s, i)}`" />
              </p>
              <p v-if="s && (!soon || soon.name !== progressLabel(s) || sels.length > 1)" class="card__sub">
                {{ progressLabel(s) }}<template v-if="sels.length > 1">（另有 {{ sels.length - 1 }} 条选考）</template>
              </p>
              <p v-if="soon" class="card__foot">
                <span>{{ soon.date.slice(5).replace('-', '/') }} {{ soon.name }}</span>
                <span class="due" :class="`due--${dueTone(daysUntil(soon.date))}`">{{ dueLabel(daysUntil(soon.date)) }}</span>
              </p>
            </article>
          </li>
        </ul>
      </section>
    </div>

    <details v-if="ended.length" class="ended" :open="!!q.trim() || !!filter">
      <summary>已结束 <span class="count">{{ ended.length }}</span></summary>
      <ul class="cards">
        <li v-for="{ c, sels } in ended" :key="c.id">
          <article tabindex="0" role="link" @keydown.enter="go(`/c/${c.id}`)" class="card card--dim card--stamped" @click="go(`/c/${c.id}`)">
            <OutStamp v-if="stampOf(sels)" class="card__stamp" :label="stampOf(sels)" />
            <div class="card__row">
              <span class="card__name">{{ shortName(c.name) }}</span>
            </div>
            <p class="card__sub">{{ sels.map((s) => `${s.kind}：${progressLabel(s)}`).join('　') }}</p>
          </article>
        </li>
      </ul>
    </details>
  </template>

  <template v-else-if="list.length">
  <p class="table-hint">点击表头排序，区间按下限比较 · ✦ 自动提取，可在详情查看原文</p>
  <div class="table-wrap" tabindex="0" role="region" aria-label="公司信息对比">
    <table class="table">
      <thead>
        <tr>
          <th>公司</th>
          <th v-for="key in metricKeys" :key="key" :aria-sort="sort?.key === key ? sort.direction : 'none'">
            <button class="sort" type="button" @click="changeSort(key)">
              {{ sortLabels[key] }}
              <span aria-hidden="true">{{ sort?.key !== key ? '↕' : sort.direction === 'descending' ? '↓' : '↑' }}</span>
            </button>
          </th>
          <th>工作地点</th>
          <th>下一步</th>
          <th>选考</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ c, filled, sels, soon, over, facts, highlights } in tableRows" :key="c.id" :class="{ 'card--dim': over }" @click="go(`/c/${c.id}`)">
          <td class="table__company">
            <button type="button" class="table__link" :title="c.name" @click.stop="go(`/c/${c.id}`)">{{ shortName(c.name) }}</button>
            <OutStamp v-if="over && stampOf(sels)" class="table__stamp" :label="stampOf(sels)" small />
            <span class="card__sub">
              <span v-if="c.priority" class="tag">{{ c.priority }}</span>
              {{ industry(c) || '' }}
              <span v-if="!industry(c) && !c.note?.trim() && !filled && !highlights.length" class="blank">还没填</span>
            </span>
          </td>
          <td v-for="key in metricKeys" :key="key" class="table__fact">
            <template v-if="facts[key]?.value">
              <b :title="factTitle(facts[key])">{{ facts[key].text }}</b>
              <span v-if="facts[key].automatic" class="inferred" aria-label="自动提取">✦</span>
              <small v-if="facts[key].scope && key !== 'founded'">{{ facts[key].scope }}</small>
              <small v-else-if="facts[key].sub">{{ facts[key].sub }}</small>
            </template>
            <span v-else>{{ facts[key]?.conflict ? '待核对' : '—' }}</span>
          </td>
          <td class="table__loc"><span class="table__line">{{ facts.location?.value || '—' }}</span></td>
          <td class="table__soon">
            <span v-if="soon" class="table__line">
              <span class="due" :class="`due--${dueTone(daysUntil(soon.date))}`">{{ dueLabel(daysUntil(soon.date)) }}</span>
              {{ soon.date.slice(5).replace('-', '/') }} {{ soon.name }}
            </span>
            <span v-else class="card__sub">—</span>
          </td>
          <td class="table__sels">
            <span v-for="s in sels" :key="s.id" class="table__line">
              <span class="tag" :class="`tag--${s.kind}`">{{ s.kind }}</span> {{ progressLabel(s) }}
            </span>
            <span v-if="!sels.length" class="card__sub">—</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  </template>
</template>

<style scoped>
.highlights {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 8px;
  margin: 5px 0;
  padding: 8px 0;
  border-block: 1px solid var(--c-line);
  font-variant-numeric: tabular-nums;
}
.highlights dt, .table-hint, .table__fact small {
  font-size: 11px;
  color: var(--c-muted);
}
.highlights dd {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
  color: #174f44;
}
.inferred { color: #126251; font-size: 11px; margin-left: 3px; }
.table-hint { margin-bottom: 8px; font-size: 12px; }
.table th { cursor: default; background: #f2f5f2; }
.table th:first-child, .table__company { position: sticky; left: 0; z-index: 1; box-shadow: 1px 0 var(--c-line); }
.table__company { background: var(--c-white); max-width: min(11em, 34vw); }
.table__link, .table__fact small {
  display: block;
  overflow: hidden;
  max-width: 100%;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.table__fact { font-variant-numeric: tabular-nums; }
.table__fact small { max-width: 10em; }
.sort { padding: 4px 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; }
.sort span { padding-left: 3px; }
th[aria-sort]:not([aria-sort="none"]) { color: #126251; background: #e4efe9; }
/* 状态胶囊：一行，点一下只看这一类（和「本選考 / インターン」那种点选一样） */
.tiles {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.tile {
  --tone: var(--c-muted);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px 6px 12px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
  font: inherit;
  font-size: 14px;
  white-space: nowrap;
  color: var(--c-ink-soft);
  cursor: pointer;
}

.tile b {
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--c-ink);
}

.tile__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--tone);
}

.tile--active { --tone: var(--c-blue); }
.tile--interview { --tone: #7953b8; }
.tile--wait { --tone: var(--c-orange); }
.tile--offer { --tone: var(--c-green); }

.tile[aria-pressed='true'] {
  border-color: var(--c-accent);
  background: var(--c-accent);
  color: #fff;
}

.tile[aria-pressed='true'] b {
  color: var(--c-white);
}

/* 很窄的手机（iPhone SE）上收紧一点，三颗放得下一行 */
@media (max-width: 360px) {
  .toolbar { gap: 4px; }
  .toolbar .a-btn { padding-inline: 8px; font-size: 12px; }
  .toolbar .seg button { padding-inline: 8px; font-size: 12px; }
  .tiles {
    gap: 6px;
  }

  .tile {
    gap: 5px;
    padding: 5px 10px 5px 9px;
    font-size: 13px;
  }

  .tile b {
    font-size: 15px;
  }
}

@media (hover: hover) {
  .tile:hover:not([aria-pressed='true']) {
    border-color: var(--c-ink-soft);
  }
}

.filter-note {
  display: flex;
  gap: 8px;
  margin: -4px 0 12px;
  font-size: 13px;
  color: var(--c-muted);
}

.dots {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 2px 0;
}

.dots__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #d6d2cc;
}

.dots__dot--pass { background: #2e9d55; }
.dots__dot--wait { background: #e8a317; }
.dots__dot--now { background: #3b78e7; box-shadow: 0 0 0 2px #d4e3fb; }
.dots__dot--next { background: var(--c-white); box-shadow: inset 0 0 0 1.5px #a8a39d; }
.dots__dot--out { background: #d94848; }
.dots__dot--quit { background: #8a857f; }

.searchbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.searchbar .search {
  flex: 1;
  min-width: 0;
  margin: 0;
}

.searchbar .a-link {
  margin-left: auto;
  font-size: 13px;
  white-space: nowrap;
}

/* 看板：手机上一列一列往下排，宽屏四列并排 */
.board {
  display: grid;
  gap: 18px;
}

@media (min-width: 900px) {
  .board {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    align-items: start;
    gap: 12px;
  }

  .col {
    padding: 10px;
    border-radius: 16px;
    background: var(--c-soft);
  }
}

.col__title {
  margin-bottom: 4px;
  font-family: var(--font-sans);
  font-size: 17px;
  font-weight: 700;
}

/* 整个标题行都能点：收起 / 展开这一列 */
.col__toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  margin: -4px 0;
  padding: 4px 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}

.col__arrow {
  margin-left: auto;
}

/* 收起的一列：一张白色横条，点开 */
.col.is-folded .col__toggle {
  margin: 0;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
  font-size: 15px;
  font-weight: 600;
}

.col.is-folded .col__hint {
  display: none;
}


.col__hint,
.col__empty {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--c-muted);
}

.col__list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.card__kinds {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.card__industry {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.ended {
  margin-top: 22px;
}

.ended > summary {
  display: flex;
  align-items: center;
  margin-bottom: 10px;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
  font-size: 15px;
  font-weight: 600;
  color: var(--c-muted);
  list-style: none;
  cursor: pointer;
}

.ended > summary::-webkit-details-marker {
  display: none;
}

.ended > summary::after {
  content: '›';
  margin-left: auto;
  font-size: 18px;
  font-weight: 400;
  transition: transform 0.15s;
}

.ended[open] > summary::after {
  transform: rotate(90deg);
}

.blank {
  color: var(--c-orange);
}

.table__soon {
  max-width: 14em;
}

.card--stamped {
  position: relative;
}

.card__stamp {
  position: absolute;
  right: 12px;
  bottom: 8px;
}

.table__link {
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-weight: 600;
  text-align: left;
  color: inherit;
  cursor: pointer;
}


.table__stamp {
  position: absolute;
  top: 4px;
  right: 0;
}

.table__loc {
  max-width: 10em;
}

.table__sels {
  max-width: 16em;
}

.table__sels .table__line + .table__line {
  margin-top: 3px;
}

</style>
