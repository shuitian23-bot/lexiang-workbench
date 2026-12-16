const express = require('express');

const MAX_RESULT_KEY = 200;
const MAX_SOURCE_LABEL = 160;
const MAX_CONTACT_MESSAGE = 2000;
const MAX_EXPECTED_OUTCOME = 1000;
const MAX_QUERY_LENGTH = 4000;
const MAX_RESPONSE_LENGTH = 10000;
const MAX_ROOT_CAUSE_LENGTH = 300;
const MAX_RESOLUTION_LENGTH = 2000;
const CONTACT_CATEGORIES = new Set(['incorrect', 'incomplete', 'usage', 'suggestion', 'other']);
const CONTACT_STATUSES = new Set(['pending', 'processing', 'resolved']);
const CONTACT_PRIORITIES = new Set(['', 'p00', 'p0', 'p1', 'p2', 'p3']);
const SUGGESTED_PRIORITIES = Object.freeze({ incorrect: 'p1', incomplete: 'p2', usage: 'p2', suggestion: 'p3', other: 'p2' });
const ITCODE = /^[a-z0-9][a-z0-9._-]{0,127}$/i;
const SQLITE_UTC = '%Y-%m-%dT%H:%M:%fZ';
const MAX_CALL_WINDOW = 30 * 60_000;
const CLOCK_TOLERANCE = 5_000;

// A verified owner is configured in skills_config.config for the exact tool name:
// { "creatorItcode": "<verified login>", "creatorAccountId": <admin_users.id> }.
// A built-in tool such as query_stats can use its own skills_config row.
// Leave the binding absent until a Skill owner and a workbench login can be verified.

function trimText(value, maximum) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maximum ? trimmed : null;
}

function optionalText(value, maximum) {
  if (value == null) return '';
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length <= maximum ? text : null;
}

function isCanonicalIso(value) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function snapshotCallTime(clientTime, resultTime) {
  if (!resultTime) return { time: null, source: null };
  if (isCanonicalIso(clientTime)) {
    const elapsed = Date.parse(resultTime) - Date.parse(clientTime);
    if (elapsed >= -CLOCK_TOLERANCE && elapsed <= MAX_CALL_WINDOW) return { time: clientTime, source: 'client' };
  }
  return { time: resultTime, source: 'result' };
}

function resultReference(resultKeyValue, messageIdValue) {
  const resultKey = trimText(resultKeyValue, MAX_RESULT_KEY);
  if (!resultKey || /[\x00-\x1f\x7f]/.test(resultKey)) return null;
  if (messageIdValue == null) return { key: `local:${resultKey}`, messageId: null };
  if (typeof messageIdValue === 'string' && !/^[1-9]\d*$/.test(messageIdValue)) return null;
  if (typeof messageIdValue !== 'number' && typeof messageIdValue !== 'string') return null;
  const messageId = Number(messageIdValue);
  if (!Number.isSafeInteger(messageId) || messageId <= 0) return null;
  return { key: `reply:${messageId}`, messageId };
}

function readCreatorBinding(config) {
  try {
    const { creatorItcode, creatorAccountId } = JSON.parse(config) || {};
    const itcode = typeof creatorItcode === 'string' ? creatorItcode.trim() : '';
    return ITCODE.test(itcode) && Number.isSafeInteger(creatorAccountId) && creatorAccountId > 0
      ? { itcode: itcode.toLowerCase(), accountId: creatorAccountId }
      : null;
  } catch {
    return null;
  }
}

function suggestPriority(category) {
  return Object.hasOwn(SUGGESTED_PRIORITIES, category) ? SUGGESTED_PRIORITIES[category] : '';
}

function priorityState(record) {
  const suggestedPriority = record.suggestedPriority ?? suggestPriority(record.category);
  const priority = record.priority || suggestedPriority;
  // Legacy grades have no source. A grade differing from the system suggestion
  // also stays manual if an older server binary saved it during a rollback.
  const isManual = record.priority && (record.prioritySource !== 'system' || priority !== suggestedPriority);
  return { priority, suggestedPriority, prioritySource: priority ? (isManual ? 'manual' : 'system') : null };
}

