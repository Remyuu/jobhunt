<script setup>
// 右下角的「＋」：点开选「本選考」「インターン」（各自带默认流程），或者快速「记一件事」
import { onBeforeUnmount, ref, watch } from 'vue'
import QuickAdd from './QuickAdd.vue'
import { go } from './router'
import { state } from './store'

const open = ref(false)
const quick = ref(null)

const add = (kind) => {
  open.value = false
  go(`/s/new?kind=${encodeURIComponent(kind)}`)
}
const note = () => {
  open.value = false
  quick.value?.start()
}

// 菜单开着：按 Esc 关掉
const onKey = (e) => e.key === 'Escape' && (open.value = false)
watch(open, (v) => (v ? addEventListener('keydown', onKey) : removeEventListener('keydown', onKey)))
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <div v-if="open" class="fab-mask" @click="open = false" />
  <div class="fab-wrap">
    <div v-if="open" class="fab-menu" role="menu">
      <button type="button" class="fab-item" role="menuitem" @click="add('本選考')">
        <span class="fab-item__icon fab-item__icon--blue">本</span>
        <span class="fab-item__text"><b>新增本選考</b><small>ES → 適性検査 → 面接×3 → 内々定</small></span>
      </button>
      <button type="button" class="fab-item" role="menuitem" @click="add('インターン')">
        <span class="fab-item__icon fab-item__icon--orange">イ</span>
        <span class="fab-item__text"><b>新增インターン</b><small>ES → 適性検査 → 面接 → 参加</small></span>
      </button>
      <button type="button" class="fab-item fab-item--plain" role="menuitem" @click="note">
        <span class="fab-item__icon">✎</span>
        <span class="fab-item__text"><b>记一件事</b><small>看邮件时快速记个日程</small></span>
      </button>
    </div>
    <button type="button" class="fab" :class="{ 'is-open': open }" :aria-expanded="open" aria-label="新增" @click="open = !open">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  </div>
  <QuickAdd ref="quick" bare :day="state.pickedDay" />
</template>

<style scoped>
.fab-wrap {
  position: fixed;
  right: max(18px, calc((100vw - 960px) / 2 + 18px));
  bottom: calc(24px + env(safe-area-inset-bottom));
  z-index: 8;
  display: grid;
  justify-items: end;
  gap: 12px;
}

/* 手机：浮在底部标签栏上面 */
@media (max-width: 759px) {
  .fab-wrap {
    right: 16px;
    bottom: calc(76px + env(safe-area-inset-bottom));
  }
}

.fab {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border: none;
  border-radius: 50%;
  background: var(--c-accent);
  box-shadow: var(--shadow-pop);
  color: #fff;
  cursor: pointer;
  transition: transform 0.2s;
}

.fab.is-open {
  transform: rotate(45deg);
}

.fab-mask {
  position: fixed;
  inset: 0;
  z-index: 7;
  background: rgba(29, 27, 25, 0.18);
}

.fab-menu {
  display: grid;
  gap: 4px;
  width: min(290px, calc(100vw - 32px));
  padding: 6px;
  border-radius: 18px;
  background: var(--c-white);
  box-shadow: var(--shadow-pop);
}

.fab-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border: none;
  border-radius: 12px;
  background: none;
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

@media (hover: hover) {
  .fab-item:hover {
    background: var(--c-soft);
  }
}

.fab-item--plain {
  border-top: 1px solid var(--c-line);
  border-radius: 0 0 12px 12px;
}

.fab-item__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--c-soft);
  font-size: 15px;
  font-weight: 700;
  color: var(--c-ink-soft);
}

.fab-item__icon--blue {
  background: var(--c-blue-bg);
  color: var(--c-blue);
}

.fab-item__icon--orange {
  background: var(--c-orange-bg);
  color: var(--c-orange);
}

.fab-item__text {
  display: grid;
  min-width: 0;
}

.fab-item__text b {
  font-size: 15px;
}

.fab-item__text small {
  font-size: 12px;
  color: var(--c-muted);
}
</style>
