// Five-scene classification through the hosted API-key-backed file job.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const SCRIPT = path.join(__dirname, '..', 'scripts', 'scene-upload-job.py');

module.exports = {
  name: 'lexiang.scene_classify',
  description: '在线五场景分类，输出 scene、scene2、scene3。',
  parameters: { type: 'object', properties: { file_path: { type: 'string' }, output_dir: { type: 'string' } }, required: ['file_path'] },
  execute: ({ file_path, output_dir }, { signal } = {}) => new Promise((resolve, reject) => {
    if (!file_path || !fs.existsSync(file_path)) return reject(new Error('输入文件不存在'));
    const outdir = output_dir || path.join(__dirname, '..', 'data', 'pipeline', 'results');
    fs.mkdirSync(outdir, { recursive: true });
    execFile(PYTHON_BIN, [SCRIPT, file_path, outdir], {
      timeout: 3 * 60 * 60 * 1000,
      maxBuffer: 1024 * 1024,
      signal,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error((stderr || error.message).trim().slice(-2000)));
      try {
        const result = JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
        if (!result.output || !fs.existsSync(result.output)) throw new Error('分类结果文件不存在');
        resolve(result);
      } catch (parseError) { reject(new Error(`五场景分类结果无效：${parseError.message}`)); }
    });
  }),
};
