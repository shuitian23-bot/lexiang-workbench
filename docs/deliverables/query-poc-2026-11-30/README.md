# 乐享 Query 分析 POC 代码交付（2026-11-30）

这是供研发合并的**源码包**，并非可直接覆盖服务器目录的部署包。`CODE_INDEX.md` 逐文件说明用途，`manifest.json` 记录每个文件的 SHA-256，`SHA256SUMS` 记录整个 ZIP 的 SHA-256。

`workbench/` 取自以服务器 `main` 提交 `38e2fb8020571b93f32e202c2cf76b36d8105c8a` 为基线整合的独立开发分支，保留了同期其他模块的路由和运行时修改。压缩包只列出本需求涉及的文件；完整应用仍需从仓库检出。

## 交付范围

| 目录 | 负责什么 | 运行时机 |
| --- | --- | --- |
| `workbench/` | Query 看板、上传与监控接口、AI 只读工具、导出和明细索引 | 页面访问、用户提问、上传任务；统计历史由后台供数 |
| `skills/lexiang-scene-classify/` | 五场景最终 `scene/scene2/scene3` 与会员活动特殊判定 | 新 Query 到达后批量分类 |
| `skills/lexiang-filter-kouling/` | 快捷入口活动配置快照、按发生时间去活动、补充规则 | 配置定时同步；分类后逐条判定 |
| `skills/lexiang-bu-scene-classify/`、`skills/bu-classify/` | BU 入选、大类、产品线和产品映射 | 场景分类完成后批量运行 |
| `pipeline/` | 有 API Key 的在线分类客户端、增量刷新、日汇总和 BU 汇总参考 | 研发调度器触发，不依赖用户打开页面 |
| `integrations/bu-wiki-update/` | Wiki 产品映射抓取、校验 | 产品映射定时更新，成功后再触发受影响日期回算 |
| `skills/lexiang-query-period-analysis/` | 两期数据异动离线对比 | 按需运行；助手接入仍待研发完成 |

## 接入顺序

1. 在**最新** `leaibot.cn` 仓库代码上逐文件合并 `workbench/`，不要覆盖 `public/admin-vue/` 整个目录。`vue-app/` 是前端源码，`public/admin-vue/` 是构建产物；本包只带需要维护的运行时脚本，不带历史打包碎片。安装根目录与 `vue-app/` 的锁文件依赖，并执行项目的设计门禁、lint、typecheck、build、smoke。
2. 配置数据库增量导出、完整 Session 和稳定 Query ID；`workbench/scripts/scene_remote_client.py` 已随上传任务代码交付，`pipeline/scene_remote_client.py` 供定时流水线使用，均连接已配置 API Key 的分类服务。服务端 Key 不写入源码或日志。核对线上 `taxonomy_version/rule_version` 与本包场景规则一致。现有本地历史文件不能替代正式数据库。
3. 分别维护**场景活动目录**和**快捷入口 Query 配置**。前者需要业务确认的三级场景映射，决定归类；后者需要 `type=Query`、启停、原文、开始和结束时间，决定去活动。快捷入口历史配置接口尚待研发对接。配置缺历史覆盖时不发布正式去活动指标。
4. 场景、去活动、BU 与 Wiki 映射均版本化；批次成功后发布统计和明细索引。助手仅通过 `query_analysis` 等只读工具查询已发布结果，不在提问时重跑分类。完整 Query 明细、关键词 Top 10、跨期原文比较和质量 case 仍需正式数据接口。
5. 上传标注只生成本人任务和下载结果，不自动写入看板历史。监控页需接正式调度器运行记录，管理员操作日志需持久化。上线前补通用下载接口鉴权。

## 代码发布与验证

这份压缩包是研发审阅用快照。Git 分支和远端提交以交付报告为准；服务器生产目录不得用本包直接复制覆盖。先在个人开发分支合并并验证，再由研发按项目发布流程构建、部署和记录发布人、版本及时间。

本机验证：五场景 340 个测试及 185 个 subtest、BU 4 个、去活动 12 个通过；前端 Query 预览相关 22 个测试通过。后端 HTTP 用例需可用的本机环回网络；其他 Node 逻辑用例通过。具体运行命令见 `CODE_INDEX.md` 末尾。

## 未包含的内容

不含 `.env`、API Key、数据库、真实 Query 明细、上传文件、日志、`node_modules`、Python 缓存、旧版打包资产或本地预览统计历史。`skills/bu-classify/wiki_product_map.json` 是基础产品映射快照，正式使用前须由 Wiki 更新任务校验并发布最新版。
