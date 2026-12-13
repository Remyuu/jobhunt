<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import ImageList from './ImageList.vue'
import More from './More.vue'
import { defaultFlow, kinds, stagePresets, templates } from './config'
import { back, go, useLeaveGuard } from './router'
import { commit, companies, companyName, ensureCompany, findSelection, originalIndex, removeOriginal, state, uid } from './store'

// id 为空 = 新增；companyId 是从公司页点「新增选考」时带过来的；kind 是导航栏「＋」里选的种类
const props = defineProps({ id: { type: String, default: '' }, companyId: { type: String, default: '' }, kind: { type: String, default: '' } })

const newStage = (name) => ({ id: uid(), name, status: 'todo', date: '', time: '', format: '', place: '', prep: '', memo: '' })
// 新增时按种类带上默认流程（config.js 的 defaultFlow），之后随便删改
const flowOf = (kind) => (defaultFlow[kind] ?? []).map(newStage)
const startKind = kinds.includes(props.kind) ? props.kind : '本選考'

const original = props.id ? findSelection(props.id) : null
const form = ref(
  original
    ? { ...JSON.parse(JSON.stringify(original)), company: companyName(original.companyId) }
    : {
        company: props.companyId ? companyName(props.companyId) : '',
        kind: startKind,
        course: '',
        stages: flowOf(startKind),
        mypage: '',
        mypageId: '',
        notes: '',
      },
)
const release = useLeaveGuard(form)

// 「更多」里已经填了几项
const moreFilled = computed(
  () => ['course', 'mypage', 'mypageId', 'notes'].filter((k) => String(form.value[k] ?? '').trim()).length + (form.value.images?.length ?? 0),
)

const isNewCompany = computed(() => {
  const name = form.value.company.trim()
  return !!name && !companies.value.some((c) => c.name.trim() === name)
})

// 新增时换了种类：流程还是上一个种类的默认（没动过）就跟着换
const sameNames = (stages, kind) => stages.map((s) => s.name).join('|') === (defaultFlow[kind] ?? []).join('|')
watch(
  () => form.value.kind,
  (kind, prev) => {
    if (!original && sameNames(form.value.stages, prev)) form.value.stages = flowOf(kind)
  },
)
const has = (name) => form.value.stages.some((s) => s.name === name)
const togglePreset = (name) => {
  if (has(name)) form.value.stages = form.value.stages.filter((s) => s.name !== name || s.status !== 'todo' || s.date)
  else form.value.stages.push(newStage(name))
}
const custom = ref('')
const addCustom = () => {
  const name = custom.value.trim()
  if (name) form.value.stages.push(newStage(name))
  custom.value = ''
}
const applyTemplate = (t) => {
  if (form.value.stages.length && !confirm(`用「${t.name}」替换现在的流程？`)) return
  form.value.stages = t.stages.map(newStage)
}
const remove = (i) => form.value.stages.splice(i, 1)

// 环节块：按住拖动换顺序，轻点改名
const dragging = ref('')
const renaming = ref('')
let drag = null
const onDown = (e, st) => {
  if (renaming.value === st.id || e.target.closest('.stage__x')) return
  drag = { id: st.id, x: e.clientX, y: e.clientY, moved: false, over: null }
  e.currentTarget.setPointerCapture(e.pointerId)
}
const onMove = (e) => {
  if (!drag) return
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return
  drag.moved = true
  dragging.value = drag.id
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-stage]')
  // 只在进入另一个块时挪一次，避免宽度不同的块来回抖
  if (!el || el === drag.over) return
  drag.over = el
  const list = form.value.stages
  const from = list.findIndex((s) => s.id === drag.id)
  const to = list.findIndex((s) => s.id === el.dataset.stage)
  if (to < 0 || from === to) return
  list.splice(to, 0, list.splice(from, 1)[0])
}
const onUp = async () => {
  if (!drag) return
  const { id, moved } = drag
  drag = null
  dragging.value = ''
  if (moved) return
  renaming.value = id
  await nextTick()
  document.querySelector(`[data-stage="${id}"] input`)?.select()
}
const finishRename = (st) => {
  st.name = st.name.trim() || '未命名'
  renaming.value = ''
}
const showPresets = ref(!form.value.stages.length)

const save = async () => {
  const { company, ...data } = form.value
  if (!company.trim()) return
  const id = props.id || uid()
  const ok = await commit((selections, companies) => {
    const i = originalIndex(selections, original)
    const companyId = ensureCompany(companies, company)
    const record = { ...data, id, companyId, updatedAt: new Date().toISOString() }
    if (i >= 0) selections[i] = record
    else selections.push({ ...record, createdAt: record.updatedAt })
  })
  if (!ok) return
  release()
  props.id ? back(`/s/${id}`) : go(`/s/${id}`, { replace: true })
}

const remove_ = async () => {
  if (!confirm(`删除「${form.value.company}${form.value.kind ? ` · ${form.value.kind}` : ''}」这条选考？`)) return
  if (!(await commit((selections) => removeOriginal(selections, original)))) return
  release()
  go('/c', { replace: true })
}
</script>

