// Pipeline API — 标注/统计/过滤/流水线
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const db = require('../db/schema');
const registry = require('../core/skill-registry');
const { summarizeSceneRecords } = require('../core/pipeline-scene-summary');
const { buildDashboardWorkbook } = require('../core/pipeline-dashboard-export');

const PYTHON_BIN = process.env.PYTHON_BIN || 'python3';
const SKILLS_DIR = process.env.PYTHON_SKILLS_DIR || '/home/zhouyue118';
const DATA_DIR = process.env.LEAI_PIPELINE_DATA_DIR
  ? path.resolve(process.env.LEAI_PIPELINE_DATA_DIR)
  : path.join(__dirname, '..', 'data', 'pipeline');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const RESULT_DIR = path.join(DATA_DIR, 'results');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');
const AUDIT_FILE = path.join(DATA_DIR, 'audit.jsonl');
const JOBS_FILE = process.env.LEAI_PIPELINE_JOBS_FILE || path.join(DATA_DIR, 'job-runs.json');
const STATS_FILE = path.join(DATA_DIR, 'stats_history.json');
const MAX_RESULTS = 10; // 标注结果最多保留10份

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(RESULT_DIR, { recursive: true });

// 统计历史文件路径：优先 data/pipeline，fallback 到旧路径
function _statsFilePath() {
  if (fs.existsSync(STATS_FILE)) return STATS_FILE;
  const legacy = path.join(SKILLS_DIR, 'lexiang-pipeline', 'data', 'stats_history.json');
  if (fs.existsSync(legacy)) {
    try { fs.copyFileSync(legacy, STATS_FILE); } catch {}
    return STATS_FILE;
  }
  return STATS_FILE;
}

// 标注结果目录：优先 data/pipeline/results，fallback 到旧路径
function _resultDirs() {
  const dirs = [RESULT_DIR];
  const legacy1 = path.join(SKILLS_DIR, 'lexiang-query-classify', 'output');
  const legacy2 = path.join(SKILLS_DIR, 'lexiang-api', 'output');
  if (fs.existsSync(legacy1)) dirs.push(legacy1);
  if (fs.existsSync(legacy2)) dirs.push(legacy2);
  return dirs;
}

// 清理旧标注结果，保留最近 MAX_RESULTS 份
function _cleanupOldResults() {
  try {
    const files = fs.readdirSync(RESULT_DIR)
      .filter(f => f.startsWith('标注结果_') && f.endsWith('.csv'))
      .map(f => ({ name: f, path: path.join(RESULT_DIR, f), mtime: fs.statSync(path.join(RESULT_DIR, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (let i = MAX_RESULTS; i < files.length; i++) {
      try { fs.unlinkSync(files[i].path); } catch {}
      try { fs.unlinkSync(files[i].path.replace('.csv', '.zip')); } catch {}
    }
  } catch {}
}

// Multer for file uploads
const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 200 * 1024 * 1024 } // 200MB
});
const multiUpload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 200 * 1024 * 1024 }
});

// In-memory task store (backed by tasks.json)
const tasks = new Map();
const taskControllers = new Map();

function _actor(req) {
  const id = req.session?.admin?.id;
  if (!id) return null;
  const user = db.prepare('SELECT id, username, role FROM admin_users WHERE id = ?').get(id);
  return user || null;
}

function _requireActor(req, res, next) {
  const actor = _actor(req);
  if (!actor) return res.status(401).json({ error: '请先登录工作台' });
  req.pipelineActor = actor;
  next();
}

function _ownsTask(actor, task) {
  return Number(task.owner_id) === actor.id || (!task.owner_id && task.user_id === actor.username);
}

function _audit(actor, action, targetId, outcome) {
  const event = { at: new Date().toISOString(), actor_id: actor?.id ?? null, actor: actor?.username || 'anonymous', action, target_id: targetId, outcome };
  fs.appendFileSync(AUDIT_FILE, JSON.stringify(event) + '\n');
}

function _getOwnedTask(req, res) {
  const task = tasks.get(req.params.taskId);
  if (!task || (!_ownsTask(req.pipelineActor, task) && req.pipelineActor.role !== 'admin')) {
    _audit(req.pipelineActor, 'access_denied', req.params.taskId, 'denied');
    res.status(404).json({ error: '任务不存在' });
    return null;
  }
  return task;
}

