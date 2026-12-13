// 导出 Excel。保留原来的两张汇总表，另列各环节和两种备忘，不导出图片。
// xlsx 本质是 zip 里放几份 XML，这里用不压缩的 zip（store）拼出来
import { companyFields, dateLabel, dateMeaning, legacyLabels, memoPhases, statusLabel } from './config.js'
import { companyProfile } from './companyFacts.js'
import { companyName, findCompany, nextEvent, progressLabel, selectionsOf, state, today } from './store.js'

const esc = (v) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const colName = (i) => (i < 26 ? '' : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))

function sheetXml({ rows, widths }) {
  const cols = rows[0].map((_, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${widths[i] ?? 22}" customWidth="1"/>`,
  ).join('')
  const area = `A1:${colName(rows[0].length - 1)}${rows.length}`
  const body = rows
    .map(
      (row, r) =>
        `<row r="${r + 1}"${r === 0 ? ' ht="24" customHeight="1"' : ''}>${row
          .map((v, c) => `<c r="${colName(c)}${r + 1}" t="inlineStr" s="${r === 0 ? 1 : 2}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`)
          .join('')}</row>`,
    )
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="${area}"/></worksheet>`
}

function workbookFiles(sheets) {
  const ns = 'http://schemas.openxmlformats.org'
  return {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${sheets
      .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <styleSheet xmlns="${ns}/spreadsheetml/2006/main">
        <fonts count="2"><font><sz val="11"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/></font></fonts>
        <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
          <fill><patternFill patternType="solid"><fgColor rgb="FF2B3A55"/><bgColor indexed="64"/></patternFill></fill>
        </fills>
        <borders count="1"><border/></borders>
        <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
        <cellXfs count="3">
          <xf xfId="0"/>
          <xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
          <xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
        </cellXfs>
        <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
      </styleSheet>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])),
  }
}

// ---------- zip（不压缩） ----------

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes) => {
  let c = 0xffffffff
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function zip(files) {
  const enc = new TextEncoder()
  const parts = []
  const central = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = enc.encode(name)
    const data = enc.encode(text)
    const crc = crc32(data)
    const head = (sig, extra) => {
      const buf = new DataView(new ArrayBuffer(extra))
      buf.setUint32(0, sig, true)
      return buf
    }
    const local = head(0x04034b50, 30)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // 文件名 UTF-8
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true)
    parts.push(local, nameBytes, data)

    const cen = head(0x02014b50, 46)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint16(8, 0x0800, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, data.length, true)
    cen.setUint32(24, data.length, true)
    cen.setUint16(28, nameBytes.length, true)
    cen.setUint32(42, offset, true)
    central.push(cen, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, Object.keys(files).length, true)
  end.setUint16(10, Object.keys(files).length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

// ---------- 内容 ----------

function selectionRows() {
  const head = ['公司', '种类', '職種・コース', '志望度', '当前', '下一步', '下一步日期', '流程', 'MyPage', 'MyPage ID', '备注']
  const rows = state.snap.selections.map((s) => {
    const next = nextEvent(s)
    return [
      companyName(s.companyId),
      s.kind,
      s.course,
      findCompany(s.companyId)?.priority,
      progressLabel(s),
      next?.name,
      next ? `${next.date} ${next.time || ''}`.trim() : '',
      (s.stages ?? []).map((st) => `${st.name}:${statusLabel(st.status)}${st.date ? ` ${st.date}` : ''}`).join(' → '),
      s.mypage,
      s.mypageId,
      s.notes,
    ]
  })
  return [head, ...rows]
}

function companyRows() {
  const keys = new Set(companyFields.map((f) => f.key))
  const extra = new Set()
  for (const c of state.snap.companies) {
    for (const key of Object.keys(c.fields ?? {})) if (!keys.has(key) && c.fields[key]) extra.add(key)
  }
  const head = [
    '公司名', '志望度', '笔记', ...companyFields.map((f) => f.label), '说明会·OB 访问记录',
    ...[...extra].map((k) => legacyLabels[k] || k), `成立年限（截至 ${today()}）`, '自动提取（待核对）',
  ]
  const rows = state.snap.companies.map((c) => {
    const facts = companyProfile(c, selectionsOf(c.id), today())
    const automatic = Object.values(facts).filter((f) => f.automatic || f.conflict)
    return [
      c.name, c.priority, c.note,
      ...companyFields.map((f) => c.fields?.[f.key]),
      (c.events ?? []).map((e) => `[${e.date} ${e.type}${e.who ? ` ${e.who}` : ''}] ${e.notes}`).join('\n'),
      ...[...extra].map((k) => c.fields?.[k]),
      facts.founded?.scope === '创办' ? '' : facts.founded?.text,
      automatic.map((f) => f.conflict ? f.label + '（多条数据待核对）' :
        [f.label, f.value, f.scope, f.key === 'startingPay' && f.sub].filter(Boolean).join(' ')).join('\n'),
    ]
  })
  return [head, ...rows]
}

function stageRows() {
  const head = ['公司', '种类', '職種・コース', '环节', '状态', '已通过', '日期用途', '日期', '日本时间', '完成或结束日', '形式', '链接或地点', '要准备的', '记录']
  const rows = state.snap.selections.flatMap((s) => (s.stages ?? []).map((st) => [
    companyName(s.companyId), s.kind, s.course, st.name, statusLabel(st.status),
    st.passed && st.status === 'done' ? '是' : '', st.date ? dateLabel[dateMeaning(st)] : '',
    st.date, st.time, st.doneAt, st.format, st.place, st.prep, st.memo,
  ]))
  return [head, ...rows]
}

function companyMemoRows() {
  const head = ['公司', '日期', '阶段', '作者', '内容']
  const rows = state.snap.companies.flatMap((c) => (c.memos ?? []).map((m) => [
    c.name, m.date, memoPhases.find((p) => p.key === (m.phase || 'explore'))?.title ?? m.phase,
    m.by === 'ai' ? 'AI' : '我', m.text,
  ]))
  return [head, ...rows]
}

function memoRows() {
  const head = ['标题', '内容', '创建时间（日本）', '修改时间（日本）']
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' })
  const stamp = (v) => Number.isFinite(Date.parse(v)) ? format.format(new Date(v)) : v
  return [head, ...state.snap.memos.map((m) => [m.title, m.body, stamp(m.createdAt), stamp(m.updatedAt)])]
}

export function buildWorkbook() {
  return zip(workbookFiles([
    { name: '选考', rows: selectionRows(), widths: [28, 16, 24, 14, 24, 22, 22, 52, 36, 18, 46] },
    { name: '企業分析', rows: companyRows(), widths: [28, 14, 52] },
    { name: '选考环节', rows: stageRows(), widths: [28, 16, 24, 24, 14, 12, 18, 16, 14, 18, 14, 40, 52, 52] },
    { name: '公司备忘', rows: companyMemoRows(), widths: [28, 16, 22, 12, 70] },
    { name: '我的备忘', rows: memoRows(), widths: [28, 70, 24, 24] },
  ]))
}

export function exportExcel() {
  const blob = buildWorkbook()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `就活追踪_${today()}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
