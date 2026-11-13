<script setup>
import { computed, ref } from 'vue'
import { calToken } from './api'

// 把截止日和活动订阅到手机自带的日历：会自动同步、到点提醒
const token = ref('')
const error = ref('')
const copied = ref(false)
const open = ref(false)

const httpsUrl = computed(() => token.value && `${location.origin}/api/cal/${token.value}.ics`)
const webcalUrl = computed(() => httpsUrl.value.replace(/^https?:/, 'webcal:'))
const googleUrl = computed(() => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl.value)}`)

const load = async (rotate = false) => {
  error.value = ''
  try {
    token.value = (await calToken(rotate)).token
  } catch {
    error.value = '没拿到链接，刷新后再试'
  }
}
const toggle = () => {
  open.value = !open.value
  if (open.value && !token.value) load()
}
const rotate = () => confirm('重新生成后，旧的订阅链接会失效，需要在手机上重新订阅。继续？') && load(true)
const copy = async () => {
  await navigator.clipboard.writeText(httpsUrl.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
</script>

<template>
  <section class="cal">
    <button type="button" class="cal__head" @click="toggle">
      <span>📅 加到手机日历，到点自动提醒</span>
      <span>{{ open ? '收起' : '设置 ›' }}</span>
    </button>
    <div v-if="open" class="cal__body">
      <p class="hint">
        订阅后，带日期的环节会自动出现在手机日历里：截止日提前 1 天和 3 小时提醒，活动提前 1 天和 1 小时提醒。这里改了，日历大约 1 小时内同步。
      </p>
      <p v-if="error" class="hint" style="color: var(--c-red)">{{ error }}</p>
      <p v-else-if="!token" class="hint">读取中…</p>
      <template v-else>
        <div class="cal__btns">
          <a :href="webcalUrl" class="a-btn a-btn--solid">iPhone / Mac 日历订阅</a>
          <a :href="googleUrl" target="_blank" rel="noopener noreferrer" class="a-btn">Google 日历</a>
          <button type="button" class="a-btn" @click="copy">{{ copied ? '已复制' : '复制链接' }}</button>
        </div>
        <p class="hint">
          这个链接不用登录就能读取日程，不要发给别人。万一泄露了：<button type="button" class="a-link" @click="rotate">重新生成链接</button>
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.cal {
  margin-top: 24px;
  border: 1px dashed var(--c-line);
  border-radius: 14px;
}

.cal__head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 12px 14px;
  border: none;
  background: none;
  font: inherit;
  font-size: 14px;
  color: var(--c-ink);
  cursor: pointer;
}

.cal__head {
  align-items: baseline;
  text-align: left;
}

.cal__head span:last-child {
  flex-shrink: 0;
  white-space: nowrap;
  color: var(--c-muted);
  font-size: 13px;
}

.cal__body {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.cal__btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
