<script setup>
// 日历页底部的「账户」：看是哪个账户、改密码；owner 还能发邀请码给别人注册
import { ref } from 'vue'
import { auth, createInvite, loadMe, setPassword } from './api'

const open = ref(false)
const current = ref('')
const password = ref('')
const again = ref('')
const msg = ref('')
const error = ref('')
const busy = ref(false)
const invite = ref(null)
const inviteError = ref('')

const toggle = () => {
  open.value = !open.value
  if (open.value && !auth.me) loadMe().catch(() => {})
}

async function save() {
  msg.value = error.value = ''
  if (password.value.length < 8) return (error.value = '新密码至少 8 位')
  if (password.value !== again.value) return (error.value = '两次输入的新密码不一样')
  busy.value = true
  try {
    await setPassword(password.value, current.value)
    current.value = password.value = again.value = ''
    msg.value = '密码改好了。别的设备上需要重新登录。'
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

async function makeInvite() {
  inviteError.value = ''
  try {
    invite.value = await createInvite()
  } catch (e) {
    inviteError.value = `没生成：${e.message}`
  }
}
</script>

<template>
  <p v-if="auth.me?.preview" class="hint">当前为本地预览，数据仅保存在本机。账户和邀请功能请在登录模式下使用。</p>
  <section v-else class="acct">
    <button type="button" class="acct__head" @click="toggle">
      <span>👤 账户</span>
      <span>{{ open ? '收起' : '设置 ›' }}</span>
    </button>
    <div v-if="open" class="acct__body">
      <p class="hint">现在登录的是 <b>{{ auth.me?.email ?? '…' }}</b></p>

      <form class="acct__form" @submit.prevent="save">
        <p class="acct__label">{{ auth.me?.hasPassword ? '改密码' : '设密码' }}</p>
        <input type="email" name="username" autocomplete="username" :value="auth.me?.email" hidden readonly />
        <label v-if="auth.me?.hasPassword" class="field">
          现在的密码（刚用 Google 登录的 15 分钟内可以不填）
          <input v-model="current" type="password" autocomplete="current-password" />
        </label>
        <label class="field">
          新密码（至少 8 位）
          <input v-model="password" type="password" autocomplete="new-password" />
        </label>
        <label class="field">
          再输一次
          <input v-model="again" type="password" autocomplete="new-password" />
        </label>
        <p v-if="error" class="hint" style="color: var(--c-red)">{{ error }}</p>
        <p v-if="msg" class="hint">{{ msg }}</p>
        <button type="submit" class="a-btn a-btn--solid" :disabled="busy">{{ busy ? '保存中…' : '保存密码' }}</button>
      </form>

      <template v-if="auth.me?.owner">
        <p class="acct__label">邀请别人</p>
        <p class="hint">生成一个邀请码发给对方，对方在登录页点「第一次用？」，填码后用 Google 注册。对方有自己的一份数据，看不到你的。</p>
        <p v-if="invite" class="acct__code">
          <b>{{ invite.code }}</b><span class="hint">{{ invite.days }} 天内有效，只能用一次</span>
        </p>
        <p v-if="inviteError" class="hint" style="color: var(--c-red)">{{ inviteError }}</p>
        <button type="button" class="a-btn" @click="makeInvite">{{ invite ? '再生成一个' : '生成邀请码' }}</button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.acct {
  margin-top: 12px;
  border: 1px dashed var(--c-line);
  border-radius: 14px;
}

.acct__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 12px 14px;
  border: none;
  background: none;
  font: inherit;
  font-size: 14px;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.acct__head span:last-child {
  flex-shrink: 0;
  white-space: nowrap;
  color: var(--c-muted);
  font-size: 13px;
}

.acct__body,
.acct__form {
  display: grid;
  gap: 10px;
}

.acct__body {
  padding: 0 14px 14px;
  overflow-wrap: anywhere;
}

.acct__body > .a-btn,
.acct__form > .a-btn {
  justify-self: start;
}

.acct__label {
  margin: 6px 0 0;
  font-size: 13px;
  font-weight: 600;
}

.acct__code {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin: 0;
}

.acct__code b {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 20px;
  letter-spacing: 0.08em;
  user-select: all;
}
</style>
