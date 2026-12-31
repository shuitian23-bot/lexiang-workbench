'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const makeRouter = require('../core/usage-query-export');
const { once } = require('node:events');
let Database;
try { Database = require('better-sqlite3'); }
catch { Database = require('node:sqlite').DatabaseSync; }
const range = '/export?startDate=2026-11-27&endDate=2026-12-03';

async function fixture(t) {
  const db = new Database(':memory:');
  db.exec([
    'CREATE TABLE admin_users(id INTEGER PRIMARY KEY, username TEXT, role TEXT);',
    "INSERT INTO admin_users VALUES (1,'admin','admin'),(2,'creator','user'),(3,'other','admin');",
    'CREATE TABLE conversations(id TEXT PRIMARY KEY,session_id TEXT,title TEXT);',
    "INSERT INTO conversations VALUES ('a','admin:2','AI工作台对话'),('b','customer','AI工作台对话'),",
    "('c','admin:1','客户咨询'),('d','admin:1xxx','AI工作台对话');",
    'CREATE TABLE messages(id INTEGER PRIMARY KEY,conv_id TEXT,role TEXT,content TEXT,created_at DATETIME);'
  ].join('\n'));
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers.actor) req.session = { admin: { id: req.headers.actor, username: 'admin', role: 'admin', permissions: ['*'] } };
    next();
  });
  app.use(makeRouter(db));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); db.close(); });
  const insert = db.prepare('INSERT INTO messages(conv_id, role, content, created_at) VALUES (?,?,?,?)');
  return {
    db,
    add: (body, date = '2026-12-02 18:00:00', conv = 'a', role = 'user') => insert.run(conv, role, body, date),
    get: (url = range, actor = '1') => fetch('http://127.0.0.1:' + server.address().port + url, { headers: actor ? { actor } : {} })
  };
}

test('anonymous, ordinary, wildcard, another admin name, missing and revoked identities cannot export', async t => {
  const { db, get, add } = await fixture(t);
  add('private');
  for (const url of ['/access', range]) {
    for (const id of ['', '2', '3', '999']) {
      const res = await get(url, id);
      assert.equal(res.status, id ? 403 : 401);
      assert.match(res.headers.get('cache-control'), /no-store/);
      assert.doesNotMatch(await res.text(), /private/);
    }
  }
  assert.deepEqual(await (await get('/access')).json(), { canExport: true });
  db.exec("UPDATE admin_users SET role='user' WHERE id=1");
  assert.equal((await get()).status, 403);
  assert.equal((await get(range + '&role=admin', '2')).status, 403);
});

test('single valid range required; empty range returns no file', async t => {
  const { get } = await fixture(t);
  for (const query of ['/export',range + '&startDate=2026-12-01',range + '&actor=1',
    range.replace('11-27','11-31'),range.replace('11-27','12-04'),range.replace('11-27','9-01'),
    range.replace('2026-11','2024-11')]) assert.equal((await get(query)).status, 400);
  const res = await get();
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('content-disposition'), null);
});

test('Beijing inclusive dates, one row per query, only staff workbench users', async t => {
  const { get, add } = await fixture(t);
  add('exclude', '2026-11-26 15:59:59');
  add('last', '2026-12-03 15:59:59');
  add('first', '2026-11-26 16:00:00');
  add('exclude', '2026-12-03 16:00:00');
  for (const c of ['b', 'c', 'd']) add('exclude', undefined, c);
  for (const role of ['assistant', 'tool', 'system']) add('exclude', undefined, 'a', role);
  const res = await get();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /attachment.*2026-11-27_2026-12-03\.csv/);
  assert.match(res.headers.get('content-type'), /^text\/csv/);
  assert.equal(res.headers.get('x-query-count'), '2');
  const body = Buffer.from(await res.arrayBuffer()).toString('utf8');
  assert.ok(body.startsWith('\ufeff提问时间'));
  assert.match(body, /"2026-11-27 00:00:00","3","first".*\r\n"2026-12-03 23:59:59","2","last"/);
  assert.doesNotMatch(body, /exclude|admin:|creator/);
  assert.equal((await get(range.replace('11-27','12-03'))).headers.get('x-query-count'), '1');
});

test('context, page data, skill prompts and ambiguous attachments never become exported questions; CSV escaped', async t => {
  const { get, add } = await fixture(t);
  const head = '【当前工作台上下文】\n- 页面 ID：home\n- 回答要求：secret\n\n';
  add(head + '\n\n帮我查"昨天",谢谢');
  add(head + '【当前页面可见数据】\n- secret\n\n看趋势');
  add(head + '\n\nsecret file\n\n看附件');
  add(head + '\n\n附件：secret');
  add(head.replace('home','agent.skillCreate') + '\n\nsecret');
  add('[工作台指令] secret');
  add('你是乐享门户工作台的 Skill 创建助手，secret');
  add('【用户问题】看看本周\n【回答要求】secret');
  add('=HYPERLINK("xxx")');
  add('@test');
  const res = await get();
  const csv = await res.text();
  assert.equal(res.headers.get('x-query-count'), '7');
  assert.doesNotMatch(csv, /secret|当前页面|当前工作台/);
  for (const key of ['帮我查""昨天"",谢谢', '看趋势','已隐藏正文','看看本周',"'=HYPERLINK","'@test"]) assert.ok(csv.includes(key));
});

test('no partial file on excessive volume or database error', async t => {
  const { db, get } = await fixture(t);
  db.exec("WITH RECURSIVE nums(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM nums WHERE x<10001) INSERT INTO messages SELECT x,'a','user','hi','2026-11-28 09:30:00' FROM nums");
  assert.equal((await get()).status, 413);
  db.exec('DROP TABLE messages');
  assert.equal((await get()).status, 503);
  db.exec('DROP TABLE admin_users');
  assert.equal((await get('/access')).status, 503);
});
