<script setup>
import { ref } from 'vue'
import { back, go, useLeaveGuard } from './router'
import { commitMemos, state, uid } from './store'

const props = defineProps({ id: { type: String, default: '' } })
const old = state.snap.memos.find((m) => m.id === props.id)
const form = ref({ title: '', body: '', ...old })
const release = useLeaveGuard(form)

const save = async () => {
  if (!form.value.title.trim() && !form.value.body.trim()) return
  const now = new Date().toISOString()
  const memo = { ...form.value, id: props.id || uid(), createdAt: form.value.createdAt ?? (props.id ? undefined : now), updatedAt: now }
  const ok = await commitMemos((list) => {
    const i = list.findIndex((m) => m.id === memo.id)
    if (i >= 0) list[i] = memo
    else list.push(memo)
  })
  if (!ok) return
  release()
  props.id ? back(`/m/${memo.id}`) : go(`/m/${memo.id}`, { replace: true })
}

const remove = async () => {
  if (!confirm(`删除「${form.value.title || '无标题'}」？`)) return
  if (!(await commitMemos((list) => list.splice(list.findIndex((m) => m.id === props.id), 1)))) return
  release()
  go('/m', { replace: true })
}
</script>

<template>
  <p v-if="id && !old" class="state">找不到这条备忘（可能已经删掉了）</p>
  <form v-else class="form" @submit.prevent="save">
    <div class="detail-bar">
      <button type="button" class="back" @click="back(id ? `/m/${id}` : '/m')">取消</button>
      <b>{{ id ? '编辑备忘' : '新备忘' }}</b>
      <span />
    </div>
    <label class="field">
      <span>标题</span>
      <input v-model="form.title" />
    </label>
    <label class="field">
      <span>内容</span>
      <textarea v-model="form.body" rows="14" />
    </label>
    <p class="hint" style="margin-top: -8px; text-align: right">{{ form.body.length }} 字</p>
    <div class="form-foot">
      <button v-if="id" type="button" class="a-danger" :disabled="state.busy" @click="remove">删除</button>
      <button type="submit" class="a-btn a-btn--solid" :disabled="state.busy">{{ state.busy ? '保存中…' : '保存' }}</button>
    </div>
  </form>
</template>
