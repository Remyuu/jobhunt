<script setup>
// 用 Google 注册 / 登录后还没设密码：提示设一个，以后用邮箱＋密码登录
import { ref } from 'vue'
import { auth, setPassword } from './api'

const emit = defineEmits(['close'])
const password = ref('')
const again = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  error.value = ''
  if (password.value.length < 8) return (error.value = '密码至少 8 位')
  if (password.value !== again.value) return (error.value = '两次输入的不一样')
  busy.value = true
  try {
    await setPassword(password.value)
    emit('close')
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="setpw">
    <form class="setpw__card" @submit.prevent="submit">
      <h2 class="setpw__title">设一个密码</h2>
      <p class="setpw__sub">以后用 <b>{{ auth.me?.email }}</b> ＋ 密码就能登录，不用每次跳 Google。</p>
      <!-- 让密码管理器知道是哪个账户的密码 -->
      <input type="email" name="username" autocomplete="username" :value="auth.me?.email" hidden readonly />
      <label class="field">
        新密码（至少 8 位）
        <input v-model="password" type="password" autocomplete="new-password" />
      </label>
      <label class="field">
        再输一次
        <input v-model="again" type="password" autocomplete="new-password" />
      </label>
      <p v-if="error" class="setpw__error" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn--solid setpw__btn" :disabled="busy">{{ busy ? '保存中…' : '保存密码' }}</button>
      <button type="button" class="setpw__skip" @click="emit('close')">以后再说</button>
    </form>
  </div>
</template>

<style scoped>
.setpw {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  padding: 16px;
  overflow-y: auto;
  background: rgba(29, 27, 25, 0.35);
}

.setpw__card {
  display: grid;
  gap: 14px;
  width: 100%;
  max-width: 360px;
  padding: 28px 24px 20px;
  border-radius: 18px;
  background: var(--c-white);
  box-shadow: var(--shadow-pop);
}

.setpw__title {
  margin: 0;
  font-size: 20px;
}

.setpw__sub {
  margin: -6px 0 4px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-muted);
  overflow-wrap: anywhere;
}

.setpw__error {
  margin: 0;
  font-size: 13px;
  color: #b3261e;
}

.setpw__btn {
  width: 100%;
  min-height: 44px;
  justify-content: center;
}

.setpw__skip {
  justify-self: center;
  padding: 4px;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--c-muted);
  cursor: pointer;
}
</style>
