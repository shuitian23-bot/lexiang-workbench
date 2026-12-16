import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, join, extname, basename } from 'node:path'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'

const historyFile = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../data/pipeline/stats_history.json')
const require = createRequire(import.meta.url)
const { searchKeywordQueries } = require('../../skills/query_analysis.js')
const { buildDashboardWorkbook } = require('../../core/pipeline-dashboard-export.js')
const { execute: classifyScenes } = require('../../skills/lexiang_scene_classify.js')
const multer = require('multer')

export function localQueryPreviewPlugin(options = {}) {
  const historyPath = options.historyFile || historyFile
  const dataDir = options.dataDir || resolve(fileURLToPath(new URL('.', import.meta.url)), '../../data/pipeline/local-preview')
  const uploadDir = join(dataDir, 'uploads')
  const resultDir = join(dataDir, 'results')
  const tasksFile = join(dataDir, 'tasks.json')
  mkdirSync(uploadDir, { recursive: true })
  mkdirSync(resultDir, { recursive: true })
  const tasks = new Map()
  try {
    for (const task of JSON.parse(readFileSync(tasksFile, 'utf8'))) {
      if (task.status === 'running') { task.status = 'error'; task.progress = '预览服务重启，请重新上传' }
      tasks.set(task.task_id, task)
    }
  } catch {}
  const saveTasks = () => writeFileSync(tasksFile, JSON.stringify([...tasks.values()], null, 2))
  const json = (response, status, data) => {
    response.statusCode = status
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('Cache-Control', 'no-store')
    response.end(JSON.stringify(data))
  }
  const upload = multer({
    storage: multer.diskStorage({ destination: uploadDir, filename: (_request, file, done) => done(null, randomUUID() + extname(file.originalname).toLowerCase()) }),
    limits: { fileSize: 200 * 1024 * 1024 },
  }).single('file')
  const classify = options.classify || ((input, outputDir, signal) => classifyScenes({ file_path: input, output_dir: outputDir }, { signal }))
  const controllers = new Map()
  const start = task => {
    const controller = new AbortController()
    controllers.set(task.task_id, controller)
    void Promise.resolve().then(() => classify(task.input, resultDir, controller.signal)).then(result => {
      if (task.status === 'cancelled') return
      task.status = 'done'
      task.progress = '完成'
      task.result = result
      try { unlinkSync(task.input) } catch {}
      task.input = null
    }).catch(error => {
      if (task.status === 'cancelled') return
      task.status = 'error'
      task.progress = error.message || String(error)
    }).finally(() => {
      task.finished_at = new Date().toISOString()
      controllers.delete(task.task_id)
      saveTasks()
    })
  }
  const publicTask = task => ({
    task_id: task.task_id, filename: task.filename, user_id: 'local-preview',
    status: task.status, progress: task.progress, created_at: task.created_at,
    finished_at: task.finished_at, total: task.result?.total,
    download_available: Boolean(task.result?.output && existsSync(task.result.output)),
    result: task.result ? { ...task.result, output: undefined } : null,
  })
  return {
    name: 'local-query-preview-history',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url || '/', 'http://localhost')
        const preview = url.searchParams.get('localQueryPreview') === '1' || (request.headers.referer || '').includes('localQueryPreview=1')
        if (!preview) return next()
        if (url.pathname === '/api/pipeline/classify' && request.method === 'POST') {
          upload(request, response, error => {
            if (error) return json(response, 400, { error: error.message })
            if (!request.file) return json(response, 400, { error: '未提供文件' })
            const suffix = extname(request.file.originalname).toLowerCase()
            if (!['.csv', '.xlsx', '.xls'].includes(suffix)) {
              unlinkSync(request.file.path)
              return json(response, 400, { error: '仅支持 CSV 或 Excel 文件' })
            }
            const task = { task_id: randomUUID(), filename: request.file.originalname, input: request.file.path,
              status: 'running', progress: '五场景标注中...', created_at: new Date().toISOString(), result: null }
            tasks.set(task.task_id, task)
            saveTasks()
            start(task)
            json(response, 200, { task_id: task.task_id, filename: task.filename, status: task.status })
          })
          return
        }
        if (request.method !== 'GET' && request.method !== 'POST') return next()
        if (url.pathname === '/api/pipeline/download' && request.method === 'GET' && url.searchParams.get('type') === 'dashboard') {
          try {
            const history = JSON.parse(readFileSync(historyPath, 'utf8'))
            const workbook = buildDashboardWorkbook(history.records, { from: url.searchParams.get('from') || '', to: url.searchParams.get('to') || '' })
            response.statusCode = 200
            response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
            response.setHeader('Content-Disposition', 'attachment; filename="query-dashboard.xlsx"')
            response.setHeader('Cache-Control', 'no-store')
            response.end(workbook)
          } catch (error) { json(response, /当前日期范围|开始日期/.test(error.message) ? 400 : 503, { error: error.message }) }
          return
        }
        if (url.pathname === '/api/pipeline/classify/tasks' && request.method === 'GET') {
          const list = [...tasks.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(publicTask)
          json(response, 200, { tasks: list, count: list.length, preview: true })
          return
        }
        const taskMatch = url.pathname.match(/^\/api\/pipeline\/classify\/([a-f0-9-]+)(?:\/(download|cancel))?$/)
        if (taskMatch) {
          const task = tasks.get(taskMatch[1])
          if (!task) { json(response, 404, { error: '任务不存在' }); return }
          if (taskMatch[2] === 'download' && request.method === 'GET') {
            if (!task.result?.output || !existsSync(task.result.output)) { json(response, 404, { error: '标注结果文件不存在' }); return }
            response.statusCode = 200
            response.setHeader('Content-Type', 'text/csv; charset=utf-8')
            response.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(basename(task.result.output))}"`)
            response.end(readFileSync(task.result.output))
          } else if (taskMatch[2] === 'cancel' && request.method === 'POST') {
            if (task.status !== 'running') { json(response, 400, { error: '任务不在运行中' }); return }
            task.status = 'cancelled'; task.progress = '用户取消'; controllers.get(task.task_id)?.abort(); saveTasks()
            json(response, 200, publicTask(task))
          } else if (!taskMatch[2] && request.method === 'GET') json(response, 200, publicTask(task))
          else next()
          return
        }
        if (request.method !== 'GET') return next()
        if (url.pathname === '/api/pipeline/jobs') {
          response.statusCode = 200
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(JSON.stringify({ connected: false, message: '本地预览未接入研发定时任务', runs: [] }))
          return
        }
        if (url.pathname === '/api/pipeline/audit') {
          response.statusCode = 200
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.end(JSON.stringify({ preview: true, events: [] }))
          return
        }
        if (url.pathname === '/api/pipeline/stats/query-search') {
          try {
            const data = await searchKeywordQueries(Object.fromEntries(url.searchParams))
            response.statusCode = 200
            response.setHeader('Content-Type', 'application/json; charset=utf-8')
            response.setHeader('Cache-Control', 'no-store')
            response.end(JSON.stringify(data))
          } catch (error) {
            response.statusCode = 400
            response.setHeader('Content-Type', 'application/json; charset=utf-8')
            response.end(JSON.stringify({ error: error.message }))
          }
          return
        }
        if (url.pathname !== '/api/pipeline/stats/history') return next()
        try {
          const data = readFileSync(historyPath)
          response.statusCode = 200
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(data)
        } catch (error) {
          response.statusCode = 503
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.end(JSON.stringify({ error: `本地历史统计不可用：${error.message}` }))
        }
      })
    }
  }
}
