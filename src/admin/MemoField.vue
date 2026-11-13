<script setup>
// 环节的「记录」输入框 + 复盘小标题按钮（＋ 被问了什么 / 答得好的 / 要改进的）
// 点一下就把小标题插进记录里，光标停在新的一行；「面试经验」页按这些小标题汇总
import { nextTick, ref } from 'vue'
import { reviewSections } from './config'
import { insertSection } from './review'

const model = defineModel({ type: String, default: '' })
defineProps({
  label: { type: String, default: '记录' },
  rows: { type: Number, default: 4 },
  placeholder: { type: String, default: '' },
})

const box = ref(null)
const add = async (title) => {
  const { text, caret } = insertSection(model.value, title)
  model.value = text
  await nextTick()
  const el = box.value
  if (!el) return
  el.focus()
  el.setSelectionRange(caret, caret)
}
</script>

<template>
  <div class="field">
    <span>{{ label }}</span>
    <div class="review" aria-label="插入复盘小标题">
      <button v-for="s in reviewSections" :key="s.key" type="button" class="review__btn" @click="add(s.title)">＋ {{ s.title }}</button>
    </div>
    <textarea ref="box" v-model="model" :rows="rows" :placeholder="placeholder" />
  </div>
</template>

<style scoped>
.review {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.review__btn {
  padding: 3px 10px;
  border: 1px dashed var(--c-line);
  border-radius: 999px;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--c-ink-soft);
  cursor: pointer;
}

@media (hover: hover) {
  .review__btn:hover {
    border-style: solid;
    border-color: var(--c-ink-soft);
  }
}
</style>
