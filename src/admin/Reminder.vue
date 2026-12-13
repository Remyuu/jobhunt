<script setup>
// 到点弹窗，在哪个标签页都会弹：
//   开始前 15 分钟：提醒一次；没有会议链接的，这时候告诉我去哪里找
//   开始前 5 分钟：大按钮直接进会议
//   开始 1 小时后：问参加了没有 → 参加了就标成完成、打开记录面板写笔记；没参加再问是改期还是不去了
import { computed, nextTick, ref, watch } from 'vue'
import LinkHints from './LinkHints.vue'
import StageSheet from './StageSheet.vue'
import { clearSchedule } from './schedule'
import { go } from './router'
import { commit, setStatus, state } from './store'
import { dismiss, isOffline, meetingOf, now, reminder, startText } from './today'

const dialog = ref(null)
const cur = reminder
const x = computed(() => cur.value?.x)
const after = computed(() => cur.value?.phase === 'after')
const meeting = computed(() => (x.value ? meetingOf(x.value) : null))
const notes = ref(null) // 参加完写笔记：{ sel, stage }
const absent = ref(false) // 点了「没参加」：再问是改期还是不去了

// 别的弹窗开着（正在填东西）就先不打断，等它关了再弹
const busyElsewhere = () => [...document.querySelectorAll('dialog[open]')].some((d) => d !== dialog.value)

watch(
  // 每次看表都检查一遍：别的弹窗关掉以后能补弹
  () => [cur.value?.key, now.value],
  async ([key]) => {
    await nextTick()
    const el = dialog.value
    if (!el) return
    if (key && !el.open && !busyElsewhere()) {
      absent.value = false
      el.showModal()
      el.focus()
      notify()
    }
    if (!key && el.open) el.close()
  },
  { immediate: true },
)

// 页面在后台时，再发一条系统通知（开了权限才有）
function notify() {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.visibilityState === 'visible') return
    const n = new Notification(after.value ? `参加了吗？${x.value.company}` : `${startText(x.value)}：${x.value.company}`, {
      body: `${x.value.st.time} ${x.value.st.name}${meeting.value || after.value ? '' : '（还没有会议链接）'}`,
      tag: cur.value.key,
    })
    n.onclick = () => {
      window.focus()
      n.close()
    }
  } catch {
    // 手机浏览器不让页面直接发通知，页面里的弹窗照常
  }
}

const close = () => cur.value && dismiss(cur.value.key)
const detail = () => {
  const id = x.value.sel.id
  close()
  go(`/s/${id}`)
}

const stageOf = (list, item) => list.find((s) => s.id === item.sel.id).stages.find((s) => s.id === item.st.id)
// 参加了：标成完成，接着打开记录面板写笔记
const attended = async () => {
  const item = x.value
  const key = cur.value.key
  const ok = await commit((list) => setStatus(stageOf(list, item), 'done'))
  if (!ok) return
  dismiss(key)
  notes.value = { sel: item.sel.id, stage: item.st.id }
}
// 没去成：这条选考到此结束，先问一句
const missed = async () => {
  const item = x.value
  if (!confirm(`${item.company} ${item.st.name}：标成「错过」？\n（这条选考会结束；标错了可以在选考里改回来）`)) return
  const key = cur.value.key
  if (await commit((list) => setStatus(stageOf(list, item), 'missed'))) dismiss(key)
}
// 改期：清掉日期放回「未开始」，等有了新日期再填
const reschedule = async () => {
  const item = x.value
  const key = cur.value.key
  const ok = await commit((list) => {
    const st = stageOf(list, item)
    clearSchedule(st)
  })
  if (ok) dismiss(key)
}
</script>

<template>
  <dialog ref="dialog" class="remind" tabindex="-1" @cancel.prevent="close">
    <div v-if="x" class="remind__card">
      <p class="remind__when" :class="{ 'remind__when--now': cur.phase === 'soon5' }">{{ after ? '参加了吗？' : startText(x) }}</p>
      <h2 class="remind__name">{{ x.company }}</h2>
      <p class="remind__stage">{{ x.st.time }} · {{ x.st.name }}<template v-if="x.st.format"> · {{ x.st.format }}</template></p>

      <template v-if="after">
        <div v-if="!absent" class="remind__btns">
          <button type="button" class="a-btn a-btn--solid remind__go" :disabled="state.busy" @click="attended">✓ 参加了</button>
          <button type="button" class="a-btn remind__go" @click="absent = true">没参加</button>
        </div>
        <div v-else class="remind__btns">
          <button type="button" class="a-btn remind__go" :disabled="state.busy" @click="reschedule">改期了</button>
          <button type="button" class="a-btn remind__go" :disabled="state.busy" @click="missed">不去了</button>
        </div>
        <button type="button" class="a-link remind__later" @click="close">等会再说</button>
      </template>

      <template v-else>
        <a v-if="meeting" :href="meeting.url" target="_blank" rel="noopener noreferrer" class="a-btn a-btn--solid remind__go" @click="close">进入 {{ meeting.app }} ↗</a>
        <p v-else-if="isOffline(x)" class="remind__place">📍 {{ x.st.place || '线下' }}</p>
        <LinkHints v-else :item="x" />
        <div class="remind__foot">
          <button type="button" class="a-link" @click="detail">服装、准备等详情 ›</button>
          <button type="button" class="a-link remind__later" @click="close">知道了</button>
        </div>
      </template>
    </div>
  </dialog>

  <StageSheet :sel-id="notes?.sel" :stage-id="notes?.stage" @close="notes = null" @more="go(`/s/${notes.sel}`)" />
</template>

<style scoped>
.remind {
  width: min(440px, calc(100vw - 32px));
  max-height: calc(100dvh - 48px);
  margin: auto;
  padding: 0;
  border: none;
  border-radius: 24px;
  background: var(--c-white);
  color: var(--c-ink);
  overflow-y: auto;
}

.remind:focus {
  outline: none;
}

.remind::backdrop {
  background: rgba(17, 17, 17, 0.45);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.remind__card {
  display: grid;
  gap: 10px;
  padding: 24px;
  text-align: center;
}

.remind__when {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--c-orange);
}

.remind__when--now {
  color: var(--c-red);
}

.remind__name {
  font-family: var(--font-sans);
  font-size: 22px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.remind__stage {
  margin: 0 0 6px;
  font-size: 14px;
  color: var(--c-muted);
}

.remind__go {
  justify-content: center;
  padding: 13px 20px;
  font-size: 16px;
}

.remind__place {
  margin: 0;
  font-size: 14px;
}

.remind__btns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.remind__btns .a-btn {
  justify-content: center;
}

.remind__later {
  justify-self: center;
  margin-top: 2px;
  color: var(--c-muted);
}

.remind__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
}
</style>
