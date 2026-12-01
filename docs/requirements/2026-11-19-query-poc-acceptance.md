# Query 分析 POC 验收记录

日期：2026-11-19。依据：[Query 分析看板与 Skill PRD](2026-11-19-query-dashboard-and-skills-prd.md)。范围为本地 POC、在线分类服务的**合成样例**及 dev 服务器只读核验；未改动服务器数据。

## 结论

**首次验收未通过；本轮已修复可在本地解决的页面与口径问题。** 五场景分类、活动排除规则、BU、统计和两期分析的单元逻辑已有可运行 POC；页面能展示历史数据。正式数据接入、活动配置覆盖、在线服务审计字段、Query 真明细和 dev 定时运行仍待接口与环境联调。

## 本轮修复与复验

复验日期：2026-11-20。以下为该首次验收后的代码修复，覆盖下文列出的本地 P0 页面问题；首次验收记录保留作对照。

| 项目 | 修复与复验结果 |
|---|---|
| 去活动正式口径 | 页面及 AI 同源统计只接受 `scene_stats_status=ready`；含未覆盖日期时显示未就绪或部分覆盖。静态规则 `rules_only` 不再绘制正式去活动场景图和趋势。浏览器以本地 2026-10-18 历史记录验证未就绪空态。 |
| 趋势范围 | 去活动场景趋势按其自身日期范围检查完整覆盖，防止主筛选日期已就绪、趋势区间却混入静态试算。无去活动数据时显示空态。 |
| 空日期残留 | 统一清除所有图表及热门 Query，重置 KPI、BU、来源／终端及覆盖提示。浏览器筛选 2026-11-13～15，Query 总数为 0、热门表为空、BU 数为 0。 |
| 明细版本 | SQLite 索引保存分类版本、规则版本、活动配置版本、活动配置完整性和命中依据；缺版本或去活动配置完整性时返回 `partial`，不宣称 `ready`。在线服务自身仍需由研发补齐这些字段。 |
| 上传标注本地路径 | 上传脚本优先使用 `PYTHON_PIPELINE_DIR`，本地工作区自动找到相邻五场景在线客户端；服务器继续保留原路径兜底。测试覆盖路径解析与输出三级场景校验。 |
| 上传、监控 HTTP 链路 | 本地后端补齐 `ws` 依赖后可启动。隔离临时数据库、统计目录和模拟的有 API Key 分类服务，实测 CSV 上传→在线任务协议→三级场景文件→任务完成，并实测监控启停、任务列表和统计历史接口。JSONL 统一拒绝，因当前标注脚本只支持 CSV/Excel。Windows 子进程固定 UTF-8，避免中文结果路径乱码。 |
| BU Wiki dev 调度 | 2026-11-20 备份原 crontab 与映射，修正每日 03:00 命令中的未转义 `%`，改为固定日志路径，并复查安装结果。手动运行超过 240 秒验证上限，未见完整成功；映射哈希与备份一致。当前仅能确认调度命令已修，不能确认爬虫日更。 |
| 设计门禁 | Windows 下复制 0914 Skill 临时目录改为逐文件复制；Query 页面 60 条间距、字号、圆角、颜色违规改用设计值与现有语义 token，`pnpm guard:design-skill --changed-file src/views/dashboard/PipelineAnnotateView.vue` 报 0 条违规。标准构建、lint、typecheck 通过。 |

**仍待接口／部署联调：** 数据库增量、快捷入口历史配置 API、在线分类服务审计字段、正式 Query 明细、dev 定时任务与真实日期回算。上传／监控已在本地完成 HTTP 链路测试，dev 实例仍需联调。现有本地历史和合成样例不能替代真实业务数据验收。

本机 `npm ci` 会在 `hnswlib-node` 原生模块编译阶段缺少 Visual Studio C++ 构建工具；用 `npm ci --ignore-scripts` 并单独重建 `better-sqlite3` 后，后端可启动，向量搜索降级为 FTS，不影响本次 Query 接口测试。`test/pipeline-http-smoke.test.js` 在临时目录中运行且通过，未改动 dev 数据。

本轮最终回归：工作台 Node 逻辑测试 4 项、Python 索引与上传测试 5 项、Vue 看板和设计扩展测试 16 项通过（另 1 项 Windows 符号链接权限限制跳过）；本地 HTTP 链路测试 1 项通过。项目设计门禁含 Query 文件增量检查、`pnpm lint`、`pnpm typecheck`、`pnpm build` 和 `pnpm smoke:shell` 均通过。首次验收的逐项表格是修复前快照，最新状态以上方复验结果为准。

## 测试结果

| 范围 | 实际执行 | 结果 |
|---|---|---|
| 五场景 Skill | `python -m pytest -q tests` | 340 个测试及 185 个 subtest 通过。`unittest discover` 因根目录与 `tests/` 同名模块冲突无法运行，应以 pytest 为准。 |
| 去活动、BU、两期分析、流水线 | 四组 `python -m unittest discover -s tests -q` | 分别 12、4、3、26 个测试通过。活动 POC 的 6 条样例得到被动 1、资源位排除 1、静态规则排除 1；运行脚本需设置过滤 Skill 的 `PYTHONPATH`。 |
| 工作台后端、上传／索引 | `node --test` 三组 Query 接口测试；`python -m unittest discover -s test -q` | 8 个 Node 测试、3 个 Python 测试通过。 |
| Query 页面逻辑 | `node --test` 六组看板测试 | 15 个测试通过；以下实际浏览器问题未被这些测试捕获。 |
| 工程门禁 | `pnpm lint`、`pnpm typecheck`、`pnpm smoke:shell`、隔离目录 `vite build` | 均通过；隔离构建完成 936 个模块。`pnpm guard:design-skill` 未通过；直接运行一致性检查报告 11 项页面登记错误，涉及活动积分、评价、场景包等页面。正式 `pnpm build` 仍受该门禁阻断。 |
| 在线分类服务 | `/health`、两批合成 CSV 文件任务、POC Python 客户端上传／轮询／下载 | 健康接口返回 `vision_configured=true`；6 条与 3 条任务均完成。3 条结果 ID 保序、三层场景非空；Python 客户端与直接上传结果一致。 |

