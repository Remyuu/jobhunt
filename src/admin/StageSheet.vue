<script setup>
// 点环节格子弹出的面板：一下改状态、日期 + 写两句记录；形式、地点、准备这些去「更多」里写
import { computed, ref, watch } from 'vue'
import EditDialog from './EditDialog.vue'
import { dateMeaning, hasResult } from './config'
import { commit, findSelection, setStatus, state } from './store'

const props = defineProps({ selId: { type: String, default: '' }, stageId: { type: String, default: '' } })
const emit = defineEmits(['close', 'more'])

const stage = computed(() => findSelection(props.selId)?.stages.find((s) => s.id === props.stageId))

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
const snapshot = () => [pick.value, memo.value, date.value, time.value].join('\u0000')
let from = ''
watch(
  stage,
  (st) => {
    if (!st || from) return
    pick.value = optionOf(st)
    memo.value = st.memo ?? ''
    date.value = st.date ?? ''
    time.value = st.time ?? ''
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
const reset = () => (from = '')

const close = () => {
  if (snapshot() !== from && !confirm('改的内容还没保存，确定关掉？')) return
  reset()
  emit('close')
}

const mutate = (fn) =>
  commit((selections) => {
    const sel = selections.find((s) => s.id === props.selId)
    fn(sel, sel.stages.find((x) => x.id === props.stageId))
  })

const save = async () => {
  if (pick.value === 'booked' && !(date.value && time.value)) return
  const ok = await mutate((sel, st) => {
    const k = pick.value
    setStatus(st, k === 'wait' || k === 'pass' ? 'done' : k)
    if (k === 'pass') st.passed = true
    else delete st.passed
    st.memo = memo.value
    // 日期、时间：只在改了的时候写回，没改的原样不动
    const t = date.value ? time.value : ''
    if (date.value !== (st.date ?? '')) st.date = date.value
    if (t !== (st.time ?? '')) st.time = t
  })
  if (!ok) return
  reset()
  emit('close')
}

const remove = async () => {
  if (!confirm(`删除「${stage.value.name}」这个环节？`)) return
  if (!(await mutate((sel, st) => sel.stages.splice(sel.stages.indexOf(st), 1)))) return
  reset()
  emit('close')
}

const more = () => {
  const st = stage.value
  if (snapshot() !== from && !confirm('这里改的还没保存，先不管它？')) return
  reset()
  emit('more', st)
}
</script>

<template>
  <EditDialog :open="!!stage" :title="stage?.name ?? ''" can-delete :busy="state.busy" @close="close" @save="save" @delete="remove">
    <template v-if="stage">
      <!-- 已预约的一定要写参加的日期和时间 -->
      <div class="field-row">
        <label class="field">
          <span>{{ pick === 'booked' ? '参加日期 *' : '日期（截止日 / 举办日）' }}</span>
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
      <label class="field">
        <span>记录</span>
        <textarea v-model="memo" rows="4" placeholder="面试被问了什么、感觉如何、结果通知…" />
      </label>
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
  color: var(--c-cream);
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
</style>