function _publicTask(task) {
  return {
    task_id: task.task_id, parent_task_id: task.parent_task_id,
    filename: task.filename, user_id: task.user_id,
    status: task.status, progress: task.progress,
    created_at: task.created_at, finished_at: task.finished_at,
    download_available: Boolean(task.result?.output && fs.existsSync(task.result.output)),
    result: task.result ? { ...task.result, output: undefined, report: undefined, fix_log: undefined } : null,
  };
}

function _loadTasks() {
  try {
    if (fs.existsSync(TASKS_FILE)) {
      const data = JSON.parse(fs.readFileSync(TASKS_FILE, 'utf-8'));
      for (const t of data) {
        if (t.status === 'running') {
          t.status = 'interrupted';
          t.progress = '服务重启中断，请重新上传或重试';
          t.finished_at = new Date().toISOString();
        }
        tasks.set(t.task_id, t);
      }
      _saveTasks();
    }
  } catch {}
}

function _saveTasks() {
  try {
    const arr = Array.from(tasks.values()).map(t => ({
      task_id: t.task_id, parent_task_id: t.parent_task_id,
      filename: t.filename, user_id: t.user_id, owner_id: t.owner_id,
      status: t.status, progress: t.progress, created_at: t.created_at,
      finished_at: t.finished_at, _filePath: t._filePath,
      result: t.result ? {
        total: t.result.total, taxonomy: t.result.taxonomy, unclear_count: t.result.unclear_count,
        output: t.result.output, report: t.result.report,
        issues: t.result.issues, warnings: t.result.warnings,
        fix_log: t.result.fix_log, llm_fixed_count: t.result.llm_fixed_count,
        distribution: t.result.distribution, total_users: t.result.total_users,
        total_sessions: t.result.total_sessions,
        active_count: t.result.active_count, passive_count: t.result.passive_count,
      } : null,
    }));
    const nextFile = TASKS_FILE + '.tmp';
    fs.writeFileSync(nextFile, JSON.stringify(arr, null, 2));
    fs.renameSync(nextFile, TASKS_FILE);
  } catch {}
}

_loadTasks();

// Cleanup uploads older than 24h
function _cleanupOldUploads() {
  try {
    const cutoff = Date.now() - 24 * 3600000;
    for (const f of fs.readdirSync(UPLOAD_DIR)) {
      const fp = path.join(UPLOAD_DIR, f);
      try {
        if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp);
      } catch {}
    }
  } catch {}
}
_cleanupOldUploads();

// ===== Classify =====

router.get('/classify/rules/status', (req, res) => {
  const rulesDir = path.join(SKILLS_DIR, 'lexiang-query-classify', 'references');
  const sceneFile = path.join(SKILLS_DIR, 'lexiang-query-classify', '场景分类定义.md');
  const files = [
    { path: path.join(rulesDir, 'rules.md'), name: '标注规则' },
    { path: sceneFile, name: '场景分类定义' },
  ];
  const result = files.map(f => {
    try {
      const stat = fs.statSync(f.path);
      return { path: f.path, name: f.name, mtime: stat.mtime.toISOString().slice(0, 19).replace('T', ' '), size: stat.size };
    } catch {
      return { path: f.path, name: f.name, mtime: '未找到', size: 0 };
    }
  });
  res.json({ files: result });
});

async function _runClassifyTask(task, admin) {
  const controller = new AbortController();
  taskControllers.set(task.task_id, controller);
  try {
    const result = await registry.invoke('lexiang.scene_classify', {
      file_path: task._filePath,
      output_dir: RESULT_DIR,
    }, { permissions: ['*'], admin, signal: controller.signal });
    if (task.status !== 'running') return;
    task.status = 'done';
    task.progress = '完成';
    task.result = {
      total: result.total, taxonomy: result.taxonomy,
      unclear_count: result.unclear_count || 0,
      output: result.output, report: result.report,
      issues: result.issues, warnings: result.warnings,
      fix_log: result.fix_log, llm_fixed_count: result.llm_fixed_count || 0,
      distribution: result.distribution, total_users: result.total_users,
      total_sessions: result.total_sessions,
      active_count: result.active_count, passive_count: result.passive_count,
    };
    _audit({ id: task.owner_id, username: task.user_id }, 'upload_complete', task.task_id, 'success');
  } catch (error) {
    if (task.status !== 'running') return;
    task.status = 'error';
    task.progress = error.message;
    _audit({ id: task.owner_id, username: task.user_id }, 'upload_complete', task.task_id, 'failed');
  } finally {
    taskControllers.delete(task.task_id);
    if (task.status !== 'cancelled') {
      task.finished_at = new Date().toISOString();
      try { fs.unlinkSync(task._filePath); } catch {}
      task._filePath = null;
    }
    _cleanupOldResults();
    _saveTasks();
  }
}

