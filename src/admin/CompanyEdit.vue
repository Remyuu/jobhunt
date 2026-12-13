<script setup>
import { computed, ref } from 'vue'
import CompanyFacts from './CompanyFacts.vue'
import { companyProfile } from './companyFacts'
import EyeIcon from './EyeIcon.vue'
import ImageList from './ImageList.vue'
import More from './More.vue'
import { companyFields, companySections, eventTypes, legacyLabels, priorities, templates, hiddenLegacy } from './config'
import { back, go, useLeaveGuard } from './router'
import { blankCompany, commit, companies, findCompany, selectionsOf, originalIndex, removeOriginal, state, today, uid } from './store'

// id 为空 = 新增公司
const props = defineProps({ id: { type: String, default: '' } })

const original = props.id ? findCompany(props.id) : null
const form = ref(
  original
    ? { hidden: [], events: [], fields: {}, ...JSON.parse(JSON.stringify(original)) }
    : { ...blankCompany(''), auto: false },
)
// 说明会记录改成一行：以前分开写的「对方」并进记录里
for (const e of form.value.events) {
  e.notes = [e.who, e.notes].filter((x) => x?.trim()).join(' · ').replace(/\s*\n\s*/g, ' / ')
  delete e.who
}
const release = useLeaveGuard(form)
const facts = computed(() => companyProfile(form.value, selectionsOf(props.id), today()))
const confirmation = ref('')
function fillFacts(values) {
  let count = 0
  for (const [key, value] of Object.entries(values)) {
    if (form.value.fields[key]?.trim() || isHidden(key)) continue
    form.value.fields[key] = value
    count++
  }
  confirmation.value = count ? `已填入 ${count} 项，保存后生效。` : '已保留原有内容。'
}

// 小眼睛：这家公司不需要的项目收起来，查看页也不显示（内容不会删）
const isHidden = (key) => form.value.hidden.includes(key)
const toggleHidden = (key) => {
  form.value.hidden = isHidden(key) ? form.value.hidden.filter((k) => k !== key) : [...form.value.hidden, key]
}
const sections = computed(() =>
  companySections.map((s) => ({
    ...s,
    shown: s.fields.filter((f) => !isHidden(f.key)),
    hidden: s.fields.filter((f) => isHidden(f.key)),
  })),
)

// 点选项：现在的值不在选项里（以前自己写的）也显示出来，选中状态
const optionList = (f) => {
  const v = form.value.fields[f.key]?.trim()
  return v && !f.options.includes(v) ? [v, ...f.options] : f.options
}
const writeOption = (f) => {
  const v = prompt(`「${f.label}」自己写：`, form.value.fields[f.key] ?? '')
  if (v !== null) form.value.fields[f.key] = v.trim()
}
const rows = (text) => Math.min(Math.max(2, (text ?? '').split('\n').length), 8)

// 以前项目里填过的内容
const legacy = computed(() => Object.keys(form.value.fields).filter((k) => !companyFields.some((f) => f.key === k) && !hiddenLegacy.includes(k) && form.value.fields[k]?.trim()))

const addEvent = () => form.value.events.push({ id: uid(), date: today(), type: eventTypes[0], notes: '' })
const removeEvent = (i) => form.value.events.splice(i, 1)

function unitHint(f) {
  const text = (form.value.fields[f.key] ?? '').normalize('NFKC').trim()
  if (!f.unit || !/^[\d.,〜~\-\s]*$/.test(text)) return ''
  if (f.key === 'founded' && /\D/.test(text)) return ''
  if (f.key === 'startingPay' && Number(text.replaceAll(',', '')) >= 10000) return '円'
  return f.unit
}

// 企業分析每个有内容的项目各算一项，再加记录和图片
const moreFilled = computed(
  () =>
    Object.values(form.value.fields ?? {}).filter((v) => String(v ?? '').trim()).length +
    (form.value.events?.length ?? 0) +
    (form.value.images?.length ?? 0),
)

const duplicate = computed(() => {
  const name = form.value.name.trim()
  return !!name && companies.value.some((c) => c.id !== form.value.id && c.name.trim() === name)
})

const save = async () => {
  const name = form.value.name.trim()
  if (!name || duplicate.value) return
  // 空的项目不存
  const fields = Object.fromEntries(Object.entries(form.value.fields).filter(([, v]) => v?.trim()))
  const record = { ...form.value, name, fields }
  const ok = await commit((selections, list) => {
    const i = originalIndex(list, original)
    if (i >= 0) list[i] = record
    else {
      list.push(record)
      // 新公司顺便建一条本選考（标准流程），之后在选考里改环节
      const now = new Date().toISOString()
      const stages = templates[0].stages.map((name) => ({ id: uid(), name, status: 'todo', date: '', time: '', format: '', place: '', prep: '', memo: '' }))
      selections.push({ id: uid(), companyId: record.id, kind: '本選考', course: '', stages, mypage: '', mypageId: '', notes: '', createdAt: now, updatedAt: now })
    }
  })
  if (!ok) return
  release()
  props.id ? back(`/c/${record.id}`) : go(`/c/${record.id}`, { replace: true })
}

