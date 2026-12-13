<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import AgendaRange from './AgendaRange.vue'
import QuickAdd from './QuickAdd.vue'
import ByType from './ByType.vue'
import EditDialog from './EditDialog.vue'
import PassDialog from './PassDialog.vue'
import StageSheet from './StageSheet.vue'
import TodayCard from './TodayCard.vue'
import { changes, markAllSeen } from './changes'
import { dateMeaning, isEventLike } from './config'
import { now, today } from './clock'
import { clearSchedule, dateText as dateLabel, startTime, validTime } from './schedule'
import { webLink as isUrl } from './links'
import { go } from './router'
import { agenda, commit, daysUntil, dueLabel, dueTone, isPast, setStatus, settleWaiting, state, urgentCount } from './store'

// 首页只回答一件事：接下来我要做什么
//   要做的事：要自己提交 / 预约的（有截止日的按日期，没写期限的放最后）
//   要去的：已经约好、那天要参加的说明会和面试
//   等结果、日程还没定的活动：收起来，要看再点开
const items = agenda
const read = (k) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const homeHint = ref(/iPhone|iPad/.test(navigator.userAgent) && !(matchMedia('(display-mode: standalone)').matches || navigator.standalone) && !read('hideHomeHint'))
const hideHomeHint = () => {
  homeHint.value = false
  try {
    localStorage.setItem('hideHomeHint', '1')
  } catch {
    // 无痕模式存不了就算了
  }
}

// 要做的事：两周内的先列出来，更远的收起来
const allTodo = computed(() => items.value.dated.filter((x) => ['deadline', 'unbooked'].includes(dateMeaning(x.st))))
const todo = computed(() => allTodo.value.filter((x) => x.days <= 14))
// 还没写期限的（要自己动手、但不知道截止日的）：单独收起来，免得把有截止的事挤下去
const undatedTodo = computed(() => items.value.undated.filter((x) => !isEventLike(x.st)))
const later = computed(() => allTodo.value.filter((x) => x.days > 14))
// 要去的 + 出结果的日子（结果通知只是提醒）
const going = computed(() => items.value.dated.filter((x) => ['event', 'result'].includes(dateMeaning(x.st))))
const pastCount = computed(() => [...todo.value, ...going.value].filter(isPast).length)
const unscheduled = computed(() => items.value.undated.filter((x) => isEventLike(x.st)))
const urgent = computed(() => urgentCount(agenda.value))
const empty = computed(() => !items.value.dated.length && !items.value.waiting.length && !items.value.undated.length)

// 撞期：同一天里有时间的事，前后相差不到 2 小时
// 已按日期和钟点排序，同一天只需要比较相邻的两场活动。
const clashes = computed(() => {
  const keys = new Set()
  let prev
  for (const x of going.value) {
    if (!x.st.time || dateMeaning(x.st) !== 'event') continue
    if (prev && prev.st.date === x.st.date && startTime(x.st) - startTime(prev.st) < 120 * 60000) {
      keys.add(prev.key)
      keys.add(x.key)
    }
    prev = x
  }
  return keys
})

const tone = (x) => (x.days == null ? '' : isPast(x) ? 'past' : dueTone(x.days))
const dueText = (x) => {
  if (x.days !== 0 || !validTime(x.st.time)) return dueLabel(x.days)
  if (isPast(x)) return '已过时间'
  const mins = Math.ceil((startTime(x.st) - now.value) / 60000)
  if (mins <= 0) return '进行中'
  return mins < 60 ? `还剩 ${mins} 分钟` : `还剩 ${Math.floor(mins / 60)} 小时`
}
const verb = (st) => ({ event: '开始', deadline: '截止', unbooked: '前要预约', result: '出结果' })[dateMeaning(st)]
const firstLine = (text) => (text ?? '').replace(/^[-*]\s*(\[[ x]\]\s*)?/gm, '').replace(/\*\*/g, '').split('\n')[0]

