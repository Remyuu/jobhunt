<script setup>
// 「备忘」里的「面试经验」：把各场面试「记录」里的复盘小标题汇总到一处
//   常被问到：同一个问题被几家问过（多的在前）
//   最近要改进的 / 答得好的：新的在前
// 点一条回到那条选考
import { computed, ref } from 'vue'
import { reviewSections } from './config'
import { askedQuestions, reviewEntries } from './review'
import { go } from './router'

const q = ref('')
const hit = (text) => !q.value.trim() || text.toLowerCase().includes(q.value.trim().toLowerCase())

const questions = computed(() => askedQuestions.value.filter((x) => hit(x.text) || x.companies.some(hit)))
const flat = (key) =>
  computed(() =>
    reviewEntries.value.flatMap((e) => e[key].map((text, i) => ({ key: `${e.key}/${i}`, text, e }))).filter((x) => hit(x.text) || hit(x.e.company)),
  )
const improve = flat('improve')
const good = flat('good')
const shortDate = (d) => (d ? d.slice(5).replace('-', '/') : '')
const titleOf = (key) => reviewSections.find((s) => s.key === key).title
</script>

<template>
  <div class="toolbar">
    <!-- 和「我的备忘」页同一个位置（右边），切换时不跳 -->
    <div class="seg">
      <button type="button" :aria-pressed="false" @click="go('/m')">我的备忘</button>
      <button type="button" :aria-pressed="true">面试经验</button>
    </div>
  </div>

  <div v-if="!reviewEntries.length" class="empty">
    <p class="empty__title">还没有面试复盘</p>
    <p class="hint">
      面试完，在那个环节的「记录」上方点「＋ {{ titleOf('asked') }}」「＋ {{ titleOf('good') }}」「＋ {{ titleOf('improve') }}」，一行写一条。这里会自动汇总，被好几家问过的问题会排在前面。
    </p>
  </div>

  <template v-else>
    <input v-model="q" class="input search" type="search" placeholder="搜问题、公司，例：志望理由" />
    <p class="hint" style="margin: -4px 0 14px">共 {{ reviewEntries.length }} 场面试写了复盘</p>

    <section class="xsec">
      <h2 class="xsec__title">💬 常被问到 <span class="xsec__n">{{ questions.length }}</span></h2>
      <p v-if="!questions.length" class="hint">{{ q ? '没有搜到' : `还没有写「${titleOf('asked')}」` }}</p>
      <ul class="xlist">
        <li v-for="x in questions" :key="x.text" class="xrow">
          <span class="xrow__text">{{ x.text }}</span>
          <span class="xrow__meta">
            <b v-if="x.companies.length > 1" class="xrow__count">{{ x.companies.length }} 家问过</b>
            <button v-for="h in x.hits" :key="h.key" type="button" class="xchip" :title="`${h.st.name} ${h.date}`" @click="go(`/s/${h.sel.id}`)">
              {{ h.company }} · {{ h.st.name }}
            </button>
          </span>
        </li>
      </ul>
    </section>

    <section class="xsec">
      <h2 class="xsec__title">🔧 要改进的 <span class="xsec__n">{{ improve.length }}</span></h2>
      <p v-if="!improve.length" class="hint">{{ q ? '没有搜到' : `还没有写「${titleOf('improve')}」` }}</p>
      <ul class="xlist">
        <li v-for="x in improve" :key="x.key" class="xrow">
          <span class="xrow__text">{{ x.text }}</span>
          <span class="xrow__meta">
            <button type="button" class="xchip" @click="go(`/s/${x.e.sel.id}`)">{{ x.e.company }} · {{ x.e.st.name }}</button>
            <span>{{ shortDate(x.e.date) }}</span>
          </span>
        </li>
      </ul>
    </section>

    <details v-if="good.length" class="xsec xsec--fold">
      <summary class="xsec__title">👍 答得好的 <span class="xsec__n">{{ good.length }}</span></summary>
      <ul class="xlist">
        <li v-for="x in good" :key="x.key" class="xrow">
          <span class="xrow__text">{{ x.text }}</span>
          <span class="xrow__meta">
            <button type="button" class="xchip" @click="go(`/s/${x.e.sel.id}`)">{{ x.e.company }} · {{ x.e.st.name }}</button>
            <span>{{ shortDate(x.e.date) }}</span>
          </span>
        </li>
      </ul>
    </details>
  </template>
</template>

<style scoped>
.empty {
  padding: 18px 16px;
  border: 1px dashed var(--c-line);
  border-radius: 14px;
}

.empty__title {
  margin-bottom: 4px;
  font-weight: 600;
}

.search {
  width: 100%;
  margin-bottom: 12px;
}

.xsec {
  margin-bottom: 18px;
}

.xsec__title {
  margin-bottom: 8px;
  font-family: var(--font-sans);
  font-size: 15px;
  font-weight: 600;
}

.xsec--fold > summary {
  cursor: pointer;
}

.xsec__n {
  margin-left: 4px;
  font-weight: 400;
  color: var(--c-muted);
}

.xlist {
  display: grid;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--c-line);
  border-radius: 14px;
  background: var(--c-white);
  list-style: none;
}

.xrow {
  display: grid;
  gap: 6px;
  padding: 10px 14px;
}

.xrow + .xrow {
  border-top: 1px solid var(--c-line);
}

.xrow__text {
  font-size: 14px;
  overflow-wrap: anywhere;
}

.xrow__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--c-muted);
}

.xrow__count {
  color: var(--c-orange);
}

.xchip {
  max-width: 100%;
  overflow: hidden;
  padding: 1px 8px;
  border: 1px solid var(--c-line);
  border-radius: 999px;
  background: none;
  font: inherit;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--c-ink-soft);
  cursor: pointer;
}
</style>
