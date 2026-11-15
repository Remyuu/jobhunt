<script setup>
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue'
import EditDialog from './EditDialog.vue'
import PassDialog from './PassDialog.vue'
import StageSheet from './StageSheet.vue'
import { changes, markAllSeen } from './changes'
import QuickAdd from './QuickAdd.vue'
import { dateMeaning, isEventLike, statusLabel } from './config'
import { go } from './router'
import { agenda, commit, daysUntil, setStatus, settleWaiting, state, urgentCount } from './store'

// 首页只回答一件事：接下来我要做什么
//   ⏰ 要做的事：要自己提交 / 预约的（有截止日的按日期，没写期限的放最后）
//   📍 要去的：已经约好、那天要参加的说明会和面试
//   等结果、日程还没定的活动：收起来，要看再点开
const weekday = ['日', '一', '二', '三', '四', '五', '六']
const isUrl = (v) => /^https?:\/\//.test(v ?? '')
const items = agenda
const read = (k) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const homeHint = ref(!(matchMedia('(display-mode: standalone)').matches || navigator.standalone) && !read('hideHomeHint'))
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
const todo = computed(() => pastLast(allTodo.value.filter((x) => x.days <= 14)))
// 还没写期限的（要自己动手、但不知道截止日的）：单独收起来，免得把有截止的事挤下去
const undatedTodo = computed(() => items.value.undated.filter((x) => !isEventLike(x.st)))
const later = computed(() => allTodo.value.filter((x) => x.days > 14))
// 要去的 + 出结果的日子（结果通知只是提醒）
const going = computed(() => pastLast(items.value.dated.filter((x) => ['event', 'result'].includes(dateMeaning(x.st)))))
const pastCount = computed(() => [...todo.value, ...going.value].filter(isPast).length)
const unscheduled = computed(() => items.value.undated.filter((x) => isEventLike(x.st)))
const urgent = computed(() => urgentCount(agenda.value))

// 撞期：同一天里有时间的事，前后相差不到 2 小时
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const clash = (x) =>
  !!x.st.time &&
  dateMeaning(x.st) === 'event' &&
  items.value.dated.some(
    (y) => y !== x && dateMeaning(y.st) === 'event' && y.st.date === x.st.date && y.st.time && Math.abs(minutes(y.st.time) - minutes(x.st.time)) < 120,
  )

