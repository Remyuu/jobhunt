// 只解析本公司已有的文字。推断结果是显示层数据，用户确认后才成为固定字段。
import { jstDay } from './schedule.js'

export const metricKeys = ['startingPay', 'annualPay', 'employees', 'founded']
const labels = {
  startingPay: '修士月薪', annualPay: '新卒年薪', employees: '员工规模', founded: '成立年限',
  overtime: '月均加班', holidays: '全年休息日', location: '工作地点', bonus: '奖金',
}
const clean = (s) => String(s ?? '').normalize('NFKC').trim()
const number = (s) => Number(s.replaceAll(',', ''))
const digits = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 })
const unknown = /^(?:未定|不明|不详|未知|待确认|未公開|非公開|[-—]+)$/i
const field = (v) => String(v ?? '').trim()
const payKeys = ['startingPay', 'annualPay']
const degrees = /大学院(?:卒|修了|了)?|院卒|修士|博士前期|硕士|碩士|大学卒|大卒|学部|本科|高専|専門卒|短大|博士|高卒/g
const masters = /大学院|院卒|修士|博士前期|硕士|碩士/
const monthly = /初任給|初任给|月給|月額|月収|月薪|月工资|起薪|薪资|給与/
const annual = /初年度|初年収|1年目|第一年|首年|年収|年俸|年薪|年收/
const newGrad = /初年度|初年収|1年目|第一年|首年|新卒|应届|新入社員/
const money = /(\d[\d,]{0,11}(?:\.\d{1,4})?)\s*(?:万(?:\s*(\d[\d,]{0,4})\s*円|日元|日円|円|日币)?(?!元|人|名|ドル|USD|RMB)|日元|日円|円|日币)/gi
const nonPay = /平均(?:年|月|薪)|中途|経験者|经验者|希望|期望|実績例|モデル|基本給|基本工资|残業代|手当|奖金|賞与|資本金|売上|研修費|学費|奨学金|奖学金|(?:[2-9]|\d{2,})年目/

function inMan(match) {
  const n = number(match[1])
  return match[0].includes('万') ? n + number(match[2] || '0') / 10000 : n / 10000
}

function readPay(line, add) {
  if (!monthly.test(line) && !annual.test(line) && !masters.test(line)) return
  // 400～500万円、¥280,000 分别补齐币种再处理。
  line = line.replace(/¥\s*([\d,]+)/g, '$1円')
    .replace(/([\d,.]{1,15})\s*([~〜-])\s*([\d,.]{1,15})\s*(万円|円|万日元|日元)/g, '$1$4$2$3$4')
  const amounts = [...line.matchAll(money)]
  let previous = 0
  let annualRow = false
  for (const [i, amount] of amounts.entries()) {
    const before = line.slice(previous, amount.index)
    previous = amount.index + amount[0].length
    const after = line.slice(previous, amounts[i + 1]?.index)
    const prefix = before.split(/[,、]/).at(-1).trim()
    if (annual.test(before)) annualRow = true
    else if (monthly.test(before)) annualRow = false
    if (nonPay.test(prefix.replaceAll(' ', '')) || /[〜~-]\s*$/.test(before)) continue
    if (/^\s*(?:元|ドル|人民[币幣]|USD|RMB|人|名)/i.test(after)) continue
    const degree = [...before.matchAll(degrees)].at(-1)?.[0] ?? after.match(/^\s*\((修士|大学院卒|硕士|大卒|学部|本科|博士)/)?.[1]
    if (degree && !masters.test(degree)) continue
    if (annualRow && !annual.test(before) && !degree) continue
    if (!annualRow && !monthly.test(before) && !degree) continue
    const n = inMan(amount)
    if (annualRow ? n < 100 || n > 5000 : n < 8 || n > 200) continue
    const range = /^\s*[〜~-]\s*$/.test(after) && amounts[i + 1]
    const upper = range && inMan(range)
    if (range && upper < n) continue
    const qualifier = after.match(/^\s*(以上|以下|程度|起|前後|[~〜])/)
    const salary = digits.format(n) + (range ? '〜' + digits.format(upper) : '') + '万円' + (range ? '' : qualifier?.[1] ?? '')
    const scope = annualRow ? (!newGrad.test(before) && !degree ? '未注明新卒' : '') : (!degree ? '学历未注明' : '')
    // 括号中的固定残業代可能也带金额，需读到右括号才知道是否包含。
    const tail = line.slice(range ? range.index + range[0].length : previous)
    const detail = tail.match(/^\s*\(([^)]{1,90})\)/)?.[1] ?? after
    const overtime = /固定残業|みなし残業|固定加班/.test(detail)
    const note = overtime ? (/含まない|含まず|なし|別途|不含/.test(detail) ? '不含固定加班费' :
      /含む|込み|含み|含固定/.test(detail) ? '含固定加班费' : '固定加班费见原文') : ''
    add(annualRow ? 'annualPay' : 'startingPay', salary, scope, note)
  }
}

