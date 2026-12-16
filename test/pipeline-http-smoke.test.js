const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawnSync } = require('node:child_process');
const XLSX = require('xlsx');

function reservePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function awaitJson(url, timeoutMs = 45000, headers = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers });
      assert.equal(response.status, 200, `${url} returned ${response.status}`);
      return response.json();
    } catch (error) {
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  lastError.message += ` while requesting ${url}`;
  throw lastError;
}

test('local backend serves upload, monitor and statistics APIs', { timeout: 90000 }, async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'query-poc-http-'));
  const pipelineDir = path.join(tempDir, 'pipeline');
  const watchDir = path.join(tempDir, 'watch');
  fs.mkdirSync(pipelineDir);
  fs.mkdirSync(watchDir);
  fs.writeFileSync(path.join(pipelineDir, 'stats_history.json'), JSON.stringify({
    version: 2, records: [{ date: '2026-11-13', query_total: 1 }],
  }));
  const searchSource = path.join(tempDir, 'query-search.csv');
  const searchIndex = path.join(tempDir, 'query-search.sqlite');
  fs.writeFileSync(searchSource, 'id,dtd,user_question,scene\n1,2026-11-13,乐豆怎么用,Member\n2,2026-11-14,乐豆怎么用,Member\n3,2026-11-14,查乐豆,Support\n4,2026-11-14,电脑价格,Buy\n');
  const imported = spawnSync('python', [path.join(__dirname, '..', 'scripts', 'scene_query_index.py'), 'import', '--db', searchIndex, '--csv', searchSource], { encoding: 'utf8' });
  assert.equal(imported.status, 0, imported.stderr);
  let submitted = 0;
  const classifier = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/query-classifier/health') {
      res.end(JSON.stringify({ status: 'ok', vision_configured: true }));
    } else if (req.url === '/query-classifier/api/jobs' && req.method === 'POST') {
      submitted++;
      req.resume();
      req.on('end', () => res.end(JSON.stringify({ job_id: 'smoke-job' })));
    } else if (req.url === '/query-classifier/api/jobs/smoke-job') {
      res.end(JSON.stringify({ status: 'done' }));
    } else if (req.url === '/query-classifier/api/jobs/smoke-job/download') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.end('id,user_question,scene,scene2,scene3\nsmoke-1,想买电脑,Buy,产品导购,笔记本电脑\n');
    } else {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'not found' }));
    }
  });
  await new Promise(resolve => classifier.listen(0, '127.0.0.1', resolve));
  const port = await reservePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      LEAI_DB_PATH: path.join(tempDir, 'platform.db'),
      LEAI_SESSION_DB_PATH: path.join(tempDir, 'sessions.db'),
      LEAI_PIPELINE_DATA_DIR: pipelineDir,
      QUERY_ANALYSIS_DETAIL_DB: searchIndex,
      LEXIANG_SCENE_CLASSIFIER_URL: `http://127.0.0.1:${classifier.address().port}/query-classifier/`,
      PYTHON_BIN: 'python',
      PYTHON_PIPELINE_DIR: path.resolve(__dirname, '..', '..', 'lexiang-pipeline-dev'),
      NO_PROXY: '127.0.0.1,localhost',
      ADMIN_PASSWORD: 'local-smoke-only-password',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '';
  child.stdout.on('data', data => { output += data.toString(); });
  child.stderr.on('data', data => { output += data.toString(); });
  try {
    const base = `http://127.0.0.1:${port}`;
    const health = await awaitJson(`${base}/health`);
    assert.equal(health.status, 'ok');
    const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'local-smoke-only-password' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).find(value => value.startsWith('connect.sid='));
    assert.ok(cookie, 'admin session cookie was not issued');
    const auth = { Cookie: cookie };
    const tasks = await awaitJson(`${base}/api/pipeline/classify/tasks`, 45000, auth);
    assert.ok(Array.isArray(tasks.tasks));
    const monitor = await awaitJson(`${base}/api/pipeline/pipeline/status`);
    assert.equal(typeof monitor.running, 'boolean');
    const history = await awaitJson(`${base}/api/pipeline/stats/history`);
    assert.deepEqual(history.records.map(record => record.date), ['2026-11-13']);
    const exported = await fetch(`${base}/api/pipeline/download?type=dashboard&from=2026-11-13&to=2026-11-13`);
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get('content-type'), /spreadsheetml/);
    const workbook = XLSX.read(Buffer.from(await exported.arrayBuffer()), { type: 'buffer' });
    const exportedDays = XLSX.utils.sheet_to_json(workbook.Sheets['每日指标']);
    assert.equal(exportedDays.length, 1);
    assert.equal(exportedDays[0].日期, '2026-11-13');
    assert.equal(exportedDays[0]['Query 总数'], 1);
    const searched = await awaitJson(`${base}/api/pipeline/stats/query-search?keyword=${encodeURIComponent('乐豆')}`);
    assert.equal(searched.matched_count, 3);
    assert.deepEqual(searched.top_queries[0], { query: '乐豆怎么用', count: 2 });
    assert.equal(searched.indexed_from, '2026-11-13');

    const rejectedFile = new FormData();
    rejectedFile.append('file', new Blob(['{"user_question":"想买电脑"}\n']), 'smoke.jsonl');
    const rejected = await fetch(`${base}/api/pipeline/classify`, { method: 'POST', body: rejectedFile, headers: auth });
    assert.equal(rejected.status, 400);

    const upload = new FormData();
    upload.append('file', new Blob(['id,user_question\nsmoke-1,想买电脑\n']), 'smoke.csv');
    const submittedTask = await fetch(`${base}/api/pipeline/classify`, { method: 'POST', body: upload, headers: auth });
    assert.equal(submittedTask.status, 200);
    const { task_id: taskId } = await submittedTask.json();
    assert.ok(taskId);
    assert.equal(JSON.parse(fs.readFileSync(path.join(pipelineDir, 'tasks.json'), 'utf8'))[0].status, 'running');
    let task;
    const deadline = Date.now() + 20000;
    do {
      task = await awaitJson(`${base}/api/pipeline/classify/${taskId}`, 45000, auth);
      if (task.status === 'done' || task.status === 'error') break;
      await new Promise(resolve => setTimeout(resolve, 200));
    } while (Date.now() < deadline);
    assert.equal(task.status, 'done', `${task.progress}; submitted=${submitted}; resultFiles=${fs.readdirSync(path.join(pipelineDir, 'results')).join(',')}`);
    assert.equal(task.result.total, 1);
    assert.equal(task.result.taxonomy, 'scene/scene2/scene3');
    assert.equal(submitted, 1);
    const resultNames = fs.readdirSync(path.join(pipelineDir, 'results'));
    assert.equal(resultNames.length, 1);
    const resultPath = path.join(pipelineDir, 'results', resultNames[0]);
    assert.ok(fs.readFileSync(resultPath, 'utf8').includes('Buy,产品导购,笔记本电脑'));

    const start = await fetch(`${base}/api/pipeline/pipeline/monitor/start?watch_dir=${encodeURIComponent(watchDir)}`, { method: 'POST' });
    assert.equal(start.status, 200);
    assert.equal((await awaitJson(`${base}/api/pipeline/pipeline/status`)).running, true);
    const stop = await fetch(`${base}/api/pipeline/pipeline/monitor/stop`, { method: 'POST' });
    assert.equal(stop.status, 200);
    assert.equal((await awaitJson(`${base}/api/pipeline/pipeline/status`)).running, false);
  } catch (error) {
    error.message += `\nBackend output: ${output.slice(-4000)}`;
    throw error;
  } finally {
    child.kill();
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 1500)),
    ]);
    await new Promise(resolve => classifier.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
