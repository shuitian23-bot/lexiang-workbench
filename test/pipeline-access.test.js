const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-access-'));
process.env.LEAI_DB_PATH = path.join(root, 'users.db');
process.env.LEAI_PIPELINE_DATA_DIR = path.join(root, 'pipeline');
process.env.LEAI_PIPELINE_JOBS_FILE = path.join(root, 'job-runs.json');
process.env.ADMIN_PASSWORD = 'poc-test-password';
fs.mkdirSync(process.env.LEAI_PIPELINE_DATA_DIR, { recursive: true });
const resultFile = path.join(root, 'result.csv');
fs.writeFileSync(resultFile, 'scene,scene2,scene3\nBuy,导购,笔记本\n');
fs.writeFileSync(path.join(process.env.LEAI_PIPELINE_DATA_DIR, 'tasks.json'), JSON.stringify([
  { task_id: 'task-one', owner_id: 101, user_id: 'u1', filename: 'one.csv', status: 'done', progress: '完成', created_at: '2026-11-25T09:00:00.000Z', result: { total: 1, output: resultFile } },
  { task_id: 'task-two', owner_id: 102, user_id: 'u2', filename: 'two.csv', status: 'cancelled', progress: '用户取消', created_at: '2026-11-25T09:01:00.000Z' },
]));

const express = require('express');
const db = require('../db/schema');
const router = require('../routes/pipeline');
db.prepare('INSERT INTO admin_users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(101, 'u1', 'unused', 'uploader');
db.prepare('INSERT INTO admin_users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(102, 'u2', 'unused', 'uploader');
db.prepare('INSERT INTO admin_users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(103, 'manager', 'unused', 'admin');

const app = express();
app.use((req, _res, next) => {
  const id = Number(req.get('x-test-user'));
  if (id) req.session = { admin: { id, username: db.prepare('SELECT username FROM admin_users WHERE id = ?').get(id)?.username } };
  next();
});
app.use('/api/pipeline', router);

test('upload history is isolated and audited, while scheduled jobs show connection state', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.close(); db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}/api/pipeline`;
  const request = (url, user, options = {}) => fetch(base + url, { ...options, headers: { ...(user ? { 'x-test-user': String(user) } : {}), ...options.headers } });

  assert.equal((await request('/classify/tasks')).status, 401);
  const mine = await (await request('/classify/tasks?user_id=u2', 101)).json();
  assert.deepEqual(mine.tasks.map(item => item.task_id), ['task-one']);
  assert.equal((await request('/classify/tasks?scope=all', 101)).status, 403);
  assert.equal((await request('/classify/task-two', 101)).status, 404);
  assert.equal((await request('/classify/task-one/download', 102)).status, 404);
  assert.equal((await request('/classify/task-two/cancel', 101, { method: 'POST' })).status, 404);
  assert.equal((await request('/classify/task-two/restart', 101, { method: 'POST' })).status, 404);
  const all = await (await request('/classify/tasks?scope=all', 103)).json();
  assert.equal(all.count, 2);

  assert.equal((await request('/audit', 101)).status, 403);
  const audit = await (await request('/audit', 103)).json();
  assert.ok(audit.events.some(event => event.action === 'access_denied' && event.target_id === 'task-two'));
  const disconnected = await (await request('/jobs', 101)).json();
  assert.equal(disconnected.connected, false);
  fs.writeFileSync(process.env.LEAI_PIPELINE_JOBS_FILE, JSON.stringify({ runs: [{ job: 'scene_classify', run_id: 'run-1', status: 'success', coverage_date: '2026-11-24' }] }));
  const connected = await (await request('/jobs', 101)).json();
  assert.equal(connected.connected, true);
  assert.equal(connected.runs[0].run_id, 'run-1');
});
