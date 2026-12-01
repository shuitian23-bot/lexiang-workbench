// Read-only task evidence for AI assistant; mutation stays with the authenticated task API.
const fs = require('node:fs');
const path = require('node:path');

function readTasks(input = {}, context = {}, dataDir = process.env.LEAI_PIPELINE_DATA_DIR || path.join(__dirname, '..', 'data', 'pipeline')) {
  const actor = context.admin;
  if (!actor?.id) throw new Error('请先登录工作台');
  const action = input.action || 'list';
  if (action === 'jobs') {
    const file = process.env.LEAI_PIPELINE_JOBS_FILE || path.join(dataDir, 'job-runs.json');
    try {
      const source = JSON.parse(fs.readFileSync(file, 'utf8'));
      const runs = (source.runs || []).slice(-100).reverse().map(run => ({
        job: run.job, run_id: run.run_id, status: run.status, coverage_date: run.coverage_date,
        started_at: run.started_at, finished_at: run.finished_at, processed: run.processed,
        failed: run.failed, skipped: run.skipped, error: run.error,
      }));
      return { status: 'ready', connected: true, updated_at: source.updated_at || null, runs };
    } catch { return { status: 'unavailable', connected: false, reason: '定时任务运行记录尚未接入', runs: [] }; }
  }
  if (!['list', 'get', 'download'].includes(action)) throw new Error('不支持的任务查询动作');
  let tasks;
  try { tasks = JSON.parse(fs.readFileSync(path.join(dataDir, 'tasks.json'), 'utf8')); }
  catch { tasks = []; }
  if (!Array.isArray(tasks)) return { status: 'unavailable', reason: '任务记录格式无效' };
  const mine = tasks.filter(task => Number(task.owner_id) === Number(actor.id)
    || (!task.owner_id && task.user_id === actor.username));
  const publicTask = task => ({
    task_id: task.task_id, filename: task.filename, status: task.status, progress: task.progress,
    created_at: task.created_at, finished_at: task.finished_at,
    total: task.result?.total ?? null, taxonomy: task.result?.taxonomy || null,
    download_available: Boolean(task.result?.output && fs.existsSync(task.result.output)),
  });
  if (action === 'list') return { status: 'ready', count: mine.length,
    tasks: mine.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 50).map(publicTask) };
  const task = mine.find(item => item.task_id === input.task_id);
  if (!task) return { status: 'not_found', reason: '任务不存在或无权查看' };
  if (action === 'get') return { status: 'ready', task: publicTask(task) };
  if (!task.result?.output || !fs.existsSync(task.result.output)) return { status: 'unavailable', reason: '标注结果文件不存在，请重新上传' };
  return { status: 'ready', task: publicTask(task), files: [{ name: `${task.filename || task.task_id} · 五场景结果`,
    url: `/api/pipeline/classify/${encodeURIComponent(task.task_id)}/download` }] };
}

module.exports = {
  name: 'pipeline_task_read',
  description: '只读查询当前登录用户的上传标注任务、进度、下载链接或研发定时任务运行记录。下载结果须传 task_id；不接受服务器文件路径，也不执行取消或重跑。',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['list', 'get', 'download', 'jobs'] },
    task_id: { type: 'string', description: '标注任务 ID，get/download 时必填' },
  }, required: ['action'] },
  execute: async (input, context) => readTasks(input, context),
  readTasks,
};
