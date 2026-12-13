// 只把完整的网页地址做成可点击的链接，粘贴了一半的地址仍可作为普通文字显示。
export function webLink(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!/^https?:\/\/[^\s]+$/i.test(text)) return ''
  try {
    return new URL(text).hostname ? text : ''
  } catch {
    return ''
  }
}

const apps = [
  ['Zoom', /(^|\.)zoom\.(us|com)$/],
  ['Teams', /^teams\.(microsoft|live)\.com$/],
  ['Google Meet', /^meet\.google\.com$/],
  ['Webex', /(^|\.)webex\.com$/],
  ['Whereby', /(^|\.)whereby\.com$/],
]
export function meetingApp(url) {
  if (!webLink(url)) return ''
  const { hostname } = new URL(url)
  return apps.find(([, re]) => re.test(hostname))?.[0] ?? ''
}

// 先看地点，再看准备文字中的会议地址。网页和日历订阅使用同一条链接。
const urls = /https?:\/\/[^\s<>)）\]】」]+/gi
export function meetingOf({ st }) {
  for (const text of [st.place, st.prep]) {
    for (const match of String(text ?? '').matchAll(urls)) {
      const url = match[0].replace(/[。，、！]+$/, '')
      const app = meetingApp(url)
      if (app) return { url, app }
    }
  }
  return null
}
