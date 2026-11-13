<script setup>
// 概况：几个关键数字 + 选考漏斗（各步走到了几条、通过率）
import { computed, ref } from 'vue'
import { go } from './router'
import { funnel, headline } from './stats'

const kind = ref('')
const kindOptions = [
  { key: '', label: '全部' },
  { key: '本選考', label: '本選考' },
  { key: 'インターン', label: 'インターン' },
]
const data = computed(() => funnel(kind.value))
const max = computed(() => Math.max(1, ...data.value.rows.map((r) => r.reached)))
const pct = (x) => `${Math.round(x * 100)}%`
// 鼠标停在一行上时的说明
const tip = (r) =>
  r.key === 'offer'
    ? `${r.label}：拿到 ${r.reached} 个`
    : `${r.label}：走到 ${r.reached} 条 · 通过 ${r.pass} · out ${r.fail} · 进行中/等结果 ${r.open} · 辞退/错过 ${r.quit}`
</script>

<template>
  <div class="stats">
    <div class="stat">
      <b>{{ headline.managed }}</b>
      <span>管理中的公司</span>
    </div>
    <div class="stat stat--blue">
      <b>{{ headline.active }}</b>
      <span>选考中</span>
    </div>
    <div class="stat stat--green">
      <b>{{ headline.offer }}</b>
      <span>内々定</span>
    </div>
    <button type="button" class="stat stat--orange" title="去待办看是哪些" @click="go('/')">
      <b>{{ headline.dueWeek }}</b>
      <span>7 天内截止</span>
      <small v-if="headline.overdue" class="stat__note">另有 {{ headline.overdue }} 个已过期</small>
    </button>
  </div>

  <section class="panel funnel">
    <div class="funnel__head">
      <h2 class="funnel__title">选考漏斗</h2>
      <div class="seg">
        <button v-for="o in kindOptions" :key="o.key" type="button" :aria-pressed="kind === o.key" @click="kind = o.key">
          {{ o.label }}
        </button>
      </div>
    </div>

    <p v-if="!data.total" class="state">还没有{{ kind || '' }}选考</p>
    <ol v-else class="funnel__rows">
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
  </section>
</template>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

@media (min-width: 640px) {
  .stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.stat {
  display: grid;
  align-content: start;
  gap: 2px;
  padding: 12px 14px;
  border: 1px solid transparent;
  border-radius: 14px;
  background: #f3f1ee;
  font: inherit;
  text-align: left;
  color: var(--c-muted);
}

button.stat {
  cursor: pointer;
}

.stat b {
  font-size: 28px;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
  color: var(--c-ink);
}

.stat span {
  font-size: 13px;
}

.stat__note {
  font-size: 11px;
  color: var(--c-red);
}

.stat--blue { background: var(--c-blue-bg); }
.stat--blue b { color: var(--c-blue); }
.stat--green { background: var(--c-green-bg); }
.stat--green b { color: var(--c-green); }
.stat--orange { background: var(--c-orange-bg); }
.stat--orange b { color: var(--c-orange); }

.funnel {
  display: grid;
  gap: 12px;
}

.funnel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.funnel__title {
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 600;
}

.funnel__rows {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* 一行：名字 | 条 | 数字；下面一行：明细 | 通过率 */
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
