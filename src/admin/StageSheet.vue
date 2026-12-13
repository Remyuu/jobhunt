<script setup>
// 点环节格子弹出的面板：一下改状态、日期 + 写两句记录；形式、地点、准备这些去「更多」里写
// 最上面是「参加信息」：参加链接（Zoom / Teams / Meet…）一键打开；邮件要点按 类型 / 内容 / 服装 / 带的东西 / 链接 / 其他 分开放；时间过了就收起来
import { computed, ref, shallowRef, watch } from 'vue'
import DateKind from './DateKind.vue'
import EditDialog from './EditDialog.vue'
import MemoField from './MemoField.vue'
import { dateMeaning, hasResult } from './config'
import { meetingApp, webLink } from './links'
import { markdown } from './markdown'
import { parsePrep } from './prep'
import { commit, findSelection, originalIndex, setStatus, state, today } from './store'

const props = defineProps({ selId: { type: String, default: '' }, stageId: { type: String, default: '' } })
const emit = defineEmits(['close', 'more'])

// 保留打开面板时的原记录。409 替换快照后仍可复制草稿，也能阻止覆盖或误删其他环节。
const stage = shallowRef()
watch(
  () => [props.selId, props.stageId],
  ([selId, stageId]) => (stage.value = findSelection(selId)?.stages?.find((st) => st.id === stageId)),
  { immediate: true },
)

// 参加信息：地点是网址就做成按钮，按网址认出是哪种会议
const link = computed(() => webLink(stage.value?.place))
const linkLabel = computed(() => {
  const u = link.value
  const app = meetingApp(u)
  if (app) return `进 ${app}`
  if (/mypage|axol\.jp|i-webs\.jp|e2r\.jp/i.test(u)) return '打开 MyPage'
  return '打开链接'
})
const info = computed(() => parsePrep(stage.value?.prep ?? '', { name: stage.value?.name, place: stage.value?.place ?? '' }))
// 一块一块往下排：[图标, 标题, 条目]
const rows = computed(() =>
  [
    ['💬', '内容', info.value.topic],
    ['👔', '服装', info.value.dress],
    ['🎒', '带的', info.value.bring],
  ].filter(([, , list]) => list.length),
)
// 原邮件的链接前面放个信封
const linkOf = (l) => {
  const mail = /^原邮件[：:]?/.test(l.label) || /mail\.google\.com/.test(l.url)
  return { icon: mail ? '✉' : '🔗', text: l.label.replace(/^原邮件[：:]\s*/, '') || '原邮件' }
}
const hasInfo = computed(() => !!(stage.value?.place?.trim() || stage.value?.prep?.trim() || info.value.types.length))
// 日子过了、或者已经参加完：参加信息默认收起（还能点开看），直接看到下面的记录
const past = computed(() => (!!stage.value?.date && stage.value.date < today()) || stage.value?.status === 'done')

// 「完成」拆成「等结果」「通过」两个（有合否的环节才拆），对应 status=done + passed
const options = computed(() => [
  { key: 'todo', label: '未开始', icon: '○' },
  { key: 'booked', label: '已预约', icon: '◷' },
  ...(stage.value && hasResult(stage.value)
    ? [
        { key: 'wait', label: '等结果', icon: '⏳' },
        { key: 'pass', label: '通过', icon: '✓' },
      ]
    : [{ key: 'pass', label: '完成', icon: '✓' }]),
  { key: 'fail', label: 'out', icon: '✕' },
  { key: 'decline', label: '辞退', icon: '−' },
  { key: 'missed', label: '错过', icon: '⌀' },
])
const optionOf = (st) => (st.status === 'done' ? (hasResult(st) && !st.passed ? 'wait' : 'pass') : st.status || 'todo')

