const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const Database = require('better-sqlite3');
const express = require('express');
const { createWorkbenchResultContacts } = require('../core/workbench-result-contacts');

async function fixture(t, { legacySchema = false } = {}) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE admin_users (id INTEGER PRIMARY KEY, username TEXT, role TEXT);
    CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE admin_user_roles (admin_user_id INTEGER, role_id INTEGER);
    CREATE TABLE conversations (id TEXT PRIMARY KEY, session_id TEXT);
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY, conv_id TEXT, role TEXT, content TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE skills_config (name TEXT PRIMARY KEY, config TEXT);
    INSERT INTO admin_users VALUES (1, 'admin', 'admin'), (2, 'sender', 'uploader'),
      (3, 'creator01', 'uploader'), (4, 'other', 'uploader'), (5, 'newcreator', 'uploader'),
      (6, 'platform', 'uploader'), (7, 'assigned-narrow', 'admin');
    INSERT INTO roles VALUES (1, 'platform_admin'), (2, 'limited');
    INSERT INTO admin_user_roles VALUES (6, 1), (7, 2);
    INSERT INTO conversations VALUES ('sender-conv', 'admin:2'), ('other-conv', 'admin:4');
    INSERT INTO skills_config VALUES
      ('example_tool', '{"creatorItcode":"CREATOR01","creatorAccountId":3}'),
      ('another_tool', '{"creatorItcode":"creator01","creatorAccountId":3}'),
      ('unmatched_tool', '{"creatorItcode":"unregistered","creatorAccountId":123}'),
      ('mismatched_tool', '{"creatorItcode":"other","creatorAccountId":8}'),
      ('itcode_only_tool', '{"creatorItcode":"other"}'),
      ('broken_tool', 'bad-json');
    INSERT INTO messages (id, conv_id, role, content) VALUES (50, 'sender-conv', 'assistant', 'legacy result');
  `);

  if (legacySchema) {
    db.exec(`
      CREATE TABLE workbench_assistant_results (
        message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
        sender_id INTEGER NOT NULL,
        tool_names TEXT NOT NULL
      );
      CREATE TABLE workbench_result_contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER NOT NULL,
        sender_name TEXT NOT NULL,
        result_key TEXT NOT NULL,
        message_id INTEGER REFERENCES workbench_assistant_results(message_id) ON DELETE SET NULL,
        source_label TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        UNIQUE (sender_id, result_key)
      );
      INSERT INTO workbench_result_contacts (sender_id, sender_name, result_key, source_label, message)
      VALUES (2, 'sender', 'local:legacy', '旧报告', '升级前提交的联系记录');
    `);
  }

  const contacts = createWorkbenchResultContacts(db);
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const user = req.get('test-session');
    if (user) req.session = { admin: { id: Number(user), username: 'spoofed-user' } };
    next();
  });
  app.use('/api/harness/result-contacts', contacts.router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); db.close(); });
  const url = `http://127.0.0.1:${server.address().port}/api/harness/result-contacts`;

  async function request(user, query = '', body, method = 'POST') {
    const headers = user ? { 'test-session': String(user) } : {};
    const requestOptions = body ? { method, body: JSON.stringify(body), headers: { ...headers, 'content-type': 'application/json' } } : { headers };
    const response = await fetch(url + query, requestOptions);
    return { status: response.status, data: await response.json() };
  }
  return { contacts, request, db };
}

function form(overrides = {}) {
  return { resultKey: 'assistant_123', sourceLabel: '运营报告', message: '请核对本期口径。', expectedCreatorNames: [], ...overrides };
}

function forViewer(record, canManage) {
  return { ...record, canManage };
}

