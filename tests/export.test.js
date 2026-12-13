import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildWorkbook } from '../src/admin/exportExcel.js'
import { state } from '../src/admin/store.js'

// 项目写入未压缩 ZIP，逐个读取本地文件头，不额外引入 Excel 解析依赖。
async function readFiles(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer())
  const files = new Map()
  let offset = 0
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18)
    const nameLength = bytes.readUInt16LE(offset + 26)
    const data = offset + 30 + nameLength + bytes.readUInt16LE(offset + 28)
    assert.equal(bytes.readUInt16LE(offset + 8), 0)
    const name = bytes.toString('utf8', offset + 30, offset + 30 + nameLength)
    files.set(name, bytes.toString('utf8', data, data + size))
    offset = data + size
  }
  assert.equal(bytes.readUInt32LE(offset), 0x02014b50)
  return files
}

test('Excel 保留原有汇总表，也导出环节、旧公司字段和两种备忘，文本按字符串处理', async () => {
  state.snap = {
    companies: [{
      id: 'c', name: '青空 & 伙伴', fields: { business: '旧项目' },
      note: '修士初任給 285000円\n設立 2003年4月1日',
      memos: [{ text: '岗位匹配', by: 'me', phase: 'screen' }],
    }],
    selections: [{
      id: 's', companyId: 'c', kind: '本選考', images: ['image-not-exported'],
      stages: [{ name: '説明会', date: '2027-02-03', time: '11:30', dateKind: 'event', memo: '问答 <内容>', status: 'todo' }],
    }],
    memos: [{ title: '我的模板', body: '=1+1\n第二行', updatedAt: '2026-12-31T16:00:00Z' }],
  }
  const files = await readFiles(buildWorkbook())
  const book = files.get('xl/workbook.xml')
  const sheets = ['选考', '企業分析', '选考环节', '公司备忘', '我的备忘']
  const read = (i) => files.get(`xl/worksheets/sheet${i}.xml`)
  for (const [i, name] of sheets.entries()) {
    assert.ok(book.includes(`name="${name}" sheetId="${i + 1}"`))
    assert.match(read(i + 1), /autoFilter ref="A1:/)
    assert.match(read(i + 1), /state="frozen"/)
    assert.doesNotMatch(read(i + 1), /<f>|image-not-exported/)
  }
  assert.match(read(1), /青空 &amp; 伙伴/)
  assert.match(read(2), /旧项目/)
  assert.match(read(2), /成立年限（截至 \d{4}-\d{2}-\d{2}）/)
  assert.match(read(2), /自动提取（待核对）/)
  assert.match(read(2), /修士月薪 28.5万円\n成立年限 2003年4月1日 设立/)
  assert.deepEqual(state.snap.companies[0].fields, { business: '旧项目' })
  assert.match(read(3), /举办日期.*11:30.*问答 &lt;内容&gt;/)
  assert.match(read(4), /岗位匹配/)
  assert.ok(read(5).includes('=1+1\n第二行'))
  assert.ok(read(5).includes('2027-01-01 01:00'))
})
