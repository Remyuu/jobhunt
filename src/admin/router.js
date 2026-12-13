// 极简 hash 路由。用 history.state 记住当前页在应用内的位置，浏览器前进、后退时也能正确返回。
//   #/ 待办   #/cal 日历   #/c 公司   #/m 备忘   #/x 面试经验   #/s/<id> 选考详情
import { onUnmounted, reactive } from 'vue'
import { auth } from './api'

const parse = () => {
  const [path, query = ''] = location.hash.replace(/^#/, '').split('?')
  return { parts: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(query)) }
}

export const route = reactive(parse())
let depth = 0
let guard = null
let approvedBack = false
history.replaceState({ ...history.state, depth }, '')

function update() {
  Object.assign(route, parse())
  window.scrollTo(0, 0)
}

// 浏览器返回 / 前进也要检查未保存的表单。取消时恢复地址，保持 Vue 组件和草稿不变。
window.addEventListener('hashchange', (event) => {
  const next = history.state?.depth
  if (!approvedBack && !canLeave()) {
    if (Number.isInteger(next) && depth !== next) {
      approvedBack = true
      history.go(depth - next)
    } else {
      history.replaceState({ depth }, '', event.oldURL)
    }
    return
  }
  approvedBack = false
  depth = next ?? 0
  update()
})

export function useLeaveGuard(form) {
  const initial = JSON.stringify(form.value)
  let released = false
  const dirty = () => !released && JSON.stringify(form.value) !== initial
  const check = () => !dirty() || confirm('改的内容还没保存，确定离开？')
  guard = check
  const beforeUnload = (event) => {
    if (!dirty() || auth.needLogin) return
    event.preventDefault()
    event.returnValue = true
  }
  window.addEventListener('beforeunload', beforeUnload)
  onUnmounted(() => {
    if (guard === check) guard = null
    window.removeEventListener('beforeunload', beforeUnload)
  })
  return () => (released = true)
}

export const canLeave = () => !guard || guard()

export function go(path, { replace = false } = {}) {
  if (location.hash === '#' + path || (!location.hash && path === '/')) return
  if (!canLeave()) return
  if (replace) history.replaceState({ depth }, '', `#${path}`)
  else history.pushState({ depth: ++depth }, '', `#${path}`)
  update()
}

export function back(fallback) {
  if (depth === 0) return go(fallback, { replace: true })
  if (!canLeave()) return
  approvedBack = true
  history.back()
}
