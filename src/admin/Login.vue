<script setup>
// 登录页：盖在整个后台上面（没登录 / 会话过期时出现），登好了就收起来
// 编辑到一半会话过期的话，下面的页面还在，登录后再点一次保存就行
// - 邮箱＋密码
// - 用 Google 登录（忘了密码也走这里，登录后重设）
// - 第一次用：填邀请码，再用 Google 注册
import { nextTick, onMounted, ref } from 'vue'
import { login } from './api'

const emit = defineEmits(['done'])
const user = ref('')
const password = ref('')
const invite = ref('')
const error = ref('')
const busy = ref(false)
const joining = ref(false)
const userInput = ref(null)
const dialog = ref(null)

// Google 登录失败跳回来时，网址上带着 ?login_error=<原因>
const googleErrors = {
  need_invite: '这个 Google 账户还没注册。第一次用要先填邀请码，再点「用 Google 注册」',
  bad_invite: '邀请码不对，或者已经过期 / 用过了',
  expired: '登录超时了，请再试一次',
  cancelled: '已取消 Google 登录',
  google_failed: 'Google 登录没成功，请再试一次',
  too_many: '试错太多次了，请 15 分钟后再试',
  owner_taken: '这个账户已经有人用了，请联系管理员',
  not_configured: 'Google 登录还没配置好',
}

onMounted(() => {
  dialog.value.showModal()
  const url = new URL(location.href)
  const code = url.searchParams.get('login_error')
  if (code) {
    error.value = googleErrors[code] ?? `登录没成功（${code}）`
    if (code === 'need_invite' || code === 'bad_invite') joining.value = true
    url.searchParams.delete('login_error')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  }
  nextTick(() => userInput.value?.focus())
})

async function submit() {
  if (busy.value) return
  error.value = ''
  if (!user.value.trim() || !password.value) {
    error.value = '请填邮箱和密码'
    return
  }
  busy.value = true
  try {
    if (!(await login(user.value.trim(), password.value))) return
    password.value = ''
    emit('done')
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

const google = () => (location.href = '/api/auth/google')
function register() {
  const code = invite.value.trim()
  if (!code) {
    error.value = '请填邀请码'
    return
  }
  location.href = `/api/auth/google?invite=${encodeURIComponent(code)}`
}
</script>

<template>
  <dialog ref="dialog" class="login" aria-labelledby="login-title" @cancel.prevent>
    <div class="login__card">
      <h1 id="login-title" class="login__title"><img src="/jobhunt/logo.svg" width="44" height="44" alt="" />就活</h1>
      <p class="login__sub">登录后继续</p>

      <form class="login__form" @submit.prevent="submit">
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

      <p class="login__or"><span>或者</span></p>
      <button type="button" class="btn btn--ghost login__btn" @click="google">
        <svg class="login__g" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z" />
          <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8h-4v3.1A12 12 0 0 0 12 24z" />
          <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
          <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8z" />
        </svg>
        用 Google 登录
      </button>
      <p class="login__hint">忘了密码？用 Google 登录后，在「日历」页底部的「账户」里重设。</p>

      <button v-if="!joining" type="button" class="login__link" @click="joining = true">第一次用？有邀请码点这里</button>
      <div v-else class="login__join">
        <label class="field">
          邀请码
          <input v-model="invite" autocomplete="off" autocapitalize="characters" spellcheck="false" @keydown.enter.prevent="register" />
        </label>
        <button type="button" class="btn btn--ghost login__btn" @click="register">用 Google 注册</button>
        <p class="login__hint">注册后设一个密码，以后用邮箱＋密码登录就行。每个账户的数据互相看不到。</p>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.login[open] {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  border: 0;
  color: inherit;
  display: grid;
  justify-items: center;
  align-items: safe center;
  padding: 16px;
  overflow-y: auto;
  background: var(--c-cream);
}

.login__card,
.login__form,
.login__join {
  display: grid;
  gap: 14px;
}

.login__card {
  width: 100%;
  max-width: 360px;
  padding: 32px 24px 24px;
  border-radius: 18px;
  background: var(--c-white);
  box-shadow: var(--shadow-card);
}

.login__title {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-family: var(--font-serif);
  font-size: 28px;
  font-weight: 700;
  text-align: center;
}

.login__title img {
  border-radius: 12px;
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
  line-height: 1.5;
  color: #b3261e;
}

.login__btn {
  width: 100%;
  min-height: 44px;
  justify-content: center;
  gap: 8px;
}

.login__g {
  width: 18px;
  height: 18px;
}

.login__or {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 12px;
  color: var(--c-muted);
}

.login__or::before,
.login__or::after {
  content: '';
  flex: 1;
  border-top: 1px solid var(--c-line);
}

.login__hint {
  margin: -4px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--c-muted);
}

.login__link {
  justify-self: center;
  padding: 4px;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--c-muted);
  text-decoration: underline;
  cursor: pointer;
}

.login__join {
  padding-top: 14px;
  border-top: 1px solid var(--c-line);
}
</style>
