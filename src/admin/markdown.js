// 简易 Markdown → HTML，只支持备注里常用的写法：
// # 标题、- / 1. 列表、- [ ] 待办、> 引用、| 表格 |、**粗体**、*斜体*、~~删除线~~、`代码`、[文字](链接)、裸链接、---
// 先整体转义 HTML，再加标签，所以写进去的 HTML 不会被执行

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inline(text) {
  const codes = []
  return escape(text)
    .replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(（：])(https?:\/\/[^\s<)）]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`)
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

function table(rows) {
  // 第二行是 |---|---| 分隔线时，第一行当表头
  const hasHead = rows.length > 1 && /^\s*\|?\s*:?-{2,}/.test(rows[1])
  const head = hasHead ? `<thead><tr>${cells(rows[0]).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>` : ''
  const body = (hasHead ? rows.slice(2) : rows).map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
  return `<div class="md-table"><table>${head}<tbody>${body.join('')}</tbody></table></div>`
}

export function markdown(src) {
  const out = []
  let rows = [] // 正在读的表格行
  let list = null // 'ul' | 'ol'
  let para = []
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`)
    para = []
    if (rows.length) out.push(table(rows))
    rows = []
  }
  const closeList = () => {
    if (list) out.push(`</${list}>`)
    list = null
  }
  const openList = (tag) => {
    flushPara()
    if (list !== tag) {
      closeList()
      out.push(`<${tag}>`)
      list = tag
    }
  }

  for (const raw of String(src ?? '').split(/\r?\n/)) {
    const line = raw.trimEnd()
    let m
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!rows.length) {
        flushPara()
        closeList()
      }
      rows.push(line)
      continue
    }
    if (rows.length) flushPara()
    if (!line.trim()) {
      flushPara()
      closeList()
    } else if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      flushPara()
      closeList()
      out.push(`<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`)
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushPara()
      closeList()
      out.push('<hr>')
    } else if ((m = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/))) {
      openList('ul')
      const done = m[1] !== ' '
      out.push(`<li class="md-task${done ? ' is-done' : ''}">${done ? '☑' : '☐'} ${inline(m[2])}</li>`)
    } else if ((m = line.match(/^\s*[-*+・]\s+(.*)$/))) {
      openList('ul')
      out.push(`<li>${inline(m[1])}</li>`)
    } else if ((m = line.match(/^\s*\d+[.)、]\s*(.*)$/))) {
      openList('ol')
      out.push(`<li>${inline(m[1])}</li>`)
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara()
      closeList()
      out.push(`<blockquote>${inline(m[1])}</blockquote>`)
    } else {
      closeList()
      para.push(line)
    }
  }
  flushPara()
  closeList()
  return out.join('')
}