const founding = /((?:明治|大正|昭和|平成|令和)\s*(?:元|\d{1,2})|[12]\d{3})(?:\s*年(?:\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*日)?)?|[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?/
const dateFirst = new RegExp(founding.source + String.raw`\s*(?:に|に会社を|に法人を)?\s*(?<action>設立|设立|成立|創立|創業|创立|创办)(?!\s*(?:明治|大正|昭和|平成|令和|[12]\d{3}))`, 'g')
const eras = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 }

function parseDate(text, day) {
  const m = clean(text).match(founding)
  if (!m) return null
  const era = m[1].slice(0, 2)
  const year = eras[era] ? eras[era] + Number(m[1].slice(2).trim().replace('元', '1')) : Number(m[1])
  const month = Number(m[2] ?? m[4] ?? 1)
  const date = Number(m[3] ?? m[5] ?? 1)
  const start = new Date(Date.UTC(year, month - 1, date))
  if (start.getUTCMonth() !== month - 1 || start.getUTCDate() !== date || start > new Date(day)) return null
  const withMonth = !!(m[2] || m[4])
  const exact = !!(m[3] || m[5])
  const label = year + '年' + (withMonth ? month + '月' : '') + (exact ? date + '日' : '')
  const [y, mm, dd] = day.split('-').map(Number)
  const years = y - year - Number(mm < month || (mm === month && dd < date))
  return { label, years, exact, start: start.getTime() }
}

