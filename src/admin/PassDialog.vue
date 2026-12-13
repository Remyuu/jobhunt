<script setup>
// 点「通过」：在等的环节记成通过，顺手把下一关的日期、时间填了（收到面试通知时一步搞定）
// 可以记带具体钟点的截止日。已预约的面试才按参加时间提醒。
import { computed, ref, watch } from 'vue'
import { dateMeaning } from './config'
import EditDialog from './EditDialog.vue'
import { commit, findSelection, originalIndex, setStatus, state } from './store'

// pass：{ selId, stageIds } 或 null
const props = defineProps({ pass: { type: Object, default: null } })
const emit = defineEmits(['close'])

const sel = computed(() => props.pass && findSelection(props.pass.selId))
// 下一关：在等的最后一个环节后面第一个没做的
const nextStage = computed(() => {
  if (!sel.value) return null
  const stages = sel.value.stages
  const last = Math.max(...props.pass.stageIds.map((id) => stages.findIndex((st) => st.id === id)))
  return stages.slice(last + 1).find((st) => st.status !== 'done') ?? null
})
const waitingNames = computed(() => (sel.value ? sel.value.stages.filter((st) => props.pass.stageIds.includes(st.id)).map((st) => st.name).join(' · ') : ''))

const date = ref('')
const time = ref('')
const place = ref('')
const booked = ref(false)
let original
watch(
  () => props.pass,
  () => {
    original = sel.value
    booked.value = !!nextStage.value && ['unbooked', 'event'].includes(dateMeaning(nextStage.value))
    date.value = nextStage.value?.date ?? ''
    time.value = nextStage.value?.time ?? ''
    place.value = nextStage.value?.place ?? ''
  },
)

const save = async () => {
  const { stageIds } = props.pass
  const nextId = nextStage.value?.id
  const ok = await commit((list) => {
    const s = list[originalIndex(list, original)]
    s.stages.filter((st) => stageIds.includes(st.id)).forEach((st) => (st.passed = true))
    const st = s.stages.find((x) => x.id === nextId)
    if (!st) return
    if (date.value) {
      st.date = date.value
      st.time = time.value
      if (place.value.trim()) st.place = place.value.trim()
      const attending = booked.value && !!time.value
      setStatus(st, attending ? 'booked' : 'todo')
      if (!attending && dateMeaning(st) !== 'result') st.dateKind = 'deadline'
    }
  })
  if (ok) emit('close')
}
</script>

<template>
  <EditDialog :open="!!sel" :title="sel ? '通过了 🎉' : ''" :busy="state.busy" @close="emit('close')" @save="save">
    <template v-if="sel">
      <p class="hint" style="margin: 0">「{{ waitingNames }}」记成通过。</p>
      <template v-if="nextStage">
        <p class="next-name">下一关：<b>{{ nextStage.name }}</b></p>
        <div class="field-row">
          <label class="field">
            <span>日期（知道了就填）</span>
            <input v-model="date" type="date" />
          </label>
          <label class="field field--narrow">
            <span>时间</span>
            <input v-model="time" type="time" :disabled="!date" />
          </label>
        </div>
        <div v-if="date && time" class="pills" role="group" aria-label="日期用途">
          <button type="button" :aria-pressed="!booked" @click="booked = false">截止时间</button>
          <button type="button" :aria-pressed="booked" @click="booked = true">已预约</button>
        </div>
        <label v-if="date" class="field">
          <span>链接 / 地点（可不填）</span>
          <input v-model="place" placeholder="Zoom 链接、地址" />
        </label>
        <p class="hint" style="margin: 0">只填日期会记为截止日。时间按日本时间填写，下一关还没定可以直接保存。</p>
      </template>
    </template>
  </EditDialog>
</template>

<style scoped>
.next-name {
  margin: 0;
  font-size: 15px;
}
</style>
