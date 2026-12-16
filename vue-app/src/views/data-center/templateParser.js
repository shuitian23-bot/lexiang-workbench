// 批量模板本地解析：CSV（RFC4180）与 .xlsx；.xls 旧格式由后端解析，前端不兜底解析。
// 解析结果统一为 string[][]，保留 Excel 真实行号（空行留空位），由视图按表头名称映射列。

// ---- CSV ----
export function parseCsvToRows(input) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const text = input.replace(/^\uFEFF/, '')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (c === ',' && !quoted) {
      row.push(cell)
      cell = ''
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      if (row.some(Boolean)) rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (quoted) throw new Error('CSV 引号未闭合，请检查模板中含逗号或引号的单元格')
  row.push(cell)
  if (row.some(Boolean)) rows.push(row)
  return rows
}

// ---- .xlsx（OOXML zip + sharedStrings）----
function xmlUnescape(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&amp;/g, '&')
}

function colIndexOf(ref) {
  const m = /^([A-Z]+)/i.exec(ref || '')
  if (!m) return -1
  let n = 0
  const s = m[1].toUpperCase()
  for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64)
  return n - 1
}

export async function xlsxToRows(buf) {
  const u8 = new Uint8Array(buf)
  let eocd = -1
  const min = Math.max(0, u8.length - 65558)
  for (let i = u8.length - 22; i >= min; i--) {
    if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('不是有效的 .xlsx 文件（旧版 .xls 请在 Excel 中另存为 .xlsx）')
  const u16 = (o) => u8[o] | (u8[o + 1] << 8)
  const u32 = (o) => ((u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) >>> 0)
  const cnt = u16(eocd + 10)
  let p = u32(eocd + 16)
  const entries = {}
  for (let k = 0; k < cnt; k++) {
    if (!(u8[p] === 0x50 && u8[p + 1] === 0x4b && u8[p + 2] === 0x01 && u8[p + 3] === 0x02)) break
    const method = u16(p + 10)
    const compSize = u32(p + 20)
    const nameLen = u16(p + 28)
    const extraLen = u16(p + 30)
    const cmtLen = u16(p + 32)
    const localOff = u32(p + 42)
    const name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nameLen))
    entries[name] = { method, compSize, localOff }
    p += 46 + nameLen + extraLen + cmtLen
  }
  const read = async (name) => {
    const e = entries[name]
    if (!e) return ''
    const lp = e.localOff
    if (!(u8[lp] === 0x50 && u8[lp + 1] === 0x4b && u8[lp + 2] === 0x03 && u8[lp + 3] === 0x04)) {
      throw new Error('压缩包结构异常，请重新另存为 .xlsx')
    }
    const nl = u16(lp + 26)
    const el = u16(lp + 28)
    const start = lp + 30 + nl + el
    const raw = u8.subarray(start, start + e.compSize)
    const td = new TextDecoder('utf-8')
    if (e.method === 0) return td.decode(raw)
    if (e.method !== 8) throw new Error('不支持的压缩方式')
    if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持解压 .xlsx，请改用 CSV 上传')
    let out
    try {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      out = new Uint8Array(await new Response(stream).arrayBuffer())
    } catch {
      throw new Error('.xlsx 解压失败，请另存为 .csv 后上传')
    }
    return td.decode(out)
  }
  let sheetPath = ''
  Object.keys(entries).forEach((k) => {
    if (/^xl\/worksheets\/sheet1\.xml$/i.test(k)) {
      sheetPath = k
      return
    }
    if (!sheetPath && /^xl\/worksheets\/[^/]+\.xml$/i.test(k)) sheetPath = k
  })
  if (!sheetPath) throw new Error('Excel 里没有找到工作表')
  const sheetXml = await read(sheetPath)
  const sstKey = Object.keys(entries).find((k) => /^xl\/sharedStrings\.xml$/i.test(k))
  const sstXml = sstKey ? await read(sstKey) : ''
  const shared = []
  if (sstXml) {
    const siRe = /<si\b[\s\S]*?<\/si>/g
    let m = null
    while ((m = siRe.exec(sstXml))) {
      let txt = ''
      const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
      let tm = null
      while ((tm = tRe.exec(m[0]))) txt += xmlUnescape(tm[1])
      shared.push(txt)
    }
  }
  const rows = []
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g
  let rm = null
  while ((rm = rowRe.exec(sheetXml))) {
    const rowAttr = rm[1] || ''
    const cells = []
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
    let cm = null
    while ((cm = cellRe.exec(rm[2] || ''))) {
      const attrs = cm[1] || ''
      const body = cm[2] || ''
      const refM = /r="([A-Z]+\d+)"/i.exec(attrs)
      const idx = refM ? colIndexOf(refM[1]) : cells.length
      const tM = /t="([^"]+)"/i.exec(attrs)
      const type = tM ? tM[1] : ''
      let val = ''
      if (type === 's') {
        const vM = /<v>([\s\S]*?)<\/v>/.exec(body)
        val = vM ? shared[parseInt(vM[1], 10)] || '' : ''
      } else if (type === 'inlineStr') {
        const tM2 = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body)
        val = tM2 ? xmlUnescape(tM2[1]) : ''
      } else {
        const vM = /<v>([\s\S]*?)<\/v>/.exec(body)
        val = vM ? xmlUnescape(vM[1]) : ''
      }
      if (idx >= 0) cells[idx] = val
    }
    while (cells.length && (cells[cells.length - 1] === undefined || cells[cells.length - 1] === '')) cells.pop()
    const outRow = cells.map((v) => (v === undefined ? '' : v))
    const rr = /r="(\d+)"/i.exec(rowAttr)
    if (rr) rows[parseInt(rr[1], 10) - 1] = outRow
    else rows.push(outRow)
  }
  return rows
}

// 按文件扩展名分派；.xls 明确抛出，提示另存（真实环境由后端 HSSF 解析）。
export async function readTemplateRows(file) {
  const ext = file.name.toLowerCase().split('.').pop() || ''
  if (ext === 'csv') {
    const text = await new Promise((res, rej) => {
      const r = new FileReader()
      r.onload = (e) => res(String(e.target?.result || ''))
      r.onerror = () => rej(new Error('文件读取失败'))
      r.readAsText(file, 'UTF-8')
    })
    return parseCsvToRows(text)
  }
  if (ext === 'xlsx') {
    const buf = await new Promise((res, rej) => {
      const r = new FileReader()
      r.onload = (e) => res(e.target?.result)
      r.onerror = () => rej(new Error('文件读取失败'))
      r.readAsArrayBuffer(file)
    })
    return xlsxToRows(buf)
  }
  if (ext === 'xls') {
    throw new Error('旧版 .xls 暂不支持本地解析，请在 Excel 中另存为 .xlsx 或 .csv 后上传（真实环境由后端解析）')
  }
  throw new Error('仅支持 .csv / .xlsx / .xls 模板文件')
}