<template>
  <p v-if="id && !original" class="state">找不到这条记录，可能已经删除了。</p>
  <form v-else class="form" @submit.prevent="save">
    <div class="detail-bar">
      <button type="button" class="back" @click="back(id ? `/s/${id}` : '/c')">取消</button>
      <b>{{ id ? '编辑选考' : '新增选考' }}</b>
      <span />
    </div>

    <label class="field">
      <span>公司 *</span>
      <input v-model="form.company" list="company-options" required placeholder="从已有公司里选，或直接输入新公司" />
      <datalist id="company-options">
        <option v-for="c in companies" :key="c.id" :value="c.name" />
      </datalist>
    </label>
    <p v-if="isNewCompany" class="hint" style="margin-top: -8px">新公司：保存后会在「公司」里自动建一张卡片</p>

    <div class="field">
      <span>种类</span>
      <div class="pills">
        <button v-for="k in kinds" :key="k" type="button" :aria-pressed="form.kind === k" @click="form.kind = k">{{ k }}</button>
      </div>
    </div>

    <div class="field">
      <span>选考流程（只放这家有的环节）</span>
      <ol v-if="form.stages.length" class="stages">
        <li
          v-for="(st, i) in form.stages"
          :key="st.id"
          :data-stage="st.id"
          class="stage"
          :class="{ 'is-dragging': dragging === st.id }"
          @pointerdown="onDown($event, st)"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
        >
          <span class="stage__n">{{ i + 1 }}</span>
          <input
            v-if="renaming === st.id"
            v-model="st.name"
            class="stage__input"
            :size="Math.max(st.name.length * 2, 4)"
            aria-label="环节名"
            @blur="finishRename(st)"
            @keydown.enter.prevent="finishRename(st)"
          />
          <span v-else>{{ st.name }}</span>
          <button type="button" class="stage__x" :aria-label="`删除「${st.name}」`" @click="remove(i)">✕</button>
        </li>
      </ol>
      <p v-if="form.stages.length > 1" class="hint">按住拖动换顺序，轻点改名</p>
      <button type="button" class="a-link" style="justify-self: start" @click="showPresets = !showPresets">
        {{ showPresets ? '收起' : '＋ 添加环节 / 套用模板' }}
      </button>
      <div v-if="showPresets" class="presets">
        <p class="hint">点一下加入（再点一下去掉）</p>
        <div class="pills">
          <button v-for="p in stagePresets" :key="p" type="button" :aria-pressed="has(p)" @click="togglePreset(p)">{{ p }}</button>
        </div>
        <div class="field-row">
          <input v-model="custom" class="input" placeholder="自己写一个，例：技術面接" @keydown.enter.prevent="addCustom" />
          <button type="button" class="a-btn" @click="addCustom">加入</button>
        </div>
        <p class="hint">或者一键套用模板（之后还能改）</p>
        <div class="pills">
          <button v-for="t in templates" :key="t.name" type="button" @click="applyTemplate(t)">{{ t.name }}</button>
        </div>
      </div>
      <p class="hint">各环节的日期、状态和面试记录，保存后在详情页里点环节填写</p>
    </div>

    <!-- 常用的只有公司、种类、流程；其余收在「更多」里（填过的会自动展开） -->
    <More label="职种、MyPage、备注、图片" :filled="moreFilled">
    <label class="field">
      <span>職種・コース</span>
      <input v-model="form.course" placeholder="例：技術職、夏インターン 5days" />
    </label>

    <label class="field">
      <span>MyPage 链接</span>
      <input v-model="form.mypage" type="url" inputmode="url" placeholder="https://" />
    </label>
    <label class="field">
      <span>MyPage ID</span>
      <input v-model="form.mypageId" autocomplete="off" />
    </label>
    <label class="field">
      <span>备注（支持 Markdown：# 标题、- 列表、**粗体**、[链接](https://…)）</span>
      <textarea v-model="form.notes" rows="6" />
    </label>
    <div class="field">
      <span>图片（截图、募集要项等）</span>
      <ImageList v-model="form.images" editable />
    </div>
    </More>

    <div class="form-foot">
      <button v-if="id" type="button" class="a-danger" :disabled="state.busy" @click="remove_">删除这条选考</button>
      <button type="submit" class="a-btn a-btn--solid" :disabled="state.busy">{{ state.busy ? '保存中…' : '保存' }}</button>
    </div>
  </form>
</template>

<style scoped>
.stages {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.stage {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 4px 5px 10px;
  border: 1px solid var(--c-line);
  border-radius: 10px;
  background: var(--c-white);
  font-size: 14px;
  color: var(--c-ink);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  /* 在块上拖动时不滚动页面 */
  touch-action: none;
}

.stage.is-dragging {
  border-color: var(--c-ink);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  opacity: 0.85;
  cursor: grabbing;
}

.stage__n {
  font-size: 11px;
  color: var(--c-muted);
}

.stage__input {
  width: auto;
  min-width: 3em;
  padding: 0 4px;
  border: none;
  border-bottom: 1px solid var(--c-ink);
  background: none;
  font: inherit;
  font-size: 16px;
  color: var(--c-ink);
  outline: none;
}

.stage__x {
  padding: 0 6px;
  border: none;
  background: none;
  font: inherit;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-muted);
  cursor: pointer;
}

.presets {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px dashed var(--c-line);
  border-radius: 12px;
}
</style>
