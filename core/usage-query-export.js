'use strict';

const express = require('express');

const DAY = 86400000;
const MAX_ROWS = 10000;
const MAX_BYTES = 12 * 1024 * 1024;
const WITHHELD = '（含附件或无法区分上下文，已隐藏正文）';

function validDay(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

// The composer persists page context and sometimes unlabelled file text in the
// same field as the question. Never export the raw envelope as a fallback.
function questionFrom(content) {
  if (content == null) return WITHHELD;
  const text = content.replace(/\r\n?/g, '\n').trim();
  if (!text || text.includes('[工作台指令]') || text.startsWith('你是乐享门户工作台的 Skill 创建助手') ||
      text.includes('当前已载入的完整 Skill 草稿摘要：')) return '';
  let question = text;
  if (text.startsWith('【当前工作台上下文】')) {
    const [header, page, body, ...extra] = text.split('\n\n');
    if (/^- 页面 ID：agent\.skillCreate$/m.test(header)) return '';
    if (!header.includes('- 回答要求：') || !body || extra.length ||
        (page && !page.startsWith('【当前页面可见数据】'))) return WITHHELD;
    question = body.trim();
  } else if (text.startsWith('【用户问题】')) {
    question = text.slice('【用户问题】'.length).split('\n【回答要求】')[0].trim();
  }
  if (/\n\s*\n|【(?:当前页面|当前工作台|用户问题|回答要求|附件)|(^|\n)\s*附件[:：]/.test(question)) return WITHHELD;
  return question;
}

function cell(value) {
  let text = String(value).replace(/\0/g, '');
  if (/^[\s\u0000-\u001f\u200b-\u200f\ufeff]*[=+\-@＝＋－＠]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

module.exports = function usageQueries(db) {
  const router = express.Router();
  // The general menu may grant '*' to an unassigned account. Look up the
  // current platform admin on every request, including direct downloads.
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const id = req.session?.admin?.id;
    if (!/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id))) {
      return res.status(401).json({ error: '请先登录工作台。' });
    }
    try {
      const actor = db.prepare('SELECT username, role FROM admin_users WHERE id = ?').get(Number(id));
      if (actor?.username !== 'admin' || actor.role !== 'admin') {
        return res.status(403).json({ error: '仅平台管理员可下载 Query 明细。' });
      }
    } catch {
      return res.status(503).json({ error: '暂时无法核验下载权限。' });
    }
    next();
  });
  router.get('/access', (_req, res) => res.json({ canExport: true }));
  router.get('/export', (req, res) => {
    const { startDate, endDate } = req.query;
    if (Object.keys(req.query).length !== 2 || !validDay(startDate) || !validDay(endDate) ||
        startDate > endDate || Date.parse(endDate) - Date.parse(startDate) >= 366 * DAY) {
      return res.status(400).json({ error: '请选择有效的起止日期，单次最多下载 366 天。' });
    }
    const tooLarge = () => res.status(413).json({ error: '明细较多，请缩短日期范围后分批下载。' });
    try {
      // SQLite timestamps are UTC. Select complete Beijing days with an
      // exclusive upper bound, sorting only IDs/times, not attachment bodies.
      const rows = db.prepare(`
        SELECT id, datetime(created_at, '+8 hours') AS askedAt,
               CASE WHEN length(CAST(content AS BLOB)) <= 65536 THEN content END AS body
        FROM messages
        WHERE role = 'user' AND created_at >= datetime(?, '-8 hours')
          AND created_at < datetime(?, '+1 day', '-8 hours')
          AND conv_id IN (
            SELECT id FROM conversations WHERE title = 'AI工作台对话'
              AND session_id GLOB 'admin:[1-9]*' AND substr(session_id, 7) NOT GLOB '*[^0-9]*'
          )
        LIMIT ?
      `).iterate(startDate, endDate, MAX_ROWS + 1);
      const header = '\uFEFF提问时间（北京时间）,Query ID,Query 内容,数据来源\r\n';
      const lines = [];
      let bytes = Buffer.byteLength(header);
      let scanned = 0;
      for (const { id, askedAt, body } of rows) {
        if (++scanned > MAX_ROWS) return tooLarge();
        const question = questionFrom(body);
        if (!question) continue;
        const line = [askedAt, id, question, '工作台助手'].map(cell).join(',') + '\r\n';
        bytes += Buffer.byteLength(line);
        if (bytes > MAX_BYTES) return tooLarge();
        lines.push({ id, askedAt, line });
      }
      if (!lines.length) return res.status(204).end();
      lines.sort((a, b) => a.askedAt.localeCompare(b.askedAt) || a.id - b.id);
      res.attachment('queries_' + startDate + '_' + endDate + '.csv');
      res.set('X-Query-Count', String(lines.length));
      return res.type('text/csv').send(header + lines.map(row => row.line).join(''));
    } catch {
      return res.status(503).json({ error: '暂时无法读取 Query 明细，请稍后重试。' });
    }
  });
  return router;
};