// 过期没去成：清掉日期放回「未开始」，等有了新日期再填
const reschedule = (item) =>
  commit((list) => {
    const st = list.find((s) => s.id === item.sel.id).stages.find((x) => x.id === item.st.id)
    clearSchedule(st)
  })

const mark = async (item, status = 'done') => {
  const ok = await commit((list) => {
    const st = list.find((s) => s.id === item.sel.id).stages.find((x) => x.id === item.st.id)
    setStatus(st, status)
  })
  // 面试刚结束：直接打开记录面板，趁记得写复盘（被问了什么 / 答得好的 / 要改进的）
  if (ok && status === 'done' && REVIEW.test(item.st.name)) review.value = { sel: item.sel.id, stage: item.st.id }
}
const REVIEW = /面接|面談|GD|グループ/
const review = ref(null)

// 点「已预约」：问一下约在哪天几点（原来的日期是预约截止日，不是参加的日子）
const booking = ref(null)
const startBook = (x) => (booking.value = { x, date: '', time: '', place: x.st.place ?? '' })
const saveBook = async () => {
  const b = booking.value
  if (!b.date || !b.time) return
  const ok = await commit((list) => {
    const st = list.find((s) => s.id === b.x.sel.id).stages.find((y) => y.id === b.x.st.id)
    Object.assign(st, { date: b.date, time: b.time, place: b.place.trim() })
    setStatus(st, 'booked')
  })
  if (ok) booking.value = null
}

// 折叠：
//   分组标题（要做的事 / 要去的）点一下整组收起，记在本机
//   每组先列最近 5 件，其余点「还有 N 件」展开
//   过了时间还没处理的收在组底部「已过时间的 N 件」里
const SHOW = 5
const closed = ref(new Set((read('admin.agendaFold') ?? '').split(',').filter(Boolean)))
const toggleGroup = (key) => {
  const next = new Set(closed.value)
  next.has(key) ? next.delete(key) : next.add(key)
  closed.value = next
  try {
    localStorage.setItem('admin.agendaFold', [...next].join(','))
  } catch {
    // 存不了就只在这次有效
  }
}
const open = reactive({ todoMore: false, goingMore: false, todoPast: false, goingPast: false })
const split = (list, key) => {
  const live = list.filter((x) => !isPast(x))
  const past = list.filter(isPast)
  const more = open[`${key}More`]
  return {
    shown: [...(more ? live : live.slice(0, SHOW)), ...(open[`${key}Past`] ? past : [])],
    hidden: more ? 0 : Math.max(0, live.length - SHOW),
    past: past.length,
    next: live[0],
  }
}
const todoView = computed(() => split(todo.value, 'todo'))
const goingView = computed(() => split(going.value, 'going'))
// 按日期 / 按类型（ES・笔试・面试各一组）；记在本机
const view = ref(read('admin.agendaView') === 'type' ? 'type' : 'date')
const setView = (v) => {
  view.value = v
  try {
    localStorage.setItem('admin.agendaView', v)
  } catch {
    // 存不了就只在这次有效
  }
}
const nextText = (x) => (x ? `最近：${dateLabel(x.st.date)} ${x.company}` : '')

