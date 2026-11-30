# 逐文件代码说明

路径按 ZIP 内目录展示。测试文件仅用于验证，不作为定时任务运行。

| 文件 | 作用 |
| --- | --- |
| `integrations/bu-wiki-update/test_update_wiki_products.py` | 回归测试：update wiki products 的输入、输出和边界条件。 |
| `integrations/bu-wiki-update/update_wiki_products.py` | 抓取 Wiki 新产品并增量更新 BU 产品映射。 |
| `integrations/bu-wiki-update/validate_wiki_map.py` | 校验 Wiki 映射的结构、数量和分类合法性。 |
| `pipeline/activity_rules_backfill.py` | 用新规则回刷历史活动排除标记。 |
| `pipeline/bu_history.py` | 生成 BU 各层级和代表 Query 的历史汇总。 |
| `pipeline/classified_history.py` | 将分类文件按日期汇总成看板历史。 |
| `pipeline/interaction_distribution.py` | 计算来源、终端及人均交互分布。 |
| `pipeline/product_dict.json` | 商品识别字典，供统计与 BU 归类参考。 |
| `pipeline/quick_stats.py` | 快速核对分类结果的数量和分布。 |
| `pipeline/regenerate_stats.py` | 从已分类文件重新生成统计结果。 |
| `pipeline/rolling_identity_counts.py` | 按日期段滚动去重 UID 和对话 ID。 |
| `pipeline/scene_annotation.py` | 把场景分类结果合并回原始 Query 记录。 |
| `pipeline/scene_refresh_job.py` | 对数据库导出的新 CSV 幂等分类并刷新场景、BU 历史。 |
| `pipeline/scene_remote_client.py` | 对接已配置 API Key 的在线分类服务，提交、轮询并下载结果。 |
| `pipeline/scene_stats.py` | 统计最终五场景分布和主动／被动口径。 |
| `pipeline/stats_engine.py` | 生成上传文件的基础统计和维度分布。 |
| `pipeline/sync_scene_summary.py` | 同步最终场景汇总到看板历史。 |
| `pipeline/tests/test_bu_history.py` | 回归测试：bu history 的输入、输出和边界条件。 |
| `pipeline/tests/test_classified_history.py` | 回归测试：classified history 的输入、输出和边界条件。 |
| `pipeline/tests/test_interaction_distribution.py` | 回归测试：interaction distribution 的输入、输出和边界条件。 |
| `pipeline/tests/test_rolling_identity_counts.py` | 回归测试：rolling identity counts 的输入、输出和边界条件。 |
| `pipeline/tests/test_scene_annotation.py` | 回归测试：scene annotation 的输入、输出和边界条件。 |
| `pipeline/tests/test_scene_refresh_job.py` | 回归测试：scene refresh job 的输入、输出和边界条件。 |
| `pipeline/tests/test_scene_remote_client.py` | 回归测试：scene remote client 的输入、输出和边界条件。 |
| `pipeline/tests/test_scene_stats.py` | 回归测试：scene stats 的输入、输出和边界条件。 |
| `skills/bu-classify/bu_product_lines.json` | 基础 BU 产品线规则配置。 |
| `skills/bu-classify/classify.py` | 基础 BU／产品线规则引擎，供五场景 BU Skill 调用。 |
| `skills/bu-classify/skill.md` | Skill 使用范围、输入输出和运行说明。 |
| `skills/bu-classify/wiki_product_map.json` | Wiki 产品映射快照，定时更新后需校验发布。 |
| `skills/lexiang-bu-scene-classify/SKILL.md` | Skill 使用范围、输入输出和运行说明。 |
| `skills/lexiang-bu-scene-classify/scripts/classify_bu.py` | 对最终五场景明细判定 BU 入选、层级和审计字段。 |
| `skills/lexiang-bu-scene-classify/tests/test_bu_scene.py` | 回归测试：bu scene 的输入、输出和边界条件。 |
| `skills/lexiang-filter-kouling/SKILL.md` | Skill 使用范围、输入输出和运行说明。 |
| `skills/lexiang-filter-kouling/activity_query.py` | 按快捷入口配置、时间窗和补充规则判定去活动。 |
| `skills/lexiang-filter-kouling/config/activity_queries.json` | 快捷入口 Query 配置快照样例；正式数据由后台同步。 |
| `skills/lexiang-filter-kouling/config/backend_field_mapping.example.json` | 后台快捷入口 API 字段映射示例。 |
| `skills/lexiang-filter-kouling/filter_kouling.py` | 保留旧静态口令清洗命令，不能替代正式去活动统计。 |
| `skills/lexiang-filter-kouling/sync_activity_config.py` | 从后台只读 API 分页同步并原子发布活动配置快照。 |
| `skills/lexiang-filter-kouling/tests/test_activity_query.py` | 回归测试：activity query 的输入、输出和边界条件。 |
| `skills/lexiang-filter-kouling/tests/test_sync_activity_config.py` | 回归测试：sync activity config 的输入、输出和边界条件。 |
| `skills/lexiang-query-period-analysis/SKILL.md` | Skill 使用范围、输入输出和运行说明。 |
| `skills/lexiang-query-period-analysis/compare.py` | 比较两期已发布统计的量、占比、结构效应和候选 Query。 |
| `skills/lexiang-query-period-analysis/tests/test_compare.py` | 回归测试：compare 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/SKILL.md` | Skill 使用范围、输入输出和运行说明。 |
| `skills/lexiang-scene-classify/activity_config.py` | 读取有场景归属的活动目录并按事件时间匹配。 |
| `skills/lexiang-scene-classify/annotate.py` | 五场景批量标注命令入口。 |
| `skills/lexiang-scene-classify/classify.py` | 五场景单条分类命令入口。 |
| `skills/lexiang-scene-classify/config/activities.json` | 经业务确认的场景活动目录及三级归属。 |
| `skills/lexiang-scene-classify/drift_analysis.py` | 计算两个时期的场景变化与解释证据。 |
| `skills/lexiang-scene-classify/engine.py` | 执行五场景规则和分类判定。 |
| `skills/lexiang-scene-classify/evaluate_text_fallback.py` | 评估规则兜底在样本上的效果。 |
| `skills/lexiang-scene-classify/io_utils.py` | 读取、写出并校验 CSV／Excel 分类文件。 |
| `skills/lexiang-scene-classify/multimodal_inference.py` | 处理图片、选项和多模态证据。 |
| `skills/lexiang-scene-classify/pipeline.py` | 串联五场景文件标注流程。 |
| `skills/lexiang-scene-classify/rules.py` | 五场景语义与边界规则。 |
| `skills/lexiang-scene-classify/scene_map.py` | 维护三级分类映射与标签一致性。 |
| `skills/lexiang-scene-classify/scene_service.py` | 服务端逐条／批量分类入口，输出最终三级场景及审计字段。 |
| `skills/lexiang-scene-classify/test_doc_whitepaper.py` | 核对分类文档和白皮书示例。 |
| `skills/lexiang-scene-classify/tests/.pytest_final/test_cli_writes_report_and_doe0/report.json` | 规则或产品映射配置；变更后需版本化校验。 |
| `skills/lexiang-scene-classify/tests/test_activity_batch.py` | 回归测试：activity batch 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_activity_config.py` | 回归测试：activity config 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_classify_output_validation.py` | 回归测试：classify output validation 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_claude_1019_fallback.py` | 回归测试：claude 1019 fallback 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_claude_1021_fallback.py` | 回归测试：claude 1021 fallback 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_database_docs.py` | 回归测试：database docs 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_doc_whitepaper.py` | 核对分类文档和白皮书示例。 |
| `skills/lexiang-scene-classify/tests/test_drift_raw_input.py` | 回归测试：drift raw input 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_evaluate_text_fallback.py` | 回归测试：evaluate text fallback 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_final_parity.py` | 回归测试：final parity 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_io_multimodal.py` | 回归测试：io multimodal 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_member_activity_keywords.py` | 回归测试：member activity keywords 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_multimodal_inference.py` | 回归测试：multimodal inference 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_named_campaign_boundaries.py` | 回归测试：named campaign boundaries 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_records_batch.py` | 回归测试：records batch 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_scene_service.py` | 回归测试：scene service 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_scene_v2.py` | 回归测试：scene v2 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_session_quiz_choice.py` | 回归测试：session quiz choice 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/tests/test_text_fallback.py` | 回归测试：text fallback 的输入、输出和边界条件。 |
| `skills/lexiang-scene-classify/text_fallback.py` | 对规则未覆盖文本做受控兜底判断。 |
| `workbench/core/dashboard-chat-policy.js` | 决定 Query／质量页面允许调用的只读工具与导出工具。 |
| `workbench/core/pipeline-dashboard-export.js` | 按日期生成看板 Excel 的每日指标和分布工作表。 |
| `workbench/core/pipeline-scene-summary.js` | 合并最终三级场景统计并标明日期覆盖状态。 |
| `workbench/package-lock.json` | 固定后端依赖版本。 |
| `workbench/package.json` | 后端依赖与运行脚本清单。 |
| `workbench/pnpm-lock.yaml` | 固定前端依赖版本。 |
| `workbench/public/admin-vue/admin-runtime/workbench-pipeline.js` | 构建目录中的同一运行时桥接；发布构建时保留。 |
| `workbench/routes/harness.js` | 注册并调用工作台 AI 工具，按页面控制可用能力。 |
| `workbench/routes/pipeline.js` | 提供 Query 统计、明细、上传标注、任务监控和下载 API。 |
| `workbench/scripts/scene-upload-job.py` | 将上传 CSV／Excel 交给在线分类服务并校验三级结果。 |
| `workbench/scripts/scene_query_index.py` | 构建 SQLite Query 明细索引，支持场景和关键词检索。 |
| `workbench/scripts/scene_remote_client.py` | 上传标注自带的在线分类客户端，提交、轮询并下载任务结果。 |
| `workbench/skills/lexiang_scene_classify.js` | 调用有 API Key 的在线五场景服务处理上传文件。 |
| `workbench/skills/pipeline_task_read.js` | 让助手只读本人上传任务及定时任务运行记录。 |
| `workbench/skills/quality_analysis.js` | 让助手读取真实质量指标；缺数据时返回不可用。 |
| `workbench/skills/query_analysis.js` | 让助手查询已发布 Query 指标、场景、BU、趋势与明细。 |
| `workbench/skills/query_dashboard_export.js` | 让助手生成指定日期的 Query Excel 下载链接。 |
| `workbench/test/dashboard-chat-policy.test.js` | 回归测试：dashboard chat policy 的输入、输出和边界条件。 |
| `workbench/test/pipeline-access.test.js` | 回归测试：pipeline access 的输入、输出和边界条件。 |
| `workbench/test/pipeline-dashboard-export.test.js` | 回归测试：pipeline dashboard export 的输入、输出和边界条件。 |
| `workbench/test/pipeline-http-smoke.test.js` | 回归测试：pipeline http smoke 的输入、输出和边界条件。 |
| `workbench/test/pipeline-scene-summary.test.js` | 回归测试：pipeline scene summary 的输入、输出和边界条件。 |
| `workbench/test/quality-analysis.test.js` | 回归测试：quality analysis 的输入、输出和边界条件。 |
| `workbench/test/query-analysis.test.js` | 回归测试：query analysis 的输入、输出和边界条件。 |
| `workbench/test/query-assistant-actions.test.js` | 回归测试：query assistant actions 的输入、输出和边界条件。 |
| `workbench/test/scene-query-evidence.test.js` | 回归测试：scene query evidence 的输入、输出和边界条件。 |
| `workbench/test/test_scene_query_index.py` | 回归测试：scene query index 的输入、输出和边界条件。 |
| `workbench/test/test_scene_upload_job.py` | 回归测试：scene upload job 的输入、输出和边界条件。 |
| `workbench/vue-app/package.json` | 前端依赖、测试和构建脚本清单。 |
| `workbench/vue-app/public/admin-runtime/workbench-pipeline.js` | 前端源码侧的上传标注与监控运行时桥接。 |
| `workbench/vue-app/scripts/design-page-extensions.mjs` | 给设计门禁登记 Query 页面扩展组件。 |
| `workbench/vue-app/scripts/design-page-extensions.test.mjs` | 回归测试：design page extensions 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/local-query-preview-plugin.mjs` | 本机 Vite 预览用模拟 API；正式服务不依赖此插件。 |
| `workbench/vue-app/scripts/local-query-preview-plugin.test.mjs` | 回归测试：local query preview plugin 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/local-query-preview.test.mjs` | 回归测试：local query preview 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/query-bu-dashboard.test.mjs` | 回归测试：query bu dashboard 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/query-distribution-preview.test.mjs` | 回归测试：query distribution preview 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/query-keyword-preview.test.mjs` | 回归测试：query keyword preview 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/query-metric-definitions.test.mjs` | 回归测试：query metric definitions 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/query-scene-dashboard.test.mjs` | 回归测试：query scene dashboard 的输入、输出和边界条件。 |
| `workbench/vue-app/scripts/rolling-identity-counts.test.mjs` | 回归测试：rolling identity counts 的输入、输出和边界条件。 |
| `workbench/vue-app/src/router/index.ts` | 注册看板、上传任务与监控路由及本机预览入口。 |
| `workbench/vue-app/src/stores/ai.ts` | 传递当前页面上下文并驱动右侧 AI 助手。 |
| `workbench/vue-app/src/views/dashboard/PipelineAnnotateView.vue` | Query 分析看板主页面及上传、任务和监控入口。 |
| `workbench/vue-app/src/views/dashboard/QueryMetricHelp.vue` | 指标问号悬停显示业务可读的取数口径。 |
| `workbench/vue-app/src/views/dashboard/queryBuDashboard.js` | 按日期和整体／主动／被动计算 BU 分布及 Top6。 |
| `workbench/vue-app/src/views/dashboard/queryDistributionPreview.js` | 处理来源和终端缺字段时的显式示例预览。 |
| `workbench/vue-app/src/views/dashboard/queryKeywordPreview.js` | 生成明确标记为示例的关键词卡片数据。 |
| `workbench/vue-app/src/views/dashboard/queryMetricDefinitions.js` | 维护各指标的取数范围、公式与业务解释。 |
| `workbench/vue-app/src/views/dashboard/querySceneDashboard.js` | 整理五场景、三级分类和去活动图表数据及覆盖状态。 |
| `workbench/vue-app/src/views/dashboard/rollingIdentityCounts.js` | 在日期范围内跨天去重 UID／Session 并计算人均交互。 |
| `workbench/vue-app/vite.config.js` | 接入仅供本机预览的 Query API 插件和前端构建配置。 |

## 本机验证命令

- 场景：`cd skills/lexiang-scene-classify && python -m pytest -q tests`
- BU／去活动／两期分析／流水线：分别进入目录执行 `python -m unittest discover -s tests -q`。
- 工作台逻辑：在 `workbench/` 执行 `node --test test/query-analysis.test.js test/query-assistant-actions.test.js test/pipeline-scene-summary.test.js test/pipeline-dashboard-export.test.js test/dashboard-chat-policy.test.js`。
- 前端 Query：在 `workbench/vue-app/` 执行 `node --test scripts/local-query-preview.test.mjs scripts/query-scene-dashboard.test.mjs scripts/query-bu-dashboard.test.mjs scripts/query-distribution-preview.test.mjs scripts/query-keyword-preview.test.mjs scripts/query-metric-definitions.test.mjs scripts/rolling-identity-counts.test.mjs`。
- 前端工程：在完整工作台仓库 `vue-app/` 执行 `pnpm guard:design-skill && pnpm lint && pnpm typecheck && pnpm build && pnpm smoke:shell`。HTTP 冒烟还需要可用的本机环回端口。