const dateLabel = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}（${weekday[new Date(`${day}T00:00`).getDay()]}）`
// 今天的事精确到小时，更有紧迫感
const now = ref(Date.now())
// 错过时间的（过了日子，或今天但已过了钟点）：灰掉，排到最后
function isPast(x) {
  if (x.days == null) return false
  return x.days < 0 || (x.days === 0 && !!x.st.time && new Date(`${x.st.date}T${x.st.time}`) < now.value)
}
const pastLast = (list) => [...list.filter((x) => !isPast(x)), ...list.filter(isPast)]
const tone = (x) => (x.days == null ? '' : isPast(x) ? 'past' : x.days <= 1 ? 'red' : x.days <= 3 ? 'orange' : '')
const timer = setInterval(() => (now.value = Date.now()), 60000)
onUnmounted(() => clearInterval(timer))
const dueText = (x) => {
  const d = x.days
  if (d === 0 && x.st.time) {
    const mins = Math.round((new Date(`${x.st.date}T${x.st.time}`) - now.value) / 60000)
    if (mins < 0) return '已过时间'
    return mins < 60 ? `还剩 ${mins} 分钟` : `还剩 ${Math.floor(mins / 60)} 小时`
  }
  return d < 0 ? `过了 ${-d} 天` : d === 0 ? '今天' : d === 1 ? '明天' : `还有 ${d} 天`
}
const verb = (st) => ({ event: '开始', deadline: '截止', unbooked: '前要预约', result: '出结果' })[dateMeaning(st)]
const firstLine = (text) => (text ?? '').replace(/^[-*]\s*(\[[ x]\]\s*)?/gm, '').replace(/\*\*/g, '').split('\n')[0]

// 过期没去成：清掉日期放回「未开始」，等有了新日期再填
const reschedule = (item) =>
  commit((list) => {
    const st = list.find((s) => s.id === item.sel.id).stages.find((x) => x.id === item.st.id)
    Object.assign(st, { status: 'todo', date: '', time: '' })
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
const nextText = (x) => (x ? `最近：${dateLabel(x.st.date)} ${x.company}` : '')

// 点「另有 N 件已过时间」：展开两组的过期部分，滚到第一张灰色卡片
const jumpToPast = async () => {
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
  <div class="toolbar">
    <QuickAdd />
  </div>
  <p class="summary">
    <template v-if="urgent">
      <b class="urgent">3 天内有 {{ urgent }} 件事</b>（截止和要去的，含今天）
    </template>
    <template v-else>3 天内没有要赶的事 🎉</template>
    <button v-if="pastCount" type="button" class="a-link summary__past" @click="jumpToPast">另有 {{ pastCount }} 件已过时间还没处理 ↓</button>
  </p>

  <section v-if="changes.length" class="changes">
    <div class="changes__head">
      <b>上次看过以后的变化 <span class="group__n">{{ changes.length }}</span></b>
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

  <p v-if="!todo.length && !later.length && !undatedTodo.length && !going.length && !items.waiting.length && !unscheduled.length" class="state">
    现在没有要做的事。在「公司」里给选考的环节写上日期，就会出现在这里。
  </p>

  <section v-if="todo.length || later.length" class="group">
    <h2 class="group__title">
      <button type="button" class="group__toggle" :aria-expanded="!closed.has('todo')" @click="toggleGroup('todo')">
        要做的事 <span class="group__n">{{ todo.length + later.length }}</span>
        <span class="group__arrow" :class="{ 'is-closed': closed.has('todo') }" aria-hidden="true">›</span>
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
            <span class="item__sub">
              
              <span v-if="!x.st.date && x.st.prep" class="item__prep">{{ firstLine(x.st.prep) }}</span>
            </span>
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

  <details v-if="undatedTodo.length" class="fold-group">
    <summary>还没写期限的 <span class="group__n">{{ undatedTodo.length }}</span></summary>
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

  <details v-if="later.length" class="fold-group">
    <summary>两周以后才截止的 <span class="group__n">{{ later.length }}</span></summary>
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
        要去的 <span class="group__n">{{ going.length }}</span>
        <span class="group__arrow" :class="{ 'is-closed': closed.has('going') }" aria-hidden="true">›</span>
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
              <span v-if="clash(x)" class="clash">⚠️ 同一天时间挨得很近</span>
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

  <details v-if="items.waiting.length" class="fold-group">
    <summary>⏳ 做完了，等结果（{{ items.waiting.length }}）</summary>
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

  <details v-if="unscheduled.length" class="fold-group">
    <summary>🗓 日程还没定的活动 / 面试（{{ unscheduled.length }}）</summary>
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
.summary {
  margin-bottom: 14px;
  font-size: 14px;
  color: var(--c-muted);
}

.summary__past {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--c-muted);
}

.group {
  margin-bottom: 18px;
}

.stale {
  color: var(--c-orange);
}

.clash {
  color: var(--c-red);
  font-weight: 600;
}

.group__n {
  display: inline-block;
  min-width: 22px;
  margin-left: 6px;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--c-soft);
  font-size: 12px;
  font-weight: 600;
  line-height: 20px;
  text-align: center;
  color: var(--c-ink-soft);
  vertical-align: 1px;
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
  display: inline-block;
  margin-left: 8px;
  font-size: 18px;
  line-height: 1;
  color: var(--c-muted);
  transform: rotate(90deg);
  transition: transform 0.15s;
}

.group__arrow.is-closed {
  transform: none;
}

.changes {
  margin-bottom: 18px;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--c-accent-bg);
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

.kind--本選考 { background: var(--c-accent-bg); color: var(--c-accent); }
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
.group--muted .item { opacity: 0.85; }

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
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
}

.fold-group > summary {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--c-muted);
  cursor: pointer;
  list-style: none;
}

.fold-group > summary::-webkit-details-marker {
  display: none;
}

.fold-group > summary::after {
  content: '›';
  margin-left: auto;
  font-size: 18px;
  line-height: 1;
  transition: transform 0.15s;
}

.fold-group[open] > summary::after {
  transform: rotate(90deg);
}

.fold-group .items {
  padding: 0 10px 10px;
}

.group__hint {
  margin: -4px 0 8px;
  font-size: 12px;
  color: var(--c-muted);
}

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
    flex-shrink: 0;
    padding: 0 14px 0 0;
  }
}
</style>
