<script setup>
import { computed, ref } from 'vue'
import AppealCard from './AppealCard.vue'
import Fold from './Fold.vue'
import ImageList from './ImageList.vue'
import StageGrid from './StageGrid.vue'
import StageSheet from './StageSheet.vue'
import { companyFields, companySections, fieldText, hiddenLegacy, legacyLabels } from './config'
import { markdown } from './markdown'
import { go } from './router'
import { findCompany, nextEvent, progressLabel, selectionsOf, shortDate } from './store'

const props = defineProps({ id: { type: String, required: true } })

const company = computed(() => findCompany(props.id))
const sels = computed(() => selectionsOf(props.id))
// 点了哪条选考的哪个环节（弹出改状态的面板）
const picked = ref(null)

// 公司信息的几块（基本信息、待遇、留学生·技术）：没填的也列出来，显示「待确认」，
// 说明会、面试时看着空的地方去问，不会以为信息已经齐了。
// 「我的看法」是自己写的，只显示填了的。被「小眼睛」隐藏的项目都不显示。
const sections = computed(() => {
  const c = company.value
  const hidden = new Set(c.hidden ?? [])
  return companySections
    .map((s) => {
      const items = s.fields
        .filter((f) => !hidden.has(f.key) && !['url', 'recruitUrl', 'appeal'].includes(f.key))
        .map((f) => {
          const v = c.fields?.[f.key]?.trim()
          return { ...f, value: v ? fieldText(f, v) : '', missing: !v }
        })
        .filter((f) => s.key !== 'me' || !f.missing)
      return { ...s, items, filled: items.filter((f) => !f.missing).length }
    })
    .filter((s) => s.filled || s.key !== 'me')
})
const events = computed(() => [...(company.value.events ?? [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')))
// 精简前的项目里填过的内容
const legacy = computed(() =>
  Object.entries(company.value.fields ?? {})
    .filter(([k, v]) => v?.trim() && !companyFields.some((f) => f.key === k) && !hiddenLegacy.includes(k))
    .map(([k, v]) => ({ key: k, label: legacyLabels[k] ?? k, value: v.trim() })),
)
const link = (key) => company.value.fields?.[key]?.trim()
</script>

<template>
  <p v-if="!company" class="state">找不到这家公司（可能已经删掉了）</p>
  <template v-else>
    <div class="detail-bar">
      <span />
      <button type="button" class="a-btn" @click="go(`/c/${company.id}/edit`)">✎ 编辑</button>
    </div>

    <h2 class="detail-title">{{ company.name }}</h2>
    <div class="detail-tags">
      <span v-if="company.priority" class="tag">志望度 {{ company.priority }}</span>
      <a v-if="link('url')" :href="link('url')" target="_blank" rel="noopener noreferrer" class="a-link">公司 HP ↗</a>
      <a v-if="link('recruitUrl')" :href="link('recruitUrl')" target="_blank" rel="noopener noreferrer" class="a-link">採用 HP ↗</a>
    </div>

    <!-- 选考放最上面：点进公司多半是想看选考走到哪了 -->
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

    <template v-if="company.note?.trim()">
      <p class="section-label">笔记</p>
      <Fold class="panel" :text="company.note" />
    </template>

    <p v-if="!sections.length && !events.length && !legacy.length && !company.images?.length && !company.note?.trim()" class="empty">
      还没填。<button type="button" class="a-link" @click="go(`/c/${company.id}/edit`)">点这里补充</button>
    </p>

    <!-- 分块默认收起，标题后面写着有几项，想看哪块点开哪块 -->
    <div v-if="sections.length || events.length || legacy.length || company.images?.length" class="secs">
      <details v-for="s in sections" :key="s.key" class="sec">
        <summary>
          {{ s.title }}
          <span class="sec__meta">{{ s.filled < s.items.length ? `${s.filled}/${s.items.length} 项 · ${s.items.length - s.filled} 项待确认` : `${s.items.length} 项` }}</span>
        </summary>
        <dl class="kv sec__body">
          <template v-for="f in s.items" :key="f.key">
            <dt>{{ f.label }}</dt>
            <dd v-if="f.missing" class="missing">待确认</dd>
            <dd v-else-if="f.long" class="md" v-html="markdown(f.value)" />
            <dd v-else>{{ f.value }}</dd>
          </template>
        </dl>
      </details>

      <details v-if="events.length" class="sec">
        <summary>说明会·OB 记录<span class="sec__meta">{{ events.length }} 条</span></summary>
        <dl class="kv sec__body">
          <template v-for="e in events" :key="e.id">
            <dt>{{ e.date?.slice(5).replace('-', '/') }} {{ e.type }}</dt>
            <dd>{{ [e.who, e.notes].filter((x) => x?.trim()).join(' · ') }}</dd>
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
