<script setup>
import { computed, ref } from 'vue'
import CompanyFacts from './CompanyFacts.vue'
import EditDialog from './EditDialog.vue'
import { companyProfile } from './companyFacts'
import AppealCard from './AppealCard.vue'
import Fold from './Fold.vue'
import ImageList from './ImageList.vue'
import StageGrid from './StageGrid.vue'
import StageSheet from './StageSheet.vue'
import { companyFields, companySections, fieldText, hiddenLegacy, legacyLabels, memoPhases } from './config'
import { markdown } from './markdown'
import { webLink } from './links'
import { go } from './router'
import { commit, findCompany, nextEvent, OFFER, originalIndex, progressLabel, selectionsOf, shortDate, state, today, uid } from './store'

const props = defineProps({ id: { type: String, required: true } })

const company = computed(() => findCompany(props.id))
const sels = computed(() => selectionsOf(props.id))
const facts = computed(() => companyProfile(company.value, sels.value, today()))
const pasting = ref(false)
const material = ref('')
const preview = computed(() => Object.values(companyProfile({ note: material.value, hidden: company.value.hidden }, [], today()))
  .filter((f) => f.value || f.conflict))
const closeMaterial = () => {
  if (material.value.trim() && !confirm('还没保存，放弃这段资料？')) return
  material.value = ''
  pasting.value = false
}
async function saveMaterial() {
  const text = material.value.trim()
  if (!text || state.busy) return
  if (await appendMemo(text, 'explore')) {
    material.value = ''
    pasting.value = false
  }
}
// 点了哪条选考的哪个环节（弹出改状态的面板）
const picked = ref(null)
// MyPage：各选考里记的登录页和 ID，去重后放在 HP 链接旁边，ID 一键复制
const mypages = computed(() => {
  const seen = new Set()
  return sels.value
    .filter((x) => x.mypage || x.mypageId)
    .map((x) => ({ url: webLink(x.mypage), id: x.mypageId?.trim() ?? '' }))
    .filter((m) => {
      const k = `${m.url}|${m.id}`
      return !seen.has(k) && seen.add(k)
    })
})
const copied = ref('')
const copyId = async (id) => {
  await navigator.clipboard.writeText(id)
  copied.value = id
  setTimeout(() => (copied.value = ''), 1500)
}
const hidden = computed(() => new Set(company.value.hidden ?? []))
const val = (f) => company.value.fields?.[f.key]?.trim() ?? ''
const fieldsOf = (key) => companySections.find((s) => s.key === key).fields.filter((f) => !hidden.value.has(f.key))

// 重点数据上移到概览。其余条件保留缺项，方便在说明会时补问。
const core = computed(() => fieldsOf('core')
  .filter((f) => !facts.value[f.key] || (!facts.value[f.key].value && !facts.value[f.key].conflict && !['startingPay', 'annualPay'].includes(f.key)))
  .map((f) => ({ ...f, value: val(f) && fieldText(f, val(f)) })))
const industry = computed(() => !hidden.value.has('industry') && company.value.fields?.industry?.trim())
// 其他项目、「我的看法」：只显示填了的
const filledOf = (key) => fieldsOf(key).filter((f) => val(f)).map((f) => ({ ...f, value: fieldText(f, val(f)) }))
const more = computed(() => filledOf('more').filter((f) => !facts.value[f.key]))
const mine = computed(() => filledOf('me'))

// 现在走到哪一关：最终面接/内定走到了 → 内定前；投了的选考有做完的环节 → ES・面试；否则 → 说明会・了解
const FINAL = /最終|最终/
const phase = computed(() => {
  const real = sels.value.filter((s) => s.kind !== 'イベント')
  const reached = (st, i, all) => st.status !== 'todo' || all[i - 1]?.status === 'done'
  if (real.some((s) => s.stages.some((st, i, all) => (FINAL.test(st.name) || OFFER.test(st.name)) && reached(st, i, all)))) return 'final'
  if (real.some((s) => s.stages.some((st) => st.status === 'done'))) return 'screen'
  return 'explore'
})

// 备忘：我写的、AI 写的都在这里，按阶段分三组。
// 以前的说明会记录算「我」，以前的笔记算「AI」，都放在第一组（原样保留，在编辑页改）
const groups = computed(() => {
  const c = company.value
  const list = [...(c.memos ?? [])].reverse().sort((x, y) => (y.date || '').localeCompare(x.date || ''))
  return memoPhases.map((p) => {
    const items = list.filter((m) => (m.phase || 'explore') === p.key)
    const events = p.key === 'explore' ? [...(c.events ?? [])].sort((x, y) => (y.date || '').localeCompare(x.date || '')) : []
    return { ...p, items, events, count: items.length + events.length }
  })
})

