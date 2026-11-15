<script setup>
import { computed, ref, watch } from 'vue'
import { companyFields, fieldText, priorities } from './config'
import { exportExcel } from './exportExcel'
import OutStamp from './OutStamp.vue'
import { go } from './router'
import { OFFER, companies, daysUntil, dueLabel, dueTone, filledCount, nextEvent, progress, progressLabel, selStatus, selections, selectionsOf, shortName, stageTone, waitingStages } from './store'

// 「公司」页：一家公司一张卡，按走到哪一步分列（看板），也可以切成表格
// 阶段是从选考的环节自动算出来的，不用手动拖：环节点了完成，卡片就自己往右走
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

const INTERVIEW = /面接|面談|GD|グループ|最終|最终/
// 真正的筛选：ES、书类、各种测试（只是「エントリー」「プレエントリー」「申込」那种登记不算）
const SCREEN = /ES|エントリーシート|書類|テスト|SPI|検査|CAB|玉手箱|TG-WEB|GAB|課題|動画提出|テーマ応募/i

// 一条选考走到哪一步
function selPhase(s) {
  const p = progress(s)
  if (p.state === 'ended') return 'ended'
  if (p.state === 'finished') return s.stages.some((st) => OFFER.test(st.name)) ? 'offer' : 'done'
  if (p.state === 'empty' || s.kind === 'イベント') return 'explore'
  const waiting = waitingStages(s)
  if (waiting.length) return waiting.some((st) => INTERVIEW.test(st.name)) ? 'interview' : 'screen'
  const passed = s.stages.slice(0, p.index)
  if (INTERVIEW.test(p.current.name) || OFFER.test(p.current.name) || passed.some((st) => INTERVIEW.test(st.name))) return 'interview'
  if (SCREEN.test(p.current.name) || passed.some((st) => SCREEN.test(st.name) && st.status === 'done')) return 'screen'
  return 'explore'
}

// 这家公司里走得最远的那条还在进行的选考
function companyPhase(sels) {
  const phases = sels.map(selPhase)
  const live = phases.filter((x) => order.includes(x))
  if (live.length) return live.sort((a, b) => order.indexOf(b) - order.indexOf(a))[0]
  return sels.length ? 'ended' : 'explore'
}
const lead = (sels) => {
  const live = sels.filter((s) => order.includes(selPhase(s)))
  return live.sort((a, b) => order.indexOf(selPhase(b)) - order.indexOf(selPhase(a)))[0] ?? sels[0]
}

const soonest = (sels) =>
  sels
    .map(nextEvent)
    .filter(Boolean)
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0]

// 顶部的状态卡：数的是选考条数（不算イベント）；点一下只看这一类的公司，再点一下取消
// 面试中、等结果都包含在选考中里；结束了的（out、辞退）在列表最下面的「已结束」里
const live = (s) => selStatus(s) === 'active'
const tiles = [
  { key: 'active', label: '选考中', desc: '正在推进的选考', match: live },
  { key: 'interview', label: '面试中', desc: '走到面试这一步', match: (s) => live(s) && selPhase(s) === 'interview' && !waitingStages(s).length },
  { key: 'wait', label: '等结果', desc: '做完了，等通知', match: (s) => live(s) && waitingStages(s).length > 0 },
  { key: 'offer', label: '内定', desc: '拿到的内定', match: (s) => selStatus(s) === 'offer', optional: true },
]
const counts = computed(() => Object.fromEntries(tiles.map((t) => [t.key, selections.value.filter(t.match).length])))
const filter = ref('')
// 内定那张有了才显示
const shownTiles = computed(() => tiles.filter((t) => !t.optional || counts.value[t.key] || filter.value === t.key))
const pickTile = (k) => (filter.value = filter.value === k ? '' : k)
const matchOf = (k) => tiles.find((t) => t.key === k).match

// 搜索范围：公司名、行业、各条选考的職種・コース
const haystack = (c) => [c.name, c.fields?.industry, ...selectionsOf(c.id).map((s) => s.course)].filter(Boolean).join(' ').toLowerCase()

const list = computed(() =>
  companies.value
    .filter((c) => !q.value.trim() || haystack(c).includes(q.value.trim().toLowerCase()))
    .filter((c) => !filter.value || selectionsOf(c.id).some(matchOf(filter.value)))
    .map((c) => {
      const sels = selectionsOf(c.id)
      const phase = companyPhase(sels)
      const soon = soonest(sels)
      // past：下一件事已经过了日子（卡片灰掉，排到这一列最后）
      return { c, sels, phase, over: phase === 'ended', filled: filledCount(c), soon, past: !!soon && daysUntil(soon.date) < 0, lead: lead(sels) }
    })
    .sort(
      (a, b) =>
        a.over - b.over ||
        a.past - b.past ||
        (a.soon?.date ?? '9999').localeCompare(b.soon?.date ?? '9999') ||
        rank(a.c.priority) - rank(b.c.priority) ||
        a.c.name.localeCompare(b.c.name, 'ja'),
    ),
)
// 筛选时空的列就不显示了
const board = computed(() =>
  columns.map((col) => ({ ...col, items: list.value.filter((x) => x.phase === col.key) })).filter((col) => !filter.value || col.items.length),
)
const ended = computed(() => list.value.filter((x) => x.over))
const kindsOf = (sels) => [...new Set(sels.filter((s) => order.includes(selPhase(s))).map((s) => s.kind))]