router.post('/classify', _requireActor, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未提供文件' });

  const suffix = path.extname(req.file.originalname).toLowerCase();
  if (!['.csv', '.xlsx', '.xls'].includes(suffix)) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: `不支持的格式: ${suffix}` });
  }

  // Rename to original extension
  const filePath = req.file.path + suffix;
  fs.renameSync(req.file.path, filePath);

  const taskId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const actor = req.pipelineActor;

  const task = {
    task_id: taskId,
    filename: req.file.originalname,
    user_id: actor.username,
    owner_id: actor.id,
    status: 'running',
    progress: '标注中...',
    created_at: new Date().toISOString(),
    result: null,
    _filePath: filePath,
  };
  tasks.set(taskId, task);
  _saveTasks();
  _audit(actor, 'upload', taskId, 'started');
  void _runClassifyTask(task, req.session.admin);

  res.json({ task_id: taskId, filename: req.file.originalname, status: 'running' });
});

router.get('/classify/tasks', _requireActor, (req, res) => {
  let list = Array.from(tasks.values());
  if (req.query.scope === 'all' && req.pipelineActor.role !== 'admin') return res.status(403).json({ error: '无权查看全部任务' });
  if (req.query.scope !== 'all') list = list.filter(t => _ownsTask(req.pipelineActor, t));
  list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const summary = list.map(t => ({
    task_id: t.task_id,
    filename: t.filename,
    user_id: t.user_id,
    status: t.status,
    created_at: t.created_at,
    finished_at: t.finished_at,
    progress: t.progress,
    total: t.result?.total,
    unclear_count: t.result?.unclear_count,
    download_available: Boolean(t.result?.output && fs.existsSync(t.result.output)),
  }));
  res.json({ tasks: summary, count: summary.length });
});

router.get('/classify/:taskId', _requireActor, (req, res) => {
  const task = _getOwnedTask(req, res);
  if (task) res.json(_publicTask(task));
});

router.post('/classify/:taskId/cancel', _requireActor, (req, res) => {
  const task = _getOwnedTask(req, res);
  if (!task) return;
  if (task.status !== 'running') return res.status(400).json({ error: '任务不在运行中' });
  task.status = 'cancelled';
  task.progress = '用户取消';
  task.finished_at = new Date().toISOString();
  taskControllers.get(task.task_id)?.abort();
  _saveTasks();
  _audit(req.pipelineActor, 'cancel', task.task_id, 'success');
  res.json({ task_id: req.params.taskId, status: 'cancelled' });
});

router.post('/classify/:taskId/restart', _requireActor, (req, res) => {
  const task = _getOwnedTask(req, res);
  if (!task) return;
  if (!['cancelled', 'error', 'interrupted'].includes(task.status)) return res.status(400).json({ error: '只能重试已取消、失败或中断的任务' });

  const filePath = task._filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: '原文件已不可用，请重新上传' });
  }

  const nextId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const retry = {
    task_id: nextId, parent_task_id: task.task_id,
    filename: task.filename, user_id: task.user_id, owner_id: task.owner_id,
    status: 'running', progress: '重新标注中...',
    created_at: new Date().toISOString(), result: null, _filePath: filePath,
  };
  tasks.set(nextId, retry);
  _saveTasks();
  _audit(req.pipelineActor, 'retry', nextId, 'started');
  void _runClassifyTask(retry, req.session.admin);
  res.json({ task_id: nextId, parent_task_id: task.task_id, status: 'running' });
});

router.get('/classify/:taskId/download', _requireActor, (req, res) => {
  const task = _getOwnedTask(req, res);
  if (!task) return;
  const output = task.result?.output;
  if (!output || !fs.existsSync(output)) {
    return res.status(404).json({ error: '标注结果文件不存在' });
  }
  _audit(req.pipelineActor, 'download', task.task_id, 'started');
  res.download(output);
});