// 记一笔：默认记到现在这一关
const draft = ref('')
const draftPhase = ref('')
const saving = ref(false)
function appendMemo(text, phase) {
  const memo = { id: uid(), phase, by: 'me', date: today(), text }
  return commit((_, list) => {
    const c = list.find((x) => x.id === props.id)
    c.memos = [...(c.memos ?? []), memo]
  })
}
const addMemo = async () => {
  const text = draft.value.trim()
  if (!text || saving.value) return
  saving.value = true
  const ok = await appendMemo(text, draftPhase.value || phase.value)
  saving.value = false
  if (ok) draft.value = ''
}
// 改一条：清空再保存就是删掉
const editing = ref(null)
const editText = ref('')
const startEdit = (m) => {
  editing.value = m
  editText.value = m.text
}
const saveEdit = async () => {
  const text = editText.value.trim()
  if (!text && !confirm('内容清空了，删掉这条备忘？')) return
  const ok = await commit((_, list) => {
    const c = list.find((x) => x.id === props.id)
    const index = originalIndex(c.memos ?? [], editing.value)
    if (text) c.memos[index].text = text
    else c.memos.splice(index, 1)
  })
  if (ok) editing.value = null
}
const md = (d) => d?.slice(5).replace('-', '/') ?? ''

// 精简前的项目里填过的内容
const legacy = computed(() =>
  Object.entries(company.value.fields ?? {})
    .filter(([k, v]) => v?.trim() && !companyFields.some((f) => f.key === k) && !hiddenLegacy.includes(k))
    .map(([k, v]) => ({ key: k, label: legacyLabels[k] ?? k, value: v.trim() })),
)
const link = (key) => !hidden.value.has(key) && webLink(company.value.fields?.[key])
</script>

