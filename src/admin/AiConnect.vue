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

const promptField = ref(null)
const promptCopied = ref(false)

// 给 Claude 的提示词：贴到 Claude 的「项目」说明里（或者对话开头），它就知道该怎么记
const PROMPT = `你是我的就活（日本求职）录入助手。我会贴邮件、募集要項、截图，或者随口说一句话，请用「就活」连接器把内容记进我的就活记录。

## 步骤
1. 先调用 overview，确认这家公司、这条选考是不是已经有了，不要记重复。
2. 按内容决定怎么记：
   - 新公司：add_company，stages 写这家公司实际的选考流程（原文里有的话）。
   - 说明会、座谈会、面谈的邀请：add_selection，kind 用「イベント」。
   - インターン、1day 仕事体験：add_selection，kind 用「インターン」。
   - 面试或活动的日程定了：save_stage，status=booked，写上 date、time、place。
   - ES、Webテスト 等的截止日：save_stage，status=todo，date 写截止日。
   - 通过的通知：把通过的环节记成 status=done、passed=true；邮件里有下一步的日期就一起记上。
   - 不合格（お祈り）：把那个环节记成 status=fail。
   - 我说做完了、交了：把那个环节记成 status=done。
3. 记完用中文简短告诉我：记了什么（公司、环节、日期时间），以及我接下来要做的事和截止日。

## 规则
- 日期和时间按日本时间、24 小时制；原文没写年份时，按离今天最近的将来算。
- 公司名、环节名、職種保留日语原文。
- 只记原文里确实写了的，不知道的留空，不要猜。
- 初任給记修士的金额。
- 持ち物、服装、注意事项记到 prep；会议链接或会场记到 place。
- 密码不要记到任何地方。
- 拿不准的（对不上是哪家公司、哪条选考，或者日期有歧义）先问我，再写。`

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
// 复制：浏览器不让自动复制时，选中内容并提示手动复制
const copyFrom = async (el, text, done) => {
  el?.select()
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    if (!document.execCommand('copy')) return (manual.value = true)
  }
  manual.value = false
  done.value = true
  setTimeout(() => (done.value = false), 1500)
}
const copy = () => copyFrom(field.value, url.value, copied)
const copyPrompt = () => copyFrom(promptField.value, PROMPT, promptCopied)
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
        <details class="ai__prompt">
          <summary>提示词（建议加上，记得更准）</summary>
          <p class="hint">
            在 Claude 里建一个项目（例：就活），把这段贴到项目的说明（Instructions）里，以后在这个项目里开对话就不用每次说明。不建项目的话，贴在对话开头也行。
          </p>
          <textarea ref="promptField" class="ai__text" readonly rows="8" :value="PROMPT" aria-label="提示词"></textarea>
          <div><button type="button" class="a-btn" @click="copyPrompt">{{ promptCopied ? '已复制' : '复制提示词' }}</button></div>
        </details>
        <p v-if="manual" class="hint" style="color: var(--c-red)">这个浏览器不让自动复制。内容已经选中了，请按 ⌘C / Ctrl+C（手机上长按 → 拷贝）。</p>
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

.ai__prompt summary {
  font-size: 13px;
  color: var(--c-blue);
  cursor: pointer;
}

.ai__prompt[open] {
  display: grid;
  gap: 8px;
}

.ai__text {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--c-line);
  border-radius: 10px;
  background: none;
  font: inherit;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-muted);
  resize: vertical;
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