router.get('/audit', _requireActor, (req, res) => {
  if (req.pipelineActor.role !== 'admin') return res.status(403).json({ error: '仅管理员可查看操作日志' });
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  let events = [];
  try { events = fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch {}
  res.json({ events: events.slice(-limit).reverse() });
});

router.get('/jobs', _requireActor, (_req, res) => {
  try {
    const source = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8'));
    const runs = Array.isArray(source.runs) ? source.runs.slice(-100).reverse() : [];
    res.json({ connected: true, source: 'job-runs', updated_at: source.updated_at || null, runs });
  } catch {
    res.json({ connected: false, source: 'job-runs', message: '定时任务运行记录尚未接入', runs: [] });
  }
});

// ===== Stats =====

router.post('/stats', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未提供文件' });

  const suffix = path.extname(req.file.originalname).toLowerCase();
  if (!['.csv', '.xlsx', '.xls'].includes(suffix)) {
    try { fs.unlinkSync(req.file.path); } catch {}
    return res.status(400).json({ error: `不支持的格式: ${suffix}` });
  }

  const filePath = req.file.path + suffix;
  fs.renameSync(req.file.path, filePath);

  try {
    const result = await registry.invoke('lexiang.pipeline', {
      mode: 'once',
      file_path: filePath,
    }, { permissions: ['*'], admin: req.session?.admin });
    try { fs.unlinkSync(filePath); } catch {}
    res.json(result);
  } catch (e) {
    try { fs.unlinkSync(filePath); } catch {}
    res.status(500).json({ error: e.message });
  }
});

router.get('/stats/history', (req, res) => {
  const statsFile = _statsFilePath();
  if (!fs.existsSync(statsFile)) {
    return res.json({ version: 1, records: [] });
  }
  try {
    const data = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));
    res.json(data);
  } catch {
    res.json({ version: 1, records: [] });
  }
});

