<script setup>
import { computed, ref } from 'vue'
import { mcpToken } from './api'

// 把这个后台接到 Claude（网页 / 手机 App）：加成「自定义连接器」后，在对话里贴邮件就能让它直接录入
const token = ref('')
const error = ref('')
const copied = ref(false)
const open = ref(false)
const field = ref(null)
const manual = ref(false) // 浏览器不让自动复制（例如嵌在别的 App 里的浏览器）：改成提示手动复制

const url = computed(() => token.value && `${location.origin}/api/cal/mcp/${token.value}`)

const load = async (rotate = false) => {
  error.value = ''
  try {
    token.value = (await mcpToken(rotate)).token
  } catch {
    error.value = '没拿到地址，刷新后再试'
  }
}
const toggle = () => {
  open.value = !open.value
  if (open.value && !token.value) load()
}
const rotate = () => confirm('重新生成后，旧的地址会失效，需要在 Claude 里删掉连接器再加一次。继续？') && load(true)
const copy = async () => {
  field.value?.select()
  try {
    await navigator.clipboard.writeText(url.value)
  } catch {
    if (!document.execCommand('copy')) return (manual.value = true)
  }
  manual.value = false
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
</script>

<template>
  <section class="ai">
    <button type="button" class="ai__head" @click="toggle">
      <span>🤖 让 Claude 帮我录入</span>
      <span>{{ open ? '收起' : '设置 ›' }}</span>
    </button>
    <div v-if="open" class="ai__body">
      <p class="hint">
        把下面的地址加到 Claude 里，之后在对话里贴邮件或募集要項，说「帮我记到就活里」，它就会直接写进这里。电脑不用开着，手机 App 也能用。
      </p>
      <p v-if="error" class="hint" style="color: var(--c-red)">{{ error }}</p>
      <p v-else-if="!token" class="hint">读取中…</p>
      <template v-else>
        <ol class="ai__steps hint">
          <li>复制地址</li>
          <li>打开 claude.ai → 设置 → 连接器（Connectors）→ 添加自定义连接器</li>
          <li>名字随便写（例：就活），URL 贴上地址，保存</li>
        </ol>
        <div class="ai__btns">
          <input ref="field" class="ai__url" readonly :value="url" aria-label="连接器地址" @focus="$event.target.select()" />
          <button type="button" class="a-btn a-btn--solid" @click="copy">{{ copied ? '已复制' : '复制地址' }}</button>
        </div>
        <p v-if="manual" class="hint" style="color: var(--c-red)">这个浏览器不让自动复制。地址已经选中了，请按 ⌘C / Ctrl+C（手机上长按 → 拷贝）。</p>
        <p class="hint">
          拿到这个地址的人就能改这里的数据，不要发给别人。万一泄露了：<button type="button" class="a-link" @click="rotate">重新生成地址</button>
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.ai {
  margin-top: 12px;
  border: 1px dashed var(--c-line);
  border-radius: 14px;
}

.ai__head {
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

.ai__head span:last-child {
  flex-shrink: 0;
  white-space: nowrap;
  color: var(--c-muted);
  font-size: 13px;
}

.ai__body {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.ai__steps {
  margin: 0;
  padding-left: 1.4em;
}

.ai__btns {
  display: flex;
  gap: 8px;
}

.ai__url {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--c-line);
  border-radius: 10px;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--c-muted);
}
</style>
