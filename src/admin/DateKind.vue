<script setup>
// 日期标签旁边的小切换：这个日期是「截止」还是「举办」（那天去参加）
// 默认按环节名字猜；猜错了点一下就改，存成环节的 dateKind
import { dateLabel } from './config'

const props = defineProps({ meaning: { type: String, required: true }, booked: Boolean })
defineEmits(['set'])
const isDeadline = () => props.meaning === 'deadline' || props.meaning === 'unbooked'
</script>

<template>
  <span class="dk">
    <span>{{ booked ? '参加日期 *' : dateLabel[meaning] }}</span>
    <span v-if="!booked" class="dk__seg" role="group" aria-label="日期是截止还是举办">
      <button type="button" :aria-pressed="isDeadline()" @click.prevent="$emit('set', 'deadline')">截止</button>
      <button type="button" :aria-pressed="meaning === 'event'" @click.prevent="$emit('set', 'event')">举办</button>
    </span>
  </span>
</template>

<style scoped>
.dk {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  /* 和旁边「时间」的标签一样高，输入框才对得齐 */
  height: 1.4em;
}

.dk__seg {
  display: inline-flex;
  border: 1px solid var(--c-line);
  border-radius: 999px;
  overflow: hidden;
}

.dk__seg button {
  padding: 0 9px;
  border: 0;
  background: var(--c-white);
  font: inherit;
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-muted);
  cursor: pointer;
}

.dk__seg button[aria-pressed='true'] {
  background: var(--c-ink);
  color: #fff;
}
</style>