const pick = ref('todo')
const memo = ref('')
const date = ref('')
const time = ref('')
const dateKind = ref('')
const snapshot = () => [pick.value, memo.value, date.value, time.value, dateKind.value].join('\u0000')
// 按现在选的状态和手动标的截止 / 举办，这个日期是什么意思
const meaning = computed(() =>
  stage.value ? dateMeaning({ ...stage.value, status: pick.value === 'booked' ? 'booked' : 'todo', dateKind: dateKind.value }) : 'deadline',
)
let from = ''
watch(
  stage,
  (st) => {
    if (!st) return
    pick.value = optionOf(st)
    memo.value = st.memo ?? ''
    date.value = st.date ?? ''
    time.value = st.time ?? ''
    dateKind.value = st.dateKind ?? ''
    from = snapshot()
  },
  { immediate: true },
)
// 原来的日期是「预约截止日」的，点成「已预约」时清空，让人填参加的日子；点回去就还原
watch(pick, (k, old) => {
  const st = stage.value
  if (!st || dateMeaning(st) !== 'unbooked') return
  if (k === 'booked') [date.value, time.value] = ['', '']
  else if (old === 'booked') [date.value, time.value] = [st.date ?? '', st.time ?? '']
})
// 日期清空了，时间也一起清掉（没有日期的时间没意义）
watch(date, (d) => d || (time.value = ''))

const close = () => {
  if (snapshot() !== from && !confirm('改的内容还没保存，确定关掉？')) return
  emit('close')
}

const mutate = (fn) =>
  commit((selections) => {
    const sel = selections.find((s) => s.id === props.selId)
    if (!sel) throw new Error('该选考已被删除。')
    fn(sel, sel.stages[originalIndex(sel.stages, stage.value)])
  })

const save = async () => {
  if (pick.value === 'booked' && !(date.value && time.value)) return
  const ok = await mutate((sel, st) => {
    const k = pick.value
    if (dateKind.value) st.dateKind = dateKind.value
    setStatus(st, k === 'wait' || k === 'pass' ? 'done' : k)
    if (k === 'pass' && hasResult(st)) st.passed = true
    else delete st.passed
    st.memo = memo.value
    // 日期、时间：只在改了的时候写回，没改的原样不动
    const t = date.value ? time.value : ''
    if (date.value !== (st.date ?? '')) st.date = date.value
    if (t !== (st.time ?? '')) st.time = t
  })
  if (!ok) return
  emit('close')
}

const remove = async () => {
  if (!confirm(`删除「${stage.value.name}」这个环节？`)) return
  if (!(await mutate((sel, st) => sel.stages.splice(sel.stages.indexOf(st), 1)))) return
  emit('close')
}

const more = () => {
  const st = stage.value
  if (snapshot() !== from && !confirm('这里改的还没保存，先不管它？')) return
  emit('more', st)
}
</script>

<template>
  <EditDialog :open="!!stage" :title="stage?.name ?? ''" can-delete :busy="state.busy" @close="close" @save="save" @delete="remove">
    <template v-if="stage">
      <details v-if="hasInfo" class="info" :open="!past">
        <summary class="info__head">
          参加信息<span v-for="t in info.types" :key="t" class="info__type">{{ t }}</span
          ><span v-if="stage.format" class="tag">{{ stage.format }}</span><span v-if="past" class="info__past">已过</span>
        </summary>
        <a v-if="link" :href="link" target="_blank" rel="noopener noreferrer" class="info__go" :class="{ 'info__go--past': past }">
          {{ linkLabel }} ↗
        </a>
        <p v-else-if="stage.place?.trim()" class="info__place">📍 {{ stage.place }}</p>
        <dl v-if="rows.length" class="info__rows">
          <div v-for="[icon, title, list] in rows" :key="title" class="info__row">
            <dt><span aria-hidden="true">{{ icon }}</span>{{ title }}</dt>
            <dd>
              <div v-for="(x, i) in list" :key="i" class="md" v-html="markdown(x)" />
            </dd>
          </div>
        </dl>
        <div v-if="info.links.length" class="info__links">
          <a v-for="l in info.links" :key="l.url" :href="l.url" target="_blank" rel="noopener noreferrer" class="info__link">
            <span aria-hidden="true">{{ linkOf(l).icon }}</span><span class="info__link-text">{{ linkOf(l).text }}</span><span aria-hidden="true">↗</span>
          </a>
        </div>
        <template v-if="info.other">
          <p class="info__sub">其他要点</p>
          <div class="md info__prep" v-html="markdown(info.other)" />
        </template>
      </details>
      <!-- 已预约的一定要写参加的日期和时间 -->
      <div class="field-row">
        <label class="field">
          <DateKind :meaning="meaning" :booked="pick === 'booked'" @set="(k) => (dateKind = k)" />
          <input v-model="date" type="date" :required="pick === 'booked'" />
        </label>
        <label class="field field--narrow">
          <span>{{ pick === 'booked' ? '时间 *' : '时间' }}</span>
          <input v-model="time" type="time" :disabled="!date" :required="pick === 'booked'" />
        </label>
      </div>
      <div class="opts">
        <button
          v-for="o in options"
          :key="o.key"
          type="button"
          class="opt"
          :class="`opt--${o.key}`"
          :aria-pressed="pick === o.key"
          @click="pick = o.key"
        >
          <span class="opt__icon">{{ o.icon }}</span>{{ o.label }}
        </button>
      </div>
      <MemoField v-model="memo" :rows="4" placeholder="面试被问了什么、感觉如何、结果通知…" />
      <button type="button" class="a-link more" @click="more">✎ 形式 / 地点 / 准备 / 图片 ›</button>
    </template>
  </EditDialog>
