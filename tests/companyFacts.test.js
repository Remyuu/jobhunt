import assert from 'node:assert/strict'
import { test } from 'node:test'
import { companyProfile, confirmedValue, extractFacts } from '../src/admin/companyFacts.js'

const day = '2026-12-13'
const from = (note, fields = {}) => companyProfile({ id: 'c', note, fields }, [], day)

test('日文募集要項中的修士月薪和新卒年薪分开提取，保留固定加班费说明', () => {
  const facts = from(`
    初任給：学部卒 ２６０，０００円 ／ 修士了 ２８５，０００円（固定残業代 35,000円を含む）
    博士卒 月給 310,000円
    初年度想定年収 4,500,000円
    全社員の平均年収 785万円
    年間休日：125日
    平均残業時間：月 13.5 時間
    賞与：年 2 回
    勤務地：東京、大阪、福岡
  `)
  assert.equal(facts.startingPay.text, '28.5 万円/月')
  assert.equal(facts.startingPay.sub, '含固定加班费')
  assert.equal(facts.startingPay.options.length, 1)
  assert.equal(facts.annualPay.text, '450 万円/年')
  assert.equal(facts.annualPay.options.length, 1)
  assert.equal(facts.overtime.text, '13.5 h/月')
  assert.equal(facts.holidays.text, '125 日')
  assert.equal(facts.bonus.text, '每年 2 次')
  assert.equal(facts.location.text, '東京、大阪、福岡')
  assert.match(facts.startingPay.options[0].quote, /２８５，０００円/)
  assert.match(confirmedValue(facts.startingPay.options[0]), /含固定加班费/)
})

test('中文说明、Markdown、单位换算和换行表格', () => {
  const facts = from('**硕士月薪**：30万日元；应届年薪：480万日元。员工人数：1.2万人。成立于2001年12月15日\n| 工作地点 | 东京 |\n月均加班 12 小时')
  assert.equal(facts.startingPay.sort, 30)
  assert.equal(facts.annualPay.sort, 480)
  assert.equal(facts.employees.sort, 12000)
  assert.equal(facts.founded.text, '24 年')
  assert.equal(facts.location.text, '东京')
  assert.equal(facts.overtime.value, '12 h/月')
  const table = from('設立年月日\n平成元年４月１日\n従業員数\n4,220名\n初任給\n大学院卒 28万5,000円')
  assert.equal(table.founded.sub, '1989年4月1日设立')
  assert.equal(table.startingPay.sort, 28.5)
  assert.equal(table.employees.sort, 4220)
})

test('单体优先，集团规模仍可核对，排除招聘人数或性别小计', () => {
  for (const text of [
    '社員数：連結 3,510名 / 単体 1,280名（うち女性500名）',
    '従業員数 1,280人（単体）/ 3,510人（連結）',
    '従業員数\n連結 3,510名\n単体 1,280名',
    '公司规模\n集团 3,510人\n单体 1,280人',
    '従業員数（連結）：3510名\n従業員数（単体）：1280名\n新卒採用予定 120名',
  ]) {
    const { employees } = from(text)
    assert.equal(employees.sort, 1280, text)
    assert.equal(employees.scope, '单体')
    assert.equal(employees.options.length, 2)
    const group = employees.options.find((o) => o.scope === '集团')
    assert.equal(confirmedValue(group), '3,510 人（集团）')
  }
  assert.equal(from('従業員数 非公開、採用予定 80名').employees.value, '')
})

test('不能拿平均年収、资深年收、基本工资、固定残業或其他学历代替新卒修士薪资', () => {
  for (const line of [
    '全社平均年収：900万円', '平均 年収 650万円', '新卒入社 5年目 年収650万円', '希望月給 30万円', '基本給：240,000円',
    '学部卒 月給25万円', '博士 月給32万円', '大学院卒 住宅手当10万円', '月薪 28万元人民币',
    '修士 固定残業代 80,000円', '新卒 平均年収 680万円', '月給は未定。資本金 40億円',
  ]) {
    assert.deepEqual(extractFacts(line, day), [], line)
  }
  assert.equal(from('固定残業時間 月20時間分を含む').overtime.value, '')
  const general = from('初任給 280,000 円')
  assert.equal(general.startingPay.label, '月薪')
  assert.equal(general.startingPay.scope, '学历未注明')
  assert.equal(general.annualPay.value, '')
})