router.get('/stats/scene-queries', async (req, res) => {
  try {
    const { querySceneDetails } = require('../skills/query_analysis');
    const result = await querySceneDetails({ from: req.query.from, to: req.query.to,
      scene: req.query.scene, mode: req.query.mode, limit: req.query.limit, offset: req.query.offset,
      baseline_from: req.query.baseline_from, baseline_to: req.query.baseline_to });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.get('/stats/query-search', async (req, res) => {
  try {
    const { searchKeywordQueries } = require('../skills/query_analysis');
    res.json(await searchKeywordQueries({ keyword: req.query.keyword, from: req.query.from,
      to: req.query.to, mode: req.query.mode }));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.get('/stats/latest', (req, res) => {
  const statsFile = _statsFilePath();
  if (!fs.existsSync(statsFile)) {
    return res.json({});
  }
  try {
    const data = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));
    const records = data.records || [];
    res.json(records.length > 0 ? records[records.length - 1] : {});
  } catch {
    res.json({});
  }
});

router.get('/stats/summary', (req, res) => {
  const from = req.query.from;
  const to = req.query.to;
  const statsFile = _statsFilePath();

  if (!fs.existsSync(statsFile)) {
    return res.json({ error: '无统计数据', count: 0 });
  }

  try {
    const data = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));
    const records = data.records || [];

    const now = new Date();
    const defaultFrom = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
    const defaultTo = now.toISOString().slice(0, 10);
    const fromDate = from || defaultFrom;
    const toDate = to || defaultTo;

    const filtered = records.filter(r => {
      const d = r.date || '';
      return d >= fromDate && d <= toDate;
    });

    if (filtered.length === 0) {
      return res.json({ error: '该时间段无数据', from: fromDate, to: toDate, count: 0 });
    }

    const totalQueries = filtered.reduce((s, r) => s + (r.total || 0), 0);
    const rolling = data.rolling_identity_counts;
    const positions = filtered.map(r => rolling?.dates?.indexOf(r.date) ?? -1);
    const covered = positions.every(index => index >= 0) && Math.max(...positions) - Math.min(...positions) + 1 === filtered.length;
    const totalUsers = filtered.length === 1 ? filtered[0].total_users ?? null
      : covered ? rolling.users[Math.min(...positions)][Math.max(...positions)] : null;
    const totalSessions = filtered.length === 1 ? filtered[0].total_sessions ?? null
      : covered ? rolling.sessions[Math.min(...positions)][Math.max(...positions)] : null;

    // Merge tag distributions
    const mergedTag = {};
    const mergedTagActive = {};
    for (const r of filtered) {
      for (const [k, v] of Object.entries(r.tag_dist_all || r.tag_distribution || {})) {
        mergedTag[k] = (mergedTag[k] || 0) + v;
      }
      for (const [k, v] of Object.entries(r.tag_dist_active || {})) {
        mergedTagActive[k] = (mergedTagActive[k] || 0) + v;
      }
    }

    res.json({
      from: fromDate, to: toDate, days: filtered.length,
      total_queries: totalQueries, total_users: totalUsers, total_sessions: totalSessions,
      distinct_status: totalUsers == null || totalSessions == null ? 'missing_detail' : 'exact',
      tag_dist: mergedTag, tag_dist_active: mergedTagActive,
      scene_stats: summarizeSceneRecords(filtered),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== Download =====

router.get('/download', async (req, res) => {
  const from = req.query.from;
  const to = req.query.to;
  const type = req.query.type || 'detail';

  if (type === 'dashboard') {
    try {
      const history = JSON.parse(fs.readFileSync(_statsFilePath(), 'utf8'));
      const workbook = buildDashboardWorkbook(history.records, { from, to });
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="query-dashboard.xlsx"',
        'Cache-Control': 'no-store',
      });
      return res.send(workbook);
    } catch (error) {
      return res.status(/当前日期范围|开始日期/.test(error.message) ? 400 : 503).json({ error: error.message });
    }
  }

  // detail: 下载最近的标注结果 CSV
  if (type === 'detail') {
    const dirs = _resultDirs();
    let csvFiles = [];
    for (const dir of dirs) {
      try {
        const files = fs.readdirSync(dir)
          .filter(f => f.startsWith('标注结果_') && f.endsWith('.csv'))
          .map(f => path.join(dir, f));
        csvFiles.push(...files);
      } catch {}
    }

    if (csvFiles.length === 0) {
      return res.status(404).json({ error: '无标注结果文件' });
    }

    csvFiles.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    res.download(csvFiles[0]);
    return;
  }

  // ratio: 一级分类占比（从 stats_history 汇总）
  if (type === 'ratio') {
    console.log('[RATIO-HANDLER] called at', new Date().toISOString());
    const statsFile = _statsFilePath();
    if (!fs.existsSync(statsFile)) {
      return res.status(404).json({ error: '无统计数据' });
    }
    try {
      const data = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));
      let records = data.records || [];
      if (from) records = records.filter(r => (r.date || '') >= from);
      if (to) records = records.filter(r => (r.date || '') <= to);

      const mergedTag = {};
      const mergedTagActive = {};
      let totalAll = 0, totalActive = 0;
      for (const r of records) {
        for (const [k, v] of Object.entries(r.tag_dist_all || r.tag_distribution || {})) {
          mergedTag[k] = (mergedTag[k] || 0) + v;
          totalAll += v;
        }
        for (const [k, v] of Object.entries(r.tag_dist_active || {})) {
          mergedTagActive[k] = (mergedTagActive[k] || 0) + v;
          totalActive += v;
        }
      }

      // 生成 CSV
      const rows = ['一级分类,总量,占比,主动量,主动占比'];
      const tags = Object.keys(mergedTag).sort((a, b) => mergedTag[b] - mergedTag[a]);
      for (const tag of tags) {
        const total = mergedTag[tag] || 0;
        const active = mergedTagActive[tag] || 0;
        rows.push(`${tag},${total},${(total / totalAll * 100).toFixed(1)}%,${active},${(active / totalActive * 100).toFixed(1)}%`);
      }
      rows.push(`合计,${totalAll},100%,${totalActive},100%`);

      const csv = '﻿' + rows.join('\n');
      res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename=tag_ratio.csv',
      });
      res.send(Buffer.from(csv, 'utf-8'));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
    return;
  }

  // tag3: 细分类别分布 — 生成带格式的 Excel（一级场景合并+意图提炼）
  if (type === 'tag3') {
    // 找最近的标注结果文件
    const dirs = _resultDirs();
    let csvFiles = [];
    for (const dir of dirs) {
      try {
        const files = fs.readdirSync(dir)
          .filter(f => f.startsWith('标注结果_') && f.endsWith('.csv'))
          .map(f => path.join(dir, f));
        csvFiles.push(...files);
      } catch {}
    }
    if (csvFiles.length === 0) {
      return res.status(404).json({ error: '无标注结果文件，请先标注数据' });
    }
    csvFiles.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    const latestFile = csvFiles[0];

    try {
      const result = await registry.invoke('lexiang.intent', {
        file_path: latestFile,
        period: '周',
      }, { permissions: ['*'], admin: req.session?.admin });

      if (result.output_file && fs.existsSync(result.output_file)) {
        const fname = encodeURIComponent(path.basename(result.output_file));
        return res.download(result.output_file, fname);
      }
      // fallback: 如果没有生成 Excel，返回 JSON
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: '生成二级分类 Excel 失败: ' + e.message });
    }
    return;
  }

  res.status(400).json({ error: `不支持的导出类型: ${type}` });
});

