<script setup>
// 表单里不常用的项目收在这里：默认收起；里面已经填了东西就一开始展开，免得以为内容丢了
import { ref } from 'vue'

const props = defineProps({
  label: { type: String, default: '更多' }, // 收起时按钮上写的，例：「职种、MyPage、备注、图片」
  filled: { type: Number, default: 0 }, // 里面已填了几项
  open: { type: Boolean, default: false }, // 强制一开始就展开
})

const shown = ref(props.open || props.filled > 0)
</script>

<template>
  <button type="button" class="more" :aria-expanded="shown" @click="shown = !shown">
    <span class="more__label">{{ shown ? '收起' : `＋ ${label}` }}</span>
    <span v-if="filled" class="more__meta">已填 {{ filled }} 项</span>
    <span class="more__arrow" aria-hidden="true">{{ shown ? '▴' : '▾' }}</span>
  </button>
  <div v-show="shown" class="more__body"><slot /></div>
</template>

<style scoped>
.more {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 14px;
  border: 1px dashed var(--c-line);
  border-radius: 12px;
  background: none;
  font: inherit;
  font-size: 14px;
  text-align: left;
  color: var(--c-blue);
  cursor: pointer;
}

.more[aria-expanded='true'] {
  border-style: solid;
  color: var(--c-muted);
}

.more__label {
  flex: 1;
  min-width: 0;
}

.more__meta {
  font-size: 12px;
  color: var(--c-muted);
  white-space: nowrap;
}

.more__arrow {
  font-size: 11px;
  color: var(--c-muted);
}

.more__body {
  display: grid;
  gap: inherit;
}
</style>
