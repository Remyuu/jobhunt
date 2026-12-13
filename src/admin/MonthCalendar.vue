<script setup>
// 「日历」标签页：一个月一页，截止和要去的都放在格子里；点某天，下面列出那天的事
// 手机上格子太窄，只画小圆点；宽屏直接写「13:00 公司 环节」
import { computed, nextTick, onUnmounted, ref, watch, watchEffect } from 'vue'
import AccountPanel from './AccountPanel.vue'
import AiConnect from './AiConnect.vue'
import CalendarSubscribe from './CalendarSubscribe.vue'
import StageSheet from './StageSheet.vue'
import { dateText as shortDay, validDay } from './schedule'
import { go, route } from './router'
import { calendarItems, state, today } from './store'

const weekday = ['一', '二', '三', '四', '五', '六', '日'] // 周一开头
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const todayStr = computed(today)
const selected = ref(validDay(route.query.day) ? route.query.day : today())
// 「＋ 记一件事」默认记在选中的这天
watchEffect(() => (state.pickedDay = selected.value))
onUnmounted(() => (state.pickedDay = ''))
const month = ref(selected.value.slice(0, 7)) // YYYY-MM

const shift = (n) => {
  const [y, m] = month.value.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  month.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
  // 切到短月份时选最后一天。下方的列表和快速新增的默认日期始终在当前月份内。
  const last = new Date(y, m + n, 0).getDate()
  selected.value = `${month.value}-${pad(Math.min(Number(selected.value.slice(-2)), last))}`
}
const backToToday = () => {
  month.value = today().slice(0, 7)
  selected.value = today()
}
watch(() => route.query.day, (date) => {
  selected.value = validDay(date) ? date : today()
  month.value = selected.value.slice(0, 7)
})
watch(todayStr, (_, previous) => {
  if (selected.value === previous) backToToday()
})
const title = computed(() => {
  const [y, m] = month.value.split('-').map(Number)
  return `${y} 年 ${m} 月`
})

const byDay = computed(() => {
  const map = {}
  for (const x of calendarItems.value) (map[x.date] ??= []).push(x)
  return map
})

// 6 行 × 7 天，前后补上邻月的日子
const cells = computed(() => {
  const [y, m] = month.value.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7))
  const weeks = new Date(y, m, 0).getDate() + ((first.getDay() + 6) % 7) > 35 ? 6 : 5
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    const key = ymd(d)
    return { key, day: d.getDate(), other: d.getMonth() !== m - 1, items: byDay.value[key] ?? [] }
  })
})