// 点「另有 N 件已过时间」：展开两组的过期部分，滚到第一张灰色卡片
const jumpToPast = async () => {
  setView('date')
  for (const k of ['todo', 'going']) {
    open[`${k}Past`] = true
    if (closed.value.has(k)) toggleGroup(k)
  }
  await nextTick()
  document.querySelector('.item--past')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

const settle = (item, result) => settleWaiting(item.sel.id, item.stages.map((st) => st.id), result)
// 通过：弹出小面板，顺手填下一关的日期
const passing = ref(null)
const pass = (item) => (passing.value = { selId: item.sel.id, stageIds: item.stages.map((st) => st.id) })

// 上次看过以后的变化：最多先列 6 条
const showAllChanges = ref(false)
const shownChanges = computed(() => (showAllChanges.value ? changes.value : changes.value.slice(0, 6)))

// 过期的一键收拾：要做的 → 错过；要去的活动 → 没去成（出结果的日子不算）
const pastOf = (list) => list.filter((x) => isPast(x) && x.days < 0 && dateMeaning(x.st) !== 'result')
const markAllMissed = (list) => {
  const targets = pastOf(list)
  if (!targets.length) return
  const names = targets.map((x) => `· ${x.company} ${x.st.name}`).join('\n')
  if (!confirm(`这 ${targets.length} 件都标成「错过」？\n${names}\n\n（这几条选考会结束；标错了可以在选考里改回来）`)) return
  commit((sels) => {
    for (const x of targets) setStatus(sels.find((s) => s.id === x.sel.id).stages.find((y) => y.id === x.st.id), 'missed')
  })
}
</script>

<template>
  <div class="topline">
    <div class="summary">
      <h2>{{ urgent ? `3 天内有 ${urgent} 件事` : '3 天内没有紧急事项' }}</h2>
      <span>{{ dateLabel(today()) }} · 日本时间</span>
      <button v-if="pastCount" type="button" class="a-link summary__past" @click="jumpToPast">{{ pastCount }} 件已过时间 ↓</button>
    </div>
    <div v-if="!empty" class="seg" role="group" aria-label="待办分组">
      <button type="button" :aria-pressed="view === 'date'" @click="setView('date')">按日期</button>
      <button type="button" :aria-pressed="view === 'type'" @click="setView('type')">按类型</button>
    </div>
  </div>

  <div class="agenda-layout" :class="{ 'has-aside': items.dated.length || changes.length }">
    <aside v-if="items.dated.length || changes.length" class="agenda-aside">
      <TodayCard />
      <AgendaRange v-if="items.dated.length" />

      <section v-if="changes.length" class="changes">
        <div class="changes__head">
          <b>上次看过以后的变化 <span class="count">{{ changes.length }}</span></b>
          <button type="button" class="a-link" @click="markAllSeen">知道了</button>
        </div>
        <ul class="changes__list">
          <li v-for="c in shownChanges" :key="c.key">
            <button type="button" class="changes__row" @click="go(`/s/${c.selId}`)">
              <span class="changes__co">{{ c.company }}</span>
              <span class="tag" :class="`tag--${c.kind}`">{{ c.kind }}</span>
              <span class="changes__text">{{ c.text }}</span>
            </button>
          </li>
        </ul>
        <button v-if="changes.length > shownChanges.length" type="button" class="a-link changes__more" @click="showAllChanges = true">
          还有 {{ changes.length - shownChanges.length }} 条 ▾
        </button>
      </section>
    </aside>
    <div class="agenda-lists">
      <section v-if="empty" class="welcome">
        <svg width="60" height="60" viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="13" width="42" height="38" rx="8" fill="var(--c-cream)" />
          <path d="M9 24h42M20 8v10M40 8v10M20 36l6 6 13-13" />
        </svg>
        <h2>{{ state.snap.selections.length ? '手上的事情都处理完了' : '记下第一件事' }}</h2>
        <p>可以先记一个 ES 截止日或面试时间，也可以为一家公司创建完整的选考流程。</p>
        <div class="welcome__actions">
          <QuickAdd />
          <button type="button" class="a-btn" @click="go('/s/new')">新增选考</button>
        </div>
      </section>
      <ByType v-else-if="view === 'type'" />
      <template v-else>
        <section v-if="todo.length || later.length" class="group">
          <h2 class="group__title">
            <button type="button" class="group__toggle" :aria-expanded="!closed.has('todo')" @click="toggleGroup('todo')">
              要做的事 <span class="count">{{ todo.length + later.length }}</span>
              <span class="chev group__arrow" :class="{ 'is-closed': closed.has('todo') }" aria-hidden="true">›</span>
            </button>
          </h2>
          <p v-if="closed.has('todo')" class="group__hint">{{ nextText(todoView.next) || '点开看全部' }}</p>
          <template v-else>
          <p class="group__hint">ES、Web 测试、预约说明会这类要自己动手的，按截止日期排</p>
          <ul class="items">
            <li v-for="x in todoView.shown" :key="x.key" class="item" :class="`item--${tone(x)}`">
              <button type="button" class="item__main" @click="go(`/s/${x.sel.id}`)">
                <span class="item__when">
                  <template v-if="x.st.date">
                    <b>{{ dateLabel(x.st.date) }}</b>
                    <span>{{ x.st.time ? `${x.st.time} ${verb(x.st)}` : verb(x.st) }}</span>
                  </template>
                  <span v-else>没写期限</span>
                </span>
                <span class="item__what">
                  <span class="item__name">{{ x.company }}</span>
                  <span class="item__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.st.name }}</span>
                </span>
                <span class="item__due">{{ x.st.date ? dueText(x) : '›' }}</span>
              </button>
              <div v-if="x.st.date" class="item__actions">
                <a v-if="isUrl(x.st.place)" :href="x.st.place" target="_blank" rel="noopener noreferrer" class="a-btn">打开链接 ↗</a>
                <a v-else-if="isUrl(x.sel.mypage)" :href="x.sel.mypage" target="_blank" rel="noopener noreferrer" class="a-btn">MyPage ↗</a>
                <button v-if="dateMeaning(x.st) === 'unbooked'" type="button" class="a-btn" :disabled="state.busy" @click="startBook(x)">已预约</button>
                <template v-if="x.days < 0">
                  <button type="button" class="a-btn" :disabled="state.busy" @click="reschedule(x)">改期</button>
                  <button type="button" class="a-btn" :disabled="state.busy" @click="mark(x, 'missed')">错过了</button>
                </template>
                <button v-if="dateMeaning(x.st) === 'deadline'" type="button" class="a-btn" :disabled="state.busy" @click="mark(x)">✓ 已提交</button>
              </div>
            </li>
          </ul>
          <div v-if="todoView.hidden || todoView.past" class="group__more">
            <button v-if="todoView.hidden" type="button" class="a-link" @click="open.todoMore = true">还有 {{ todoView.hidden }} 件 ▾</button>
            <button v-if="todoView.past" type="button" class="a-link" @click="open.todoPast = !open.todoPast">
              已过时间的 {{ todoView.past }} 件 {{ open.todoPast ? '▴' : '▾' }}
            </button>
            <button v-if="open.todoPast && pastOf(todo).length > 1" type="button" class="a-link" :disabled="state.busy" @click="markAllMissed(todo)">
              全部标成错过
            </button>
          </div>
          </template>
        </section>

        <details v-if="undatedTodo.length" class="sec fold-group">
          <summary>还没写期限的 <span class="count">{{ undatedTodo.length }}</span></summary>
          <ul class="items">
            <li v-for="x in undatedTodo" :key="x.key" class="item">
              <button type="button" class="item__main" @click="go(`/s/${x.sel.id}`)">
                <span class="item__what">
                  <span class="item__name">{{ x.company }}</span>
                  <span class="item__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.st.name }}</span>
                  <span class="item__sub">
                    <span v-if="x.st.prep" class="item__prep">{{ firstLine(x.st.prep) }}</span>
                  </span>
                </span>
                <span class="item__due">›</span>
              </button>
            </li>
          </ul>
        </details>

        <details v-if="later.length" class="sec fold-group">
          <summary>两周以后才截止的 <span class="count">{{ later.length }}</span></summary>
          <ul class="items">
            <li v-for="x in later" :key="x.key" class="item">
              <button type="button" class="item__main" @click="go(`/s/${x.sel.id}`)">
                <span class="item__when">
                  <b>{{ dateLabel(x.st.date) }}</b>
                  <span>{{ x.st.time ? `${x.st.time} ${verb(x.st)}` : verb(x.st) }}</span>
                </span>
                <span class="item__what">
                  <span class="item__name">{{ x.company }}</span>
                  <span class="item__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.st.name }}</span>
                </span>
                <span class="item__due">{{ dueText(x) }}</span>
              </button>
            </li>
          </ul>
        </details>

        <section v-if="going.length" class="group">
          <h2 class="group__title">
            <button type="button" class="group__toggle" :aria-expanded="!closed.has('going')" @click="toggleGroup('going')">
              要去的 <span class="count">{{ going.length }}</span>
              <span class="chev group__arrow" :class="{ 'is-closed': closed.has('going') }" aria-hidden="true">›</span>
            </button>
          </h2>
          <p v-if="closed.has('going')" class="group__hint">{{ nextText(goingView.next) || '点开看全部' }}</p>
          <template v-else>
          <p class="group__hint">已经约好的说明会、面试，到点参加；出结果的日子也列在这</p>
          <ul class="items">
            <li v-for="x in goingView.shown" :key="x.key" class="item" :class="`item--${tone(x)}`">
              <button type="button" class="item__main" @click="go(`/s/${x.sel.id}`)">
                <span class="item__when">
                  <b>{{ dateLabel(x.st.date) }}</b>
                  <span>{{ dateMeaning(x.st) === 'result' ? '出结果' : x.st.time ? `${x.st.time} 开始` : '时间未定' }}</span>
                </span>
                <span class="item__what">
                  <span class="item__name">{{ x.company }}</span>
                  <span class="item__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.st.name }}</span>
                  <span class="item__sub">
                    <span v-if="x.st.format">{{ x.st.format }}</span>
                    <span v-if="clashes.has(x.key)" class="clash">⚠️ 同一天时间挨得很近</span>
                  </span>
                </span>
                <span class="item__due">{{ dueText(x) }}</span>
              </button>
              <div class="item__actions">
                <a v-if="isUrl(x.st.place)" :href="x.st.place" target="_blank" rel="noopener noreferrer" class="a-btn">打开链接 ↗</a>
                <a v-else-if="isUrl(x.sel.mypage)" :href="x.sel.mypage" target="_blank" rel="noopener noreferrer" class="a-btn">MyPage ↗</a>
                <template v-if="dateMeaning(x.st) === 'result'">
                  <button v-if="x.days <= 0" type="button" class="a-btn" :disabled="state.busy" @click="mark(x)">✓ 收到结果了</button>
                </template>
                <template v-else>
                  <template v-if="x.days < 0">
                    <button type="button" class="a-btn" :disabled="state.busy" @click="reschedule(x)">改期</button>
                    <button type="button" class="a-btn" :disabled="state.busy" @click="mark(x, 'missed')">没去成</button>
                  </template>
                  <button v-if="x.days <= 0" type="button" class="a-btn" :disabled="state.busy" @click="mark(x)">✓ 已参加</button>
                </template>
              </div>
            </li>
          </ul>
          <div v-if="goingView.hidden || goingView.past" class="group__more">
            <button v-if="goingView.hidden" type="button" class="a-link" @click="open.goingMore = true">还有 {{ goingView.hidden }} 件 ▾</button>
            <button v-if="goingView.past" type="button" class="a-link" @click="open.goingPast = !open.goingPast">
              已过时间的 {{ goingView.past }} 件 {{ open.goingPast ? '▴' : '▾' }}
            </button>
            <button v-if="open.goingPast && pastOf(going).length > 1" type="button" class="a-link" :disabled="state.busy" @click="markAllMissed(going)">
              全部标成错过
            </button>
          </div>
          </template>
        </section>

        <details v-if="items.waiting.length" class="sec fold-group">
          <summary>做完了，等结果 <span class="count">{{ items.waiting.length }}</span></summary>
          <ul class="items">
            <li v-for="x in items.waiting" :key="x.key" class="item">
              <button type="button" class="item__main" @click="go(`/s/${x.sel.id}`)">
                <span class="item__what">
                  <span class="item__name">{{ x.company }}</span>
                  <span class="item__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.stages.map((st) => st.name).join(' · ') }}</span>
                  <span class="item__sub">
                    <template v-if="x.since">
                      {{ dateLabel(x.since) }}
                      <span v-if="-daysUntil(x.since) > 0" :class="{ stale: -daysUntil(x.since) >= 14 }">
                        · 已等 {{ -daysUntil(x.since) }} 天{{ -daysUntil(x.since) >= 14 ? '，可能没下文了' : '' }}
                      </span>
                    </template>
                  </span>
                </span>
              </button>
              <div class="item__actions">
                <button type="button" class="a-btn" :disabled="state.busy" @click="pass(x)">通过</button>
                <button type="button" class="a-btn" :disabled="state.busy" @click="settle(x, 'fail')">out</button>
              </div>
            </li>
          </ul>
        </details>

        <details v-if="unscheduled.length" class="sec fold-group">
          <summary>日程还没定的活动 / 面试 <span class="count">{{ unscheduled.length }}</span></summary>
          <ul class="items">
            <li v-for="x in unscheduled" :key="x.key" class="item">
              <button type="button" class="item__main" @click="go(`/s/${x.sel.id}`)">
                <span class="item__what">
                  <span class="item__name">{{ x.company }}</span>
                  <span class="item__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.st.name }}</span>
                  <span class="item__sub">
                    <span v-if="x.st.prep" class="item__prep">{{ firstLine(x.st.prep) }}</span>
                  </span>
                </span>
                <span class="item__due">›</span>
              </button>
            </li>
          </ul>
        </details>
      </template>
    </div>
  </div>

  <p v-if="homeHint" class="hint" style="margin-top: 12px">
    📱 放到手机桌面：iPhone 用 Safari 打开 → 分享按钮 → 「添加到主屏幕」，以后一点就进来。
    <button type="button" class="a-link" @click="hideHomeHint">知道了</button>
  </p>

  <PassDialog :pass="passing" @close="passing = null" />
  <StageSheet :sel-id="review?.sel" :stage-id="review?.stage" @close="review = null" @more="go(`/s/${review.sel}`)" />

  <EditDialog :open="!!booking" :title="booking ? `预约好了：${booking.x.company}` : ''" :busy="state.busy" @close="booking = null" @save="saveBook">
    <template v-if="booking">
      <p class="hint" style="margin: 0">{{ booking.x.st.name }}：写参加的那天和时间（不是预约截止日）</p>
      <div class="field-row">
        <label class="field">
          <span>日期 *</span>
          <input v-model="booking.date" type="date" required />
        </label>
        <label class="field field--narrow">
          <span>时间 *</span>
          <input v-model="booking.time" type="time" required />
        </label>
      </div>
      <label class="field">
        <span>链接 / 地点（可不填）</span>
        <input v-model="booking.place" placeholder="Zoom 链接、地址" />
      </label>
    </template>
  </EditDialog>
</template>

<style scoped>
.agenda-layout {
  display: flex;
  flex-direction: column;
}

.agenda-aside { display: contents; }
.agenda-lists { min-width: 0; }

@media (min-width: 960px) {
  .agenda-layout.has-aside {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 324px;
    gap: 24px;
    align-items: start;
  }
  .agenda-aside {
    display: block;
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
  }
  .agenda-lists { grid-column: 1; grid-row: 1; }
  .changes { margin-top: 18px; }
}

.welcome {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: clamp(32px, 7vw, 72px) 24px;
  text-align: center;
  border-radius: 20px;
  box-shadow: var(--shadow-card);
  background: var(--c-white);
}
.welcome h2 { font-size: 21px; }
.welcome p { max-width: 24em; font-size: 14px; color: var(--c-muted); }
.welcome__actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 6px; }
.welcome__actions :deep(.a-btn) { min-height: 42px; padding-inline: 18px; }

