<script setup>
// 公司页上的「选考漏斗」：各步走到了几条、通过率。收起时标题行就是一句话概要
import { computed, ref, watch } from 'vue'
import { funnel } from './stats'

const kind = ref('')
const kindOptions = [
  { key: '', label: '全部' },
  { key: '本選考', label: '本選考' },
  { key: 'インターン', label: 'インターン' },
]
const data = computed(() => funnel(kind.value))
const max = computed(() => Math.max(1, ...data.value.rows.map((r) => r.reached)))
const pct = (x) => `${Math.round(x * 100)}%`
// 收起时的一句话：ES・書類 13 → Webテスト 6 → …
const brief = computed(() => data.value.rows.map((r) => `${r.label} ${r.reached}`).join(' → '))
// 鼠标停在一行上时的说明
const tip = (r) =>
  r.key === 'offer'
    ? `${r.label}：拿到 ${r.reached} 个`
    : `${r.label}：走到 ${r.reached} 条 · 通过 ${r.pass} · out ${r.fail} · 进行中/等结果 ${r.open} · 辞退/错过 ${r.quit}`

// 展开还是收起，记在这台设备上
const read = () => {
  try {
    return localStorage.getItem('admin.funnelOpen') === '1'
  } catch {
    return false
  }
}
const open = ref(read())
watch(open, (v) => {
  try {
    localStorage.setItem('admin.funnelOpen', v ? '1' : '0')
  } catch {}
})
</script>

<template>
  <details v-if="data.total" class="panel funnel" :open="open" @toggle="open = $event.target.open">
    <summary class="funnel__summary">
      <span class="funnel__title">选考漏斗</span>
      <span v-if="!open" class="funnel__brief">{{ brief }}</span>
    </summary>

    <div class="funnel__body">
      <div class="seg">
        <button v-for="o in kindOptions" :key="o.key" type="button" :aria-pressed="kind === o.key" @click="kind = o.key">
          {{ o.label }}
        </button>
      </div>

      <ol class="funnel__rows">
        <li v-for="r in data.rows" :key="r.key" class="row" :title="tip(r)">
          <span class="row__label">{{ r.label }}</span>
          <span class="row__track">
            <span class="row__bar" :style="{ width: r.reached ? `${(r.reached / max) * 100}%` : '0' }" />
          </span>
          <span class="row__n">{{ r.reached }}<small>{{ r.key === 'offer' ? ' 个' : ' 条' }}</small></span>
          <span class="row__detail">
            <template v-if="r.key === 'offer'">{{ r.reached ? '恭喜！' : '还没有' }}</template>
            <template v-else-if="r.reached">
              <span v-if="r.pass">通过 {{ r.pass }}</span>
              <span v-if="r.fail">out {{ r.fail }}</span>
              <span v-if="r.open">进行中 {{ r.open }}</span>
              <span v-if="r.quit">辞退·错过 {{ r.quit }}</span>
            </template>
            <template v-else>还没走到</template>
            <span v-if="r.rate !== null" class="row__rate">通过率 <b>{{ pct(r.rate) }}</b>（{{ r.pass }}/{{ r.pass + r.fail }}）</span>
          </span>
        </li>
      </ol>
      <p class="hint">
        按选考条数算（不含イベント，共 {{ data.total }} 条）。通过率 = 通过 ÷（通过 + out），还在等结果的和自己辞退的不算。
      </p>
    </div>
  </details>
</template>

<style scoped>
.funnel {
  margin-bottom: 14px;
}

.funnel__summary {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  cursor: pointer;
  list-style: none;
}

.funnel__summary::-webkit-details-marker {
  display: none;
}

.funnel__summary::before {
  content: '▸';
  font-size: 11px;
  color: var(--c-muted);
}

.funnel[open] > .funnel__summary::before {
  content: '▾';
}

.funnel__title {
  flex-shrink: 0;
  font-size: 15px;
  font-weight: 600;
}

.funnel__brief {
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  color: var(--c-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.funnel__body {
  display: grid;
  gap: 12px;
  margin-top: 12px;
}

.funnel__body .seg {
  justify-self: start;
  margin-left: 0;
}

.funnel__rows {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* 一行：名字 | 条 | 数字；下面一行：明细 …… 通过率 */
.row {
  display: grid;
  grid-template-columns: 6.5em minmax(0, 1fr) 3.5em;
  grid-template-areas:
    'label track n'
    'label detail detail';
  align-items: center;
  column-gap: 10px;
  row-gap: 2px;
}

.row__label {
  grid-area: label;
  align-self: start;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}

.row__track {
  grid-area: track;
  height: 12px;
  border-radius: 0 4px 4px 0;
  background: #f3f1ee;
}

.row__bar {
  display: block;
  height: 100%;
  border-radius: 0 4px 4px 0;
  background: var(--c-blue);
  transition: width 0.3s;
}

.row__n {
  grid-area: n;
  font-size: 16px;
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.row__n small {
  font-size: 11px;
  font-weight: 400;
  color: var(--c-muted);
}

.row__detail {
  grid-area: detail;
  display: flex;
  flex-wrap: wrap;
  column-gap: 10px;
  font-size: 12px;
  color: var(--c-muted);
}

.row__rate {
  margin-left: auto;
  white-space: nowrap;
}

.row__rate b {
  font-size: 13px;
  color: var(--c-ink);
}

.funnel .hint {
  margin: 0;
}
</style>