test('records structured feedback for the sender, verified creators and the protected administrator', async t => {
  const { contacts, request, db } = await fixture(t);
  const executedTools = ['example_tool', 'another_tool', 'unmatched_tool', 'mismatched_tool', 'itcode_only_tool', 'broken_tool'];
  const messageId = contacts.saveAssistantResult('sender-conv', 2, '运营结果', [
    ...executedTools, 'example_tool'
  ]);
  db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run('2026-12-01 06:21:08', messageId);
  const query = `/recipient?resultKey=assistant_123&messageId=${messageId}&reporterItCode=other&skillNames=pretend`;
  const context = {
    skillNames: executedTools, calledAt: '2026-12-01T06:21:08.000Z', reporterItCode: 'sender'
  };
  assert.deepEqual(await request(2, query), {
    status: 200, data: { creatorNames: ['creator01'], adminNames: ['admin'], record: null, context }
  });

  const saved = await request(2, '', form({
    messageId, category: 'incorrect', expectedOutcome: '  以当月口径重新汇总。  ',
    expectedCreatorNames: ['creator01'], creatorNames: ['other'], senderName: 'other'
  }));
  assert.equal(saved.status, 201);
  const record = saved.data.record;
  assert.match(record.id, /^[1-9][0-9]*$/);
  assert.match(record.createdAt, /Z$/);
  assert.deepEqual({ ...record, id: '', createdAt: '' }, {
    id: '', createdAt: '', creatorNames: ['creator01'], senderName: 'sender', sourceLabel: '运营报告',
    message: '请核对本期口径。', category: 'incorrect', expectedOutcome: '以当月口径重新汇总。',
    status: 'pending', rootCause: '', priority: '', resolution: '', updatedAt: null, canManage: false,
    skillNames: executedTools, calledAt: '2026-12-01T06:21:08.000Z', callTimeSource: 'result', adminNames: ['admin']
  });
  for (const visible of [1, 2, 3]) assert.deepEqual((await request(visible)).data.records, [forViewer(record, visible !== 2)]);
  for (const hidden of [4, 5, 6, 7]) assert.deepEqual((await request(hidden)).data.records, []);
  assert.deepEqual((await request(2, query)).data, { creatorNames: ['creator01'], adminNames: ['admin'], record, context });
});

test('requires a real session, rejects foreign and non-workbench reply IDs, and keeps legacy local feedback private', async t => {
  const { contacts, request } = await fixture(t);
  const messageId = contacts.saveAssistantResult('other-conv', 4, '其它会话结果', ['example_tool']);
  assert.equal((await request(null)).status, 401);
  assert.equal((await request(999)).status, 401);
  const foreign = await request(2, `/recipient?resultKey=local&messageId=${messageId}`);
  assert.equal(foreign.status, 404);
  assert.equal(foreign.data.context, undefined);
  assert.equal((await request(2, '', form({ messageId }))).status, 404);
  assert.equal((await request(2, '', form({ messageId: 50 }))).status, 404);

  const result = await request(2, '', form());
  assert.equal(result.status, 201);
  assert.deepEqual(result.data.record.creatorNames, []);
  assert.equal(result.data.record.category, null);
  assert.equal(result.data.record.expectedOutcome, null);
  assert.deepEqual((await request(3)).data.records, []);
  assert.deepEqual((await request(1)).data.records, [forViewer(result.data.record, true)]);
  assert.deepEqual((await request(2)).data.records, [result.data.record]);
});

test('reports verified identity without inventing a Skill or call time for local results', async t => {
  const { contacts, request, db } = await fixture(t);
  const localContext = { skillNames: [], calledAt: null, reporterItCode: 'sender' };
  assert.deepEqual((await request(2, '/recipient?resultKey=report-card')).data, {
    creatorNames: [], adminNames: ['admin'], record: null, context: localContext
  });

  const messageId = contacts.saveAssistantResult('sender-conv', 2, '此回复未调用工具');
  db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run('2026-12-01 14:36:19+08:00', messageId);
  const query = `/recipient?resultKey=report-card&messageId=${messageId}`;
  assert.deepEqual((await request(2, query)).data.context, {
    ...localContext, calledAt: '2026-12-01T06:36:19.000Z'
  });

  const saved = (await request(2, '', form({ resultKey: 'report-card', messageId }))).data.record;
  db.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
  assert.deepEqual((await request(2, query)).data, { creatorNames: [], adminNames: ['admin'], record: saved, context: localContext });
});