const used = computed(() => (props.id ? selectionsOf(props.id).length : 0))
const remove = async () => {
  if (used.value) return alert(`这家公司还有 ${used.value} 条选考，先把选考删掉才能删公司`)
  if (!confirm(`删除「${form.value.name}」这家公司？`)) return
  if (!(await commit((_, list) => removeOriginal(list, original)))) return
  release()
  go('/c', { replace: true })
}
</script>

<template>
  <p v-if="id && !original" class="state">找不到这条记录，可能已经删除了。</p>
  <form v-else class="form" @submit.prevent="save">
    <div class="detail-bar">
      <button type="button" class="back" @click="back(id ? `/c/${id}` : '/c')">取消</button>
      <b>{{ id ? '编辑公司信息' : '新增公司' }}</b>
      <span />
    </div>

    <label class="field">
      <span>公司名 *</span>
      <input v-model="form.name" required />
    </label>
    <p v-if="duplicate" class="hint" style="margin-top: -8px; color: var(--c-red)">已经有同名的公司了</p>

    <div class="field">
      <span>志望度</span>
      <div class="pills">
        <button
          v-for="p in priorities"
          :key="p"
          type="button"
          :aria-pressed="form.priority === p"
          @click="form.priority = form.priority === p ? '' : p"
        >
          {{ p }}
        </button>
      </div>
    </div>

    <label class="field">
      <span>公司资料 / 自由笔记</span>
      <textarea v-model="form.note" rows="5" placeholder="粘贴公司简介、募集要項或说明会文字，即可自动提取。支持 Markdown。" />
    </label>
    <CompanyFacts :facts="facts" editable @fill="fillFacts" />
    <p v-if="confirmation" class="hint" role="status">{{ confirmation }}</p>
    <p class="hint">带 ✦ 的数据随资料更新。需要固定数值时可填入空项，或在下方手动填写。</p>
    <More label="手动填写、说明会记录、图片" :filled="moreFilled">
    <p class="hint hint--icon">
      <EyeIcon />点项目右边的眼睛，可以把这家公司用不上的项目隐藏；隐藏的项目还留在原位，再点一下就能打开（填过的内容不会删）
    </p>

    <details v-for="s in sections" :key="s.key" class="sec" :open="s.key === 'core' || s.key === 'basic'">
      <summary>
        {{ s.title }}
        <span class="sec__meta">
          已填 {{ s.shown.filter((f) => form.fields[f.key]?.trim()).length }}/{{ s.shown.length }}<template v-if="s.hidden.length"> · 隐藏 {{ s.hidden.length }}</template>
        </span>
      </summary>
      <!-- 左边项目名，右边输入；宽屏一行放两项。隐藏的项目留在原位变灰，点眼睛恢复 -->
      <div class="sec__body frows">
        <div v-for="f in s.fields" :key="f.key" class="frow" :class="{ 'is-off': isHidden(f.key), 'frow--wide': f.options?.length > 5 }">
          <label class="frow__label" :for="`f-${f.key}`">{{ f.label }}</label>
          <span v-if="isHidden(f.key)" class="frow__off">已隐藏<template v-if="form.fields[f.key]?.trim()">（有内容）</template></span>
          <textarea v-else-if="f.long" :id="`f-${f.key}`" v-model="form.fields[f.key]" class="input" :rows="rows(form.fields[f.key])" />
          <!-- 点选：再点一次取消；✎ 可以写选项以外的 -->
          <span v-else-if="f.options" class="opts">
            <button
              v-for="o in optionList(f)"
              :key="o"
              type="button"
              class="opt"
              :aria-pressed="form.fields[f.key] === o"
              @click="form.fields[f.key] = form.fields[f.key] === o ? '' : o"
            >
              {{ o }}
            </button>
            <button type="button" class="opt opt--write" title="自己写" @click="writeOption(f)">✎</button>
          </span>
          <span v-else class="frow__input">
            <input
              :id="`f-${f.key}`"
              v-model="form.fields[f.key]"
              class="input"
              :type="f.url ? 'url' : 'text'"
              :inputmode="f.url ? 'url' : f.unit && f.key !== 'founded' ? 'decimal' : null"
              :placeholder="f.url ? 'https://' : f.example ? `例：${f.example}` : null"
            />
            <span v-if="unitHint(f)" class="frow__unit">{{ unitHint(f) }}</span>
          </span>
          <button
            type="button"
            class="eye"
            :aria-label="isHidden(f.key) ? `显示「${f.label}」` : `隐藏「${f.label}」`"
            :title="isHidden(f.key) ? '显示' : '隐藏'"
            @click="toggleHidden(f.key)"
          >
            <EyeIcon :off="isHidden(f.key)" />
          </button>
        </div>
      </div>
    </details>

    <!-- 说明会·OB：一行一条，日期 + 类型 + 一句话 -->
    <details class="sec">
      <summary>说明会·OB 记录<span class="sec__meta">{{ form.events.length }} 条</span></summary>
      <div class="sec__body">
        <div v-for="(e, i) in form.events" :key="e.id" class="ev">
          <input v-model="e.date" type="date" class="input ev__date" aria-label="日期" />
          <select v-model="e.type" class="input ev__type" aria-label="类型">
            <option v-for="t in eventTypes.includes(e.type) ? eventTypes : [e.type, ...eventTypes]" :key="t">{{ t }}</option>
          </select>
          <input v-model="e.notes" class="input ev__note" placeholder="一句话：谁讲的、印象、听到的重点" aria-label="记录" />
          <button type="button" class="ev__del" aria-label="删除这条" @click="removeEvent(i)">×</button>
        </div>
        <button type="button" class="a-link" style="justify-self: start" @click="addEvent">＋ 记一条</button>
      </div>
    </details>

    <!-- 精简前的项目：填过的内容不删，在这里还能看、能改、能清空 -->
    <details v-if="legacy.length" class="sec">
      <summary>以前填的（这些项目已精简掉）<span class="sec__meta">{{ legacy.length }} 项</span></summary>
      <div class="sec__body frows">
        <div v-for="k in legacy" :key="k" class="frow frow--wide">
          <label class="frow__label" :for="`f-${k}`">{{ legacyLabels[k] ?? k }}</label>
          <textarea :id="`f-${k}`" v-model="form.fields[k]" class="input" :rows="rows(form.fields[k])" />
          <span />
        </div>
      </div>
    </details>

    <details class="sec">
      <summary>图片<span class="sec__meta">{{ form.images?.length ?? 0 }} 张</span></summary>
      <div class="sec__body">
        <p class="hint">说明会资料、网页截图等</p>
        <ImageList v-model="form.images" editable />
      </div>
    </details>
    </More>

    <div class="form-foot">
      <button v-if="id" type="button" class="a-danger" :disabled="state.busy" @click="remove">删除公司</button>
      <button type="submit" class="a-btn a-btn--solid" :disabled="state.busy">{{ state.busy ? '保存中…' : '保存' }}</button>
    </div>
  </form>
