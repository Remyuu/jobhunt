<script setup>
// 登录页：盖在整个后台上面（没登录 / 会话过期时出现），登好了就收起来
// 编辑到一半会话过期的话，下面的页面还在，登录后再点一次保存就行
import { nextTick, onMounted, ref } from 'vue'
import { login } from './api'

const emit = defineEmits(['done'])
const user = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const userInput = ref(null)

onMounted(() => nextTick(() => userInput.value?.focus()))

async function submit() {
  if (busy.value) return
  error.value = ''
  if (!user.value.trim() || !password.value) {
    error.value = '请填邮箱和密码'
    return
  }
  busy.value = true
  try {
    await login(user.value.trim(), password.value)
    password.value = ''
    emit('done')
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="login">
    <form class="login__card" @submit.prevent="submit">
      <h1 class="login__title">就活</h1>
      <p class="login__sub">登录后继续</p>
      <label class="field">
        邮箱
        <input ref="userInput" v-model="user" name="username" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" />
      </label>
      <label class="field">
        密码
        <input v-model="password" name="password" type="password" autocomplete="current-password" />
      </label>
      <p v-if="error" class="login__error" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn--solid login__btn" :disabled="busy">{{ busy ? '登录中…' : '登录' }}</button>
    </form>
  </div>
</template>

<style scoped>
.login {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 16px;
  overflow-y: auto;
  background: var(--c-cream);
}

.login__card {
  display: grid;
  gap: 14px;
  width: 100%;
  max-width: 360px;
  padding: 32px 24px 28px;
  border-radius: 18px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
}

.login__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 28px;
  font-weight: 700;
  text-align: center;
}

.login__sub {
  margin: -8px 0 6px;
  font-size: 13px;
  color: var(--c-muted);
  text-align: center;
}

.login__error {
  margin: 0;
  font-size: 13px;
  color: #b3261e;
}

.login__btn {
  width: 100%;
  min-height: 44px;
  margin-top: 4px;
  justify-content: center;
}
</style>
