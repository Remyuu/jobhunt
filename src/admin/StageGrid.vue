<script setup>
// 选考环节摆成格子：圆点颜色一眼看出走到哪，点格子就弹出面板改状态
import { stageDate, stageTone, toneLabel } from './store'

defineProps({ selection: { type: Object, required: true }, addable: Boolean })
defineEmits(['pick', 'add'])
</script>

<template>
  <ol class="grid">
    <li v-for="(st, i) in selection.stages" :key="st.id">
      <button
        type="button"
        class="cell"
        :class="`cell--${stageTone(selection, i) || 'todo'}`"
        :title="`${st.name}：${toneLabel[stageTone(selection, i)]}`"
        @click="$emit('pick', st)"
      >
        <span class="dot" />
        <span class="cell__name">{{ st.name }}</span>
        <span class="cell__date">{{ stageDate(st) || '　' }}</span>
      </button>
    </li>
    <li v-if="addable">
      <button type="button" class="cell cell--add" @click="$emit('add')">
        <span class="cell__plus">＋</span>
        <span class="cell__name">加环节</span>
      </button>
    </li>
  </ol>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(78px, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cell {
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 4px;
  width: 100%;
  height: 100%;
  padding: 9px 4px 7px;
  border: 1px solid var(--c-line);
  border-radius: 12px;
  background: var(--c-white);
  font: inherit;
  color: var(--c-ink);
  cursor: pointer;
}

.cell:active {
  transform: scale(0.97);
}

.dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #d6d2cc;
}

.cell__name {
  max-width: 100%;
  font-size: 12px;
  line-height: 1.3;
  text-align: center;
  overflow-wrap: anywhere;
}

.cell__date {
  font-size: 11px;
  color: var(--c-muted);
}

.cell--pass .dot { background: #2e9d55; }
.cell--pass .cell__date { color: var(--c-green); }
.cell--wait .dot { background: #e8a317; }
.cell--wait .cell__date { color: var(--c-orange); }
.cell--now { border-color: #b9cff2; background: var(--c-blue-bg); }
.cell--now .dot { background: #3b78e7; box-shadow: 0 0 0 3px #d4e3fb; }
.cell--now .cell__name { font-weight: 600; }
.cell--now .cell__date { color: var(--c-blue); }
.cell--next .dot { background: var(--c-white); box-shadow: inset 0 0 0 2px #a8a39d; }
.cell--next .cell__name { font-weight: 600; }
.cell--out .dot { background: #d94848; }
.cell--out .cell__date { color: var(--c-red); }
.cell--quit .dot { background: #8a857f; }

.cell--add {
  border-style: dashed;
  color: var(--c-muted);
}

.cell__plus {
  font-size: 14px;
  line-height: 14px;
}
</style>
