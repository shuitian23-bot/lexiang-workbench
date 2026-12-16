const test = require('node:test');
const assert = require('node:assert/strict');
const { filterChatSkills, statsToolForPage, exportToolForPage, isAllowedChatTool } = require('../core/dashboard-chat-policy');

test('dashboard chat exposes data skills but not server-path batch tools or wrong exports', () => {
  const tools = ['query_analysis', 'quality_analysis', 'query_dashboard_export', 'pipeline_task_read', 'data_export',
    'lexiang.scene_classify', 'lexiang.filter', 'lexiang.pipeline', 'pipeline.update_rules'].map(name => ({ name }));
  assert.deepEqual(filterChatSkills(tools, 'pipeline.annotate').map(tool => tool.name),
    ['query_analysis', 'quality_analysis', 'query_dashboard_export', 'pipeline_task_read']);
  assert.equal(filterChatSkills(tools, 'pipeline.quality').some(tool => tool.name === 'data_export'), false);
  assert.equal(statsToolForPage('pipeline.annotate'), 'query_analysis');
  assert.equal(statsToolForPage('pipeline.quality'), 'quality_analysis');
  assert.equal(exportToolForPage('pipeline.annotate'), 'query_dashboard_export');
  assert.equal(exportToolForPage('pipeline.quality'), null);
});

test('chat executes only tools offered for the current page', () => {
  const skills = filterChatSkills([{ name: 'query_analysis' }, { name: 'lexiang.scene_classify' }], 'pipeline.annotate');
  assert.equal(isAllowedChatTool('query_analysis', skills, 'pipeline.annotate'), true);
  assert.equal(isAllowedChatTool('lexiang.scene_classify', skills, 'pipeline.annotate'), false);
  assert.equal(isAllowedChatTool('query_stats', skills, 'pipeline.annotate'), false);
  assert.equal(isAllowedChatTool('query_stats', skills, 'dashboard.overview'), true);
});
