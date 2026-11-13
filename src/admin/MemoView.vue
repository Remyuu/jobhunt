<script setup>
import { computed } from 'vue'
import { markdown } from './markdown'
import { go } from './router'
import { memoDates, state } from './store'

const props = defineProps({ id: { type: String, required: true } })
const memo = computed(() => state.snap.memos.find((m) => m.id === props.id))
</script>

<template>
  <p v-if="!memo" class="state">找不到这条备忘（可能已经删掉了）</p>
  <template v-else>
    <div class="detail-bar">
      <span />
      <button type="button" class="a-btn" @click="go(`/m/${memo.id}/edit`)">✎ 编辑</button>
    </div>
    <h2 class="detail-title">{{ memo.title || '无标题' }}</h2>
    <p class="hint">{{ memoDates(memo) }}</p>
    <!-- eslint-disable-next-line vue/no-v-html -- markdown() 先整体转义再加标签 -->
    <div v-if="memo.body" class="md memo-body" v-html="markdown(memo.body)" />
    <p v-else class="hint">还没写内容</p>
  </template>
</template>

<style scoped>
.memo-body {
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid var(--c-line);
  border-radius: 14px;
  background: var(--c-white);
  overflow-wrap: anywhere;
}
</style>
