<script setup>
import { computed, ref } from 'vue'
import { confirmedValue, metricKeys } from './companyFacts'

const props = defineProps({ facts: { type: Object, required: true }, editable: Boolean })
const emit = defineEmits(['fill'])
const expanded = ref(false)
const metrics = computed(() => metricKeys.map((key) => props.facts[key]).filter(Boolean))
const extra = computed(() => Object.values(props.facts).filter((f) => !metricKeys.includes(f.key) && (f.value || f.conflict)))
const matches = computed(() => Object.values(props.facts).filter((f) => f.options.length))
const automatic = computed(() => matches.value.filter((f) => f.automatic))
const conflicts = computed(() => matches.value.filter((f) => f.conflict))
const confirmable = (option) => !['学历未注明', '未注明新卒', '创办'].includes(option.scope)
const fillable = computed(() => automatic.value
  .map((f) => f.options.find((o) => o.value === f.value && o.scope === f.scope))
  .filter(confirmable))
const fill = (options) => emit('fill', Object.fromEntries(options.map((o) => [o.key, confirmedValue(o)])))
const icons = {
  startingPay: 'M3 6h16a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2V6Zm0 0 13-3v3m5 5h-5a2 2 0 0 0 0 4h5',
  annualPay: 'M5 4l7 9 7-9M7 12h10m-10 4h10m-5-3v8',
  employees: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m10-13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm4-3a3.5 3.5 0 0 1 0 6.5m1 4a4 4 0 0 1 3 4V20',
  founded: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5',
}
</script>

<template>
  <section v-if="metrics.length || extra.length" class="facts" aria-label="公司数据概览">
    <dl v-if="metrics.length" class="metrics">
      <div v-for="f in metrics" :key="f.key" class="metric" :data-key="f.key">
        <dt>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="icons[f.key]" />
          </svg>
          {{ f.label }}
          <span v-if="f.automatic" class="auto" title="从资料中自动提取" aria-label="自动提取">✦</span>
        </dt>
        <dd v-if="f.value" :title="f.value">
          <strong :class="{ long: String(f.main).length > 10 }">{{ f.main }}</strong>
          <span v-if="f.unit" class="unit">{{ f.unit }}</span>
          <small v-if="f.sub || (f.scope && f.key !== 'founded')">{{ f.sub || f.scope }}</small>
        </dd>
        <dd v-else-if="f.conflict"><button class="a-link" type="button" @click="expanded = true">多条数据待核对</button></dd>
        <dd v-else class="unfilled">待补充</dd>
      </div>
    </dl>

    <dl v-if="extra.length" class="extra">
      <div v-for="f in extra" :key="f.key">
        <dt>{{ f.label }}<span v-if="f.automatic" class="auto" aria-label="自动提取">✦</span></dt>
        <dd>{{ f.conflict ? '待核对' : f.text }}</dd>
      </div>
    </dl>

    <div v-if="matches.length" class="review">
      <div class="review__bar">
        <button type="button" class="review__toggle" :aria-expanded="expanded" @click="expanded = !expanded">
          <span v-if="automatic.length" class="auto">✦ 自动提取 {{ automatic.length }} 项</span>
          <span v-if="conflicts.length" class="conflict">{{ conflicts.length }} 项待核对</span>
          {{ expanded ? '收起依据' : '查看原文依据' }}
          <span class="chev" :class="{ 'is-closed': !expanded }" aria-hidden="true">›</span>
        </button>
        <button v-if="editable && fillable.length" type="button" class="a-btn" @click="fill(fillable)">填入 {{ fillable.length }} 个空项</button>
      </div>

      <div v-if="expanded" class="evidence">
        <p class="hint">自动提取值随原文更新。已填写的项目优先显示，来源有冲突时请在编辑页核对。</p>
        <section v-for="f in matches" :key="f.key">
          <h4>{{ f.label }}<small v-if="!f.automatic && f.value">已填写 {{ f.value }}</small></h4>
          <div v-for="o in f.options" :key="o.value + o.scope" class="source">
            <div class="source__head">
              <b>{{ o.value }}</b>
              <span v-if="o.scope">{{ o.scope }}</span>
              <span v-if="o.note">{{ o.note }}</span>
              <span>{{ o.source }}</span>
              <button v-if="editable && (!f.value || f.automatic) && confirmable(o)" type="button" class="a-link" @click="fill([o])">填入此值</button>
            </div>
            <p>{{ o.quote }}</p>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.facts {
  --teal: #126251;
  min-width: 0;
  border: 1px solid var(--c-line);
  border-radius: 18px;
  background: white;
  box-shadow: var(--shadow-card);
  overflow-wrap: anywhere;
}
dl, dd, h4 { margin: 0; }
.metrics, .extra {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
}
.metrics { padding: 22px 0; }
.metric { padding: 0 20px; }
.metric + .metric { border-left: 1px solid var(--c-line); }
dt, .source__head, .review__toggle, .review__bar {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  color: var(--c-muted);
  font-size: 13px;
}
.metric svg { width: 17px; height: 17px; color: var(--teal); }
.metric dd { margin-top: 8px; line-height: 1.35; }
.metric strong {
  font-size: clamp(25px, 3vw, 32px);
  letter-spacing: -0.035em;
  font-variant-numeric: tabular-nums;
}
.metric strong.long { font-size: 17px; letter-spacing: 0; }
[data-key="startingPay"] strong, [data-key="annualPay"] strong, .auto { color: var(--teal); }
.conflict { color: var(--c-orange); }
.unit, small, .unfilled { font-size: 13px; font-weight: 400; color: var(--c-muted); }
.unit { margin-left: 5px; white-space: nowrap; }
.metric small { display: block; margin-top: 5px; }
.metric .unfilled { line-height: 2.6; }
.extra, .review { border-top: 1px solid var(--c-line); }
.extra { padding: 15px 0; row-gap: 12px; }
.extra > div { padding: 0 20px; }
.extra dd { font-size: 15px; font-weight: 600; }
.review { padding: 0 20px; background: #f5f9f6; border-radius: 0 0 17px 17px; }
.review__bar { justify-content: space-between; padding: 6px 0; }
.review__toggle { border: 0; padding: 6px 0; gap: 10px; background: transparent; cursor: pointer; font-family: inherit; }
.evidence { padding: 6px 0 18px; font-size: 14px; }
.evidence h4 { margin: 12px 0 5px; }
.evidence h4 small { margin-left: 12px; }
.source { padding: 10px 14px; border-radius: 10px; background: #fff; margin-top: 4px; }
.source__head b { color: var(--teal); }
.source__head button { margin-left: auto; }
.source p { font-size: 13px; margin-top: 4px; max-height: 7em; overflow: auto; white-space: pre-wrap; }
@media (max-width: 770px) {
  .metrics, .extra { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .metrics { padding: 16px 0; row-gap: 18px; }
  .metric, .extra > div { padding: 0 14px; }
  .metric:nth-child(odd) { border-left: none; }
  .metric strong { font-size: 24px; }
  .unit, .metric small, dt, .review__toggle { font-size: 12px; }
  .review { padding: 0 14px; }
  .metric dd { margin-top: 4px; }
  .metric dt { gap: 4px; }
}
</style>
