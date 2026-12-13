<script setup>
// 导航栏的「＋」：点开选「本選考」「インターン」（各自带默认流程），或者快速「记一件事」
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import QuickAdd from './QuickAdd.vue'
import { go, route } from './router'
import { state } from './store'

const open = ref(false)
const quick = ref(null)
const trigger = ref(null)
const menu = ref(null)

const add = (kind) => {
  open.value = false
  go(`/s/new?kind=${encodeURIComponent(kind)}`)
}
const note = () => {
  open.value = false
  quick.value?.start()
}

// 菜单开着：按 Esc 关掉
const close = () => {
  open.value = false
  trigger.value?.focus()
}
const onKey = (e) => {
  if (e.key === 'Escape') close()
}
watch(() => route.parts, () => (open.value = false))
watch(open, (v) => {
  if (v) {
    addEventListener('keydown', onKey)
    nextTick(() => menu.value?.querySelector('button')?.focus())
  } else removeEventListener('keydown', onKey)
})
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <div v-if="open" class="fab-mask" @click="close" />
  <div class="fab-wrap">
    <div v-if="open" id="new-actions" ref="menu" class="fab-menu" role="group" aria-label="新增方式">
      <button type="button" class="fab-item" @click="add('本選考')">
        <span class="fab-item__icon fab-item__icon--blue">本</span>
        <span class="fab-item__text"><b>新增本選考</b><small>ES → 適性検査 → 面接×3 → 内々定</small></span>
      </button>
      <button type="button" class="fab-item" @click="add('インターン')">
        <span class="fab-item__icon fab-item__icon--orange">イ</span>
        <span class="fab-item__text"><b>新增インターン</b><small>ES → 適性検査 → 面接 → 参加</small></span>
      </button>
      <button type="button" class="fab-item fab-item--plain" @click="note">
        <span class="fab-item__icon">✎</span>
        <span class="fab-item__text"><b>记一件事</b><small>看邮件时快速记个日程</small></span>
      </button>
    </div>
    <button ref="trigger" type="button" class="fab" :aria-controls="open ? 'new-actions' : undefined" :class="{ 'is-open': open }" :aria-expanded="open" aria-label="新增" @click="open = !open">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
      <span class="fab-label">新增</span>
    </button>
  </div>
  <QuickAdd ref="quick" bare :day="state.pickedDay" />
</template>

<style scoped>
.fab-wrap {
  position: relative;
  z-index: 8;
}

.fab {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 36px;
  padding: 0 15px 0 12px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  background: var(--c-accent);
  color: #fff;
  cursor: pointer;
}

.fab svg {
  width: 18px;
  height: 18px;
  transition: transform 0.2s;
}

.fab.is-open svg { transform: rotate(45deg); }

.fab-mask {
  position: fixed;
  inset: 0;
  z-index: 7;
  background: rgba(29, 27, 25, 0.14);
}

.fab-menu {
  position: absolute;
  top: calc(100% + 12px);
  right: 0;
  display: grid;
  gap: 4px;
  width: min(290px, calc(100vw - 32px));
  padding: 6px;
  border-radius: 18px;
  background: var(--c-white);
  box-shadow: var(--shadow-pop);
}

/* 手机上加号占底栏中间的固定位置，不会遮住待办或日历里的操作。 */
@media (max-width: 759px) {
  .fab-wrap {
    position: fixed;
    bottom: calc(10px + env(safe-area-inset-bottom));
    left: 50%;
    margin-left: -22px;
  }
  .fab { width: 44px; height: 44px; padding: 0; box-shadow: var(--shadow-card); }
  .fab svg { width: 24px; height: 24px; }
  .fab-label { display: none; }
  .fab-menu {
    top: auto;
    right: 50%;
    bottom: calc(100% + 24px);
    transform: translateX(50%);
    max-height: calc(100dvh - 108px);
    overflow: auto;
  }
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