.summary {
  font-size: 13px;
  color: var(--c-muted);
}
.summary h2 {
  margin-bottom: 4px;
  color: var(--c-ink);
  font-size: clamp(18px, 2.4vw, 24px);
}
.summary__past {
  margin-left: 12px;
  color: var(--c-orange);
}
@media (max-width: 540px) {
  .summary__past { display: block; margin: 2px 0 0; }
  .topline .seg button { padding-inline: 9px; }
}

.group {
  margin-bottom: 18px;
}

/* 最上面一行：左边是 3 天内的件数，右边是按日期 / 按类型的切换 */
.topline {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 20px;
}

.topline .summary {
  flex: 1;
  min-width: 0;
  margin-bottom: 0;
}

.topline .seg {
  flex-shrink: 0;
}

.stale {
  color: var(--c-orange);
}

.clash {
  color: var(--c-red);
  font-weight: 600;
}

.group__title {
  margin-bottom: 8px;
  font-family: var(--font-sans);
  font-size: 17px;
  font-weight: 700;
  color: var(--c-ink);
}

/* 标题本身就是折叠按钮 */
.group__toggle {
  display: inline-flex;
  align-items: baseline;
  gap: 2px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.group__arrow {
  margin-left: 8px;
}

.changes {
  margin-bottom: 18px;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--c-blue-bg);
}