function contactRecord({ creatorNamesJson, adminNamesJson, skillNamesJson, id, canManage, canEditPriority, ...fields }) {
  return {
    id: String(id), ...fields, ...priorityState(fields),
    canManage: Boolean(canManage), canEditPriority: Boolean(canEditPriority), creatorNames: JSON.parse(creatorNamesJson),
    adminNames: JSON.parse(adminNamesJson), skillNames: JSON.parse(skillNamesJson)
  };
}

function actorScope(actor) {
  // Legacy role-management routes cannot grant access to these records.
  const platformAdmin = actor.username === 'admin' && actor.role === 'admin';
  return { platformAdmin: Number(platformAdmin), actorId: actor.id };
}

function createWorkbenchResultContacts(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workbench_assistant_results (
      message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL,
      tool_names TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workbench_result_contacts (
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
    CREATE TABLE IF NOT EXISTS workbench_result_contact_recipients (
      contact_id INTEGER NOT NULL REFERENCES workbench_result_contacts(id) ON DELETE CASCADE,
      creator_id INTEGER NOT NULL,
      creator_name TEXT NOT NULL,
      PRIMARY KEY (contact_id, creator_id)
    );
    CREATE INDEX IF NOT EXISTS idx_workbench_result_contact_creator
      ON workbench_result_contact_recipients (creator_id, contact_id);
  `);
  db.transaction(() => {
    const definitions = {
      category: 'TEXT',
      expected_outcome: 'TEXT',
      status: "TEXT NOT NULL DEFAULT 'pending'",
      root_cause: 'TEXT',
      priority: 'TEXT',
      suggested_priority: 'TEXT',
      priority_source: 'TEXT',
      resolution: 'TEXT',
      updated_at: 'TEXT',
      skill_names: 'TEXT',
      called_at: 'TEXT',
      call_time_source: 'TEXT',
      query_snapshot: 'TEXT',
      response_snapshot: 'TEXT'
    };
    const columns = new Set(db.pragma('table_info(workbench_result_contacts)').map(column => column.name));
    for (const [name, definition] of Object.entries(definitions)) {
      if (!columns.has(name)) db.exec(`ALTER TABLE workbench_result_contacts ADD COLUMN ${name} ${definition}`);
    }
  }).immediate();

  const insertAssistant = db.prepare("INSERT INTO messages (conv_id, role, content) VALUES (?, 'assistant', ?)");
  const insertAssistantResult = db.prepare('INSERT INTO workbench_assistant_results (message_id, sender_id, tool_names) VALUES (?, ?, ?)');
  const saveAssistantResult = db.transaction((convId, senderId, reply, toolNames = []) => {
    const { lastInsertRowid } = insertAssistant.run(convId, reply);
    const messageId = Number(lastInsertRowid);
    insertAssistantResult.run(messageId, senderId, JSON.stringify([...new Set(toolNames)]));
    return messageId;
  });

  const findAccount = db.prepare('SELECT id, username, role FROM admin_users WHERE id = ?');
  const administratorNames = "SELECT json_group_array(username) FROM admin_users WHERE username = 'admin' AND role = 'admin'";
  const findAdminNames = db.prepare(administratorNames).pluck();
  const findResult = db.prepare(`
    SELECT r.tool_names AS toolNames, strftime('${SQLITE_UTC}', m.created_at) AS calledAt
    FROM workbench_assistant_results r
    JOIN messages m ON m.id = r.message_id
    JOIN conversations c ON c.id = m.conv_id
    WHERE r.message_id = ? AND r.sender_id = ? AND c.session_id = ? AND m.role = 'assistant'
  `);
  const findConfig = db.prepare('SELECT config FROM skills_config WHERE name = ?');

  function lookupResult(reference, actor) {
    // Local reports and older UI rows may not yet have a persisted assistant message.
    if (reference.messageId === null) return { skillNames: [], calledAt: null };
    const result = findResult.get(reference.messageId, actor.id, `admin:${actor.id}`);
    return result ? { skillNames: JSON.parse(result.toolNames), calledAt: result.calledAt } : null;
  }

  function resolveCreators(skillNames) {
    const creators = new Map();
    for (const toolName of skillNames) {
      // Only backend-controlled Skill configuration can name a recipient. Binding both ID and
      // username keeps a recreated login account from inheriting the original creator's messages.
      const binding = readCreatorBinding(findConfig.get(toolName)?.config);
      if (!binding) continue;
      const creator = findAccount.get(binding.accountId);
      if (creator?.username.toLowerCase() === binding.itcode) creators.set(creator.id, creator.username);
    }
    return [...creators].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  const canManageRecord = `(@platformAdmin = 1 OR EXISTS (
    SELECT 1 FROM workbench_result_contact_recipients
    WHERE contact_id = c.id AND creator_id = @actorId
  ))`;
  const canReadRecord = `(c.sender_id = @actorId OR ${canManageRecord})`;
  const legacyResultTime = `strftime('${SQLITE_UTC}', original.created_at)`;
  const recordFields = `
    c.id, c.created_at AS createdAt, c.source_label AS sourceLabel, c.sender_name AS senderName, c.message,
    c.category, c.expected_outcome AS expectedOutcome,
    c.status, COALESCE(c.root_cause, '') AS rootCause, COALESCE(c.priority, '') AS priority,
    c.suggested_priority AS suggestedPriority, c.priority_source AS prioritySource, @platformAdmin AS canEditPriority,
    COALESCE(c.resolution, '') AS resolution, c.updated_at AS updatedAt,
    COALESCE(c.skill_names, source.tool_names, '[]') AS skillNamesJson,
    COALESCE(c.called_at, ${legacyResultTime}) AS calledAt,
    COALESCE(c.call_time_source, CASE WHEN ${legacyResultTime} IS NOT NULL THEN 'result' END) AS callTimeSource,
    (${administratorNames}) AS adminNamesJson, ${canManageRecord} AS canManage,
    (
      SELECT json_group_array(creator_name)
      FROM (
        SELECT creator_name FROM workbench_result_contact_recipients
        WHERE contact_id = c.id ORDER BY creator_name
      )
    ) AS creatorNamesJson
  `;
  const fromContacts = `
    FROM workbench_result_contacts c
    LEFT JOIN workbench_assistant_results source ON source.message_id = c.message_id AND source.sender_id = c.sender_id
    LEFT JOIN messages original ON original.id = source.message_id AND original.role = 'assistant'
  `;
  const findContact = db.prepare(`
    SELECT ${recordFields} ${fromContacts} WHERE c.sender_id = @actorId AND c.result_key = @resultKey
  `);
  const listContacts = db.prepare(`
    SELECT ${recordFields} ${fromContacts} WHERE ${canReadRecord} ORDER BY c.id DESC
  `);
  const scopedContact = `${fromContacts} WHERE c.id = @id AND ${canReadRecord}`;
  const findSummary = db.prepare(`SELECT ${recordFields} ${scopedContact}`);
  const findDetail = db.prepare(`
    SELECT ${recordFields}, COALESCE(c.query_snapshot, '') AS query, COALESCE(c.response_snapshot, '') AS response
    ${scopedContact}
  `);
  const insertContact = db.prepare(`
    INSERT INTO workbench_result_contacts (
      sender_id, sender_name, result_key, message_id, source_label, message, category, expected_outcome,
      skill_names, called_at, call_time_source, query_snapshot, response_snapshot,
      priority, suggested_priority, priority_source
    )
    VALUES (
      @senderId, @senderName, @resultKey, @messageId, @sourceLabel, @message, @category, @expectedOutcome,
      @skillNames, @calledAt, @callTimeSource, @query, @response,
      @priority, @priority, @prioritySource
    )
  `);
  const insertCreator = db.prepare(`
    INSERT INTO workbench_result_contact_recipients (contact_id, creator_id, creator_name) VALUES (?, ?, ?)
  `);

  const createContact = db.transaction((actor, reference, feedback) => {
    const { sourceLabel, message, category, expectedOutcome, expectedCreators, query, response, calledAt } = feedback;
    const readScope = { ...actorScope(actor), resultKey: reference.key };
    const existing = findContact.get(readScope);
    if (existing) return { status: 200, record: contactRecord(existing) };
    const result = lookupResult(reference, actor);
    if (!result) return { status: 404, error: '未找到可反馈的助手结果。' };
    const creators = resolveCreators(result.skillNames);
    const currentCreators = creators.map(creator => creator.name).sort();
    if (expectedCreators.length !== currentCreators.length
      || expectedCreators.some((name, index) => name !== currentCreators[index])) {
      return { status: 409, error: '接收人已更新，请重新确认后提交。' };
    }
    const clock = snapshotCallTime(calledAt, result.calledAt);
    const priority = suggestPriority(category);
    const { lastInsertRowid } = insertContact.run({
      senderId: actor.id, senderName: actor.username, resultKey: reference.key, messageId: reference.messageId,
      sourceLabel, message, category, expectedOutcome, skillNames: JSON.stringify(result.skillNames),
      calledAt: clock.time, callTimeSource: clock.source, query: query || null, response: response || null,
      priority: priority || null, prioritySource: priority ? 'system' : null
    });
    for (const creator of creators) insertCreator.run(lastInsertRowid, creator.id, creator.name);
    return { status: 201, record: contactRecord(findContact.get(readScope)) };
  });

  const writeTriage = db.prepare(`
    UPDATE workbench_result_contacts
    SET status = @status, root_cause = @rootCause, resolution = @resolution, updated_at = @updatedAt
    WHERE id = @id
  `);
  const writePriority = db.prepare(`
    UPDATE workbench_result_contacts SET priority = ?, priority_source = ? WHERE id = ?
  `);
  const triage = db.transaction((readScope, { priority, ...changes }, expectedUpdatedAt) => {
    const current = findSummary.get(readScope);
    if (!current) return { status: 404, error: '未找到 Badcase 记录。' };
    if (!current.canManage) return { status: 403, error: '此账号只能查看这条 Badcase 记录。' };
    const grading = priorityState(current);
    const legacyBlank = priority === '' && grading.prioritySource !== 'manual';
    if (!current.canEditPriority && priority !== undefined && priority !== grading.priority && !legacyBlank) {
      return { status: 403, error: '只有管理员可以调整处理优先级。' };
    }
    if (current.updatedAt !== expectedUpdatedAt) return { status: 409, error: '处理记录已更新，请刷新后重试。' };
    const previousTime = Date.parse(current.updatedAt) || 0;
    const updatedAt = new Date(Math.max(previousTime + 1, Date.now())).toISOString();
    writeTriage.run({ ...changes, id: readScope.id, updatedAt });
    if (current.canEditPriority && priority !== undefined) {
      if (priority === '') {
        const suggestion = grading.suggestedPriority;
        writePriority.run(suggestion || null, suggestion ? 'system' : null, readScope.id);
      } else if (priority !== grading.priority) {
        writePriority.run(priority, 'manual', readScope.id);
      }
    }
    return { status: 200, record: contactRecord(findSummary.get(readScope)) };
  });

  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const id = req.session?.admin?.id;
    const actor = Number.isSafeInteger(id) && findAccount.get(id);
    if (!actor) return res.status(401).json({ error: '请先登录工作台。' });
    res.locals.resultContactActor = actor;
    next();
  });

  router.get('/', (req, res) => {
    const actor = res.locals.resultContactActor;
    const records = listContacts.all(actorScope(actor)).map(contactRecord);
    res.json({ records });
  });

  router.get('/recipient', (req, res) => {
    const reference = resultReference(req.query.resultKey, req.query.messageId);
    if (!reference) return res.status(400).json({ error: '助手结果标识无效。' });
    const actor = res.locals.resultContactActor;
    const existing = findContact.get({ ...actorScope(actor), resultKey: reference.key });
    const result = lookupResult(reference, actor);
    if (!existing && !result) return res.status(404).json({ error: '未找到可反馈的助手结果。' });
    const context = {
      skillNames: result?.skillNames ?? [],
      calledAt: result?.calledAt ?? null,
      reporterItCode: actor.username
    };
    if (existing) {
      const record = contactRecord(existing);
      return res.json({ creatorNames: record.creatorNames, adminNames: record.adminNames, record, context });
    }
    const creatorNames = resolveCreators(context.skillNames).map(creator => creator.name);
    res.json({ creatorNames, adminNames: JSON.parse(findAdminNames.get()), record: null, context });
  });

  router.param('contactId', (req, res, next, value) => {
    const id = Number(value);
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(id)) return res.status(404).json({ error: '未找到 Badcase 记录。' });
    res.locals.contactReadScope = { ...actorScope(res.locals.resultContactActor), id };
    next();
  });

  router.get('/:contactId', (req, res) => {
    const row = findDetail.get(res.locals.contactReadScope);
    if (!row) return res.status(404).json({ error: '未找到 Badcase 记录。' });
    res.json({ record: contactRecord(row) });
  });

  router.patch('/:contactId', (req, res) => {
    const { status, priority, rootCause, resolution, expectedUpdatedAt } = req.body || {};
    const normalizedCause = optionalText(rootCause, MAX_ROOT_CAUSE_LENGTH);
    const normalizedResolution = optionalText(resolution, MAX_RESOLUTION_LENGTH);
    if (!CONTACT_STATUSES.has(status) || (priority !== undefined && !CONTACT_PRIORITIES.has(priority))
      || normalizedCause === null || normalizedResolution === null
      || (expectedUpdatedAt !== null && !isCanonicalIso(expectedUpdatedAt))) {
      return res.status(400).json({ error: '请检查状态、优先级、原因和处理结论。' });
    }
    const result = triage.immediate(res.locals.contactReadScope, {
      status, priority, rootCause: normalizedCause, resolution: normalizedResolution
    }, expectedUpdatedAt);
    const { record, error } = result;
    res.status(result.status).json(record ? { record } : { error });
  });

  router.post('/', (req, res) => {
    const input = req.body || {};
    const reference = resultReference(input.resultKey, input.messageId);
    const sourceLabel = trimText(input.sourceLabel, MAX_SOURCE_LABEL);
    const message = trimText(input.message, MAX_CONTACT_MESSAGE);
    const category = input.category ?? null;
    const outcome = typeof input.expectedOutcome === 'string' ? input.expectedOutcome.trim() : input.expectedOutcome;
    const query = optionalText(input.query, MAX_QUERY_LENGTH);
    const response = optionalText(input.response, MAX_RESPONSE_LENGTH);
    const expectedCreators = input.expectedCreatorNames;
    if (!reference || !sourceLabel || !message || !Array.isArray(expectedCreators)
      || !expectedCreators.every(name => typeof name === 'string' && ITCODE.test(name))) {
      return res.status(400).json({ error: '请检查结果、接收人和留言内容。' });
    }
    if (category !== null && !CONTACT_CATEGORIES.has(category)) {
      return res.status(400).json({ error: '请选择有效的反馈类型。' });
    }
    if (outcome != null && (typeof outcome !== 'string' || outcome.length > MAX_EXPECTED_OUTCOME)) {
      return res.status(400).json({ error: '期望结果最多填写 1000 个字符。' });
    }
    if (query === null || response === null) {
      return res.status(400).json({ error: 'Query 最多 4000 个字符，AI 输出最多 10000 个字符。' });
    }
    const actor = res.locals.resultContactActor;
    const { status, record, error } = createContact.immediate(actor, reference, {
      sourceLabel, message, category, expectedOutcome: outcome || null, expectedCreators: [...expectedCreators].sort(),
      query, response, calledAt: input.calledAt
    });
    res.status(status).json(record ? { record } : { error });
  });

  return { router, saveAssistantResult };
}

module.exports = { createWorkbenchResultContacts };