<template>
  <p v-if="!company" class="state">找不到这家公司（可能已经删掉了）</p>
  <template v-else>
    <header class="company-head">
      <div>
        <h2 class="detail-title">{{ company.name }}</h2>
        <div v-if="industry || company.priority" class="identity">
          <span v-if="industry">{{ industry }}</span>
          <span v-if="company.priority" class="tag">{{ company.priority }}</span>
        </div>
      </div>
      <div class="head-actions">
        <button class="a-btn" type="button" @click="go(`/c/${company.id}/edit`)">✎ 编辑</button>
        <button class="a-btn a-btn--solid" type="button" @click="pasting = true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6m-6 4h4" />
          </svg>粘贴资料
        </button>
      </div>
    </header>
    <div v-if="link('url') || link('recruitUrl') || mypages.length" class="detail-tags">
      <a v-if="link('url')" :href="link('url')" target="_blank" rel="noopener noreferrer" class="a-link">公司 HP ↗</a>
      <a v-if="link('recruitUrl')" :href="link('recruitUrl')" target="_blank" rel="noopener noreferrer" class="a-link">採用 HP ↗</a>
      <template v-for="m in mypages" :key="`${m.url}|${m.id}`">
        <a v-if="m.url" :href="m.url" target="_blank" rel="noopener noreferrer" class="a-link">MyPage ↗</a>
        <button v-if="m.id" type="button" class="a-link copy-id" @click="copyId(m.id)">{{ copied === m.id ? '已复制' : `复制 ID ${m.id}` }}</button>
      </template>
    </div>

    <CompanyFacts :facts="facts" class="overview" />
    <EditDialog :open="pasting" title="从资料提取公司信息" :busy="state.busy" :can-save="!!material.trim()" save-label="保存到公司备忘" @close="closeMaterial" @save="saveMaterial">
      <label class="field">
        <span>粘贴招聘简章、公司概要或说明会文字</span>
        <textarea v-model="material" rows="7" required placeholder="修士初任給 285,000円&#10;新卒年収 450万円&#10;従業員数 1,200名&#10;設立 2004年4月1日" />
      </label>
      <div aria-live="polite">
        <b v-if="preview.length">本段识别到 {{ preview.length }} 项</b>
        <p v-else-if="material.trim()" class="hint">暂时没找到明确的数值。可补上字段名和单位，或直接保存原文。</p>
        <dl v-if="preview.length" class="core">
          <div v-for="f in preview" :key="f.key" class="core__row">
            <dt>{{ f.label }}</dt>
            <dd>
              {{ f.conflict ? '多条数据待核对' : f.text }} {{ f.key === 'founded' ? '' : f.scope }}
              <small v-if="f.sub">{{ f.sub }}</small>
              <small v-if="facts[f.key].value && !facts[f.key].automatic">保留已填值</small>
            </dd>
          </div>
        </dl>
      </div>
      <p class="hint">原文保存在「说明会・了解」，并自动更新概览。已填值优先，资料不一致时可在编辑页选定。</p>
    </EditDialog>

    <h3 v-if="core.length" class="section-label">应聘与工作条件</h3>
    <dl v-if="core.length" class="panel core">
      <div v-for="f in core" :key="f.key" class="core__row">
        <dt>{{ f.label }}</dt>
        <dd :class="{ missing: !f.value }">{{ f.value || '待确认' }}</dd>
      </div>
    </dl>

    <!-- 公司概要：AI 整理的长笔记，直接摆出来（太长先露开头） -->
    <template v-if="company.note?.trim() || more.length">
      <p class="section-label">公司概要</p>
      <div class="panel">
        <dl v-if="more.length" class="kv">
          <template v-for="f in more" :key="f.key">
            <dt>{{ f.label }}</dt>
            <dd>{{ f.value }}</dd>
          </template>
        </dl>
        <Fold v-if="company.note?.trim()" :text="company.note" :class="{ 'note--gap': more.length }" />
      </div>
    </template>

    <!-- 选考：点进公司多半是想看选考走到哪了 -->
    <p class="section-label">这家公司的选考</p>
    <ul class="sels">
      <li v-for="s in sels" :key="s.id" class="card sel">
        <button type="button" class="card__row sel__head" @click="go(`/s/${s.id}`)">
          <span class="tag" :class="`tag--${s.kind}`">{{ s.kind }}</span>
          <span class="card__name">{{ s.course }}</span>
          <span class="card__sub">
            {{ nextEvent(s) ? `${nextEvent(s).name} ${shortDate(nextEvent(s).date, nextEvent(s).time)}` : progressLabel(s) }} ›
          </span>
        </button>
        <StageGrid v-if="s.stages?.length" :selection="s" @pick="picked = { sel: s.id, stage: $event.id }" />
      </li>
    </ul>
    <button type="button" class="a-link" @click="go(`/s/new?company=${company.id}`)">＋ 给这家公司新增选考</button>
    <StageSheet :sel-id="picked?.sel" :stage-id="picked?.stage" @close="picked = null" @more="go(`/s/${picked.sel}`)" />

    <p class="section-label">我看中这家的点</p>
    <AppealCard :company="company" />

    <!-- 备忘：随手记，按阶段分组；现在这一关展开 -->
    <p class="section-label">备忘</p>
    <form class="panel add" @submit.prevent="addMemo">
      <textarea v-model="draft" class="input" rows="2" placeholder="记下说明会信息，薪资、员工数等会自动提取" aria-label="新备忘" />
      <div class="add__bar">
        <select v-model="draftPhase" class="input add__phase" aria-label="记到哪一关">
          <option value="">记到现在这一关（{{ memoPhases.find((p) => p.key === phase).title }}）</option>
          <option v-for="p in memoPhases" :key="p.key" :value="p.key">{{ p.title }}</option>
        </select>
        <button type="submit" class="a-btn a-btn--solid" :disabled="!draft.trim() || saving">记下</button>
      </div>
    </form>

    <div class="secs">
      <details v-for="g in groups" :key="`${g.key}-${phase}`" class="sec memo" :class="{ 'is-now': g.key === phase }" :open="g.key === phase || null">
        <summary>
          <span>{{ g.title }}<small class="memo__hint">{{ g.hint }}</small></span>
          <span class="sec__meta">{{ g.key === phase ? '现在 · ' : '' }}{{ g.count ? `${g.count} 条` : '还没有' }}</span>
        </summary>
        <div class="sec__body memo__body">
          <p v-if="!g.count" class="missing">还没有备忘</p>
          <div v-for="m in g.items" :key="m.id" class="memo__item">
            <span class="who" :class="`who--${m.by}`">{{ m.by === 'ai' ? 'AI' : '我' }}</span>
            <div v-if="editing?.id === m.id" class="memo__text">
              <textarea v-model="editText" class="input" rows="3" aria-label="改备忘" />
              <div class="add__bar">
                <button type="button" class="a-btn" @click="editing = null">取消</button>
                <button type="button" class="a-btn a-btn--solid" @click="saveEdit">保存</button>
              </div>
            </div>
            <button v-else type="button" class="memo__text memo__btn" title="点一下修改" @click="startEdit(m)">
              <!-- eslint-disable-next-line vue/no-v-html -- markdown() 先整体转义再加标签 -->
              <span class="md" v-html="markdown(m.text)" />
              <small class="memo__date">{{ md(m.date) }}</small>
            </button>
          </div>
          <div v-for="e in g.events" :key="e.id" class="memo__item">
            <span class="who who--me">我</span>
            <div class="memo__text">
              {{ [e.type, e.who, e.notes].filter((x) => x?.trim()).join(' · ') }}
              <small class="memo__date">{{ md(e.date) }}</small>
            </div>
          </div>
        </div>
      </details>


      <details v-if="mine.length" class="sec">
        <summary>我的看法<span class="sec__meta">{{ mine.length }} 项</span></summary>
        <dl class="kv sec__body">
          <template v-for="f in mine" :key="f.key">
            <dt>{{ f.label }}</dt>
            <dd class="md" v-html="markdown(f.value)" />
          </template>
        </dl>
      </details>

      <details v-if="legacy.length" class="sec">
        <summary>以前填的<span class="sec__meta">{{ legacy.length }} 项</span></summary>
        <dl class="kv sec__body">
          <template v-for="x in legacy" :key="x.key">
            <dt>{{ x.label }}</dt>
            <dd class="md" v-html="markdown(x.value)" />
          </template>
        </dl>
      </details>

      <details v-if="company.images?.length" class="sec">
        <summary>图片<span class="sec__meta">{{ company.images.length }} 张</span></summary>
        <div class="sec__body"><ImageList :model-value="company.images" /></div>
      </details>
    </div>
  </template>
