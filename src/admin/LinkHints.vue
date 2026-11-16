<script setup>
// 没有会议链接时：只给一个最该点的按钮（入口页 / 原邮件 / MyPage，都没有就去 Gmail 搜公司名）
// 加一句记录里写的线索；其余的地方收在「其他地方」里
import { computed } from 'vue'
import { linkHints } from './today'

const props = defineProps({ item: { type: Object, required: true } })
const h = computed(() => linkHints(props.item))
const label = (l) => l.label.replace(/^原邮件[：:]\s*/, '✉ ')
const mail = computed(() => ({ label: `在 Gmail 搜「${h.value.name}」`, url: h.value.mail }))
const first = computed(() => h.value.links[0] ?? mail.value)
const rest = computed(() => (h.value.links.length ? [...h.value.links.slice(1), mail.value] : []))
// 最说明问题的一行：提到 URL / 链接的优先
const clue = computed(() => h.value.lines.find((l) => /URL|リンク|链接/i.test(l)) ?? h.value.lines[0] ?? '')
</script>

<template>
  <div class="nolink">
    <b class="nolink__title">⚠️ 还没有会议链接</b>
    <p v-if="clue" class="nolink__clue">{{ clue }}</p>
    <a :href="first.url" target="_blank" rel="noopener noreferrer" class="a-btn a-btn--solid nolink__go">去找链接：{{ label(first).replace(/（不是会议直链）/, '') }} ↗</a>
    <details v-if="rest.length" class="nolink__more">
      <summary>其他地方</summary>
      <div class="nolink__btns">
        <a v-for="l in rest" :key="l.url" :href="l.url" target="_blank" rel="noopener noreferrer" class="a-btn">{{ label(l) }} ↗</a>
      </div>
    </details>
  </div>
</template>

<style scoped>
.nolink {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--c-orange-bg);
  font-size: 13px;
  text-align: left;
}

.nolink__title {
  color: var(--c-orange);
}

/* 线索最多两行 */
.nolink__clue {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--c-ink);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.nolink__go {
  justify-content: center;
  padding: 10px 16px;
  white-space: normal;
  text-align: center;
}

.nolink__more > summary {
  font-size: 12px;
  color: var(--c-muted);
  cursor: pointer;
}

.nolink__btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.nolink__btns .a-btn {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
