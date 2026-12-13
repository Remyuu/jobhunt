<script setup>
import { computed, ref } from 'vue'
import EditDialog from './EditDialog.vue'
import { dateMeaning, kinds, stagePresets } from './config'
import { commit, companyName, ensureCompany, progress, selections, setStatus, shortName, state, today, uid, waitingStages } from './store'

// 看邮件时快速记一笔：「哪家 · 什么事 · 几号几点 · 截止还是已预约」
// 选已有的选考就往里加（同名环节直接更新日期）；写新公司就新建一条选考
// day：日程里点了某天时，默认就记在那天
// bare：不显示自己的按钮（导航栏「＋」菜单里调用 start）
const props = defineProps({ day: { type: String, default: '' }, bare: { type: Boolean, default: false } })
const open = ref(false)
const form = ref(null)
const reset = () =>
  (form.value = { target: '', kind: '本選考', name: '', date: props.day || today(), time: '', mode: 'deadline', place: '' })

const label = (s) => `${companyName(s.companyId)} · ${s.kind}${s.course ? ` · ${s.course}` : ''}`
// 已经结束的流程不再作为快速录入的默认目标，防止新日程被隐藏或改写历史记录。
const available = computed(() => selections.value.filter((s) => {
  const p = progress(s)
  return p.state === 'active' || p.state === 'empty' || waitingStages(s, p).length
}))
const options = computed(() => available.value.map((s) => ({ s, label: label(s) })))
// 只写了公司名（「DYM」）也认：这家只有一条进行中的选考就用它，免得新建一家重复的公司
const sameCompany = computed(() => {
  const t = form.value?.target.trim().toLowerCase()
  if (!t) return []
  return available.value.filter((s) => [companyName(s.companyId), shortName(companyName(s.companyId))].some((n) => n.toLowerCase() === t))
})
const picked = computed(() => {
  const exact = options.value.find((o) => o.label === form.value?.target.trim())?.s
  if (exact) return exact
  const active = sameCompany.value.filter((s) => progress(s).state === 'active')
  return active.length === 1 ? active[0] : sameCompany.value.length === 1 ? sameCompany.value[0] : null
})
const stageNames = computed(() => [...new Set([...(picked.value?.stages ?? []).map((st) => st.name), ...stagePresets])])

const matching = computed(() => picked.value?.stages?.find((st) => st.name === form.value.name.trim() && st.status !== 'done'))
const resultDate = computed(() => dateMeaning({ name: form.value?.name }) === 'result')
const start = () => {
  reset()
  open.value = true
}
defineExpose({ start })

const save = async () => {
  const f = form.value
  const target = f.target.trim()
  const name = f.name.trim()
  if (!target || !name || !f.date || (f.mode === 'booked' && !f.time)) return
  const status = f.mode === 'booked' ? 'booked' : 'todo'
  const patch = { date: f.date, time: f.time, ...(f.place.trim() ? { place: f.place.trim() } : {}) }
  if (f.mode !== 'deadline' || !resultDate.value) patch.dateKind = f.mode === 'deadline' ? 'deadline' : 'event'
  const ok = await commit((list, companies) => {
    let sel = picked.value && list.find((s) => s.id === picked.value.id)
    if (!sel) {
      const now = new Date().toISOString()
      sel = { id: uid(), companyId: ensureCompany(companies, target), kind: f.kind, course: '', stages: [], mypage: '', mypageId: '', notes: '', createdAt: now, updatedAt: now }
      list.push(sel)
    }
    sel.stages ??= []
    const st = matching.value && sel.stages.find((x) => x.id === matching.value.id)
    if (st) {
      setStatus(st, status)
      Object.assign(st, patch)
      if (!patch.dateKind) delete st.dateKind
    } else sel.stages.push({ id: uid(), name, status, format: '', place: '', prep: '', memo: '', ...patch })
    sel.updatedAt = new Date().toISOString()
  })
  if (ok) open.value = false
}
</script>

<template>
  <button v-if="!bare" type="button" class="a-btn a-btn--solid" @click="start">＋ 记一件事</button>

  <EditDialog :open="open" title="记一件事" :busy="state.busy" @close="open = false" @save="save">
    <template v-if="form">
      <label class="field">
        <span>哪家（选已有的选考，或直接写新公司名）</span>
        <input v-model="form.target" list="quick-targets" required placeholder="例：DYM · 本選考" />
        <datalist id="quick-targets">
          <option v-for="o in options" :key="o.s.id" :value="o.label" />
        </datalist>
      </label>
      <p v-if="picked && form.target.trim() !== label(picked)" class="hint" style="margin-top: -8px">会记到：{{ label(picked) }}</p>
      <p v-else-if="!picked && sameCompany.length" class="hint" style="margin-top: -8px; color: var(--c-orange)">
        这家有好几条选考，从下拉列表里选一条（不选会新建一条）
      </p>
      <div v-if="form.target.trim() && !picked" class="field">
        <span>新选考的种类</span>
        <div class="pills">
          <button v-for="k in kinds" :key="k" type="button" :aria-pressed="form.kind === k" @click="form.kind = k">{{ k }}</button>
        </div>
      </div>
      <label class="field">
        <span>什么事</span>
        <input v-model="form.name" list="quick-stages" required placeholder="例：ES、一次面接、説明会" />
        <datalist id="quick-stages">
          <option v-for="n in stageNames" :key="n" :value="n" />
        </datalist>
      </label>
      <div class="field-row">
        <label class="field">
          <span>日期</span>
          <input v-model="form.date" type="date" required />
        </label>
        <label class="field field--narrow">
          <span>{{ form.mode === 'booked' ? '时间 *' : '时间（可不填）' }}</span>
          <input v-model="form.time" type="time" :required="form.mode === 'booked'" />
        </label>
      </div>
      <div class="field">
        <span>日期用途（日本时间）</span>
        <div class="pills">
          <button type="button" :aria-pressed="form.mode === 'deadline'" @click="form.mode = 'deadline'">{{ resultDate ? '出结果' : '截止日' }}</button>
          <button type="button" :aria-pressed="form.mode === 'event'" @click="form.mode = 'event'">举办日</button>
          <button type="button" :aria-pressed="form.mode === 'booked'" @click="form.mode = 'booked'">已预约</button>
        </div>
      </div>
      <label class="field">
        <span>链接 / 地点（可不填）</span>
        <input v-model="form.place" placeholder="Zoom 链接、MyPage、地址" />
      </label>
      <p v-if="matching" class="hint">已有「{{ form.name.trim() }}」，会更新它的日期和状态</p>
    </template>
  </EditDialog>
</template>
