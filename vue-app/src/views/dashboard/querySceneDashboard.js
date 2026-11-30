export const SCENE_ORDER = [
  'Buy 产品购买与采购',
  'Support 售后服务与支持',
  'Member 客户权益与体验',
  'Solution 方案咨询与交付',
  'Explore 信息获取与品牌'
]

const OVERALL_FIELDS = new Set([
  'scene_dist_all', 'scene_dist_active', 'scene_dist_semantic', 'scene3_dist_semantic'
])

export function hasSceneMetric(record, key) {
  return record?.scene_stats_status === 'ready'
    || (record?.scene_stats_status === 'rules_only' && OVERALL_FIELDS.has(key))
    || (record?.scene_stats_status === 'overall_ready' && OVERALL_FIELDS.has(key))
}

export function clearEmptyDashboardView(doc, charts) {
  const hotBody = doc.getElementById('hot-table-body')
  if (hotBody) hotBody.innerHTML = ''
  Object.values(charts).forEach(chart => chart.clear())
}

export function activityTrendReadiness(records) {
  if (!records.length) return '所选日期没有统计数据'
  if (records.some(record => record.scene_stats_status !== 'ready' || !record.daily_active_scene_no_activity)) {
    return '去活动 Query 统计未就绪，需完整活动配置覆盖后重算'
  }
  if (!records.some(record => Object.keys(record.daily_active_scene_no_activity).length)) {
    return '当前日期没有去活动 Query 数据'
  }
  return ''
}

export function mergeSceneDistribution(records, key) {
  const distribution = {}
  let readyRecords = 0
  let missingRecords = 0
  for (const record of records) {
    const source = record?.[key]
    if (!hasSceneMetric(record, key) || !source || typeof source !== 'object') {
      missingRecords += 1
      continue
    }
    readyRecords += 1
    for (const [scene, value] of Object.entries(source)) {
      const count = Number(value)
      if (!Number.isFinite(count) || count < 0) continue
      distribution[scene.trim()] = (distribution[scene.trim()] || 0) + count
    }
  }
  return { distribution, readyRecords, missingRecords }
}
