<script setup>
import { computed, ref } from 'vue'
import EditDialog from './EditDialog.vue'
import { kinds, stagePresets } from './config'
import { commit, companyName, ensureCompany, progress, selections, shortName, state, today, uid } from './store'

// 看邮件时快速记一笔：「哪家 · 什么事 · 几号几点 · 截止还是已预约」
// 选已有的选考就往里加（同名环节直接更新日期）；写新公司就新建一条选考
// day：日程里点了某天时，默认就记在那天
// bare：不显示自己的按钮（右下角「＋」菜单里调用 start）
const props = defineProps({ day: { type: String, default: '' }, bare: { type: Boolean, default: false } })
const open = ref(false)
const form = ref(null)
const reset = () =>
  (form.value = { target: '', kind: '本選考', name: '', date: props.day || today(), time: '', status: 'todo', place: '' })

const label = (s) => `${companyName(s.companyId)} · ${s.kind}${s.course ? ` · ${s.course}` : ''}`
const options = computed(() => selections.value.map((s) => ({ s, label: label(s) })))
// 只写了公司名（「DYM」）也认：这家只有一条进行中的选考就用它，免得新建一家重复的公司
const sameCompany = computed(() => {
  const t = form.value?.target.trim().toLowerCase()
  if (!t) return []
  return selections.value.filter((s) => [companyName(s.companyId), shortName(companyName(s.companyId))].some((n) => n.toLowerCase() === t))
})
const picked = computed(() => {
  const exact = options.value.find((o) => o.label === form.value?.target.trim())?.s
  if (exact) return exact
  const active = sameCompany.value.filter((s) => progress(s).state === 'active')
  return active.length === 1 ? active[0] : sameCompany.value.length === 1 ? sameCompany.value[0] : null
})
const stageNames = computed(() => [...new Set([...(picked.value?.stages ?? []).map((st) => st.name), ...stagePresets])])

const start = () => {
  reset()
  open.value = true
}
defineExpose({ start })

const save = async () => {
  const f = form.value
  const target = f.target.trim()
  const name = f.name.trim()
  if (!target || !name || !f.date || (f.status === 'booked' && !f.time)) return
  const patch = { date: f.date, time: f.time, status: f.status, ...(f.place.trim() ? { place: f.place.trim() } : {}) }
  const ok = await commit((list, companies) => {
    let sel = picked.value && list.find((s) => s.id === picked.value.id)
    if (!sel) {
      const now = new Date().toISOString()
      sel = { id: uid(), companyId: ensureCompany(companies, target), kind: f.kind, course: '', stages: [], mypage: '', mypageId: '', notes: '', createdAt: now, updatedAt: now }
      list.push(sel)
    }
    const st = sel.stages.find((x) => x.name === name)
    if (st) Object.assign(st, patch)
    else sel.stages.push({ id: uid(), name, format: '', place: '', prep: '', memo: '', ...patch })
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
        <span>新公司：种类</span>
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
          <span>{{ form.status === 'booked' ? '时间 *' : '时间（可不填）' }}</span>
          <input v-model="form.time" type="time" :required="form.status === 'booked'" />
        </label>
      </div>
      <div class="field">
        <span>这是</span>
        <div class="pills">
          <button type="button" :aria-pressed="form.status === 'todo'" @click="form.status = 'todo'">截止日（还没做）</button>
          <button type="button" :aria-pressed="form.status === 'booked'" @click="form.status = 'booked'">已预约的活动 / 面试</button>
        </div>
      </div>
      <label class="field">
        <span>链接 / 地点（可不填）</span>
        <input v-model="form.place" placeholder="Zoom 链接、MyPage、地址" />
      </label>
      <p v-if="picked && picked.stages.some((x) => x.name === form.name.trim())" class="hint">已有「{{ form.name.trim() }}」，会更新它的日期和状态</p>
    </template>
  </EditDialog>
</template>