// ===== Filter =====

router.post('/filter', multiUpload.array('files', 10), async (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: '未提供文件' });
  }

  const filePaths = req.files.map(f => f.path);

  try {
    const result = await registry.invoke('lexiang.filter', {
      file_paths: filePaths,
    }, { permissions: ['*'], admin: req.session?.admin });

    // Cleanup uploaded files
    for (const f of req.files) {
      try { fs.unlinkSync(f.path); } catch {}
    }

    res.json(result);
  } catch (e) {
    for (const f of req.files) {
      try { fs.unlinkSync(f.path); } catch {}
    }
    res.status(500).json({ error: e.message });
  }
});

// ===== Pipeline Control =====

// Pipeline state
let _pipelineState = {
  running: false,
  mode: 'idle',
  processed: 0,
  failed: 0,
  skipped: 0,
  current_file: null,
  watch_dir: null,
  started_at: null,
  log: [],
};
let _monitorWatcher = null;
const _monitorTimers = new Map();
const _monitorSeen = new Map();
let _monitorQueue = Promise.resolve();

function _monitorLog(message) {
  _pipelineState.log.push(`${new Date().toLocaleString('zh-CN')} ${message}`);
  _pipelineState.log = _pipelineState.log.slice(-100);
}

function _queueMonitoredFile(dir, name) {
  if (!name || !/\.(csv|xlsx|xls)$/i.test(name) || name.startsWith('~$')) return;
  const file = path.join(dir, name);
  clearTimeout(_monitorTimers.get(file));
  _monitorTimers.set(file, setTimeout(() => {
    _monitorTimers.delete(file);
    _monitorQueue = _monitorQueue.then(async () => {
      if (!_monitorWatcher) return;
      let before;
      try { before = fs.statSync(file); } catch { return; }
      if (!before.isFile()) return;
      await new Promise(resolve => setTimeout(resolve, 1000));
      let after;
      try { after = fs.statSync(file); } catch { return; }
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) return _queueMonitoredFile(dir, name);
      const fingerprint = `${after.size}:${after.mtimeMs}`;
      if (_monitorSeen.get(file) === fingerprint) { _pipelineState.skipped++; return; }
      _pipelineState.current_file = name;
      _monitorLog(`开始标注：${name}`);
      try {
        const result = await registry.invoke('lexiang.scene_classify', { file_path: file, output_dir: RESULT_DIR }, { permissions: ['*'] });
        _monitorSeen.set(file, fingerprint);
        _pipelineState.processed++;
        _monitorLog(`完成：${name}，${result.total} 条，结果 ${path.basename(result.output)}`);
      } catch (error) {
        _pipelineState.failed++;
        _monitorLog(`失败：${name}，${error.message}`);
      } finally { _pipelineState.current_file = null; }
    }).catch(error => _monitorLog(`监控错误：${error.message}`));
  }, 1500));
}

router.get('/pipeline/status', (req, res) => {
  res.json(_pipelineState);
});

