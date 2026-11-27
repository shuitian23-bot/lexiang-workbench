// 从产品原型保留的本地 XLSX 导出工具。
const XLSX_CRC_TABLE = (function () {
  const t = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function xlsxCrc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = XLSX_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function xlsxColName(i) {
  let s = '',
    n = i
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}
function xlsxEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
function xlsxSheetXml(name, rows, widths) {
  let xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  if (widths) {
    xml += '<cols>'
    widths.forEach((w, i) => {
      xml += `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
    })
    xml += '</cols>'
  }
  xml += '<sheetData>'
  rows.forEach((r, ri) => {
    xml += `<row r="${ri + 1}">`
    r.forEach((v, ci) => {
      const ref = xlsxColName(ci + 1) + (ri + 1)
      if (typeof v === 'number') xml += `<c r="${ref}"><v>${v}</v></c>`
      else xml += `<c r="${ref}" t="inlineStr"><is><t>${xlsxEsc(v)}</t></is></c>`
    })
    xml += '</row>'
  })
  xml += '</sheetData></worksheet>'
  return xml
}
function xlsxBuildZip(files) {
  let offset = 0
  const locals = [],
    centrals = []
  files.forEach((f) => {
    const nameB = new TextEncoder().encode(f.path)
    const crc = xlsxCrc32(f.data),
      sz = f.data.length
    const lh = new Uint8Array(30 + nameB.length),
      dv = new DataView(lh.buffer)
    dv.setUint32(0, 0x04034b50, true)
    dv.setUint16(4, 20, true)
    dv.setUint16(6, 0, true)
    dv.setUint16(8, 0, true)
    dv.setUint16(10, 0, true)
    dv.setUint16(12, 0x21, true)
    dv.setUint32(14, crc, true)
    dv.setUint32(18, sz, true)
    dv.setUint32(22, sz, true)
    dv.setUint16(26, nameB.length, true)
    dv.setUint16(28, 0, true)
    lh.set(nameB, 30)
    locals.push({ lh, data: f.data, offset })
    const ch = new Uint8Array(46 + nameB.length),
      cv = new DataView(ch.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 0, true)
    cv.setUint16(8, 0, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, 0x21, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, sz, true)
    cv.setUint32(24, sz, true)
    cv.setUint16(28, nameB.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    ch.set(nameB, 46)
    centrals.push(ch)
    offset += lh.length + f.data.length
  })
  const cdSize = centrals.reduce((s, c) => s + c.length, 0)
  const eocd = new Uint8Array(22),
    ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)
  const total = offset + cdSize + 22,
    out = new Uint8Array(total)
  let p = 0
  locals.forEach((l) => {
    out.set(l.lh, p)
    p += l.lh.length
    out.set(l.data, p)
    p += l.data.length
  })
  centrals.forEach((c) => {
    out.set(c, p)
    p += c.length
  })
  out.set(eocd, p)
  return out
}
function xlsxBuild(sheets) {
  const n = sheets.length
  let ct =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
  for (let i = 1; i <= n; i++)
    ct += `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ct += '</Types>'
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
  let wb =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
  sheets.forEach((s, i) => {
    wb += `<sheet name="${xlsxEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
  })
  wb += '</sheets></workbook>'
  let wbr =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  for (let i = 1; i <= n; i++)
    wbr += `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`
  wbr += '</Relationships>'
  const files = [
    { path: '[Content_Types].xml', data: new TextEncoder().encode(ct) },
    { path: '_rels/.rels', data: new TextEncoder().encode(rels) },
    { path: 'xl/workbook.xml', data: new TextEncoder().encode(wb) },
    { path: 'xl/_rels/workbook.xml.rels', data: new TextEncoder().encode(wbr) }
  ]
  sheets.forEach((s, i) => {
    files.push({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      data: new TextEncoder().encode(xlsxSheetXml(s.name, s.rows, s.widths))
    })
  })
  return xlsxBuildZip(files)
}
export function downloadXlsx(sheets, name) {
  const bytes = xlsxBuild(sheets)
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
// 与 AI 解读同口径的纯文本摘要（导出用，不依赖 DOM）
