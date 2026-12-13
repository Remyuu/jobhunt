<script setup>
import { nextTick, ref, watch } from 'vue'
import { state } from './store'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  canSave: { type: Boolean, default: true },
  saveLabel: { type: String, default: '保存' },
  canDelete: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'save', 'delete'])

const dialog = ref(null)

watch(
  () => props.open,
  async (open) => {
    await nextTick()
    const el = dialog.value
    if (!el) return
    if (open && !el.open) {
      state.notice = ''
      el.showModal()
      // 打开时浏览器会把焦点放在右上角的「×」上，手机上会显示一圈蓝框；改成让整个面板拿焦点
      el.focus()
    }
    if (!open && el.open) el.close()
  },
  { immediate: true },
)

const onClick = (e) => {
  if (!props.busy && e.target === dialog.value) emit('close')
}
</script>

<template>
  <dialog ref="dialog" class="sheet" tabindex="-1" @click="onClick" @cancel.prevent="!busy && emit('close')">
    <form v-if="open" class="sheet__card" @submit.prevent="emit('save')">
      <header class="sheet__head">
        <h2 class="sheet__title">{{ title }}</h2>
        <button type="button" class="sheet__close" aria-label="关闭" :disabled="busy" @click="emit('close')">×</button>
      </header>

      <p v-if="state.notice" class="notice" role="alert" @click="state.notice = ''">{{ state.notice }}</p>
      <div class="sheet__body">
        <slot />
      </div>

      <footer class="sheet__foot">
        <button v-if="canDelete" type="button" class="sheet__delete" :disabled="busy" @click="emit('delete')">删除</button>
        <button type="submit" class="btn btn--solid sheet__save" :disabled="busy || !canSave">{{ busy ? '保存中…' : saveLabel }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.sheet {
  width: min(560px, calc(100vw - 32px));
  max-height: calc(100dvh - 48px);
  margin: auto;
  padding: 0;
  border: none;
  border-radius: 24px;
  background: transparent;
  color: var(--c-ink);
  overflow: visible;
}

.sheet::backdrop {
  background: rgba(17, 17, 17, 0.45);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.sheet__card {
  display: flex;
  min-width: 0;
  overflow: hidden;
  flex-direction: column;
  max-height: calc(100dvh - 48px);
  background: var(--c-white);
  border-radius: 24px;
}

.sheet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px 24px 12px;
}

.sheet__title {
  font-family: var(--font-sans);
  font-size: 18px;
  font-weight: 600;
}

.sheet:focus {
  outline: none;
}

.sheet__close {
  width: 36px;
  height: 36px;
  border: 1px solid var(--c-line);
  border-radius: 50%;
  background: transparent;
  font-size: 20px;
  line-height: 1;
  color: var(--c-ink);
  cursor: pointer;
}

.sheet__card .notice { margin: 0 24px 4px; }

.sheet__body {
  display: grid;
  /* 一列，宽度不跟着里面最宽的东西撑大（iPhone 上日期框、长链接会把整个弹窗撑出屏幕） */
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  overflow-x: hidden;
  padding: 8px 24px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.sheet__foot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 24px 22px;
  border-top: 1px solid var(--c-line);
}

.sheet__save {
  margin-left: auto;
  padding: 10px 28px;
}

.sheet__save:disabled {
  opacity: 0.5;
}

.sheet__delete {
  border: none;
  background: none;
  font: inherit;
  font-size: 14px;
  color: #b42318;
  cursor: pointer;
}

/* 手机上贴底显示，方便单手操作 */
@media (max-width: 560px) {
  .sheet {
    width: 100vw;
    max-width: 100vw;
    margin: auto 0 0;
    border-radius: 24px 24px 0 0;
  }

  .sheet__card {
    max-height: 92dvh;
    border-radius: 24px 24px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
  }
}
</style>
