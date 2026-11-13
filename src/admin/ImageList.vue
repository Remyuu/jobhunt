<script setup>
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { imageUrl, uploadImage } from './api'

// 图片缩略图；editable 时可以加图、删图（v-model 是图片 id 数组）
const ids = defineModel({ type: Array, default: () => [] })
const props = defineProps({ editable: Boolean })

// 手机截图动辄几 MB，上传前缩到长边 1600px 的 JPEG
const MAX_SIDE = 1600
async function compress(file) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // 透明的 PNG 转 JPEG 时垫白底
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
}

const uploading = ref(0)
const error = ref('')
async function add(files) {
  error.value = ''
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue
    uploading.value++
    try {
      const { id } = await uploadImage(await compress(file))
      ids.value = [...ids.value, id]
    } catch {
      error.value = '有图片没传上去，再试一次'
    } finally {
      uploading.value--
    }
  }
}
const onPick = (e) => {
  add([...e.target.files])
  e.target.value = ''
}
// 电脑上 ⌘V 粘贴截图：光标在同一页的任何输入框里都行（一页最多一个可编辑的图片框）
const onPaste = (e) => {
  const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
  if (!files.length) return
  e.preventDefault()
  add(files)
}
onMounted(() => props.editable && document.addEventListener('paste', onPaste))
onUnmounted(() => document.removeEventListener('paste', onPaste))
const remove = (id) => (ids.value = ids.value.filter((x) => x !== id))

// 大图用 <dialog> 打开，这样在环节编辑弹窗里也能盖在最上面
const viewing = ref('')
const viewer = ref(null)
const view = async (id) => {
  viewing.value = id
  await nextTick()
  viewer.value.showModal()
}
const closeView = () => {
  viewer.value.close()
  viewing.value = ''
}
</script>

<template>
  <div v-if="editable || ids.length" class="imgs">
    <div v-for="id in ids" :key="id" class="imgs__item">
      <button type="button" class="imgs__thumb" aria-label="看大图" @click="view(id)">
        <img :src="imageUrl(id)" alt="" loading="lazy" />
      </button>
      <button v-if="editable" type="button" class="imgs__x" aria-label="去掉这张图" @click="remove(id)">✕</button>
    </div>
    <label v-if="editable" class="imgs__add">
      <input type="file" accept="image/*" multiple hidden @change="onPick" />
      <span>{{ uploading ? '上传中…' : '＋ 图片' }}</span>
    </label>
  </div>
  <p v-if="editable && !ids.length" class="hint imgs__hint">电脑上截图后直接 ⌘V 就能贴进来</p>
  <p v-if="error" class="hint" style="color: var(--c-red)">{{ error }}</p>

  <dialog ref="viewer" class="imgs__view" @click="closeView" @cancel.prevent="closeView">
    <img v-if="viewing" :src="imageUrl(viewing)" alt="" />
  </dialog>
</template>

<style scoped>
.imgs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  outline: none;
}

.imgs__hint {
  margin-top: 6px;
}

.imgs__item {
  position: relative;
}

.imgs__thumb,
.imgs__add {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  padding: 0;
  border: 1px solid var(--c-line);
  border-radius: 10px;
  background: var(--c-white);
  overflow: hidden;
  cursor: pointer;
}

.imgs__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.imgs__add {
  border-style: dashed;
  font-size: 12px;
  color: var(--c-muted);
}

.imgs__x {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--c-ink);
  font-size: 11px;
  color: var(--c-cream);
  cursor: pointer;
}

.imgs__view {
  width: 100vw;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 16px;
  border: none;
  background: none;
  cursor: zoom-out;
}

.imgs__view[open] {
  display: grid;
  place-items: center;
}

.imgs__view::backdrop {
  background: rgba(0, 0, 0, 0.85);
}

.imgs__view img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
</style>