// 选了某天：那天的列表在月历下面，小屏手机上会在屏幕外，看不到就滚过去
const dayBox = ref(null)
const pick = async (c) => {
  selected.value = c.key
  if (c.other) month.value = c.key.slice(0, 7)
  await nextTick()
  const el = dayBox.value
  if (el && el.getBoundingClientRect().top > innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// 点那天的某件事：就地打开格子面板（改状态、日期、写记录），不用跳走；「形式 / 地点…」再去选考详情
const picked = ref(null)

const dayItems = computed(() => byDay.value[selected.value] ?? [])
// 这天空着：列出后面最近的 3 件还没做的，点一下跳到那天
const upcoming = computed(() =>
  dayItems.value.length ? [] : calendarItems.value.filter((x) => x.date > selected.value && !['done', 'off', 'past'].includes(x.tone)).slice(0, 3),
)
const jumpTo = (x) => pick({ key: x.date, other: x.date.slice(0, 7) !== month.value })
const dayTitle = computed(() => {
  const d = new Date(`${selected.value}T00:00`)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${'日一二三四五六'[d.getDay()]}）`
})

const toneLabel = { deadline: '截止', event: '参加', result: '出结果', past: '已过时间', done: '完成', off: '结束' }
const kindLabel = (x) => (x.tone === 'done' || x.tone === 'off' || x.tone === 'past' ? toneLabel[x.tone] : x.meaning === 'unbooked' ? '要预约' : toneLabel[x.meaning])
const chip = (x) => [x.time, x.company, x.st.name].filter(Boolean).join(' ')
const legend = [
  { tone: 'deadline', label: '截止 / 要预约' },
  { tone: 'event', label: '参加' },
  { tone: 'result', label: '出结果' },
  { tone: 'done', label: '做完了' },
]
</script>

<template>
  <section class="mcal">
    <header class="mcal__head">
      <button type="button" class="mcal__nav" aria-label="上个月" @click="shift(-1)">‹</button>
      <h2 class="mcal__title">{{ title }}</h2>
      <button type="button" class="mcal__nav" aria-label="下个月" @click="shift(1)">›</button>
      <button v-if="month !== todayStr.slice(0, 7) || selected !== todayStr" type="button" class="a-link mcal__today" @click="backToToday">回到今天</button>
    </header>

    <div class="mcal__grid" role="group" :aria-label="title">
      <span v-for="w in weekday" :key="w" class="mcal__wd" :class="{ 'mcal__wd--end': w === '六' || w === '日' }">{{ w }}</span>
      <button
        v-for="c in cells"
        :key="c.key"
        type="button"
        class="cell"
        :class="{ 'is-other': c.other, 'is-today': c.key === todayStr, 'is-picked': c.key === selected, 'is-past': c.key < todayStr }"
        :aria-label="`${c.key}，${c.items.length} 件`"
        :aria-current="c.key === todayStr ? 'date' : undefined"
        :aria-pressed="c.key === selected"
        @click="pick(c)"
      >
        <span class="cell__day"><span class="cell__num">{{ c.day }}</span></span>
        <!-- 手机：圆点 -->
        <span v-if="c.items.length" class="cell__dots" aria-hidden="true">
          <span v-for="x in c.items.slice(0, 4)" :key="x.key" class="dot" :class="`tone--${x.tone}`" />
        </span>
        <!-- 宽屏：文字 -->
        <span class="cell__chips">
          <span v-for="x in c.items.slice(0, 3)" :key="x.key" class="chip" :class="`tone--${x.tone}`" :title="chip(x)">{{ chip(x) }}</span>
          <span v-if="c.items.length > 3" class="chip chip--more">还有 {{ c.items.length - 3 }} 件</span>
        </span>
      </button>
    </div>

    <p class="mcal__legend">
      <span v-for="l in legend" :key="l.tone"><span class="dot" :class="`tone--${l.tone}`" />{{ l.label }}</span>
    </p>
  </section>

  <section ref="dayBox" class="day">
    <div class="day__head">
      <div>
        <h3 class="day__title">{{ dayTitle }}</h3>
        <p class="day__n">{{ dayItems.length ? `${dayItems.length} 件` : '这天没有安排' }}</p>
      </div>
    </div>
    <ul v-if="dayItems.length" class="day__list">
      <li v-for="x in dayItems" :key="x.key" class="day__row">
        <button type="button" class="ditem" :class="`ditem--${x.tone}`" @click="picked = { sel: x.sel.id, stage: x.st.id }">
          <span class="ditem__bar" :class="`tone--${x.tone}`" aria-hidden="true" />
          <span class="ditem__time">{{ x.time || '—' }}</span>
          <span class="ditem__what">
            <b>{{ x.company }}</b>
            <span>{{ x.st.name }}</span>
          </span>
          <span class="ditem__kind">{{ kindLabel(x) }}</span>
        </button>
        <!-- 看公司信息（初任給、勤務地、笔记…） -->
        <button type="button" class="ditem__co" :aria-label="`看 ${x.company} 的公司信息`" @click="go(`/c/${x.sel.companyId}`)">公司 ›</button>
      </li>
    </ul>
    <div v-if="upcoming.length" class="next">
      <p class="next__label">接下来</p>
      <button v-for="x in upcoming" :key="x.key" type="button" class="next__row" @click="jumpTo(x)">
        <span class="next__day">{{ shortDay(x.date) }}</span>
        <span class="next__what"><b>{{ x.company }}</b> {{ x.st.name }}</span>
        <span class="next__kind">{{ kindLabel(x) }}</span>
      </button>
    </div>
    <StageSheet :sel-id="picked?.sel" :stage-id="picked?.stage" @close="picked = null" @more="go(`/s/${picked.sel}`)" />
  </section>

  <!-- 订阅到手机日历（截止和活动自动出现在手机日历里，到点提醒） -->
  <div class="sub">
    <CalendarSubscribe />
    <AiConnect />
    <AccountPanel />
  </div>
</template>

<style scoped>
.next {
  margin-top: 4px;
}

.next__label {
  margin-bottom: 4px;
  font-size: 12px;
  color: var(--c-muted);
}

.next__row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 7px 0;
  border: none;
  border-top: 1px solid var(--c-line);
  background: none;
  font: inherit;
  font-size: 13px;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.next__day {
  flex-shrink: 0;
  width: 5.5em;
  color: var(--c-muted);
}

.next__what {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.next__kind {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--c-muted);
}

.mcal {
  padding: 12px;
  border-radius: 18px;
  box-shadow: var(--shadow-card);
  background: var(--c-white);
}

.mcal__head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}

.mcal__title {
  min-width: 7.5em;
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.mcal__nav {
  width: 32px;
  height: 32px;
  border: 1px solid var(--c-line);
  border-radius: 10px;
  background: none;
  font: inherit;
  font-size: 18px;
  line-height: 1;
  color: var(--c-ink);
  cursor: pointer;
}

.mcal__today {
  margin-left: auto;
  font-size: 13px;
}

.mcal__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
}

.mcal__wd {
  padding-bottom: 4px;
  font-size: 12px;
  text-align: center;
  color: var(--c-muted);
}

.mcal__wd--end {
  color: var(--c-orange);
}

.cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  min-width: 0;
  min-height: 48px;
  padding: 5px 2px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: none;
  font: inherit;
  color: var(--c-ink);
  cursor: pointer;
}

.cell__day {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 13px;
  /* 不用等宽数字：等宽时「1」两边空出一大块，「18」「10」看起来偏右 */
  font-variant-numeric: proportional-nums;
}

/* 数字按「字高」居中：去掉字体上下自带的留白，圆圈里的数字才真正在正中间
   （text-box 只对块级元素生效，所以数字单独包一层） */
.cell__num {
  line-height: 1;
  text-box: trim-both cap alphabetic;
}

.cell.is-other {
  color: #c4bfb8;
}

.cell.is-past:not(.is-other) .cell__day {
  color: var(--c-muted);
}

.cell.is-today .cell__day {
  background: var(--c-accent);
  color: var(--c-white);
  font-weight: 600;
}

/* 选中的那天：数字外一圈细环（今天是实心圆，选中今天就只是实心圆），不再框住整个格子 */
.cell.is-picked:not(.is-today) .cell__day {
  box-shadow: inset 0 0 0 1.5px var(--c-accent);
  font-weight: 600;
}

.cell__dots {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3px;
}

.dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.cell__chips {
  display: none;
}

/* 颜色：截止橙、参加蓝、出结果绿；做完 / 过时 / 结束都是灰 */
.tone--deadline { --tone: var(--c-orange); --tone-bg: var(--c-orange-bg); }
.tone--event { --tone: var(--c-blue); --tone-bg: var(--c-blue-bg); }
.tone--result { --tone: var(--c-green); --tone-bg: var(--c-green-bg); }
.tone--done,
.tone--past,
.tone--off { --tone: #b3ada5; --tone-bg: var(--c-soft); }

.dot { background: var(--tone); }

.mcal__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--c-muted);
}

.mcal__legend .dot {
  margin-right: 5px;
}

/* 宽屏：格子变高，写文字 */
@media (min-width: 640px) {
  .mcal {
    padding: 16px;
  }

  .mcal__grid {
    gap: 0;
    border-top: 1px solid var(--c-line);
    border-left: 1px solid var(--c-line);
  }

  .mcal__wd {
    padding: 6px 0;
    border-right: 1px solid var(--c-line);
    border-bottom: 1px solid var(--c-line);
  }

  .cell {
    align-items: stretch;
    min-height: 92px;
    padding: 4px;
    border: none;
    border-right: 1px solid var(--c-line);
    border-bottom: 1px solid var(--c-line);
    border-radius: 0;
    text-align: left;
  }

  .cell__day {
    width: 22px;
    height: 22px;
    font-size: 12px;
  }

  .cell.is-picked {
    border: none;
    border-right: 1px solid var(--c-line);
    border-bottom: 1px solid var(--c-line);
    box-shadow: inset 0 0 0 2px var(--c-accent);
  }

  .cell.is-picked:not(.is-today) .cell__day {
    box-shadow: none;
  }

  .cell__dots {
    display: none;
  }

  .cell__chips {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  .chip {
    overflow: hidden;
    padding: 1px 5px;
    border-left: 3px solid var(--tone);
    border-radius: 0 4px 4px 0;
    background: var(--tone-bg);
    font-size: 11px;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--c-ink-soft);
  }

  .chip.tone--done,
  .chip.tone--off,
  .chip.tone--past {
    color: var(--c-muted);
  }

  .chip.tone--off {
    text-decoration: line-through;
  }

  .chip--more {
    border-left-color: transparent;
    background: none;
    color: var(--c-muted);
  }
}

/* 选中那天的事 */
.day {
  margin-top: 14px;
  scroll-margin-top: 110px; /* 滚过来时不被顶部的标题栏挡住 */
}

.day__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.day__title {
  font-family: var(--font-sans);
  font-size: 15px;
  font-weight: 600;
}

.day__n {
  font-size: 12px;
  color: var(--c-muted);
}

.sub {
  margin-top: 18px;
}

.day__list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.day__row {
  display: flex;
  gap: 6px;
}

.ditem__co {
  flex: none;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 14px;
  box-shadow: var(--shadow-card);
  background: var(--c-white);
  font: inherit;
  font-size: 13px;
  white-space: nowrap;
  color: var(--c-ink-soft);
  cursor: pointer;
}

@media (hover: hover) {
  .ditem__co:hover {
    border-color: var(--c-ink);
    color: var(--c-ink);
  }
}

.ditem {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px 10px 0;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 14px;
  box-shadow: var(--shadow-card);
  background: var(--c-white);
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.ditem__bar {
  align-self: stretch;
  width: 4px;
  margin: -10px 0;
  background: var(--tone);
}

.ditem__time {
  width: 3em;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--c-ink-soft);
}

.ditem__what {
  display: grid;
  flex: 1;
  min-width: 0;
}

.ditem__what b,
.ditem__what span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ditem__what b {
  font-size: 14px;
}

.ditem__what span {
  font-size: 13px;
  color: var(--c-ink-soft);
}

.ditem__kind {
  font-size: 12px;
  white-space: nowrap;
  color: var(--c-muted);
}

.ditem--done,
.ditem--past,
.ditem--off {
  background: var(--c-soft);
}

.ditem--done .ditem__what,
.ditem--past .ditem__what,
.ditem--off .ditem__what {
  color: var(--c-muted);
}
</style>
