<script setup>
import { computed, onMounted, ref, watch, watchEffect } from 'vue'
import { auth, loadMe, logout } from './api'
import { initSeen } from './changes'
import './admin.css'
import AddFab from './AddFab.vue'
import Agenda from './Agenda.vue'
import CompanyEdit from './CompanyEdit.vue'
import CompanyList from './CompanyList.vue'
import CompanyView from './CompanyView.vue'
import Experience from './Experience.vue'
import Login from './Login.vue'
import MemoEdit from './MemoEdit.vue'
import MonthCalendar from './MonthCalendar.vue'
import Reminder from './Reminder.vue'
import MemoList from './MemoList.vue'
import MemoView from './MemoView.vue'
import SelectionEdit from './SelectionEdit.vue'
import SelectionView from './SelectionView.vue'
import SetPassword from './SetPassword.vue'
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
  if (document.visibilityState === 'visible' && !auth.needLogin && !state.busy && !document.querySelector('dialog[open]')) reload()
})
const refresh = () => window.location.reload()

// 登录成功：还没有数据就读一遍；编辑到一半过期的，页面原样留着，提示再保存一次
function onLogin() {
  auth.needLogin = false
  if (!state.snap || state.error) reload()
  else state.notice = '已重新登录，刚才没保存上的请再保存一次'
}
// 退出：清掉 cookie 和这台设备上记的「看过的样子」（里面有公司名、日期），再整页刷新，内存里什么都不留
// 这样同一台设备换别的账户登录，也看不到上一个账户的东西
async function onLogout() {
  await logout()
  try {
    for (const k of ['admin.seen', 'admin.reminded']) localStorage.removeItem(k)
  } catch {
    // 存储用不了就算了
  }
  location.reload()
}
// 读到数据后看一下是哪个账户；用 Google 注册 / 登录后还没设密码的，提示设一个（「以后再说」就这次不再提示）
watch(
  () => state.snap,
  (snap) => snap && !auth.me && loadMe().catch(() => {}),
)
const pwSkipped = ref(false)
const askPassword = computed(() => auth.me && !auth.me.hasPassword && !pwSkipped.value && !auth.needLogin)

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
// icon：手机底部标签栏的图标（24×24 线条）
const tabs = [
  { key: 'home', path: '/', label: '待办', icon: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2' },
  { key: 'cal', path: '/cal', label: '日历', icon: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 3v4M16 3v4' },
  { key: 'c', path: '/c', label: '公司', icon: 'M4 21V6a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M14 10h5a1 1 0 0 1 1 1v10M3 21h18M8 9h2M8 13h2M8 17h2' },
  { key: 'm', path: '/m', label: '备忘', icon: 'M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM9 12h6M9 16h4' },
]
// 编辑页（底部有「保存」栏）：手机上收起底部标签栏
const editing = computed(() => route.parts[1] === 'new' || route.parts[2] === 'edit')
// 右下角「＋」：待办、日历、公司这几页的首页才显示（备忘页有自己的新增，详情 / 编辑页不需要）
const showFab = computed(() => ['home', 'cal', 'c'].includes(tab.value) && !route.parts[1] && route.parts[0] !== 's')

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
    return { is: SelectionEdit, props: { id: id === 'new' ? '' : id, companyId: route.query.company ?? '', kind: route.query.kind ?? '' } }
  return { is: SelectionView, props: { id } }
})
</script>

<template>
  <div class="admin" :class="{ 'admin--editing': editing }">
    <header class="top">
      <div class="top__inner">
        <button v-if="parent" type="button" class="top__back" @click="back(parent)">‹ 返回</button>
        <h1 v-else class="top__title">就活</h1>
        <span class="top__links">
          <button type="button" class="top__link" @click="onLogout">退出</button>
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
          <svg class="tabs__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="t.icon" />
          </svg>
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
    <AddFab v-if="showFab && state.snap" />
    <Reminder v-if="state.snap" />
    <SetPassword v-if="askPassword" @close="pwSkipped = true" />
    <Login v-if="auth.needLogin" @done="onLogin" />
  </div>
</template>