</template>

<style scoped>
.copy-id {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  cursor: pointer;
}

.note--gap {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--c-line);
}

.company-head, .identity, .head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.company-head { justify-content: space-between; gap: 14px; }
.company-head > div:first-child { min-width: 0; flex: 1 1 280px; }
.company-head .detail-title { font-size: clamp(23px, 3vw, 29px); overflow-wrap: anywhere; }
.identity { color: var(--c-muted); font-size: 13px; margin-top: 6px; }
.identity .tag { color: #915407; background: #fff2db; border-color: #f3dfbf; }
.head-actions .a-btn { min-height: 38px; }
.head-actions .a-btn--solid { background: #184f45; border-color: #184f45; gap: 6px; }
.head-actions .a-btn--solid:hover { background: #0b3c32; }
.detail-tags { gap: 6px 18px; margin-top: 10px; }
.detail-tags .a-link { color: #126251; font-size: 13px; }
.overview { margin-top: 20px; }
.section-label { font-size: 16px; letter-spacing: 0; color: var(--c-ink); font-weight: 650; }
.core__row small { display: block; color: var(--c-muted); }
/* 关键项目：手机一列，宽一点两列 */
.core {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  column-gap: 20px;
  margin: 8px 0 0;
  padding: 6px 14px;
  font-size: 14px;
}

@media (min-width: 760px) {
  .core {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.core__row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--c-line);
}

.core__row:last-child {
  border-bottom: none;
}

@media (min-width: 760px) {
  .core__row:nth-last-child(2):nth-child(odd) {
    border-bottom: none;
  }
}

.core__row dt {
  flex-shrink: 0;
  color: var(--c-muted);
}

.core__row dd {
  margin: 0;
  min-width: 0;
  text-align: right;
  overflow-wrap: anywhere;
}

.add {
  display: grid;
  gap: 8px;
}

.add__bar {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  align-items: center;
}

.add__phase {
  flex: 1;
  min-width: 0;
  font-size: 13px;
}

.memo.is-now {
  box-shadow: 0 0 0 2px var(--c-blue);
}

.memo__hint {
  margin-left: 8px;
  font-size: 12px;
  font-weight: 400;
  color: var(--c-muted);
}

.memo__body {
  gap: 0;
}

.memo__item {
  display: flex;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--c-line);
  font-size: 14px;
}

.who {
  flex-shrink: 0;
  height: fit-content;
  padding: 1px 7px;
  border-radius: 6px;
  font-size: 11px;
  background: var(--c-line);
  color: var(--c-muted);
}

.who--me {
  background: var(--c-blue-bg);
  color: var(--c-blue);
}

.memo__text {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 6px;
  overflow-wrap: anywhere;
}

.memo__btn {
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.memo__date {
  font-size: 11px;
  color: var(--c-muted);
}

.missing {
  color: var(--c-muted);
}

.empty {
  margin-top: 20px;
  font-size: 14px;
  color: var(--c-muted);
}

.sels {
  display: grid;
  gap: 8px;
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
}

/* 进度文字长的时候换到下一行，不把卡片撑出屏幕 */
.sels .card {
  width: 100%;
  min-width: 0;
  text-align: left;
}

.sels .card__row {
  flex-wrap: wrap;
}

.sel {
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  cursor: default;
}

.sel__head {
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}

.sels .card__name {
  flex-basis: 8em;
}

</style>
