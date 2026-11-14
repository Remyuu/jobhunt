<script setup>
// 点「通过」：在等的环节记成通过，顺手把下一关的日期、时间填了（收到面试通知时一步搞定）
// 填了日期 + 时间 = 已经约好那天去（已预约）；只填日期 = 截止日 / 预约期限；都不填也行
import { computed, ref, watch } from 'vue'
import EditDialog from './EditDialog.vue'
import { commit, findSelection, setStatus, state } from './store'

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
watch(
  () => props.pass,
  () => {
    date.value = nextStage.value?.date ?? ''
    time.value = nextStage.value?.time ?? ''
    place.value = nextStage.value?.place ?? ''
  },
)

const save = async () => {
  const { selId, stageIds } = props.pass
  const nextId = nextStage.value?.id
  const ok = await commit((list) => {
    const s = list.find((x) => x.id === selId)
    s.stages.filter((st) => stageIds.includes(st.id)).forEach((st) => (st.passed = true))
    const st = s.stages.find((x) => x.id === nextId)
    if (!st) return
    if (date.value) {
      st.date = date.value
      st.time = time.value
      if (place.value.trim()) st.place = place.value.trim()
      if (time.value) setStatus(st, 'booked')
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
        <label v-if="date" class="field">
          <span>链接 / 地点（可不填）</span>
          <input v-model="place" placeholder="Zoom 链接、地址" />
        </label>
        <p class="hint" style="margin: 0">填了时间 = 已经约好那天去；只填日期 = 预约 / 提交的期限。还不知道就直接保存。</p>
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