</template>

<style scoped>
.opts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.opt {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 11px 4px;
  border: 1px solid var(--c-line);
  border-radius: 12px;
  background: var(--c-white);
  font: inherit;
  font-size: 14px;
  color: var(--c-ink);
  cursor: pointer;
}

.opt__icon {
  font-size: 13px;
  color: var(--c-muted);
}

.opt[aria-pressed='true'] {
  border-color: var(--c-ink);
  background: var(--c-ink);
  color: #fff;
}

.opt[aria-pressed='true'] .opt__icon {
  color: inherit;
}

.opt--pass[aria-pressed='true'] { border-color: #2e9d55; background: #2e9d55; color: #fff; }
.opt--wait[aria-pressed='true'] { border-color: #e8a317; background: #e8a317; color: #fff; }
.opt--booked[aria-pressed='true'] { border-color: #3b78e7; background: #3b78e7; color: #fff; }
.opt--fail[aria-pressed='true'] { border-color: #d94848; background: #d94848; color: #fff; }

.more {
  justify-self: start;
}

/* 参加信息：链接按钮 + 邮件要点 */
.info {
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--c-blue-bg);
}

.info__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-blue);
  list-style: none;
  cursor: pointer;
}

.info__head::-webkit-details-marker {
  display: none;
}

.info__head::after {
  content: '›';
  margin-left: auto;
  font-size: 18px;
  font-weight: 400;
  line-height: 1;
  transition: transform 0.15s;
}

.info[open] > .info__head::after {
  transform: rotate(90deg);
}

.info__past {
  font-weight: 400;
  color: var(--c-muted);
}

.info__go {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 10px;
  padding: 11px;
  border-radius: 12px;
  background: var(--c-blue);
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  color: #fff;
}

.info__go--past {
  background: var(--c-white);
  color: var(--c-blue);
}

.info__place {
  margin-top: 8px;
  font-size: 14px;
  overflow-wrap: anywhere;
}

.info__type {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--c-blue);
  font-size: 12px;
  font-weight: 600;
  color: #fff;
}

.info__rows {
  display: grid;
  gap: 8px;
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--c-white);
}

.info__row {
  display: grid;
  grid-template-columns: 4.2em minmax(0, 1fr);
  gap: 8px;
  font-size: 14px;
}

.info__row dt {
  display: flex;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  line-height: 22px;
  color: var(--c-muted);
}

.info__row dd {
  display: grid;
  gap: 2px;
  margin: 0;
  line-height: 22px;
  overflow-wrap: anywhere;
}

.info__links {
  display: grid;
  gap: 6px;
  margin-top: 10px;
}

.info__link {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 12px;
  background: var(--c-white);
  font-size: 14px;
  text-decoration: none;
  color: var(--c-blue);
}

.info__link-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.info__sub {
  margin: 12px 0 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--c-muted);
}

.info__prep {
  font-size: 13px;
  overflow-wrap: anywhere;
}
</style>
