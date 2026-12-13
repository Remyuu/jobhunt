<script setup>
import { computed, ref } from 'vue'
import EditDialog from './EditDialog.vue'
import Fold from './Fold.vue'
import ImageList from './ImageList.vue'
import PassDialog from './PassDialog.vue'
import MemoField from './MemoField.vue'
import More from './More.vue'
import StageGrid from './StageGrid.vue'
import StageSheet from './StageSheet.vue'
import DateKind from './DateKind.vue'
import { dateMeaning, stageStatuses, statusLabel } from './config'
import { companyProfile, metricKeys } from './companyFacts'
import { markdown } from './markdown'
import { dateText as dateLabel } from './schedule'
import { webLink as isUrl } from './links'
import { go } from './router'
import { commit, daysUntil, uid, dueLabel, dueTone, findCompany, findSelection, nextEvent, originalIndex, progress, progressLabel, setStatus, settleWaiting, stageDate, stageTone, state, selectionsOf, today, waitingSince, waitingStages } from './store'

const props = defineProps({ id: { type: String, required: true } })

const sel = computed(() => findSelection(props.id))
const company = computed(() => sel.value && findCompany(sel.value.companyId))
const summary = computed(() => {
  const c = company.value
  if (!c) return []
  const facts = companyProfile(c, selectionsOf(c.id), today())
  const industry = !c.hidden?.includes('industry') && c.fields?.industry
  return [industry, ...[...metricKeys, 'location'].map((key) => {
    const f = facts[key]
    if (!f?.value) return ''
    return `${f.label}${f.automatic ? '✦' : ''} ${f.text}${f.scope === '集团' ? '（集团）' : ''}`
  })].filter(Boolean)
})
const current = computed(() => sel.value && progress(sel.value))
const next = computed(() => sel.value && nextEvent(sel.value))
const nextDays = computed(() => next.value && daysUntil(next.value.date))
const waiting = computed(() => (sel.value ? waitingStages(sel.value) : []))
const status = computed(() => {
  if (!sel.value) return ''
  if (current.value.state === 'empty') return '点「编辑」补上选考流程'
  const label = progressLabel(sel.value)
  if (!waiting.value.length) return current.value.state === 'active' ? `下一步：${label}` : label
  const since = waitingSince(waiting.value)
  return since && daysUntil(since) < 0 ? `${label}（已等 ${-daysUntil(since)} 天）` : label
})
const verb = (st) => ({ event: '开始', deadline: '截止', unbooked: '（还没预约）', result: '出结果' })[dateMeaning(st)]
const copied = ref(false)
const copyId = async () => {
  await navigator.clipboard.writeText(sel.value.mypageId)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

const hasDetail = (st) => st.date || st.time || st.format || st.place || st.prep || st.memo

// 展开的环节；默认展开当前环节
const open = ref(new Set())
const isOpen = (st, i) => open.value.has(st.id) || (!open.value.size && current.value?.state === 'active' && i === current.value.index)
const toggle = (st, i) => {
  const next = new Set(open.value)
  if (isOpen(st, i)) {
    next.delete(st.id)
    if (!next.size && i === current.value?.index) next.add('_none') // 让默认展开的当前环节也能收起
  } else next.add(st.id)
  open.value = next
}

// 环节右边的小标签：做完了还在等结果的写「等结果」，收到通过的写「通过」，不再都叫「完成」
const stageTag = (st) => {
  if (st.status === 'done' && waiting.value.includes(st)) return { cls: 'wait', text: '已交·等结果' }
  if (st.status === 'done' && st.passed) return { cls: 'done', text: '通过' }
  return { cls: st.status || 'todo', text: statusLabel(st.status) }
}

// 通过：弹出小面板顺手填下一关
const passing = ref(null)

// 面接轮数事先不知道：在最终面接（或内定）前面再插一轮
const NUM = ['一', '二', '三', '四', '五', '六', '七', '八']
const hasInterview = computed(() => sel.value?.stages?.some((st) => /面接/.test(st.name)))
const addRound = () =>
  commit((selections) => {
    const stages = selections.find((s) => s.id === props.id).stages
    // 接着现在最大的那一轮往下数（「人事面談 → 二次面接」这种也不会重名）
    const max = Math.max(0, ...stages.map((st) => NUM.indexOf(st.name.match(/^([一二三四五六七八])次面接/)?.[1]) + 1))
    const name = `${NUM[Math.min(max, NUM.length - 1)]}次面接`
    let at = stages.findIndex((st) => /最终|最終/.test(st.name))
    if (at < 0) at = stages.findIndex((st) => /内々定|内定/.test(st.name))
    if (at < 0) at = stages.length
    stages.splice(at, 0, { id: uid(), name, status: 'todo', date: '', time: '', format: '', place: '', prep: '', memo: '' })
  })

const updateStage = (stageId, patch) =>
  commit((selections) => {
    const stages = selections.find((s) => s.id === props.id).stages
    const st = stages[originalIndex(stages, stageFrom)]
    if (st.id !== stageId) throw new Error('环节已变化，请重新打开。')
    const { status, ...rest } = patch
    Object.assign(st, rest)
    if (status) setStatus(st, status)
  })

// 编辑单个环节的时间、形式、地点、准备、面后记录
const editing = ref(null)
const picked = ref('')
let stageFrom
let editingFrom = ''
// moreOpen：从格子面板点「形式 / 地点…」进来的，直接展开「更多」
const moreOpen = ref(false)
const editStage = (st, open = false) => {
  moreOpen.value = open
  stageFrom = st
  editing.value = { ...st }
  editingFrom = JSON.stringify(editing.value)
}
// 「更多」里已经填了几项
const stageMoreFilled = (st) =>
  ['format', 'place', 'prep', 'memo'].filter((k) => String(st[k] ?? '').trim()).length + (st.images?.length ?? 0)
// 改了没保存就关掉时先问一下
const closeStage = () => {
  if (JSON.stringify(editing.value) === editingFrom || confirm('改的内容还没保存，确定关掉？')) editing.value = null
}
// 文本框跟着内容变高，长的准备事项不用在小框里滚
const rows = (text, min) => Math.min(Math.max(min, (text ?? '').split('\n').length + 1), 14)
const saveStage = async () => {
  if (editing.value.status === 'booked' && !(editing.value.date && editing.value.time)) return
  const { id, ...patch } = editing.value
  if (!patch.date) patch.time = ''
  if (await updateStage(id, patch)) editing.value = null
}
</script>

<template>
  <p v-if="!sel" class="state">找不到这条选考（可能已经删掉了）</p>
  <template v-else>
    <div class="detail-bar">
      <span />
      <button type="button" class="a-btn" @click="go(`/s/${sel.id}/edit`)">✎ 编辑</button>
    </div>

    <h2 class="detail-title">{{ company?.name }}</h2>
    <div class="detail-tags">
      <span v-if="sel.kind" class="tag" :class="`tag--${sel.kind}`">{{ sel.kind }}</span>
      <span v-if="sel.course" class="tag">{{ sel.course }}</span>
    </div>

    <!-- 下一步：最要紧的一件事放最上面 -->
    <div v-if="next" class="next" :class="`next--${dueTone(nextDays)}`">
      <div class="next__text">
        <span class="next__label">下一步</span>
        <b>{{ next.name }}</b>
        <span>{{ dateLabel(next.date) }} {{ next.time }} {{ verb(next) }}</span>
      </div>
      <span class="next__side">
        <span class="due" :class="`due--${dueTone(nextDays)}`">{{ dueLabel(nextDays) }}</span>
        <a v-if="isUrl(next.place)" :href="next.place" target="_blank" rel="noopener noreferrer" class="a-link">打开链接 ↗</a>
      </span>
    </div>
    <!-- 没有带日期的下一步时，也要一眼看出这条走到哪了 -->
    <div v-else class="next" :class="{ 'next--muted': current.state !== 'active' && !waiting.length }">
      <div class="next__text">
        <span class="next__label">{{ waiting.length ? '现在' : ({ ended: '已结束', finished: '已结束', empty: '还没设流程' }[current.state] ?? '现在') }}</span>
        <b>{{ status }}</b>
        <span v-if="current.state === 'active' && !waiting.length">还没定日期</span>
      </div>
      <span v-if="waiting.length" class="next__side next__acts">
        <button type="button" class="a-btn" :disabled="state.busy" @click="passing = { selId: sel.id, stageIds: waiting.map((st) => st.id) }">通过</button>
        <button type="button" class="a-btn" :disabled="state.busy" @click="settleWaiting(sel.id, waiting.map((st) => st.id), 'fail')">out</button>
      </span>
    </div>

    <!-- MyPage：每天要登录很多家，ID 一键复制 -->
    <div v-if="sel.mypage || sel.mypageId" class="mypage">
      <a v-if="isUrl(sel.mypage)" :href="sel.mypage" target="_blank" rel="noopener noreferrer" class="a-btn">MyPage ↗</a>
      <button v-if="sel.mypageId" type="button" class="a-btn" @click="copyId">
        {{ copied ? '已复制' : `复制 ID ${sel.mypageId}` }}
      </button>
    </div>

    <!-- 这家公司的企業分析入口 -->
    <button v-if="company" type="button" class="company-card" @click="go(`/c/${company.id}`)">
      <span class="company-card__head">
        <b>{{ company.name }}</b>
        <span>公司信息 ›</span>
      </span>
      <span v-if="company.priority || summary.length" class="company-card__body">
        {{ [company.priority && `志望度 ${company.priority}`, ...summary].filter(Boolean).join(' · ') }}
      </span>
      <span v-else class="company-card__body">{{ company.note?.trim() ? '有笔记，点进去看' : '还没填，点进去补充' }}</span>
    </button>

    <p class="section-label">选考进度（点格子改状态）</p>
    <p v-if="!sel.stages?.length" class="hint">
      还没设流程。<button type="button" class="a-link" @click="go(`/s/${sel.id}/edit`)">去添加环节</button>
    </p>
    <StageGrid v-else :selection="sel" addable @pick="picked = $event.id" @add="go(`/s/${sel.id}/edit`)" />
    <button v-if="hasInterview" type="button" class="a-link add-round" :disabled="state.busy" @click="addRound">＋ 再加一轮面接</button>
    <StageSheet :sel-id="sel.id" :stage-id="picked" @close="picked = ''" @more="picked = ''; editStage($event, true)" />

    <p v-if="sel.stages?.length" class="section-label">各环节的时间和记录（点名字展开）</p>
    <ol class="timeline">
      <li
        v-for="(st, i) in sel.stages"
        :key="st.id"
        :class="{
          'is-pass': st.status === 'done',
          'is-current': current.state === 'active' && i === current.index && stageTone(sel, i) === 'now',
          'is-next': stageTone(sel, i) === 'next',
          'is-ended': current.state === 'ended' && i === current.index,
        }"
      >
        <div class="timeline__row">
          <button type="button" class="timeline__name" @click="toggle(st, i)">
            {{ st.name }} <small>{{ isOpen(st, i) ? '▾' : '▸' }}</small>
          </button>
          <span class="timeline__date">{{ stageDate(st) }}</span>
          <span class="tag" :class="`tag--${stageTag(st).cls}`">{{ stageTag(st).text }}</span>
        </div>

        <div v-if="isOpen(st, i)" class="timeline__detail">
          <dl v-if="hasDetail(st)" class="kv">
            <template v-if="st.date"><dt>时间</dt><dd>{{ st.date }} {{ st.time }}</dd></template>
            <template v-if="st.doneAt && st.date"><dt>{{ statusLabel(st.status) }}</dt><dd>{{ st.doneAt }}</dd></template>
            <template v-if="st.format"><dt>形式</dt><dd>{{ st.format }}</dd></template>
            <template v-if="st.place">
              <dt>{{ isUrl(st.place) ? '链接' : '地点' }}</dt>
              <dd>
                <a v-if="isUrl(st.place)" :href="st.place" target="_blank" rel="noopener noreferrer" class="a-link">打开 ↗</a>
                <template v-else>{{ st.place }}</template>
              </dd>
            </template>
            <template v-if="st.prep"><dt>准备</dt><dd class="md" v-html="markdown(st.prep)" /></template>
            <template v-if="st.memo"><dt>记录</dt><dd class="md" v-html="markdown(st.memo)" /></template>
          </dl>
          <p v-else-if="!st.images?.length" class="hint">还没写时间和记录</p>
          <ImageList :model-value="st.images" />
          <button type="button" class="a-link" @click="editStage(st)">✎ 写时间 / 地点 / 记录</button>
        </div>
      </li>
    </ol>

    <template v-if="sel.mypage || sel.mypageId || sel.notes || sel.images?.length">
      <p class="section-label">这条选考的信息</p>
      <dl class="kv panel">
        <template v-if="sel.mypage">
          <dt>MyPage</dt>
          <dd><a v-if="isUrl(sel.mypage)" :href="sel.mypage" target="_blank" rel="noopener noreferrer" class="a-link">打开 ↗</a><span v-else>{{ sel.mypage }}</span></dd>
        </template>
        <template v-if="sel.mypageId"><dt>MyPage ID</dt><dd>{{ sel.mypageId }}</dd></template>
        <template v-if="sel.notes"><dt>备注</dt><dd><Fold :text="sel.notes" /></dd></template>
      </dl>
      <div style="margin-top: 10px"><ImageList :model-value="sel.images" /></div>
    </template>

    <PassDialog :pass="passing" @close="passing = null" />

    <EditDialog
      :open="!!editing"
      :title="editing?.name ?? ''"
      :busy="state.busy"
      @close="closeStage"
      @save="saveStage"
    >
      <template v-if="editing">
        <div class="field-row">
          <label class="field">
            <DateKind :meaning="dateMeaning(editing)" :booked="editing.status === 'booked'" @set="(k) => (editing.dateKind = k)" />
            <input v-model="editing.date" type="date" :required="editing.status === 'booked'" />
          </label>
          <label class="field field--narrow">
            <span>{{ editing.status === 'booked' ? '时间 *' : '时间' }}</span>
            <input v-model="editing.time" type="time" :disabled="!editing.date" :required="editing.status === 'booked'" />
          </label>
        </div>
        <div class="field">
          <span>状态</span>
          <div class="pills">
            <button
              v-for="o in stageStatuses"
              :key="o.key"
              type="button"
              :aria-pressed="(editing.status || 'todo') === o.key"
              @click="editing.status = o.key"
            >
              {{ o.label }}
            </button>
          </div>
        </div>
        <More label="形式、地点、准备、记录、图片" :filled="stageMoreFilled(editing)" :open="moreOpen">
        <div class="field">
          <span>形式</span>
          <div class="pills">
            <button
              v-for="f in ['线上', '线下']"
              :key="f"
              type="button"
              :aria-pressed="editing.format === f"
              @click="editing.format = editing.format === f ? '' : f"
            >
              {{ f }}
            </button>
          </div>
        </div>
        <label class="field">
          <span>会议链接 / 地点</span>
          <input v-model="editing.place" placeholder="https://… 或 地址" />
        </label>
        <label class="field">
          <span>要准备的</span>
          <textarea
            v-model="editing.prep"
            :rows="rows(editing.prep, 3)"
            placeholder="一行一条。这样开头会单独列出来：&#10;类型：GD&#10;内容：会社概要・逆質問&#10;服装：私服&#10;持ち物：筆記用具&#10;会社資料：https://…（末尾是网址的行会变成链接）"
          />
        </label>
        <MemoField v-model="editing.memo" label="记录（面试被问了什么、感觉如何、结果通知…）" :rows="rows(editing.memo, 4)" />
        <div class="field">
          <span>图片（截图、通知邮件等）</span>
          <ImageList v-model="editing.images" editable />
        </div>
        </More>
      </template>
    </EditDialog>
  </template>
