<script setup>
import { computed } from 'vue'
import { go } from './router'
import { memoDates, state } from './store'

const memos = computed(() => [...(state.snap?.memos ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
// 列表里预览用：去掉 Markdown 记号
const plain = (body) => body.replace(/^\s*(#+|[-*]( \[[ x]\])?|\d+\.|>)\s*/gm, '').replace(/\*\*|~~|`/g, '')
</script>

<template>
  <div class="toolbar">
    <button type="button" class="a-btn a-btn--solid" @click="go('/m/new')">＋ 新备忘</button>
    <!-- 面试经验：各场面试的复盘汇总 -->
    <div class="seg">
      <button type="button" :aria-pressed="true">我的备忘</button>
      <button type="button" :aria-pressed="false" @click="go('/x')">面试经验</button>
    </div>
  </div>
  <p v-if="!memos.length" class="state">可以放 ES 模板、自我 PR、常用回答等</p>
  <ul class="memos">
    <li v-for="m in memos" :key="m.id">
      <button type="button" class="memo" @click="go(`/m/${m.id}`)">
        <span class="memo__title">{{ m.title || '无标题' }}</span>
        <span v-if="m.body" class="memo__body">{{ plain(m.body) }}</span>
        <span class="memo__date">{{ memoDates(m) }}</span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.memos {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.memo {
  display: grid;
  gap: 4px;
  width: 100%;
  padding: 12px 14px;
  border: 1px solid var(--c-line);
  border-radius: 14px;
  background: var(--c-white);
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.memo__title {
  font-weight: 600;
}

.memo__body {
  display: -webkit-box;
  overflow: hidden;
  font-size: 13px;
  color: var(--c-muted);
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.memo__date {
  font-size: 12px;
  color: var(--c-muted);
}
</style>
