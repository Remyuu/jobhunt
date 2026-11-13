<script setup>
// 长的 Markdown 笔记先只露出开头，点「展开全部」再看完
import { nextTick, onMounted, ref } from 'vue'
import { markdown } from './markdown'

const props = defineProps({ text: { type: String, required: true } })
const box = ref(null)
const long = ref(null) // null = 还没量过：先按收起的高度量，内容短就不收
const open = ref(false)
onMounted(async () => {
  await nextTick()
  long.value = box.value.scrollHeight > box.value.clientHeight + 40
})
</script>

<template>
  <div>
    <!-- eslint-disable-next-line vue/no-v-html -- markdown() 先整体转义再加标签 -->
    <div ref="box" class="md fold" :class="{ 'is-closed': !open && long !== false }" v-html="markdown(props.text)" />
    <button v-if="long" type="button" class="a-link fold__btn" @click="open = !open">{{ open ? '收起' : '展开全部' }}</button>
  </div>
</template>

<style scoped>
.fold.is-closed {
  max-height: 220px;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(#000 75%, transparent);
  mask-image: linear-gradient(#000 75%, transparent);
}

.fold__btn {
  margin-top: 6px;
}
</style>