router.post('/pipeline/monitor/start', (req, res) => {
  const requestedDir = String(req.query.watch_dir || process.env.PIPELINE_WATCH_DIR || '').trim();
  if (!requestedDir) return res.status(400).json({ error: '请填写监控目录' });
  const watchDir = path.resolve(requestedDir);
  if (_monitorWatcher) return res.status(409).json({ error: '监控已在运行' });
  if (_pipelineState.running) return res.status(409).json({ error: '已有流水线任务运行中' });
  if (!fs.existsSync(watchDir) || !fs.statSync(watchDir).isDirectory()) return res.status(400).json({ error: `监控目录不存在：${watchDir}` });
  try {
    _monitorWatcher = fs.watch(watchDir, (_, filename) => _queueMonitoredFile(watchDir, filename?.toString()));
    _monitorWatcher.on('error', error => {
      _monitorLog(`监听中断：${error.message}`);
      _monitorWatcher?.close(); _monitorWatcher = null;
      _pipelineState.running = false; _pipelineState.mode = 'idle';
    });
    _pipelineState = { running: true, mode: 'monitor', processed: 0, failed: 0, skipped: 0, current_file: null, watch_dir: watchDir, started_at: new Date().toISOString(), log: [] };
    _monitorLog(`监控已启动：${watchDir}`);
    res.json({ status: 'started', mode: 'monitor', watch_dir: watchDir });
  } catch (error) { res.status(500).json({ error: `无法监控目录：${error.message}` }); }
});

router.post('/pipeline/monitor/stop', (req, res) => {
  if (!_monitorWatcher) return res.status(409).json({ error: '监控未运行' });
  _monitorWatcher.close(); _monitorWatcher = null;
  for (const timer of _monitorTimers.values()) clearTimeout(timer);
  _monitorTimers.clear();
  _pipelineState.running = false;
  _pipelineState.mode = 'idle';
  _monitorLog('监控已停止');
  res.json({ status: 'stopped' });
});

router.post('/pipeline/batch', async (req, res) => {
  const requestedDir = String(req.query.watch_dir || process.env.PIPELINE_WATCH_DIR || '').trim();
  if (!requestedDir) return res.status(400).json({ error: '请填写处理目录' });
  const watchDir = path.resolve(requestedDir);
  if (_pipelineState.running) return res.status(409).json({ error: '已有流水线任务运行中' });
  if (!fs.existsSync(watchDir) || !fs.statSync(watchDir).isDirectory()) return res.status(400).json({ error: `目录不存在：${watchDir}` });
  const skipExisting = req.query.skip_existing !== 'false';

  _pipelineState = { running: true, mode: 'batch', processed: 0, failed: 0, skipped: 0, current_file: '扫描中...', watch_dir: watchDir || null, started_at: new Date().toISOString(), log: ['批量处理已启动'] };

  try {
    for (const name of fs.readdirSync(watchDir).filter(name => /\.(csv|xlsx|xls)$/i.test(name) && !name.startsWith('~$'))) {
      const file = path.join(watchDir, name);
      const stat = fs.statSync(file);
      const fingerprint = `${stat.size}:${stat.mtimeMs}`;
      if (skipExisting && _monitorSeen.get(file) === fingerprint) { _pipelineState.skipped++; continue; }
      _pipelineState.current_file = name;
      try {
        await registry.invoke('lexiang.scene_classify', { file_path: file, output_dir: RESULT_DIR }, { permissions: ['*'] });
        _monitorSeen.set(file, fingerprint);
        _pipelineState.processed++;
        _monitorLog(`完成：${name}`);
      } catch (error) { _pipelineState.failed++; _monitorLog(`失败：${name}，${error.message}`); }
    }
    const result = { processed: _pipelineState.processed, failed: _pipelineState.failed, skipped: _pipelineState.skipped };
    _pipelineState.running = false;
    _pipelineState.mode = 'idle';
    _pipelineState.processed = result.processed || 0;
    _pipelineState.failed = result.failed || 0;
    _pipelineState.log.push(`批量处理完成: ${result.processed || 0} 处理, ${result.failed || 0} 失败`);
    res.json(result);
  } catch (e) {
    _pipelineState.running = false;
    _pipelineState.mode = 'idle';
    _pipelineState.log.push('批量处理失败: ' + e.message);
    res.status(500).json({ error: e.message });
  }
});

router.post('/pipeline/start', async (req, res) => {
  res.status(400).json({ error: '请使用“批量处理”标注现有文件，或使用“启动监控”处理新增文件' });
});

// Legacy endpoints (kept for backward compatibility)
router.get('/status', (req, res) => {
  res.json(_pipelineState);
});

router.post('/start', async (req, res) => {
  const { watch_dir, scan_existing = true } = req.body;

  try {
    const result = await registry.invoke('lexiang.pipeline', {
      mode: scan_existing ? 'scan' : 'once',
      watch_dir: watch_dir || undefined,
    }, { permissions: ['*'] });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