test('checks recipient changes before saving, keeps each server result idempotent, and validates inputs', async t => {
  const { contacts, request, db } = await fixture(t);
  const messageId = contacts.saveAssistantResult('sender-conv', 2, '运营结果', ['example_tool']);
  assert.equal((await request(2, '/recipient')).status, 400);
  assert.equal((await request(2, '', form({ message: ' '.repeat(10) }))).status, 400);
  assert.equal((await request(2, '', form({ message: '文'.repeat(2001) }))).status, 400);
  assert.equal((await request(2, '', form({ messageId, expectedCreatorNames: undefined }))).status, 400);
  assert.equal((await request(2, '', form({ messageId }))).status, 409);

  db.prepare('UPDATE skills_config SET config = ? WHERE name = ?').run('{"creatorItcode":"newcreator","creatorAccountId":5}', 'example_tool');
  assert.equal((await request(2, '', form({ messageId, expectedCreatorNames: ['creator01'] }))).status, 409);
  assert.deepEqual((await request(1)).data.records, []);
  const first = await request(2, '', form({ messageId, expectedCreatorNames: ['newcreator'] }));
  assert.equal(first.status, 201);
  const retry = await request(2, '', form({ messageId, resultKey: 'different-client-id' }));
  assert.deepEqual(retry, { status: 200, data: first.data });
  assert.deepEqual((await request(5)).data.records, [forViewer(first.data.record, true)]);
  assert.deepEqual((await request(3)).data.records, []);
});

test('validates structured category and expected outcome independently of message', async t => {
  const { request } = await fixture(t);
  assert.equal((await request(2, '', form({ category: 'unexpected' }))).status, 400);
  assert.equal((await request(2, '', form({ category: '' }))).status, 400);
  assert.equal((await request(2, '', form({ category: 5 }))).status, 400);
  assert.equal((await request(2, '', form({ expectedOutcome: 5 }))).status, 400);
  assert.equal((await request(2, '', form({ expectedOutcome: '文'.repeat(1001) }))).status, 400);
  assert.equal((await request(2, '', form({ message: '', category: 'suggestion', expectedOutcome: '另补一列' }))).status, 400);

  for (const category of ['incorrect', 'incomplete', 'usage', 'suggestion', 'other']) {
    const result = await request(2, '', form({ resultKey: category, category, expectedOutcome: '  ' }));
    assert.equal(result.status, 201);
    assert.equal(result.data.record.category, category);
    assert.equal(result.data.record.expectedOutcome, null);
  }
  const atLimit = await request(2, '', form({
    resultKey: 'with-outcome', category: 'other', expectedOutcome: ' ' + '文'.repeat(1000) + ' '
  }));
  assert.equal(atLimit.status, 201);
  assert.equal(atLimit.data.record.expectedOutcome, '文'.repeat(1000));
});

test('migrates legacy rows and allows repeated initialization and legacy writes', async t => {
  const { request, db } = await fixture(t, { legacySchema: true });
  createWorkbenchResultContacts(db);
  const original = (await request(2, '/recipient?resultKey=legacy')).data.record;
  assert.equal(original.message, '升级前提交的联系记录');
  assert.equal(original.category, null);
  assert.equal(original.expectedOutcome, null);
  assert.deepEqual((await request(2)).data.records, [original]);
  assert.deepEqual((await request(4)).data.records, []);

  db.prepare(`
    INSERT INTO workbench_result_contacts (sender_id, sender_name, result_key, source_label, message)
    VALUES (?, ?, ?, ?, ?)
  `).run(2, 'sender', 'local:legacy-rollback-write', '旧版报告', '回滚期间提交的留言');
  createWorkbenchResultContacts(db);
  const legacyWrite = (await request(2, '/recipient?resultKey=legacy-rollback-write')).data.record;
  assert.equal(legacyWrite.message, '回滚期间提交的留言');
  assert.equal(legacyWrite.category, null);
  assert.equal(legacyWrite.expectedOutcome, null);
  assert.equal(legacyWrite.status, 'pending');
  assert.equal(legacyWrite.updatedAt, null);
});

