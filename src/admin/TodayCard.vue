<script setup>
// 待办页最上面的「今天」：今天的事按时间排成一列，一行只有 时间 · 公司 · 一个按钮
//   要去的：有会议链接就一键进；没有的标「找链接」，点开看去哪里找
//   今天截止 / 出结果的：名字后面带个小标签
import { computed, ref } from 'vue'
import LinkHints from './LinkHints.vue'
import { go } from './router'
import { isOffline, meetingOf, minsTo, needsLink, now, startText, todayPlan, tomorrowNoLink } from './today'

const weekday = ['日', '一', '二', '三', '四', '五', '六']
const title = computed(() => {
  const d = new Date(now.value)
  return `${d.getMonth() + 1}/${d.getDate()}（${weekday[d.getDay()]}）`
})
const rows = computed(() =>
  [
    ...todayPlan.value.events.map((x) => ({ x, type: 'event' })),
    ...todayPlan.value.deadlines.map((x) => ({ x, type: 'deadline' })),
    ...todayPlan.value.results.map((x) => ({ x, type: 'result' })),
  ].sort((a, b) => (a.x.st.time || '99').localeCompare(b.x.st.time || '99')),
)
// 过去了的灰掉：日程按开始后 1 小时算，截止按钟点算
const over = (r) => !!r.x.st.time && minsTo(r.x) < (r.type === 'event' ? -60 : 0)
const sub = (r) => {
  if (r.type !== 'event') return r.x.st.name
  return r.x.st.time ? `${r.x.st.name} · ${over(r) ? '已结束' : startText(r.x)}` : r.x.st.name
}
const openHint = ref('')

// 桌面通知：页面开着但切到别的窗口时也能看到提醒
const canAsk = ref(typeof Notification !== 'undefined' && Notification.permission === 'default')
const askNotify = async () => {
  try {
    await Notification.requestPermission()
  } catch {
    // 这个浏览器不支持，就只用页面里的弹窗
  }
  canAsk.value = false
}
</script>

<template>
  <section v-if="rows.length || tomorrowNoLink.length" class="today">
    <header class="today__head">
      <h2 class="today__title">今天 <span class="today__date">{{ title }}</span></h2>
      <button v-if="canAsk && todayPlan.events.length" type="button" class="a-link today__notify" @click="askNotify">开启通知</button>
    </header>

    <ul v-if="rows.length" class="today__list">
      <li v-for="r in rows" :key="r.x.key" class="row" :class="{ 'row--over': over(r) }">
        <button type="button" class="row__main" @click="go(`/s/${r.x.sel.id}`)">
          <b class="row__time">{{ r.x.st.time || '全天' }}</b>
          <span class="row__what">
            <span class="row__name">{{ r.x.company }}</span>
            <span class="row__stage">{{ sub(r) }}</span>
          </span>
        </button>
        <div v-if="r.type !== 'event'" class="row__act">
          <span class="row__tag">{{ r.type === 'deadline' ? '截止' : '出结果' }}</span>
        </div>
        <div v-else-if="!over(r)" class="row__act">
          <a v-if="meetingOf(r.x)" :href="meetingOf(r.x).url" target="_blank" rel="noopener noreferrer" class="a-btn a-btn--solid" :title="`进入 ${meetingOf(r.x).app}`">进入 ↗</a>
          <span v-else-if="isOffline(r.x)" class="row__tag">线下</span>
          <button v-else type="button" class="a-btn row__warn" @click="openHint = openHint === r.x.key ? '' : r.x.key">⚠️ 找链接</button>
        </div>
        <LinkHints v-if="r.type === 'event' && !over(r) && needsLink(r.x) && openHint === r.x.key" :item="r.x" class="row__hints" />
      </li>
    </ul>

    <p v-if="tomorrowNoLink.length" class="today__tomorrow">
      ⚠️ 明天还缺会议链接：
      <button v-for="x in tomorrowNoLink" :key="x.key" type="button" class="a-link" @click="go(`/s/${x.sel.id}`)">{{ x.st.time }} {{ x.company }}</button>
    </p>
  </section>
</template>

<style scoped>
.today {
  margin-bottom: 18px;
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
}

.today__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 4px;
}

.today__title {
  font-family: var(--font-sans);
  font-size: 17px;
  font-weight: 700;
  color: var(--c-ink);
}

.today__date {
  margin-left: 4px;
  font-size: 13px;
  font-weight: 400;
  color: var(--c-muted);
}

.today__notify {
  font-size: 12px;
  color: var(--c-muted);
}

.today__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 10px 0;
  border-top: 1px solid var(--c-line);
}

.row:first-child {
  border-top: none;
}

.row--over .row__name,
.row--over .row__time {
  color: var(--c-muted);
  font-weight: 400;
}

.row__main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.row__time {
  flex-shrink: 0;
  width: 52px;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.row__what {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  min-width: 0;
}

.row__name {
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row__stage {
  overflow: hidden;
  font-size: 12px;
  color: var(--c-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row__act {
  flex-shrink: 0;
}

.row__warn {
  border-color: transparent;
  background: var(--c-orange-bg);
  color: var(--c-orange);
  font-weight: 600;
}

.row__tag {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--c-soft);
  font-size: 12px;
  color: var(--c-muted);
}

.row__hints {
  flex: 1 1 100%;
}

.today__tomorrow {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--c-orange);
}
</style>
