const UNSAFE_PATH_TOOLS = new Set([
  'lexiang.classify', 'lexiang.scene_classify', 'lexiang.filter', 'lexiang.intent',
  'lexiang.pipeline', 'pipeline.update_rules',
]);

function filterChatSkills(skills, currentPage) {
  return skills.filter(skill => !UNSAFE_PATH_TOOLS.has(skill.name)
    && (!(currentPage === 'pipeline.annotate' || currentPage === 'pipeline.quality') || skill.name !== 'data_export')
    && (currentPage !== 'pipeline.quality' || skill.name !== 'query_dashboard_export'));
}

function statsToolForPage(page) {
  if (page === 'pipeline.annotate') return 'query_analysis';
  if (page === 'pipeline.quality') return 'quality_analysis';
  return 'query_stats';
}

function exportToolForPage(page) {
  if (page === 'pipeline.annotate') return 'query_dashboard_export';
  if (page === 'pipeline.quality') return null;
  return 'data_export';
}

function isAllowedChatTool(name, skills, page) {
  return name === 'query_stats' ? statsToolForPage(page) === 'query_stats'
    : skills.some(skill => skill.name === name);
}

module.exports = { filterChatSkills, statsToolForPage, exportToolForPage, isAllowedChatTool };
