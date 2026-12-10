<script setup>
import { computed, ref } from 'vue'
import { dateMeaning } from './config'
import { go } from './router'
import { agenda, commit, setStatus, state } from './store'

// 待办「按类型」：把还没做的 ES、笔试、面试各归一组，方便找个时间一口气做完同一类
// 数据和「按日期」一样来自 agenda（有日期的 + 当前一步还没写日期的），只是换个分法
const TYPES = [
  { key: 'es', title: 'ES・书类', hint: '还没交的 ES、エントリー、書類', re: /ES|エントリーシート|書類|履歴書|応募|エントリー/i },
  { key: 'test', title: '笔试', hint: 'SPI、玉手箱、Webテスト、適性検査、コーディング…', re: /テスト|SPI|適性|検査|玉手箱|TG-WEB|GAB|CAB|筆記|コーディング|課題/i },
  { key: 'interview', title: '面试', hint: '还没面的，含 AI面接・録画面接', re: /面接|面談|GD|グループ/ },
]
const typeOf = (st) => {
  if (dateMeaning(st) === 'result') return []
  // 一个环节写成「ES・SPI」的，两组里都列
  return TYPES.filter((t) => t.re.test(st.name)).map((t) => t.key)
}

const weekday = ['日', '一', '二', '三', '四', '五', '六']
const dateLabel = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}（${weekday[new Date(`${day}T00:00`).getDay()]}）`
const isUrl = (v) => /^https?:\/\//.test(v ?? '')

const groups = computed(() => {
  const all = [...agenda.value.dated, ...agenda.value.undated.filter((x) => x.st.id)]
  return TYPES.map((t) => {
    const list = all.filter((x) => typeOf(x.st).includes(t.key))
    // 有日期的按日期，过期的放后面，没日期的最后
    const rank = (x) => (x.days == null ? 2 : x.days < 0 ? 1 : 0)
    list.sort((a, b) => rank(a) - rank(b) || (a.st.date + (a.st.time || '99')).localeCompare(b.st.date + (b.st.time || '99')))
    return { ...t, list }
  })
})

const whenText = (x) => {
  if (!x.st.date) return '没写日期'
  const d = x.days
  const due = d < 0 ? `过了 ${-d} 天` : d === 0 ? '今天' : d === 1 ? '明天' : `还有 ${d} 天`
  const what = dateMeaning(x.st) === 'event' ? (x.st.time ? `${x.st.time} 开始` : '那天参加') : dateMeaning(x.st) === 'unbooked' ? '前要预约' : '截止'
  return `${dateLabel(x.st.date)} ${what} · ${due}`
}
const tone = (x) => (x.days == null ? '' : x.days < 0 ? 'past' : x.days <= 1 ? 'red' : x.days <= 3 ? 'orange' : '')

// 点组标题收起 / 展开，记在本机
const read = () => {
  try {
    return localStorage.getItem('admin.typeFold') ?? ''
  } catch {
    return ''
  }
}
const closed = ref(new Set(read().split(',').filter(Boolean)))
const toggle = (key) => {
  const next = new Set(closed.value)
  next.has(key) ? next.delete(key) : next.add(key)
  closed.value = next
  try {
    localStorage.setItem('admin.typeFold', [...next].join(','))
  } catch {
    // 存不了就只在这次有效
  }
}
// 收起时提示最近的一件
const nextText = (g) => {
  const x = g.list.find((y) => y.days != null && y.days >= 0) ?? g.list[0]
  return x ? `最近：${x.company}${x.st.date ? ` · ${dateLabel(x.st.date)}` : ''}` : '没有'
}

const mark = (x) =>
  commit((list) => {
    setStatus(list.find((s) => s.id === x.sel.id).stages.find((y) => y.id === x.st.id), 'done')
  })
</script>

<template>
  <section v-for="g in groups" :key="g.key" class="group">
    <h2 class="group__title">
      <button type="button" class="group__toggle" :aria-expanded="!closed.has(g.key)" @click="toggle(g.key)">
        {{ g.title }} <span class="count">{{ g.list.length }}</span>
        <span class="chev group__arrow" :class="{ 'is-closed': closed.has(g.key) }" aria-hidden="true">›</span>
      </button>
    </h2>
    <p v-if="closed.has(g.key)" class="group__hint">{{ nextText(g) }}</p>
    <template v-else>
    <p class="group__hint">{{ g.hint }}</p>
    <p v-if="!g.list.length" class="empty">没有 🎉</p>
    <ul v-else class="rows">
      <li v-for="x in g.list" :key="x.key" class="row" :class="`row--${tone(x)}`">
        <button type="button" class="row__main" @click="go(`/s/${x.sel.id}`)">
          <span class="row__co">{{ x.company }}</span>
          <span class="row__stage"><span class="kind" :class="`kind--${x.sel.kind}`">{{ x.sel.kind }}</span>{{ x.st.name }}</span>
          <span class="row__when">{{ whenText(x) }}</span>
        </button>
        <span class="row__actions">
          <a v-if="isUrl(x.st.place)" :href="x.st.place" target="_blank" rel="noopener noreferrer" class="a-btn">链接 ↗</a>
          <a v-else-if="isUrl(x.sel.mypage)" :href="x.sel.mypage" target="_blank" rel="noopener noreferrer" class="a-btn">MyPage ↗</a>
          <button v-if="g.key !== 'interview'" type="button" class="a-btn" :disabled="state.busy" @click="mark(x)">✓ 做完了</button>
          <button v-else-if="x.days != null && x.days <= 0" type="button" class="a-btn" :disabled="state.busy" @click="mark(x)">✓ 面完了</button>
        </span>
      </li>
    </ul>
    </template>
  </section>
</template>

<style scoped>
.group {
  margin-bottom: 18px;
}

.group__title {
  margin-bottom: 4px;
  font-family: var(--font-sans);
  font-size: 17px;
  font-weight: 700;
  color: var(--c-ink);
}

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

.group__hint {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--c-muted);
}

.empty {
  margin: 0;
  font-size: 13px;
  color: var(--c-muted);
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--c-soft);
}

.row:first-child {
  border-top: none;
}

.row--red { box-shadow: inset 4px 0 0 var(--c-red); }
.row--orange { box-shadow: inset 4px 0 0 #f59e0b; }
.row--past .row__main { color: var(--c-muted); }

.row__main {
  display: grid;
  flex: 1 1 240px; /* 手机上放不下就把按钮挤到下一行，公司名不被压短 */
  gap: 2px;
  min-width: 0;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.row__co {
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row__stage {
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row__when {
  font-size: 12px;
  color: var(--c-muted);
}

.row--red .row__when { color: var(--c-red); font-weight: 600; }
.row--orange .row__when { color: var(--c-orange); font-weight: 600; }

.row__actions {
  display: flex;
  flex-shrink: 0;
  gap: 6px;
  margin-left: auto;
}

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
</style>