test('stores only explicitly shared snapshots and never includes them in the record list', async t => {
  const { contacts, request, db } = await fixture(t);
  const callStart = '2026-12-02T03:10:01.125Z';
  const messageId = contacts.saveAssistantResult('sender-conv', 2, '后台原文，仅作为结果引用', ['example_tool']);
  db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run('2026-12-02 03:10:09', messageId);
  const submitted = await request(2, '', form({
    messageId, expectedCreatorNames: ['creator01'], query: '  原始用户问题  ', response: '  用户选择分享的输出  ',
    skillNames: ['spoofed_tool'], calledAt: callStart, status: 'resolved', canManage: true, adminNames: ['other']
  }));
  assert.equal(submitted.status, 201);
  const record = submitted.data.record;
  assert.equal(record.status, 'pending');
  assert.equal(record.canManage, false);
  assert.equal(record.calledAt, callStart);
  assert.equal(record.callTimeSource, 'client');
  assert.deepEqual(record.skillNames, ['example_tool']);
  assert.deepEqual(record.adminNames, ['admin']);
  assert.equal('query' in record, false);
  assert.equal('response' in record, false);
  const path = '/' + record.id;
  for (const user of [1, 2, 3]) {
    const list = await request(user);
    assert.equal('query' in list.data.records[0], false);
    assert.equal('response' in list.data.records[0], false);
    const detail = await request(user, path);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.data.record, {
      ...forViewer(record, user !== 2), query: '原始用户问题', response: '用户选择分享的输出'
    });
  }
  assert.equal((await request(4, path)).status, 404);

  const submittedLocal = await request(2, '', form({
    resultKey: 'local-card', calledAt: callStart, skillNames: ['spoofed_tool']
  }));
  const localDetail = (await request(2, '/' + submittedLocal.data.record.id)).data.record;
  assert.equal(localDetail.calledAt, null);
  assert.equal(localDetail.callTimeSource, null);
  assert.deepEqual(localDetail.skillNames, []);
  assert.equal(localDetail.response, '');
  assert.equal(localDetail.query, '');
  assert.equal((await request(2, '', form({ resultKey: 'too-long-q', query: '字'.repeat(4001) }))).status, 400);
  assert.equal((await request(2, '', form({ resultKey: 'too-long-r', response: '字'.repeat(10001) }))).status, 400);
});

test('only recorded creator and protected administrator can triage and stale writes lose', async t => {
  const { contacts, request } = await fixture(t);
  const messageId = contacts.saveAssistantResult('sender-conv', 2, '回复', ['example_tool']);
  const created = (await request(2, '', form({ messageId, expectedCreatorNames: ['creator01'] }))).data.record;
  const path = '/' + created.id;
  const change = { expectedUpdatedAt: null, status: 'processing', rootCause: '  口径缺失 ', priority: 'p1', resolution: '' };
  assert.equal((await request(2, path, change, 'PATCH')).status, 403);
  assert.equal((await request(4, path, change, 'PATCH')).status, 404);
  assert.equal((await request(6, path, change, 'PATCH')).status, 404);
  assert.equal((await request(7, path, change, 'PATCH')).status, 404);
  assert.equal((await request(3, path, { ...change, status: 'unknown' }, 'PATCH')).status, 400);
  assert.equal((await request(3, path, { ...change, priority: 'urgent' }, 'PATCH')).status, 400);
  assert.equal((await request(3, path, { ...change, rootCause: '字'.repeat(301) }, 'PATCH')).status, 400);
  assert.equal((await request(3, path, { ...change, resolution: '字'.repeat(2001) }, 'PATCH')).status, 400);
  assert.equal((await request(3, path, { ...change, expectedUpdatedAt: undefined }, 'PATCH')).status, 400);

  const assigned = await request(3, path, change, 'PATCH');
  assert.equal(assigned.status, 200);
  assert.equal(assigned.data.record.status, 'processing');
  assert.equal(assigned.data.record.rootCause, '口径缺失');
  assert.equal(assigned.data.record.priority, 'p1');
  assert.equal('query' in assigned.data.record, false);
  assert.equal('response' in assigned.data.record, false);
  assert.match(assigned.data.record.updatedAt, /Z$/);
  assert.equal((await request(1, path, change, 'PATCH')).status, 409);

  const resolved = await request(1, path, {
    ...change, expectedUpdatedAt: assigned.data.record.updatedAt, status: 'resolved', priority: 'p00', resolution: '  已补全口径。  '
  }, 'PATCH');
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.record.status, 'resolved');
  assert.equal(resolved.data.record.priority, 'p00');
  assert.equal(resolved.data.record.resolution, '已补全口径。');
  assert.ok(Date.parse(resolved.data.record.updatedAt) > Date.parse(assigned.data.record.updatedAt));
  assert.equal((await request(2, path)).data.record.status, 'resolved');
});
