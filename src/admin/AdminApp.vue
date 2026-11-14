<script setup>
import { computed, onMounted, watch, watchEffect } from 'vue'
import { initSeen } from './changes'
import './admin.css'
import Agenda from './Agenda.vue'
import CompanyEdit from './CompanyEdit.vue'
import CompanyList from './CompanyList.vue'
import CompanyView from './CompanyView.vue'
import Experience from './Experience.vue'
import MemoEdit from './MemoEdit.vue'
import MonthCalendar from './MonthCalendar.vue'
import MemoList from './MemoList.vue'
import MemoView from './MemoView.vue'
import SelectionEdit from './SelectionEdit.vue'
import SelectionView from './SelectionView.vue'
import { back, go, route } from './router'
import { agenda, findSelection, reload, state, urgentCount } from './store'

document.documentElement.lang = 'zh-CN'
// 标签页标题带上要处理的件数，切到别的标签页也能看到
const urgent = computed(() => (state.snap ? urgentCount(agenda.value) : 0))
// 3 天内没事、但有过期没处理的：待办标签上点一个灰点，免得忘了收拾
const overdue = computed(() => (state.snap ? agenda.value.dated.filter((x) => x.days < 0).length : 0))
watchEffect(() => (document.title = urgent.value ? `(${urgent.value}) 就活后台` : '就活后台'))

onMounted(reload)
// 第一次用「上次看过以后的变化」：先把现在的样子记下
watch(() => state.snap, initSeen)
// 从后台切回来（手机上放在主屏幕的 App 常常一开就是好几天）：重新读数据，倒计时也跟着更新
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !state.busy && !document.querySelector('dialog[open]')) reload()
})
const refresh = () => window.location.reload()

// 选考的页面属于「公司」这个标签，面试经验属于「备忘」
const tab = computed(() => ({ s: 'c', x: 'm' })[route.parts[0]] ?? route.parts[0] ?? 'home')
// 详情、编辑页的上一级：编辑 → 详情；选考详情 → 它所属的公司；其他详情 / 新增 → 列表
const parent = computed(() => {
  const [section, id, action] = route.parts
  if (!id) return ''
  if (action && id !== 'new') return `/${section}/${id}`
  if (section === 's') {
    const sel = id !== 'new' && findSelection(id)
    return sel ? `/c/${sel.companyId}` : route.query.company ? `/c/${route.query.company}` : '/c'
  }
  return `/${section}`
})
const tabs = [
  { key: 'home', path: '/', label: '待办' },
  { key: 'cal', path: '/cal', label: '日历' },
  { key: 'c', path: '/c', label: '公司' },
  { key: 'm', path: '/m', label: '备忘' },
]

// 当前页面：[section, id, action]
const page = computed(() => {
  const [section, id, action] = route.parts
  if (!section) return { is: Agenda }
  if (section === 'cal') return { is: MonthCalendar }
  if (section === 'x') return { is: Experience }
  if (section === 'm') {
    if (!id) return { is: MemoList }
    if (id === 'new' || action === 'edit') return { is: MemoEdit, props: { id: id === 'new' ? '' : id } }
    return { is: MemoView, props: { id } }
  }
  // 以前的「选考」列表并进了「公司」
  if (section === 'c' || (section === 's' && !id)) {
    if (!id) return { is: CompanyList }
    if (id === 'new' || action === 'edit') return { is: CompanyEdit, props: { id: id === 'new' ? '' : id } }
    return { is: CompanyView, props: { id } }
  }
  if (id === 'new' || action === 'edit')
    return { is: SelectionEdit, props: { id: id === 'new' ? '' : id, companyId: route.query.company ?? '' } }
  return { is: SelectionView, props: { id } }
})
</script>

<template>
  <div class="admin">
    <header class="top">
      <div class="top__inner">
        <button v-if="parent" type="button" class="top__back" @click="back(parent)">‹ 返回</button>
        <h1 v-else class="top__title">就活</h1>
        <span class="top__links">
          <a href="/cdn-cgi/access/logout" class="top__link">退出</a>
        </span>
      </div>
      <nav class="tabs">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          class="tabs__btn"
          :aria-current="tab === t.key ? 'page' : null"
          @click="go(t.path)"
        >
          {{ t.label }}<span v-if="t.key === 'home' && urgent" class="tabs__badge">{{ urgent }}</span
          ><span v-else-if="t.key === 'home' && overdue" class="tabs__dot" :title="`有 ${overdue} 件过了时间还没处理`" :aria-label="`有 ${overdue} 件过了时间还没处理`" />
        </button>
      </nav>
    </header>

    <main class="body">
      <p v-if="state.notice" class="notice" @click="state.notice = ''">{{ state.notice }} <span aria-hidden="true">×</span></p>

      <div v-if="state.error" class="state">
        <p>{{ state.error }}</p>
        <button type="button" class="btn btn--ghost" @click="refresh">刷新</button>
      </div>
      <p v-else-if="!state.snap" class="state">读取中…</p>
      <component :is="page.is" v-else v-bind="page.props" :key="route.parts.join('/')" />
    </main>
  </div>
</template>