## 逐项验收

| PRD 能力 | 状态 | 证据与缺口 |
|---|---|---|
| 最终五场景与会员活动 | **POC 可用，正式口径未通过** | 合成样例“每日福利”归 `Member／会员运营／会员活动`；在线结果缺 `taxonomy_version`、`rule_version`、`activity_id`、`activity_config_version`、`decision_source`，无法核验在线规则与场景活动目录版本。 |
| 去活动 Query | **未通过** | 本地快捷入口快照 `complete=false`、`entries=[]`。历史 183 日中 7 日为 `rules_only`；页面仍能切换并画出“去活动 Query”柱图，与 PRD 的完整覆盖要求冲突。真实后台 API、历史配置及同步任务未接入。 |
| BU 分类与 Wiki 更新 | **部分通过** | BU 规则测试通过，页面显示各 BU 大类／产品线／代表 Query Top 6；本地仅 53/183 日有 BU 统计。dev crontab 有每日 03:00 爬虫记录，但映射最后修改于 2026-06-11，未见按日运行日志；需排查 cron 行中未转义的 `%` 并验证实际更新。 |
| 日期、KPI、来源／终端、人均交互 | **部分通过** | 跨日去重和日／周／月切换的测试通过；评价字段缺失显示 `—`，来源／终端示例数据有标记。页面选 2026-11-13～15 日时 Query 总数为 0、场景无数据，但“热门 Query”仍显示 2026-10-18 的旧列表。 |
| 场景与 BU 下钻 | **未通过真实数据验收** | 合成 3 条 Query 经在线分类、SQLite 明细索引和 `query_analysis` 返回真实原文及 ID；缺版本字段时却同时返回 `status=ready`、`version_status=unverified`。本地 2026-11-13～15 日没有任何历史统计或正式明细索引；无法回答 PRD 指定的“咨询场景上涨，具体是什么 Query”。 |
| 时间段异动 | **离线 POC 可用** | 2026-10-17 与 10-18 的 CLI 生成 JSON、Excel、报告，Query 量 614,473→591,575；结果标 `scene_status=unverified`、`activity_status=unavailable`。助手尚未接入生产对比和真实跨期 Query 证据。 |
| 上传、标注任务、监控 | **代码测试通过，页面联调未通过** | 上传／索引 Python 测试通过；本地预览的“标注任务”页面报 JSON 解析加载失败，“流水线监控”显示 API 离线／无法连接，故不能证明页面端到端可用。 |
| dev 部署与定时任务 | **未通过** | dev 服务器 `/opt/projects/lexiang/data/pipeline/stats_history.json` 仅 130 日、最新 2026-05-10；预期目录未见 `query_analysis.js`、明细索引和上传脚本，也未查到场景／活动的 timer。数据库增量导出、快捷入口同步、分类刷新均未运行。 |

## 需修复的页面问题

以下为首次验收发现的问题；本轮修复状态见上方“本轮修复与复验”。

1. **P0｜去活动试算冒充完整统计。** `querySceneDashboard.js` 允许 `rules_only` 的去活动分布进入图表；在配置 `complete=false` 时应显示“未就绪”，或明确隔离为“静态规则试算”，不能作为正式去活动结果。
2. **P0｜无数据日期残留旧 Query。** `PipelineAnnotateView.vue` 的 `applyDateFilter()` 在空结果时提前返回，只清图表，未清 `hot-table-body`；`refreshDashboard()` 的空结果分支也未重置全部卡片。切换到 2026-11-13～15 日后可复现旧热门 Query；从任务页返回时，日期仍为 11 月，BU 卡片曾显示跨历史日期的大数。需统一重置并添加浏览器回归用例。
3. **P0｜在线分类审计字段缺失。** 分类服务输出三级场景，但未输出 PRD 所需的规则／目录版本和活动命中依据；入库前应补齐并校验，跨期分析不得把 `version_status=unverified` 当成可比结果。
4. **P1｜设计门禁阻断正式构建。** 0914 一致性检查有 11 项页面登记错误；修复后重新执行项目标准 `pnpm build`。

## 再验收条件

1. dev 接通数据库增量、完整 Session、正式明细索引；目标 2026-11-13～15 日有可回查 ID，并与看板汇总对账。
2. 快捷入口 `type=Query` 接口提供历史配置、精确起止时间和完整覆盖证明；场景活动目录另有经业务确认的三层映射；两套快照均版本化，历史变更能回算。
3. 场景、去活动、BU、Wiki 更新任务在 dev 留下最近成功记录与失败告警；Wiki 映射确实更新，未发生空映射覆盖。
4. 修复上述页面问题，跑完单元、浏览器、lint、类型、设计门禁和标准构建；上传、监控及 AI 助手在有后端的 dev 实例完成实际操作验收。

合成链路产物保存在工作区 `audit-output/`，只用于测试，不作为业务数据。
