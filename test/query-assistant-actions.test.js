const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const taskSkill = require('../skills/pipeline_task_read');
const exportSkill = require('../skills/query_dashboard_export');

test('task skill shows only the signed-in users tasks and never exposes server paths', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-task-read-'));
  try {
    fs.writeFileSync(path.join(root, 'tasks.json'), JSON.stringify([
      { task_id: 'mine', owner_id: 1, filename: 'mine.csv', status: 'done', created_at: '2026-11-13T00:00:00Z', result: { output: 'C:/private/result.csv', total: 3 } },
      { task_id: 'other', owner_id: 2, filename: 'other.csv', status: 'done', created_at: '2026-11-14T00:00:00Z', result: { output: 'C:/private/other.csv', total: 4 } },
    ]));
    const result = taskSkill.readTasks({ action: 'list' }, { admin: { id: 1, username: 'u1' } }, root);
    assert.deepEqual(result.tasks.map(task => task.task_id), ['mine']);
    assert.doesNotMatch(JSON.stringify(result), /C:\/private/);
    assert.equal(taskSkill.readTasks({ action: 'get', task_id: 'other' }, { admin: { id: 1, username: 'u1' } }, root).status, 'not_found');
    assert.equal(taskSkill.readTasks({ action: 'download', task_id: 'mine' }, { admin: { id: 1, username: 'u1' } }, root).status, 'unavailable');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('query export skill links to the filtered dashboard workbook and rejects empty dates', () => {
  const data = { records: [{ date: '2026-11-13', total: 1 }, { date: '2026-11-14', total: 2 }] };
  const result = exportSkill.createExport({ from: '2026-11-14', to: '2026-11-14' }, data, { admin: { id: 1 } });
  assert.equal(result.status, 'ready');
  assert.match(result.files[0].url, /type=dashboard&from=2026-11-14&to=2026-11-14/);
  assert.equal(exportSkill.createExport({ from: '2026-11-15', to: '2026-11-15' }, data, { admin: { id: 1 } }).status, 'no_data');
  assert.throws(() => exportSkill.createExport({}, data, {}), /登录/);
});
