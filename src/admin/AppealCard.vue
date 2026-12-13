<script setup>
// 公司页上的「我看中这家的点」：写 ES、志望動機时随手记，就地改、就地保存（存在公司的 fields.appeal）
import { computed, nextTick, ref } from 'vue'
import { markdown } from './markdown'
import { commit, state } from './store'

const props = defineProps({ company: { type: Object, required: true } })

const text = computed(() => props.company.fields?.appeal?.trim() ?? '')
const editing = ref(false)
const draft = ref('')
const box = ref(null)

let original
const edit = async () => {
  original = text.value
  draft.value = original
  editing.value = true
  await nextTick()
  box.value?.focus()
}
const save = async () => {
  const value = draft.value.trim()
  const ok = await commit((_, companies) => {
    const c = companies.find((x) => x.id === props.company.id)
    if ((c.fields?.appeal?.trim() ?? '') !== original) throw new Error('这段内容已在别处修改，请先复制草稿再重新打开。')
    c.fields = { ...c.fields, appeal: value }
  })
  if (ok) editing.value = false
}
</script>

<template>
  <div class="appeal">
    <template v-if="editing">
      <textarea
        ref="box"
        v-model="draft"
        class="input appeal__box"
        rows="5"
        placeholder="例：&#10;- 自社開発で、ユーザーに近いところで作れる&#10;- 説明会で聞いた若手の裁量の大きさ&#10;- 研究（筋電 × 機械学習）と近い製品がある"
        @keydown.meta.enter="save"
        @keydown.ctrl.enter="save"
      />
      <div class="appeal__foot">
        <span class="hint">一行一条，支持 - 列表</span>
        <button type="button" class="a-btn" @click="editing = false">取消</button>
        <button type="button" class="a-btn a-btn--solid" :disabled="state.busy" @click="save">保存</button>
      </div>
    </template>
    <button v-else-if="text" type="button" class="appeal__view" title="点一下修改" @click="edit">
      <div class="md" v-html="markdown(text)" />
      <span class="appeal__edit">✎ 改</span>
    </button>
    <button v-else type="button" class="appeal__empty" @click="edit">＋ 记下这家吸引我的地方（写 ES、志望動機时用）</button>
  </div>
</template>

<style scoped>
.appeal {
  margin-bottom: 4px;
}

.appeal__view,
.appeal__empty {
  display: block;
  width: 100%;
  padding: 12px 14px;
  border-radius: 16px;
  font: inherit;
  text-align: left;
  color: var(--c-ink);
  cursor: pointer;
}

.appeal__view {
  position: relative;
  padding-right: 48px;
  border: 1px solid transparent;
  background: #fffaf0;
  box-shadow: var(--shadow-card);
  font-size: 14px;
}

.appeal__edit {
  position: absolute;
  top: 12px;
  right: 14px;
  font-size: 12px;
  color: var(--c-muted);
}

.appeal__empty {
  border: 1px dashed var(--c-line);
  background: none;
  font-size: 14px;
  color: var(--c-muted);
}

.appeal__box {
  resize: vertical;
  line-height: 1.6;
}

.appeal__foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.appeal__foot .hint {
  flex: 1;
}
</style>