const employeeLabel = /従業員(?:数)?|社員数|(?:员工|職員|职员|雇员|從業員|从业人员)(?:总数|人数|数|规模)?|公司规模|企業規模|公司人数|人员规模|规模(?=\s*约?\s*\d)/
const sizeRow = /^(?:\(?\s*(?:単体|单体|単独|連結|合并|集团|グループ)\s*\)?\s*(?:约|約)?\s*\d|\d[\d,]*\s*(?:名|人)\s*\((?:単体|单体|単独|連結|合并|集团|グループ))/
function readSize(line, add) {
  const m = employeeLabel.exec(line)
  if (!m) return
  const text = line.slice(m.index + m[0].length)
  const matches = [...text.matchAll(/(\d[\d,]{0,11}(?:\.\d+)?)\s*(万?)\s*(?:[〜~-]\s*(\d[\d,]{0,11})\s*)?(?:人|名)(以上|以下|程度|前後|左右)?/g)]
  if (!matches.length) {
    const n = text.match(/^[\s:|]*(\d[\d,]*)\s*$/)
    if (n && number(n[1]) > 0) add('employees', digits.format(number(n[1])) + ' 人')
  }
  let start = 0
  for (const [i, match] of matches.entries()) {
    // 上一组数字后面的「（単体）」不属于下一组。
    const between = text.slice(start, match.index)
    const before = i === 0 ? between : between.replace(/^\s*\((?:連結|单体|単体|単独|合并|集团|グループ)[^)]*\)/, '')
    start = match.index + match[0].length
    if (/採用|招[聘收]|募集|女性|男性|新卒|正社員のみ|外国籍|留学生|拠点|うち/.test(before)) continue
    if (i > 0 && !/単体|单体|単独|連結|合并|集团|グループ|従業員|社員数|员工数/.test(before + text.slice(start, start + 5))) continue
    const context = (i === 0 ? line.slice(Math.max(0, m.index - 6), m.index) : '') + before +
      (text.slice(start).match(/^\s*\((連結|单体|単体|単独|合并|集团|グループ)/)?.[1] ?? '')
    const scope = /単体|单体|単独/.test(context) ? '单体' : /連結|合并|集团|グループ/.test(context) ? '集团' : ''
    const count = number(match[1]) * (match[2] ? 10000 : 1)
    if (!Number.isSafeInteger(count) || count < 1) continue
    if (match[3] && number(match[3]) < count) continue
    const range = match[3] ? '〜' + digits.format(number(match[3])) : ''
    add('employees', (/约|約/.test(before) ? '约 ' : '') + digits.format(count) + range + ' 人' + (match[4] || ''), scope)
  }
}

// 支持网页复制出来的换行表格、Markdown、全角数字以及常见中日文标签。
export function extractFacts(input, day = jstDay()) {
  const results = []
  const lines = String(input ?? '').split(/[\r\n。；;]+/).map((v) => v.trim()).filter(Boolean)
  let heading = ''
  let inSizeTable = false
  for (const raw of lines) {
    const text = clean(raw).replace(/[*#`]/g, '').replace(/[|】「」【:\t]/g, ' ').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const line = heading ? heading + ' ' + text : text
    const quote = heading ? heading + ' ' + raw : raw
    // 复制单体和集团各占一行的表格时，只向紧邻且标注口径的下一行传递标题，原文不变。
    const sizeLine = !heading && inSizeTable && sizeRow.test(text) ? '従業員数 ' + text : line
    inSizeTable = employeeLabel.test(sizeLine)
    heading = ''
    if (/^(?:従業員数|社員数|员工人数|员工数|公司规模|設立(?:年月日)?|成立时间|成立年份|創業|初任給|月給|新卒年収|年間休日|平均残業時間|勤務地|工作地点|賞与)$/.test(text)) {
      heading = text
      continue
    }
    const add = (key, value, scope = '', note = '') => results.push({ key, value, scope, note, quote })
    readPay(line, add)
    readSize(sizeLine, add)
    const dates = /(設立|设立|成立|創立|創業|创立|创办|创始)(?:年月日|年月|时间|日期|年份|年|于|於|は)?\s*(?:于\s*)?(?=明治|大正|昭和|平成|令和|[12]\d{3})/g
    const addDate = (date, action) => {
      const d = parseDate(date, day)
      if (d) add('founded', d.label, /創業|创办|创始/.test(action) ? '创办' : '设立')
    }
    for (const m of line.matchAll(dates)) addDate(line.slice(m.index + m[0].length), m[1])
    for (const m of line.matchAll(dateFirst)) addDate(m[0], m.groups.action)
    const overtime = line.match(/(?:月平均|平均|月均|每月)?(?:所定外労働|時間外労働|残業|加班)(?:時間|时间|时长)?\s*(?:月平均|月均|平均|月|约|約)?\s*(\d{1,2}(?:\.\d+)?)\s*(?:h|時間|时|小时)/i)
    if (overtime && !/固定|みなし|上限|最多/.test(line.slice(Math.max(0, overtime.index - 6), overtime.index))) add('overtime', overtime[1] + ' h/月')
    const holidays = line.match(/(?:年間休日(?:数)?|全年休(?:息|假)日?|年休天数|年间休[日假])\s*(?:合計|约|約)?\s*(\d{2,3})\s*[日天](以上)?/)
    if (holidays && Number(holidays[1]) <= 366) add('holidays', holidays[1] + ' 日' + (holidays[2] || ''))
    const location = line.match(/(?:勤務地|工作地点|工作地|工作城市)\s*(?:为|は)?\s*(.{1,60}?)(?=[,、\s/]+(?:年間|月給|賞与|平均|初任|残業|設立|従業員|勤務|給与|福利|新卒|转勤|転勤|交通|员工|成立|年薪|奖金|加班)|$)/)
    if (location && !unknown.test(location[1])) add('location', location[1].trim())
    const bonus = line.match(/(?:賞与|奖金|ボーナス)\s*(?:年|每年|年間)?\s*(\d{1,2})\s*(?:回|次)/)
    if (bonus) add('bonus', '每年 ' + bonus[1] + ' 次')
  }
  return results
}

// 只取属于当前公司的公开资料类文本，不扫描账户的个人备忘或「我的看法」。
function sources(company, selections) {
  const rows = [['公司笔记', company.note]]
  for (const m of company.memos ?? []) rows.push([m.by === 'ai' ? 'AI 备忘' : '公司备忘', m.text, m.date])
  for (const e of company.events ?? []) rows.push([e.type || '说明会', e.notes, e.date])
  for (const s of selections) {
    if (s.companyId !== company.id) continue
    rows.push([s.kind || '选考备注', s.notes])
    for (const st of s.stages ?? []) rows.push([st.name, st.prep], [st.name, st.memo])
  }
  return rows
}

function preferred(key, entries) {
  const has = (scope) => entries.some((e) => e.scope === scope)
  if (key === 'employees' && has('单体')) return entries.filter((e) => e.scope === '单体')
  if (key === 'founded') {
    const values = has('设立') ? entries.filter((e) => e.scope === '设立') : entries
    return values.filter((v) => !values.some((other) => other !== v && other.value.startsWith(v.value)))
  }
  if (payKeys.includes(key) && has('')) return entries.filter((e) => !e.scope)
  return entries
}

// 旧字段允许自由填写，纯数字按原项目约定的万円、人、年显示，补充说明保留在详情中。
function format(key, value, day) {
  if (!value) return {}
  const text = clean(value)
  if (key === 'founded') {
    const date = parseDate(text, day)
    if (date) return {
      main: date.years ? (date.exact ? '' : '约 ') + date.years : '未满 1',
      unit: '年', sub: date.label + '设立', sort: -date.start,
    }
  }
  if (key === 'employees') {
    const m = text.match(/^(?:约|約)?\s*(\d[\d,]*(?:\.\d+)?)\s*(万?)\s*(?:人|名)?\s*(.*)$/)
    if (m) {
      const count = number(m[1]) * (m[2] ? 10000 : 1)
      if (/^[~〜-]/.test(m[3])) return { main: value, sort: count }
      return { main: (/^[约約]/.test(text) ? '约 ' : '') + digits.format(count), unit: '人', sub: m[3], sort: count }
    }
  }
  if (payKeys.includes(key)) {
    const isMonth = key === 'startingPay'
    const amount = text.replace(/^(?:月給|月薪|年収|年薪|年俸|1年目|初年度|第一年)\s*:?\s*/, '')
    const m = amount.match(/^(\d[\d,]*(?:\.\d+)?)\s*(万(?:([\d,]+)円|円|日元)?|円|日元)?\s*(.*)$/)
    if (m && (!m[4] || /^(?:[（(、,・/~〜-]|以上|以下|程度|起|前後|含|固定|基本)/.test(m[4]))) {
      const n = number(m[1])
      const yen = m[2] ? !m[2].startsWith('万') : n >= 10000
      const pay = (yen ? n / 10000 : n) + number(m[3] || '0') / 10000
      if (pay > 0 && pay <= (isMonth ? 200 : 5000)) {
        if (/^[~〜-]/.test(m[4])) return { main: value, sort: pay }
        return { main: digits.format(pay), unit: isMonth ? '万円/月' : '万円/年', sub: amount !== text && /年目|初年度|第一年/.test(text) ? text : m[4], sort: pay }
      }
    }
  }
  const units = { overtime: ' h/月', holidays: ' 日' }
  return { main: value + (units[key] && /^\d+(\.\d+)?$/.test(text) ? units[key] : '') }
}

export function companyProfile(company, selections = [], day = jstDay()) {
  const candidates = {}
  const hidden = new Set(company.hidden ?? [])
  for (const [source, text, date] of sources(company, selections)) {
    if (!text) continue
    for (const item of extractFacts(text, day)) {
      const list = candidates[item.key] ??= []
      if (!list.some((v) => v.value === item.value && v.scope === item.scope)) {
        list.push({ ...item, source: [source, date].filter(Boolean).join(' · ') })
      }
    }
  }
  const facts = {}
  for (const [key, label] of Object.entries(labels)) {
    if (hidden.has(key)) continue
    const saved = field(company.fields?.[key])
    const options = candidates[key] ?? []
    const choices = preferred(key, options)
    const inferred = !saved && choices.length === 1 ? choices[0] : null
    const value = saved || inferred?.value || ''
    const scope = inferred?.scope ?? (key === 'employees' && /連結|合并|集团|グループ/.test(saved) ? '集团' : '')
    const metric = format(key, value, day)
    if (inferred?.note) metric.sub = inferred.note
    const title = ({ 学历未注明: '月薪', 未注明新卒: '年薪', 创办: '创办年限' })[scope] ?? label
    if (scope === '创办' && metric.sub) metric.sub = metric.sub.replace(/设立$/, '创办')
    facts[key] = {
      ...metric, key, label: title, value, scope, options, automatic: !!inferred,
      conflict: !saved && choices.length > 1,
      text: [metric.main, metric.unit].filter(Boolean).join(' '),
    }
  }
  return facts
}

export function confirmedValue(option) {
  const extra = option.key === 'employees' ? option.scope : option.note
  return extra ? option.value + '（' + extra + '）' : option.value
}
