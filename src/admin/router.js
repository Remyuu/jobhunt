// 极简 hash 路由，手机上的返回键也能用
//   #/            待办（首页）
//   #/s           （旧）→ 公司     #/s/<id>   选考详情   #/s/<id>/edit  编辑   #/s/new?company=<id>  新增
//   #/cal         日历（月视图）
//   #/c           公司（看板/表格）    #/c/<id>   公司详情   #/c/<id>/edit  编辑   #/c/new  新增
//   #/x           面试经验（备忘标签下，各场面试复盘的汇总）
//   #/m           备忘            #/m/<id>   查看       #/m/<id>/edit  编辑   #/m/new  新增
import { onUnmounted, reactive } from 'vue'

const parse = () => {
  const [path, query = ''] = location.hash.replace(/^#/, '').split('?')
  return { parts: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(query)) }
}

export const route = reactive(parse())
let depth = 0 // 在后台里跳转了几次，用来决定「返回」是退回上一页还是去上一级

window.addEventListener('hashchange', () => {
  Object.assign(route, parse())
  window.scrollTo(0, 0)
})

// 编辑页没保存就要离开时先问一下（只管后台里的跳转，手机系统的返回键管不到）
let guard = null
export function useLeaveGuard(form) {
  const initial = JSON.stringify(form.value)
  let released = false
  guard = () => released || JSON.stringify(form.value) === initial || confirm('改的内容还没保存，确定离开？')
  onUnmounted(() => (guard = null))
  return () => (released = true) // 保存、删除成功后调用，之后的跳转不再问
}

export function go(path, { replace = false } = {}) {
  if (guard && !guard()) return
  if (replace) location.replace(`#${path}`)
  else {
    depth++
    location.hash = path
  }
}

export function back(fallback) {
  if (guard && !guard()) return
  if (depth > 0) {
    depth--
    history.back()
  } else go(fallback, { replace: true })
}