test('薪资上下限及旧的多年度说明完整保留，不推算年薪', () => {
  assert.equal(from('初年度年収 400～500万円').annualPay.text, '400〜500万円')
  assert.equal(from('初年度年収 400～500万円').annualPay.sort, 400)
  assert.equal(from('公司规模：100-499人').employees.sort, 100)
  assert.equal(from('修士 月給 25万円〜28万円').startingPay.text, '25〜28万円')
  assert.equal(from('大卒 月給 25万円、大学院卒 月給 ¥280,000').startingPay.sort, 28)
  const f = from('', { annualPay: '1年目 450、2年目 520', startingPay: '285,000円（基本給25万円）' })
  assert.equal(f.annualPay.sort, 450)
  assert.match(f.annualPay.sub, /2年目 520/)
  assert.equal(f.startingPay.sort, 28.5)
  assert.equal(from('', { startingPay: '未公布' }).startingPay.text, '未公布')
})

test('通用年薪仅作参考，有新卒数据时优先显示新卒，手填的集团口径保留', () => {
  const generic = from('想定年収 540万円')
  assert.equal(generic.annualPay.label, '年薪')
  assert.equal(generic.annualPay.scope, '未注明新卒')
  const f = from('想定年収 540万円\n新卒年収 420万円', { employees: '3,510 人（集团）' })
  assert.equal(f.annualPay.label, '新卒年薪')
  assert.equal(f.annualPay.sort, 420)
  assert.equal(f.employees.scope, '集团')
  assert.equal(f.employees.sort, 3510)
  assert.equal(from('修士 研修費 10万円').startingPay.value, '')
})

test('成立年限按周年更新，仅年份给近似值，创办与设立分开', () => {
  const c = { note: '創業 1980年 設立 2001年12月14日' }
  assert.equal(companyProfile(c, [], day).founded.text, '24 年')
  assert.equal(companyProfile(c, [], '2026-12-14').founded.text, '25 年')
  assert.equal(from('成立 2013年').founded.text, '约 13 年')
  assert.equal(from('設立：令和5年6月').founded.text, '约 3 年')
  assert.equal(from('設立 2026-06-01').founded.text, '未满 1 年')
  assert.equal(from('創業 1980年').founded.label, '创办年限')
  assert.equal(from('設立 2027年').founded.value, '')
  assert.equal(from('設立 2026年2月30日').founded.value, '')
  assert.equal(from('設立 2000年\n設立 2000年4月1日').founded.text, '26 年')
  assert.equal(from('1996年に設立されました。').founded.text, '约 30 年')
  assert.equal(from('2003年4月1日成立').founded.text, '23 年')
})

test('只解析当前公司的笔记、说明会和关联选考；不写回快照、不覆盖已有信息或显示隐藏项', () => {
  const company = {
    id: 'a', note: '修士月給 32万円', hidden: ['employees'],
    fields: { startingPay: '26', appeal: '年収 900万円' },
    memos: [{ by: 'ai', text: '従業員数 5,000名\n新卒年収 460万円', date: '2025-05-01' }],
    events: [{ type: '说明会', notes: '設立 2003年' }],
  }
  const before = structuredClone(company)
  const selections = [
    { companyId: 'a', notes: '年間休日 125日', stages: [{ name: '説明会', prep: '勤務地 京都', memo: '賞与 年2回' }] },
    { companyId: 'b', notes: '新卒年収 510万円' },
  ]
  const f = companyProfile(company, selections, day)
  assert.equal(f.startingPay.automatic, false)
  assert.equal(f.startingPay.sort, 26)
  assert.equal(f.employees, undefined)
  assert.equal(f.founded.options[0].source, '说明会')
  assert.equal(f.annualPay.sort, 460)
  assert.match(f.annualPay.options[0].source, /AI 备忘.*2025-05-01/)
  assert.equal(f.holidays.value, '125 日')
  assert.equal(f.location.text, '京都')
  assert.equal(f.bonus.text, '每年 2 次')
  assert.deepEqual(before, company)
})

test('同值去重，矛盾数据不武断选择；原文变动后重新计算', () => {
  const c = { note: '修士 月給 280,000円', memos: [{ text: '修士 月給28万円' }] }
  assert.equal(companyProfile(c).startingPay.options.length, 1)
  c.memos[0].text = '修士 月給29万円'
  const conflict = companyProfile(c).startingPay
  assert.equal(conflict.conflict, true)
  assert.equal(conflict.value, '')
  assert.equal(conflict.options.length, 2)
  c.memos = []
  assert.equal(companyProfile(c).startingPay.value, '28万円')
})