// 都结束了的话，印章上写什么：有 out 就是 OUT～，否则 辞退 / 错过；只是活动参加完了的不盖章
const stampOf = (sels) => {
  const st = sels.map(progress).filter((p) => p.state === 'ended').map((p) => p.current.status)
  return st.includes('fail') ? 'OUT～' : st.includes('decline') ? '辞退' : st.includes('missed') ? '错过' : ''
}
const industry = (c) => c.fields?.industry?.trim()
const fieldOf = (c, key) => {
  const f = companyFields.find((x) => x.key === key)
  const v = c.fields?.[key]?.trim()
  return f && v ? fieldText(f, v) : ''
}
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
    <input v-if="companies.length > 5" v-model="q" class="input search" type="search" placeholder="搜公司、行业、职种" />
    <button type="button" class="a-link" @click="exportExcel">导出 Excel</button>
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
  <p v-if="filter" class="filter-note">
    只看「{{ tiles.find((t) => t.key === filter).label }}」的公司（{{ list.length }} 家）
    <button type="button" class="a-link" @click="filter = ''">显示全部</button>
  </p>

  <p v-if="!companies.length" class="state">还没有公司。点「＋ 新增选考」加第一家</p>

  <template v-else-if="view === 'board'">
    <div class="board">
      <section v-for="col in board" :key="col.key" class="col" :class="{ 'is-folded': isFolded(col.key) }">
        <h2 class="col__title">
          <button type="button" class="col__toggle" :aria-expanded="!isFolded(col.key)" @click="toggleCol(col.key)">
            {{ col.title }}
            <span class="col__n">{{ col.items.length }}</span>
            <span class="col__arrow" aria-hidden="true">›</span>
          </button>
        </h2>
        <p v-if="col.hint" class="col__hint">{{ col.hint }}</p>
        <p v-if="!col.items.length && !isFolded(col.key)" class="col__empty">—</p>
        <ul v-show="!isFolded(col.key)" class="col__list">
          <li v-for="{ c, sels, soon, past, lead: s } in col.items" :key="c.id">
            <article class="card" :class="{ 'card--past': past }" @click="go(`/c/${c.id}`)">
              <div class="card__row">
                <span class="card__name" :title="c.name">{{ shortName(c.name) }}</span>
                <span v-if="c.priority" class="tag">{{ c.priority }}</span>
              </div>
              <p class="card__kinds">
                <span v-for="k in kindsOf(sels)" :key="k" class="tag" :class="`tag--${k}`">{{ k }}</span>
                <span v-if="industry(c)" class="card__sub card__industry">{{ industry(c) }}</span>
              </p>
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

    <details v-if="ended.length" class="ended">
      <summary>已结束 <span class="col__n">{{ ended.length }}</span></summary>
      <ul class="cards">
        <li v-for="{ c, sels } in ended" :key="c.id">
          <article class="card card--dim card--stamped" @click="go(`/c/${c.id}`)">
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

  <div v-else-if="list.length" class="table-wrap">
    <table class="table">
      <thead>
        <tr>
          <th>公司</th>
          <th>下一步</th>
          <th>选考</th>
          <th>初任給</th>
          <th>勤務地</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ c, filled, sels, soon, over } in list" :key="c.id" :class="{ 'card--dim': over }" @click="go(`/c/${c.id}`)">
          <td class="table__company">
            <b :title="c.name">{{ shortName(c.name) }}</b>
            <OutStamp v-if="over && stampOf(sels)" class="table__stamp" :label="stampOf(sels)" small />
            <span class="card__sub">
              <span v-if="c.priority" class="tag">{{ c.priority }}</span>
              {{ industry(c) || '' }}
              <span v-if="!industry(c) && !c.note?.trim() && !filled" class="blank">还没填</span>
            </span>
          </td>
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
          <td>{{ fieldOf(c, 'startingPay') || '—' }}</td>
          <td class="table__loc"><span class="table__line">{{ fieldOf(c, 'location') || '—' }}</span></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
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
  font-size: 18px;
  line-height: 1;
  font-weight: 400;
  color: var(--c-muted);
  transform: rotate(90deg);
  transition: transform 0.15s;
}

/* 收起的一列：一张白色横条，点开 */
.col.is-folded .col__arrow {
  transform: none;
}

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

.col__n {
  display: inline-block;
  min-width: 22px;
  margin-left: 6px;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--c-soft);
  font-size: 12px;
  font-weight: 600;
  line-height: 20px;
  text-align: center;
  color: var(--c-ink-soft);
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

.table__company {
  position: relative;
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
