import { computed, onMounted, onUnmounted, ref } from 'vue'
import { jstDay } from './schedule.js'

// 页面共用一个时钟。依赖 today() 的长列表只在日本日期变化时重算。
export const now = ref(Date.now())
const day = computed(() => jstDay(now.value))
export const today = () => day.value

export function useClock() {
  const sync = () => (now.value = Date.now())
  let timer
  onMounted(() => {
    sync()
    timer = setInterval(sync, 15000)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
  })
  onUnmounted(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', sync)
    window.removeEventListener('pageshow', sync)
  })
}