</template>

<style scoped>

.sec .field input,
.sec .field textarea,
.sec .field select {
  background: var(--c-cream);
}

.hint--icon {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.hint--icon svg {
  flex-shrink: 0;
  width: 15px;
  height: 15px;
  margin-top: 1px;
}

.frows {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  gap: 10px 28px;
}

.frow--wide {
  grid-column: 1 / -1;
}

.opts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 6px;
}

.opt {
  max-width: 100%;
  overflow: hidden;
  padding: 5px 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: 1px solid var(--c-line);
  border-radius: 999px;
  background: var(--c-white);
  font: inherit;
  font-size: 13px;
  color: var(--c-ink);
  cursor: pointer;
}

.opt[aria-pressed='true'] {
  border-color: var(--c-ink);
  background: var(--c-ink);
  color: var(--c-white);
}

.opt--write {
  color: var(--c-muted);
}

.ev {
  display: grid;
  grid-template-columns: 150px 110px minmax(0, 1fr) 32px;
  align-items: center;
  gap: 8px;
}

.ev .input {
  background: var(--c-cream);
}

.ev__del {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: none;
  font-size: 18px;
  color: var(--c-muted);
  cursor: pointer;
}

.form { grid-template-columns: minmax(0, 1fr); }
.form :deep(.more__body) { grid-template-columns: minmax(0, 1fr); }
/* 手机：日期和类型一行，记录占下一行 */
@media (max-width: 600px) {
  .ev {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px;
    padding-bottom: 8px;
    border-bottom: 1px dashed var(--c-line);
  }

  .ev__note {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}

.frow {
  display: grid;
  grid-template-columns: 6em minmax(0, 1fr) 32px;
  align-items: start; /* 选项多的行很高，项目名和眼睛对齐第一行 */
  gap: 10px;
}

.frow__label {
  padding-top: 12px;
  font-size: 13px;
  color: var(--c-muted);
  overflow-wrap: anywhere;
}

.frow .input {
  background: var(--c-cream);
}

.frow textarea {
  resize: vertical;
  line-height: 1.6;
}

/* 单位写在输入框里面靠右，所有输入框一样宽、右边对齐 */
.frow__input {
  position: relative;
  min-width: 0;
}

.frow__input .input:has(+ .frow__unit) {
  padding-right: 48px;
}

.frow__unit {
  position: absolute;
  top: 50%;
  right: 12px;
  font-size: 13px;
  color: var(--c-muted);
  transform: translateY(-50%);
  pointer-events: none;
}

.frow.is-off .frow__label {
  color: #b8b3ad;
  text-decoration: line-through;
}

.frow__off {
  padding-top: 13px;
  font-size: 12px;
  color: #b8b3ad;
}

.eye {
  display: grid;
  margin-top: 6px;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: none;
  color: #a19c96;
  cursor: pointer;
}

.eye:hover {
  background: var(--c-cream);
  color: var(--c-ink);
}

.frow.is-off .eye {
  color: var(--c-orange);
}

</style>
