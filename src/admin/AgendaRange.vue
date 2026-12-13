<script setup>
// 从今天起的两周，点日期打开月历当天。圆点数表示未完成的件数，最多三个。
import { computed } from 'vue'
import { go } from './router'
import { DAY, dateText } from './schedule'
import { agenda, today } from './store'

const days = computed(() => {
  const start = Date.parse(today())
  const counts = Array(14).fill(0)
  for (const x of agenda.value.dated) {
    if (x.days >= 0 && x.days < counts.length) counts[x.days]++
  }
  return counts.map((count, i) => {
    const d = new Date(start + i * DAY)
    const date = d.toISOString().slice(0, 10)
    return {
      date, count,
      weekday: '日一二三四五六'[d.getUTCDay()],
      label: d.getUTCDate() === 1 ? `${d.getUTCMonth() + 1}/1` : d.getUTCDate(),
      title: `${dateText(date)}，${count} 件待办`,
    }
  })
})
</script>

<template>
  <section class="range">
    <header>
      <h2>未来两周</h2>
      <button type="button" class="a-link" @click="go('/cal')">查看月历 ›</button>
    </header>
    <div class="range__grid">
      <span v-for="d in days.slice(0, 7)" :key="d.weekday" class="range__weekday">{{ d.weekday }}</span>
      <button
        v-for="(d, i) in days"
        :key="d.date"
        type="button"
        class="range__day"
        :aria-current="i === 0 ? 'date' : undefined"
        :aria-label="d.title"
        :title="d.title"
        @click="go(`/cal?day=${d.date}`)"
      >
        {{ d.label }}
        <span class="range__dots" aria-hidden="true">
          <i v-for="n in Math.min(d.count, 3)" :key="n" />
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.range {
  order: 1;
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
h2 { font-size: 17px; }
.range__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px 2px;
  margin-top: 10px;
  text-align: center;
}
.range__weekday {
  font-size: 12px;
  color: var(--c-muted);
}
.range__day {
  display: grid;
  align-content: center;
  gap: 3px;
  height: 42px;
  border: 0;
  border-radius: 12px;
  background: none;
  font: inherit;
  font-size: 14px;
  line-height: 1.4;
  color: var(--c-ink);
  cursor: pointer;
}
.range__day:hover { background: var(--c-soft); }
.range__day[aria-current] {
  background: var(--c-ink);
  color: var(--c-white);
  font-weight: 600;
}
.range__dots {
  display: flex;
  justify-content: center;
  gap: 2px;
  height: 5px;
}
.range__dots i {
  width: 5px;
  border-radius: 50%;
  background: var(--c-blue);
}
[aria-current] .range__dots i { background: #f6b6c8; }
</style>