</template>

<style scoped>
.add-round {
  display: inline-block;
  margin-top: 8px;
  font-size: 13px;
}

.next {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 14px;
  padding: 11px 14px;
  border: 1px solid var(--c-line);
  border-radius: 14px;
  background: var(--c-white);
}

.next--red { border-color: #f1b8b3; background: var(--c-red-bg); }
.next--orange { border-color: #f5cf98; background: var(--c-orange-bg); }
.next--past { color: var(--c-muted); background: var(--c-soft); }
.next--muted { color: var(--c-muted); background: transparent; }
.next__acts { flex-direction: row; gap: 6px; }

.next__text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
  font-size: 14px;
}

.next__label {
  font-size: 12px;
  color: var(--c-muted);
}

.next__side {
  display: grid;
  flex-shrink: 0;
  justify-items: end;
  gap: 4px;
}

.mypage {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.company-card {
  display: grid;
  gap: 4px;
  width: 100%;
  margin-top: 14px;
  padding: 11px 14px;
  border: 1px solid #c9dbf7;
  border-radius: 14px;
  background: var(--c-blue-bg);
  font: inherit;
  text-align: left;
  color: #173c73;
  cursor: pointer;
}

.company-card__head {
  display: flex;
  justify-content: space-between;
  font-size: 14px;
}

.company-card__head span {
  font-weight: 600;
}

.company-card__body {
  font-size: 13px;
}

.timeline {
  margin: 0 0 0 6px;
  padding: 0 0 0 16px;
  border-left: 2px solid var(--c-line);
  list-style: none;
}

.timeline li {
  position: relative;
  padding: 2px 0 10px;
}

.timeline li::before {
  content: '';
  position: absolute;
  top: 10px;
  left: -23px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #c4c0bb;
}

.timeline li.is-pass::before { background: #2e9d55; }
.timeline li.is-current::before { background: #3b78e7; box-shadow: 0 0 0 3px #d4e3fb; }
.timeline li.is-next::before { background: var(--c-white); box-shadow: inset 0 0 0 2px #a8a39d; }
.timeline li.is-ended::before { background: #d94848; }

.timeline__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.timeline__name {
  flex: 1;
  min-width: 0;
  padding: 4px 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 15px;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.is-current .timeline__name,
.is-next .timeline__name {
  font-weight: 600;
}

.timeline__name small {
  color: var(--c-muted);
}

.timeline__date {
  font-size: 12px;
  color: var(--c-muted);
}

.timeline__detail {
  display: grid;
  gap: 8px;
  justify-items: start;
  margin: 4px 0 4px;
  padding: 10px 12px;
  border: 1px solid var(--c-line);
  border-radius: 12px;
  background: var(--c-white);
}

.timeline__detail .kv {
  width: 100%;
  font-size: 13px;
  grid-template-columns: 5.5em 1fr;
}
</style>
