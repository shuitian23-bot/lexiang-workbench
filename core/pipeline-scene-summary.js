const SCENE_DISTRIBUTIONS = [
  'scene_dist_all',
  'scene_dist_active',
  'scene_dist_semantic',
  'scene_dist_active_no_activity',
  'scene2_dist_active_no_activity',
  'scene3_dist_active_no_activity',
  'scene3_dist_semantic',
];
const OVERALL_FIELDS = new Set([
  'scene_dist_all', 'scene_dist_active', 'scene_dist_semantic', 'scene3_dist_semantic'
]);

function summarizeSceneRecords(records) {
  const summary = Object.fromEntries(SCENE_DISTRIBUTIONS.map(key => [key, {}]));
  summary.activity_query_summary = {
    input: 0, passive: 0, excluded_resource: 0,
    excluded_static_rule: 0, missing_precise_time: 0,
    config_versions: [], rule_versions: [],
  };
  const configVersions = new Set();
  const ruleVersions = new Set();
  let readyDays = 0;
  let activityReadyDays = 0;
  for (const record of records) {
    if (!['ready', 'overall_ready'].includes(record.scene_stats_status)) continue;
    readyDays += 1;
    if (record.scene_stats_status === 'ready') activityReadyDays += 1;
    for (const key of SCENE_DISTRIBUTIONS) {
      if (record.scene_stats_status !== 'ready' && !OVERALL_FIELDS.has(key)) continue;
      for (const [name, value] of Object.entries(record[key] || {})) {
        const count = Number(value);
        if (Number.isFinite(count) && count >= 0) {
          summary[key][name] = (summary[key][name] || 0) + count;
        }
      }
    }
    if (record.scene_stats_status !== 'ready') continue;
    const activity = record.activity_query_summary || {};
    for (const key of ['input', 'passive', 'excluded_resource', 'excluded_static_rule', 'missing_precise_time']) {
      summary.activity_query_summary[key] += Number(activity[key]) || 0;
    }
    if (activity.config_version) configVersions.add(activity.config_version);
    if (activity.rule_version) ruleVersions.add(activity.rule_version);
  }
  summary.activity_query_summary.config_versions = [...configVersions].sort();
  summary.activity_query_summary.rule_versions = [...ruleVersions].sort();
  summary.ready_days = readyDays;
  summary.activity_ready_days = activityReadyDays;
  summary.missing_days = records.length - readyDays;
  summary.status = readyDays === 0 ? 'unavailable'
    : activityReadyDays === records.length ? 'ready'
      : activityReadyDays === 0 && summary.missing_days === 0 ? 'overall_ready' : 'partial';
  return summary;
}

module.exports = { summarizeSceneRecords };