.changes__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 14px;
}

.changes__list {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.changes__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  width: 100%;
  padding: 5px 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 13px;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.changes__co {
  font-weight: 600;
}

.changes__text {
  color: var(--c-ink-soft);
}

.changes__more {
  font-size: 13px;
}

/* 选考种类放在环节名前面：同一家的インターン和本選考一眼分开 */
.kind {
  display: inline-block;
  margin-right: 6px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  vertical-align: 1px;
  background: #eee;
  color: var(--c-muted);
}

.kind--本選考 { background: var(--c-blue-bg); color: var(--c-blue); }
.kind--インターン { background: var(--c-orange-bg); color: var(--c-orange); }

.group__more {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 8px;
  font-size: 13px;
}

.items {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.item {
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

/* 左边的色条用内阴影画，不占宽度，和别的卡片对齐 */
.item--red { box-shadow: inset 4px 0 0 var(--c-red), var(--shadow-card); }
.item--orange { box-shadow: inset 4px 0 0 #f59e0b, var(--shadow-card); }
/* 错过时间的：整张灰掉，按钮照常能点（改期、错过了、已提交） */
.item--past { background: var(--c-soft); box-shadow: inset 4px 0 0 #c3c7cf; }
.item--past .item__main { filter: grayscale(1); color: var(--c-muted); }
.item--past .item__name,
.item--past .item__when b { color: var(--c-muted); }

.item__main {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 14px;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

/* 日期列固定宽，每张卡片的公司名都从同一条竖线开始 */
.item__when {
  display: grid;
  flex-shrink: 0;
  width: 84px;
  font-size: 12px;
  color: var(--c-muted);
}

.item__when b {
  font-size: 14px;
  color: var(--c-ink);
}

.item__what {
  display: grid;
  grid-template-columns: minmax(0, 1fr); /* 长的提示文字省略，不把整条撑宽 */
  flex: 1;
  gap: 4px;
  min-width: 0;
}

.item__name {
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item__stage {
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item__sub:empty {
  display: none;
}

.item__sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--c-muted);
}

.item__prep {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.item__due {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--c-muted);
}

.item--red .item__due { color: var(--c-red); }
.item--orange .item__due { color: var(--c-orange); }

/* 收起来的分组：等结果、日程还没定 */
.fold-group {
  margin-bottom: 14px;
}

.fold-group > summary {
  gap: 0;
  padding: 12px 16px;
  font-size: 15px;
  color: var(--c-muted);
}

.fold-group .items {
  padding: 0 10px 10px;
}

.group__hint {
  margin: -4px 0 8px;
  font-size: 12px;
  color: var(--c-muted);
}

.item__actions:empty { display: none; }
.item__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  padding: 0 14px 10px;
}

/* 宽屏：按钮放到同一行右边 */
@media (min-width: 720px) {
  .item {
    display: flex;
    align-items: center;
  }

  .item__main {
    flex: 1;
    min-width: 0;
  }

  .item__actions {
    max-width: 45%;
    padding: 10px 14px 10px 0;
  }
}
</style>
