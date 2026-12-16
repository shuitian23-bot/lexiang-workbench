<template>
  <div class="pipeline-annotate-native">
    <ContentPageHeader class="unified-overview-header" title="Query 分析" description="智能体交互数据深度分析">
      <template #actions>
        <div class="query-header-actions">
          <div class="query-date-field">
            <span style="color:var(--text-tertiary);font-size:9px;font-family:monospace">FROM</span>
            <input type="date" id="dateFrom" aria-label="开始日期" style="padding:1px 4px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:140px;text-align:center" @change="applyDateFilter">
          </div>
          <div class="query-date-field">
            <span style="color:var(--text-tertiary);font-size:9px;font-family:monospace">TO</span>
            <input type="date" id="dateTo" aria-label="结束日期" style="padding:1px 4px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:140px;text-align:center" @change="applyDateFilter">
          </div>
          <button class="btn btn-primary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" @click="applyDateFilter">筛选</button>
          <button class="btn btn-secondary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" @click="clearDateFilter">清除</button>
          <button class="btn btn-secondary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" title="刷新" @click="refreshDashboard">&#8635;</button>
          <button class="btn btn-secondary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" title="下载Excel" @click="downloadExcel">&#8595;</button>
          <button class="btn btn-primary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" @click="uploadInput?.click()">上传</button>
          <button class="btn btn-secondary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" @click="router.push({ path: '/hidden/pipeline/task', query: router.currentRoute.value.query })">标注任务</button>
          <button class="btn btn-secondary" style="padding:3px 10px;font-size:11px;border-radius:5px" type="button" @click="router.push({ path: '/hidden/pipeline/monitor', query: router.currentRoute.value.query })">任务监控</button>
        </div>
      </template>
    </ContentPageHeader>
    <input
      ref="uploadInput" type="file" id="anno-upload" accept=".xlsx,.xls,.csv" style="display:none"
      @change="pipelineAnnotate"
    >

    <div class="kpi-grid" style="grid-template-columns:repeat(8,1fr)">
      <div class="kpi-card"><div class="kpi-label">Query 总数<QueryMetricHelp metric="total" label="Query 总数" /></div><div class="kpi-value" style="color:#3370ff;font-size:20px" id="dk-total">--</div></div>
      <div class="kpi-card"><div class="kpi-label">最新日期 Query<QueryMetricHelp metric="latest" label="最新日期 Query" /></div><div class="kpi-value" style="color:#3370ff;font-size:20px" id="dk-yday">--</div></div>
      <div class="kpi-card"><div class="kpi-label">总用户数<QueryMetricHelp metric="users" label="总用户数" /></div><div class="kpi-value" style="color:#d97706;font-size:20px" id="dk-users">--</div></div>
      <div class="kpi-card"><div class="kpi-label">总对话数<QueryMetricHelp metric="sessions" label="总对话数" /></div><div class="kpi-value" style="color:#16a34a;font-size:20px" id="dk-sessions">--</div></div>
      <div class="kpi-card"><div class="kpi-label">好评·客服<QueryMetricHelp metric="goodCs" label="好评客服" /></div><div class="kpi-value" style="color:#16a34a;font-size:20px" id="dk-gcs">--</div></div>
      <div class="kpi-card"><div class="kpi-label">好评·原生<QueryMetricHelp metric="goodNative" label="好评原生" /></div><div class="kpi-value" style="color:#16a34a;font-size:20px" id="dk-gn">--</div></div>
      <div class="kpi-card"><div class="kpi-label">差评·客服<QueryMetricHelp metric="badCs" label="差评客服" /></div><div class="kpi-value" style="color:#e2001a;font-size:20px" id="dk-bcs">--</div></div>
      <div class="kpi-card"><div class="kpi-label">差评·原生<QueryMetricHelp metric="badNative" label="差评原生" /></div><div class="kpi-value" style="color:#e2001a;font-size:20px" id="dk-bn">--</div></div>
    </div>

    <details v-if="historyError || sceneCoverage || identityCoverage || ratingCoverage" class="query-data-notes">
      <summary>数据说明</summary>
      <div v-if="historyError" role="alert">{{ historyError }}</div>
      <div v-if="sceneCoverage" role="status">{{ sceneCoverage }}</div>
      <div v-if="identityCoverage" role="status">{{ identityCoverage }}</div>
      <div v-if="ratingCoverage" role="status">{{ ratingCoverage }}</div>
    </details>

    <div style="margin-top:16px">
      <div class="grid-2">
        <div class="card"><div class="card-header"><div class="card-title">一级场景·整体<QueryMetricHelp metric="sceneAll" label="一级场景整体" /></div></div><div class="scene-chart"><div id="cTagAll" style="height:300px"></div><div v-if="sceneAllStatus" class="scene-empty" role="status">{{ sceneAllStatus }}</div></div></div>
        <div class="card"><div class="card-header"><div class="card-title">一级场景·主动语义<QueryMetricHelp metric="sceneSemantic" label="一级场景主动语义" /></div></div><div class="scene-chart"><div id="cTagSem" style="height:300px"></div><div v-if="sceneSemanticStatus" class="scene-empty" role="status">{{ sceneSemanticStatus }}</div></div></div>
      </div>
      <div class="grid-2" style="margin-top:16px">
        <div class="card"><div class="card-header"><div class="card-title">渠道分布<QueryMetricHelp metric="channel" label="渠道分布" /></div></div><div id="cChannel" style="height:300px"></div></div>
        <div class="card"><div class="card-header">
          <div class="card-title">三级场景 TOP20<QueryMetricHelp metric="scene3" label="三级场景 TOP20" /></div>
          <div style="display:flex;gap:4px;margin-left:auto;background:var(--bg);border-radius:6px;padding:2px">
            <span style="padding:3px 10px;border-radius:4px;font-size:10px;cursor:pointer;color:var(--primary);background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06)" id="tag3-tab-active" @click="switchTag3Mode('active')">主动</span>
            <span style="padding:3px 10px;border-radius:4px;font-size:10px;cursor:pointer;color:var(--text-tertiary)" id="tag3-tab-noactivity" @click="switchTag3Mode('noactivity')">去活动 Query</span>
          </div>
        </div><div class="scene-chart"><div id="cTag3" style="height:300px"></div><div v-if="tag3Mode === 'noactivity' ? sceneActivityStatus : sceneSemanticStatus" class="scene-empty" role="status">{{ tag3Mode === 'noactivity' ? sceneActivityStatus : sceneSemanticStatus }}</div></div></div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="card-header"><div class="card-title">日度查询量趋势<QueryMetricHelp metric="daily" label="日度查询量趋势" /></div>
          <div style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-tertiary);margin-left:auto">
            <span style="font-size:10px">从</span><input type="date" id="trendFrom" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
            <span style="font-size:10px">至</span><input type="date" id="trendTo" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
            <button class="btn btn-sm btn-secondary" style="padding:2px 8px;font-size:10px" type="button" @click="applyTrendFilter('daily')">确定</button>
          </div>
        </div>
        <div id="cDaily" style="height:280px"></div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="card-header"><div class="card-title">场景分布趋势<QueryMetricHelp metric="sceneTrend" label="场景分布趋势" /></div>
          <div style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-tertiary);margin-left:auto">
            <span style="font-size:10px">从</span><input type="date" id="tagTrendFrom" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
            <span style="font-size:10px">至</span><input type="date" id="tagTrendTo" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
            <button class="btn btn-sm btn-secondary" style="padding:2px 8px;font-size:10px" type="button" @click="applyTrendFilter('tag')">确定</button>
          </div>
        </div>
        <div class="scene-chart"><div id="cTagTrend" style="height:280px"></div><div v-if="sceneAllStatus" class="scene-empty" role="status">{{ sceneAllStatus }}</div></div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="card-header"><div class="card-title">人均交互次数<QueryMetricHelp metric="interaction" label="人均交互次数" /></div>
          <div class="distribution-tabs"><button v-for="mode in ['day', 'week', 'month']" :key="mode" type="button" :class="{ selected: interactionMode === mode }" :aria-pressed="interactionMode === mode" @click="interactionMode = mode; renderInteractionChart()">{{ { day: '日', week: '周', month: '月' }[mode] }}</button></div>
        </div>
        <div class="scene-chart"><div id="cInteraction" style="height:300px"></div><div v-if="interactionStatus" class="scene-empty" role="status">{{ interactionStatus }}</div></div>
        <div class="interaction-note">按已有明细日期统计；活动过滤目前为静态规则试算，周／月对独立 UID 跨天去重。</div>
      </div>
      <div class="grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-header"><div class="card-title">Query 类型趋势<QueryMetricHelp metric="queryTypeTrend" label="Query 类型趋势" /></div>
            <div style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-tertiary);margin-left:auto">
              <span style="font-size:10px">从</span><input type="date" id="apTrendFrom" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
              <span style="font-size:10px">至</span><input type="date" id="apTrendTo" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
              <button class="btn btn-sm btn-secondary" style="padding:2px 8px;font-size:10px" type="button" @click="applyTrendFilter('ap')">确定</button>
            </div>
          </div>
          <div class="scene-chart"><div id="cApTrend" style="height:280px"></div><div v-if="queryTypeStatus" class="scene-empty" role="status">{{ queryTypeStatus }}</div></div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">去活动 Query 场景趋势<QueryMetricHelp metric="activityTrend" label="去活动 Query 场景趋势" /></div>
            <div style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-tertiary);margin-left:auto">
              <span style="font-size:10px">从</span><input type="date" id="atTrendFrom" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
              <span style="font-size:10px">至</span><input type="date" id="atTrendTo" style="padding:2px 6px;border:1px solid var(--border-light);border-radius:4px;font-size:11px;font-family:monospace;cursor:pointer;outline:none;width:100px;text-align:center">
              <button class="btn btn-sm btn-secondary" style="padding:2px 8px;font-size:10px" type="button" @click="applyTrendFilter('at')">确定</button>
            </div>
          </div>
          <div class="scene-chart"><div id="cAtTrend" style="height:280px"></div><div v-if="sceneActivityTrendStatus" class="scene-empty" role="status">{{ sceneActivityTrendStatus }}</div></div>
        </div>
      </div>
      <div class="grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-header">
            <div class="card-title">热门 Query TOP10<QueryMetricHelp metric="hot" label="热门 Query TOP10" /></div>
            <div style="display:flex;gap:4px;margin-left:auto;background:var(--bg);border-radius:6px;padding:2px">
              <span style="padding:3px 8px;border-radius:4px;font-size:10px;cursor:pointer;color:var(--text-tertiary)" id="hot-tab-all" @click="switchHotMode('all')">全部</span>
              <span style="padding:3px 8px;border-radius:4px;font-size:10px;cursor:pointer;color:var(--primary);background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06)" id="hot-tab-active" @click="switchHotMode('active')">主动</span>
              <span style="padding:3px 8px;border-radius:4px;font-size:10px;cursor:pointer;color:var(--text-tertiary)" id="hot-tab-passive" @click="switchHotMode('passive')">被动</span>
            </div>
          </div>
          <div style="overflow-y:auto;max-height:300px">
            <table style="width:100%;border-collapse:collapse;font-size:12px">
              <thead><tr><th style="text-align:left;padding:8px 10px;color:var(--text-tertiary);font-size:11px;border-bottom:1px solid var(--border-light);width:28px">#</th><th style="text-align:left;padding:8px 10px;color:var(--text-tertiary);font-size:11px;border-bottom:1px solid var(--border-light)">Query</th><th style="text-align:right;padding:8px 10px;color:var(--text-tertiary);font-size:11px;border-bottom:1px solid var(--border-light);width:60px">频次</th></tr></thead>
              <tbody id="hot-table-body"></tbody>
            </table>
          </div>
        </div>
        <div class="card"><div class="card-header"><div class="card-title">商品咨询 TOP20<QueryMetricHelp metric="product" label="商品咨询 TOP20" /></div></div><div class="scene-chart"><div id="cProduct" style="height:300px"></div><div v-if="productStatus" class="scene-empty" role="status">{{ productStatus }}</div></div></div>
      </div>
      <div class="card keyword-search-card">
        <div class="card-header"><div class="card-title">Query 关键词 TOP10<QueryMetricHelp metric="keyword" label="Query 关键词 TOP10" /></div><button v-if="isLocalKeywordPreview" type="button" class="btn btn-secondary keyword-preview-button" @click="showKeywordPreview">查看示例</button></div>
        <form class="keyword-search-form" @submit.prevent="runKeywordSearch">
          <label for="queryKeyword">包含关键词</label>
          <input id="queryKeyword" v-model="queryKeyword" type="search" maxlength="100" placeholder="例如：乐豆" autocomplete="off">
          <button type="submit" class="btn btn-primary" :disabled="keywordLoading">{{ keywordLoading ? '查询中…' : '查询' }}</button>
        </form>
        <p class="keyword-search-note">真实查询使用页面顶部的日期范围；未选择日期时查询全部已索引明细。示例日期固定，仅用于预览。</p>
        <p v-if="keywordStatus" class="keyword-search-note" role="status">{{ keywordStatus }}</p>
        <template v-if="keywordResult && keywordResult.status !== 'unavailable'">
          <div v-if="keywordResult.mock" class="keyword-preview-notice" role="note"><strong>示例数据</strong><span>仅展示结果样式，数字和原文均非真实统计；点击“查询”读取真实明细。</span></div>
          <div class="keyword-result-summary">
            <div><span>关键词</span><strong>{{ keywordResult.keyword }}</strong></div>
            <div><span>命中 Query</span><strong>{{ fmtNum(keywordResult.matched_count) }}</strong></div>
            <div><span>不同原文</span><strong>{{ fmtNum(keywordResult.distinct_queries) }}</strong></div>
            <div><span>{{ keywordResult.mock ? '示例日期' : '查询日期' }}</span><strong>{{ keywordResult.from || '—' }} 至 {{ keywordResult.to || '—' }}</strong></div>
          </div>
          <p v-if="!keywordResult.mock" class="keyword-search-note">明细索引覆盖 {{ keywordResult.indexed_from || '—' }} 至 {{ keywordResult.indexed_to || '—' }}；按相同原文合并频次。</p>
          <div v-if="keywordResult.top_queries?.length" class="keyword-search-table-wrap">
            <table class="keyword-search-table"><thead><tr><th>排名</th><th>Query 原文</th><th>频次</th></tr></thead>
              <tbody><tr v-for="(row, index) in keywordResult.top_queries" :key="row.query"><td>{{ index + 1 }}</td><td>{{ row.query }}</td><td><div class="keyword-frequency"><span class="keyword-frequency-track"><i :style="{ width: keywordBarWidth(row) }"></i></span><strong>{{ fmtNum(row.count) }}</strong></div></td></tr></tbody>
            </table>
          </div>
        </template>
      </div>
      <div class="grid-2" style="margin-top:16px">
        <div class="card"><div class="card-header"><div class="card-title">来源分布<QueryMetricHelp metric="source" label="来源分布" /><span v-if="sourceMock" class="distribution-mock">含示例数据</span></div><div class="distribution-tabs"><button v-for="mode in ['all', 'active', 'passive']" :key="mode" type="button" :class="{ selected: sourceMode === mode }" :aria-pressed="sourceMode === mode" @click="switchDistributionMode('source', mode)">{{ distributionModeLabel(mode) }}</button></div></div><div class="scene-chart"><div id="cSource" style="height:300px"></div><div v-if="sourceStatus" class="scene-empty" role="status">{{ sourceStatus }}</div></div></div>
        <div class="card"><div class="card-header"><div class="card-title">终端类型分布<QueryMetricHelp metric="medium" label="终端类型分布" /><span v-if="mediumMock" class="distribution-mock">含示例数据</span></div><div class="distribution-tabs"><button v-for="mode in ['all', 'active', 'passive']" :key="mode" type="button" :class="{ selected: mediumMode === mode }" :aria-pressed="mediumMode === mode" @click="switchDistributionMode('medium', mode)">{{ distributionModeLabel(mode) }}</button></div></div><div class="scene-chart"><div id="cMedium" style="height:300px"></div><div v-if="mediumStatus" class="scene-empty" role="status">{{ mediumStatus }}</div></div></div>
      </div>
      <div class="card bu-distribution-card" style="margin-top:16px">
        <div class="card-header">
          <div class="card-title">BU 分类分布<QueryMetricHelp metric="bu" label="BU 分类分布" /></div>
          <div class="distribution-tabs"><button v-for="mode in ['all', 'active', 'passive']" :key="mode" type="button" :class="{ selected: buMode === mode }" :aria-pressed="buMode === mode" @click="buMode = mode; aiStore.clearQueryEvidence(); renderBuDistribution(dashRecords, chartTheme())">{{ distributionModeLabel(mode) }}</button></div>
        </div>
        <div class="bu-distribution-layout">
          <div class="scene-chart"><div id="cBu" style="height:320px"></div><div v-if="buStatus" class="scene-empty" role="status">{{ buStatus }}</div></div>
          <div class="bu-distribution-detail">
            <div class="bu-distribution-total">纳入 BU 分析 <strong>{{ fmtNum(buIncludedCount) }}</strong> 条 Query</div>
            <div v-for="item in buBreakdown" :key="item.name" class="bu-distribution-row">
              <span class="bu-distribution-name"><i :style="{ background: buColor(item.name) }"></i>{{ item.name }}</span>
              <span>{{ fmtNum(item.count) }}</span><strong>{{ item.share }}</strong>
            </div>
            <div v-if="buCoverage" class="bu-distribution-coverage" role="status">{{ buCoverage }}</div>
          </div>
        </div>
        <div v-if="buTopGroups.length" class="bu-top-groups">
          <section v-for="group in buTopGroups" :key="group.name" class="bu-top-group">
            <h3>{{ group.name }}</h3>
            <div class="bu-top-columns">
              <div v-for="dimension in group.dimensions" :key="dimension.title">
                <h4>{{ dimension.title }} Top 6 <span v-if="dimension.title === '产品线'" title="产品线未识别：已归属该 BU，但当前分类规则没有确定具体产品线；部分泛词规则也可能需要复核。">ⓘ</span></h4>
                <div v-for="(entry, index) in dimension.rows" :key="entry.name" class="bu-top-row">
                  <button v-if="dimension.title === '产品线' && entry.name === '未细分'" type="button" class="bu-unidentified-button" @click="showBuQueryExamples(group.name, dimension.title, entry.name)">{{ index + 1 }}. 产品线未识别 · 查看 Query</button>
                  <button v-else-if="dimension.title !== '代表 Query'" type="button" class="bu-unidentified-button" @click="showBuQueryExamples(group.name, dimension.title, entry.name)">{{ index + 1 }}. {{ entry.name }} · 查看 Query</button>
                  <span v-else>{{ index + 1 }}. {{ entry.name }}</span><strong>{{ fmtNum(entry.count) }}</strong>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import QueryMetricHelp from './QueryMetricHelp.vue'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useAIStore } from '@/stores/ai'
import { hasSceneMetric, mergeSceneDistribution, clearEmptyDashboardView, activityTrendReadiness, SCENE_ORDER } from './querySceneDashboard.js'
import { distributionForMode } from './queryDistributionPreview.js'
import { mergeBuDistribution, mergeBuDetails, mergeQueryExamples } from './queryBuDashboard.js'
import { rollingDistinctCount } from './rollingIdentityCounts.js'
import { createKeywordQueryPreview } from './queryKeywordPreview.js'

const router = useRouter()
const appStore = useAppStore()
const aiStore = useAIStore()
const uploadInput = ref(null)
const sceneAllStatus = ref('五场景统计未就绪，需用原始 Query 重新标注并统计')
const sceneSemanticStatus = ref('五场景统计未就绪，需用原始 Query 重新标注并统计')
const sceneActivityStatus = ref('去活动 Query 统计待配置同步和重算')
const sceneActivityTrendStatus = ref('去活动 Query 统计待配置同步和重算')
const queryTypeStatus = ref('Query 类型数据暂缺')
const sourceStatus = ref('原始文件未提供来源字段')
const mediumStatus = ref('原始文件未提供终端字段')
const sourceMode = ref('all')
const mediumMode = ref('all')
const buMode = ref('all')
const buStatus = ref('所选日期暂无 BU 分类数据')
const buCoverage = ref('')
const buBreakdown = ref([])
const buTopGroups = ref([])
const buIncludedCount = ref(0)
const sourceMock = ref(false)
const mediumMock = ref(false)
const productStatus = ref('商品咨询数据暂缺')
const interactionStatus = ref('过滤后人均交互数据暂缺')
const interactionMode = ref('day')
const queryKeyword = ref('')
const isLocalKeywordPreview = import.meta.env.DEV && new URLSearchParams(window.location.search).get('localQueryPreview') === '1'
const keywordLoading = ref(false)
const keywordStatus = ref('')
const keywordResult = ref(null)
const historyError = ref('')
const sceneCoverage = ref('')
const ratingCoverage = ref('')
const identityCoverage = ref('')

const CHART_COLORS = {
  blue: '#3476ff',
  blueMid: '#5b8def',
  blueSoft: '#9bbcff',
  green: '#28c13b',
  greenSoft: '#6ac69a',
  purple: '#7132d6',
  purpleSoft: '#a996ff',
  slate: '#949ba6',
  amber: '#ff8200',
  neutral: '#aeb8c8'
}
const TAG_COLORS = {
  'Buy 产品购买与采购': CHART_COLORS.blue,
  'Support 售后服务与支持': CHART_COLORS.green,
  'Member 客户权益与体验': CHART_COLORS.purple,
  'Solution 方案咨询与交付': CHART_COLORS.amber,
  'Explore 信息获取与品牌': CHART_COLORS.slate,
  电商: CHART_COLORS.blue,
  服务: CHART_COLORS.green,
  会员: CHART_COLORS.purple,
  门店: CHART_COLORS.blueMid,
  咨询: CHART_COLORS.greenSoft,
  其他: CHART_COLORS.slate,
  多模态: CHART_COLORS.blueSoft
}
const PALETTE = [
  CHART_COLORS.blue,
  CHART_COLORS.green,
  CHART_COLORS.purple,
  CHART_COLORS.blueMid,
  CHART_COLORS.greenSoft,
  CHART_COLORS.blueSoft,
  CHART_COLORS.slate,
  CHART_COLORS.amber,
  CHART_COLORS.neutral
]
const AP_COLOR = { 主动: CHART_COLORS.blue, 被动: CHART_COLORS.green, '活动 Query': CHART_COLORS.purple }
const BU_COLORS = { 消费: '#16a34a', SMB: '#3370ff', 政企: '#d97706', 其他: '#949ba6' }
const BU_ORDER = ['消费', 'SMB', '政企', '其他']
const CHART_LEGEND = {
  bottom: 6,
  itemWidth: 18,
  itemHeight: 8,
  itemGap: 16,
  padding: [8, 0, 0, 0],
  textStyle: { color: '#646a73', fontSize: 12, lineHeight: 16 }
}

let availableDates = []
let dashCharts = {}
let dashRecords = []
let allRecords = []
let interactionDist = null
let rollingIdentityIndex = null
let dateFrom = ''
let dateTo = ''
let trendFrom = ''
let trendTo = ''
let tagTrendFrom = ''
let tagTrendTo = ''
let apTrendFrom = ''
let apTrendTo = ''
let atTrendFrom = ''
let atTrendTo = ''
let autoRefreshTimer = null
let tag3Mode = 'active'
let hotMode = 'active'
let keywordSearchToken = 0

function invalidateKeywordSearch() {
  keywordSearchToken++
  keywordResult.value = null
  keywordLoading.value = false
  if (queryKeyword.value.trim()) keywordStatus.value = '日期已变化，请重新查询'
}

function showKeywordPreview() {
  keywordSearchToken++
  queryKeyword.value = '乐豆'
  keywordLoading.value = false
  keywordStatus.value = ''
  keywordResult.value = createKeywordQueryPreview()
}

function keywordBarWidth(row) {
  const highest = Number(keywordResult.value?.top_queries?.[0]?.count) || 1
  return `${Math.max(0, Math.min(100, Number(row.count) / highest * 100))}%`
}

async function runKeywordSearch() {
  const keyword = queryKeyword.value.trim()
  if (!keyword) { keywordStatus.value = '请输入要查找的关键词'; keywordResult.value = null; return }
  keywordLoading.value = true
  const token = ++keywordSearchToken
  keywordStatus.value = ''
  keywordResult.value = null
  try {
    const params = new URLSearchParams({ keyword, mode: 'all' })
    if (new URLSearchParams(window.location.search).get('localQueryPreview') === '1') params.set('localQueryPreview', '1')
    const from = document.getElementById('dateFrom')?.value
    const to = document.getElementById('dateTo')?.value
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const response = await fetch(`/api/pipeline/stats/query-search?${params}`)
    const data = await response.json()
    if (token !== keywordSearchToken) return
    if (!response.ok) throw new Error(data.error || '查询失败')
    if (data.status === 'unavailable') keywordStatus.value = data.reason || 'Query 明细索引未就绪'
    else if (data.status === 'no_data') keywordStatus.value = '当前索引范围内没有匹配的 Query'
    keywordResult.value = data
  } catch (error) {
    if (token === keywordSearchToken) keywordStatus.value = error.message || '查询失败'
  } finally {
    if (token === keywordSearchToken) keywordLoading.value = false
  }
}

onMounted(async () => {
  appStore.ensureStaticTab('pipeline.annotate')
  appStore.setActiveStaticTab('pipeline.annotate')
  document.title = '联想门户工作台'
  await nextTick()
  await ensureECharts()
  if (isLocalKeywordPreview) showKeywordPreview()
  initDashboard()
  autoRefreshTimer = setInterval(refreshDashboard, 30000)
})

onBeforeUnmount(() => {
  aiStore.setQueryAnalysisContext(null)
  aiStore.clearQueryEvidence()
  if (autoRefreshTimer) clearInterval(autoRefreshTimer)
  Object.values(dashCharts).forEach(chart => {
    try { chart.dispose() } catch {}
  })
  dashCharts = {}
})

function applyDateFilter() {
  aiStore.clearQueryEvidence()
  invalidateKeywordSearch()
  const fromEl = document.getElementById('dateFrom')
  const toEl = document.getElementById('dateTo')
  if (fromEl) dateFrom = fromEl.value
  if (toEl) dateTo = toEl.value
  dashRecords = filteredRecords()
  syncQueryAnalysisContext()
  if (!dashRecords.length) {
    renderDashboardKPI([])
    clearEmptyDashboardView(document, dashCharts)
    sceneAllStatus.value = '所选日期没有统计数据'
    sceneSemanticStatus.value = sceneAllStatus.value
    sceneActivityStatus.value = sceneAllStatus.value
    sceneActivityTrendStatus.value = sceneAllStatus.value
    buStatus.value = sceneAllStatus.value
    buCoverage.value = ''
    buBreakdown.value = []
    buTopGroups.value = []
    buIncludedCount.value = 0
    sceneCoverage.value = ''
    identityCoverage.value = ''
    ratingCoverage.value = ''
    sourceStatus.value = sceneAllStatus.value
    mediumStatus.value = sceneAllStatus.value
    sourceMock.value = false
    mediumMock.value = false
    queryTypeStatus.value = sceneAllStatus.value
    productStatus.value = sceneAllStatus.value
    return
  }
  renderDashboardKPI(dashRecords)
  renderDashboardCharts(dashRecords)
}

function clearDateFilter() {
  aiStore.clearQueryEvidence()
  invalidateKeywordSearch()
  dateFrom = ''
  dateTo = ''
  const fromEl = document.getElementById('dateFrom')
  const toEl = document.getElementById('dateTo')
  if (fromEl) fromEl.value = ''
  if (toEl) toEl.value = ''
  dashRecords = allRecords
  syncQueryAnalysisContext()
  if (dashRecords.length) {
    renderDashboardKPI(dashRecords)
    renderDashboardCharts(dashRecords)
  }
}

async function refreshDashboard() {
  try {
    const localPreview = import.meta.env.DEV && new URLSearchParams(window.location.search).has('localQueryPreview')
    let res
    try { res = await fetch(`/api/pipeline/stats/history${localPreview ? '?localQueryPreview=1' : ''}`) } catch {}
    let usedLocalPreview = localPreview
    if (!res?.ok && import.meta.env.DEV && !localPreview) {
      res = await fetch('/api/pipeline/stats/history?localQueryPreview=1')
      usedLocalPreview = res.ok
    }
    if (!res?.ok) throw new Error('history unavailable')
    const data = await res.json()
    allRecords = (data.records || []).map(cleanRecordKeys)
    interactionDist = data.filtered_interaction_dist || null
    rollingIdentityIndex = data.rolling_identity_counts || null
    historyError.value = usedLocalPreview ? '当前展示本地历史统计预览；最新数据日期以页面显示为准' : ''
  } catch {
    const demo = import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')
    allRecords = demo ? buildFallbackRecords() : []
    interactionDist = null
    rollingIdentityIndex = null
    historyError.value = demo ? '当前为本地演示数据' : '统计数据暂时无法读取，请稍后刷新'
  }
  initDefaultDates()
  dashRecords = filteredRecords()
  syncQueryAnalysisContext()
  if (!dashRecords.length) {
    renderDashboardKPI([])
    sceneAllStatus.value = historyError.value || '当前日期没有统计数据'
    sceneSemanticStatus.value = sceneAllStatus.value
    sceneActivityStatus.value = sceneAllStatus.value
    sceneActivityTrendStatus.value = sceneAllStatus.value
    buStatus.value = historyError.value || '当前日期没有统计数据'
    buCoverage.value = ''
    buBreakdown.value = []
    buTopGroups.value = []
    buIncludedCount.value = 0
    sceneCoverage.value = ''
    identityCoverage.value = ''
    ratingCoverage.value = ''
    sourceStatus.value = sceneAllStatus.value
    mediumStatus.value = sceneAllStatus.value
    sourceMock.value = false
    mediumMock.value = false
    queryTypeStatus.value = sceneAllStatus.value
    productStatus.value = sceneAllStatus.value
    clearEmptyDashboardView(document, dashCharts)
    return
  }
  renderDashboardKPI(dashRecords)
  renderDashboardCharts(dashRecords)
}

async function downloadExcel() {
  const params = new URLSearchParams({ type: 'dashboard' })
  if (dateFrom) params.set('from', dateFrom)
  if (dateTo) params.set('to', dateTo)
  if (isLocalKeywordPreview) params.set('localQueryPreview', '1')
  try {
    const response = await fetch(`/api/pipeline/download?${params}`)
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      throw new Error(detail.error || `导出失败（${response.status}）`)
    }
    const blobUrl = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = `Query分析_${dateFrom || '全部'}_${dateTo || '全部'}.xlsx`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
  } catch (error) {
    appStore.notify('下载失败：' + (error instanceof Error ? error.message : String(error)))
  }
}

function applyTrendFilter(type) {
  if (type === 'tag') {
    tagTrendFrom = document.getElementById('tagTrendFrom')?.value || ''
    tagTrendTo = document.getElementById('tagTrendTo')?.value || ''
  } else if (type === 'ap') {
    apTrendFrom = document.getElementById('apTrendFrom')?.value || ''
    apTrendTo = document.getElementById('apTrendTo')?.value || ''
  } else if (type === 'at') {
    atTrendFrom = document.getElementById('atTrendFrom')?.value || ''
    atTrendTo = document.getElementById('atTrendTo')?.value || ''
  } else {
    trendFrom = document.getElementById('trendFrom')?.value || ''
    trendTo = document.getElementById('trendTo')?.value || ''
  }
  renderDashboardCharts(dashRecords)
}

function switchTag3Mode(mode) {
  aiStore.clearQueryEvidence()
  tag3Mode = mode
  const active = document.getElementById('tag3-tab-active')
  const noactivity = document.getElementById('tag3-tab-noactivity')
  if (active) active.style.cssText = mode === 'active' ? activePillStyle('10px') : inactivePillStyle('10px')
  if (noactivity) noactivity.style.cssText = mode === 'noactivity' ? activePillStyle('10px') : inactivePillStyle('10px')
  renderTag3Current(mergedDashboardRecord(dashRecords))
}

function switchHotMode(mode) {
  hotMode = mode
  ;['all', 'active', 'passive'].forEach(item => {
    const el = document.getElementById('hot-tab-' + item)
    if (el) el.style.cssText = item === mode ? activePillStyle('8px') : inactivePillStyle('8px')
  })
  renderHotCurrent(mergedDashboardRecord(dashRecords))
}

function switchDistributionMode(chart, mode) {
  if (chart === 'source') sourceMode.value = mode
  else mediumMode.value = mode
  renderDistributionCharts(dashRecords, chartTheme())
}

function distributionModeLabel(mode) {
  return { all: '整体', active: '主动', passive: '被动' }[mode]
}

async function pipelineAnnotate(event) {
  const file = event?.target?.files?.[0]
  if (!file) return
  event.target.value = ''
  const suffix = file.name.split('.').pop()?.toLowerCase()
  if (!['csv', 'xlsx', 'xls'].includes(suffix)) {
    alert('不支持的文件格式：.' + suffix + '\n\n请上传 CSV (.csv) 或 Excel (.xlsx/.xls) 文件')
    return
  }
  const form = new FormData()
  form.append('file', file)
  try {
    const endpoint = isLocalKeywordPreview ? '/api/pipeline/classify?localQueryPreview=1' : '/api/pipeline/classify'
    const response = await fetch(endpoint, { method: 'POST', body: form })
    const result = await response.json()
    if (!response.ok || !result.task_id) throw new Error(result.error || result.detail || '上传失败')
    localStorage.setItem('lexiang_running_task', JSON.stringify({ taskId: result.task_id, filename: file.name, running: true }))
    appStore.notify('五场景标注已开始：' + file.name)
    router.push({ path: '/hidden/pipeline/task', query: router.currentRoute.value.query })
  } catch (error) {
    appStore.notify('上传标注失败：' + (error instanceof Error ? error.message : String(error)))
  }
}

function initDashboard() {
  const ids = ['cTagAll', 'cTagSem', 'cChannel', 'cTag3', 'cDaily', 'cTagTrend', 'cInteraction', 'cSource', 'cProduct', 'cMedium', 'cBu', 'cApTrend', 'cAtTrend']
  dashCharts = {}
  ids.forEach(id => {
    const el = document.getElementById(id)
    if (el && window.echarts) dashCharts[id] = window.echarts.init(el)
  })
  dashCharts.cTagAll?.on('click', params => showSceneQueryDetails(params.name, 'all'))
  dashCharts.cTagSem?.on('click', params => showSceneQueryDetails(params.name, 'active'))
  dashCharts.cTag3?.on('click', params => showSceneQueryDetails(params.name, tag3Mode === 'noactivity' ? 'noactivity' : 'active'))
  dashCharts.cProduct?.on('click', params => showChartQueryExamples('product_query_examples', params.name))
  window.addEventListener('resize', resizeCharts)
  refreshDashboard()
}

function resizeCharts() {
  Object.values(dashCharts).forEach(chart => {
    try { chart.resize() } catch {}
  })
}

function ensureECharts() {
  if (window.echarts) return Promise.resolve()
  return new Promise(resolve => {
    const script = document.createElement('script')
    script.src = `${import.meta.env.BASE_URL}assets/echarts.min.js`
    script.onload = resolve
    script.onerror = resolve
    document.head.appendChild(script)
  })
}

function initDefaultDates() {
  if (!allRecords.length) return
  availableDates = [...new Set(allRecords.map(item => item.date).filter(Boolean))].sort()
  if (!availableDates.length) return
  const defDate = availableDates[availableDates.length - 1]
  const minDate = availableDates[0]
  const maxDate = availableDates[availableDates.length - 1]
  ;['dateFrom', 'dateTo', 'trendFrom', 'trendTo', 'tagTrendFrom', 'tagTrendTo', 'apTrendFrom', 'apTrendTo', 'atTrendFrom', 'atTrendTo'].forEach(id => {
    const el = document.getElementById(id)
    if (!el) return
    el.min = minDate
    el.max = maxDate
  })
  setInputValue('dateFrom', dateFrom || defDate)
  setInputValue('dateTo', dateTo || defDate)
  dateFrom = document.getElementById('dateFrom')?.value || ''
  dateTo = document.getElementById('dateTo')?.value || ''
  const trendDef = availableDates[Math.max(0, availableDates.length - 30)]
  ;[
    ['trendFrom', 'trendTo', 'trendFrom', 'trendTo'],
    ['tagTrendFrom', 'tagTrendTo', 'tagTrendFrom', 'tagTrendTo'],
    ['apTrendFrom', 'apTrendTo', 'apTrendFrom', 'apTrendTo'],
    ['atTrendFrom', 'atTrendTo', 'atTrendFrom', 'atTrendTo']
  ].forEach(([fromId, toId]) => {
    setInputValue(fromId, document.getElementById(fromId)?.value || trendDef)
    setInputValue(toId, document.getElementById(toId)?.value || defDate)
  })
  trendFrom = document.getElementById('trendFrom')?.value || ''
  trendTo = document.getElementById('trendTo')?.value || ''
  tagTrendFrom = document.getElementById('tagTrendFrom')?.value || ''
  tagTrendTo = document.getElementById('tagTrendTo')?.value || ''
  apTrendFrom = document.getElementById('apTrendFrom')?.value || ''
  apTrendTo = document.getElementById('apTrendTo')?.value || ''
  atTrendFrom = document.getElementById('atTrendFrom')?.value || ''
  atTrendTo = document.getElementById('atTrendTo')?.value || ''
}

function setInputValue(id, value) {
  const el = document.getElementById(id)
  if (el && !el.value) el.value = value
}

function filteredRecords() {
  let records = allRecords
  if (dateFrom) records = records.filter(item => item.date >= dateFrom)
  if (dateTo) records = records.filter(item => item.date <= dateTo)
  return records
}

function syncQueryAnalysisContext() {
  const dates = dashRecords.map(record => record.date).sort()
  aiStore.setQueryAnalysisContext(dates.length ? { from: dateFrom || dates[0], to: dateTo || dates.at(-1), days: dates.length } : null)
}

function recordsInRange(from, to) {
  let records = allRecords
  if (from) records = records.filter(item => item.date >= from)
  if (to) records = records.filter(item => item.date <= to)
  return records
}

function cleanRecordKeys(record) {
  const tagKeys = ['tag_dist_all', 'tag_dist_active', 'tag_dist_semantic', 'channel_dist', 'source_dist', 'product_dist', 'medium_dist', 'turn_distribution']
  tagKeys.forEach(key => {
    const dist = record[key]
    if (!dist || typeof dist !== 'object') return
    const cleaned = {}
    Object.entries(dist).forEach(([name, value]) => {
      const cleanName = name.trim()
      cleaned[cleanName] = (cleaned[cleanName] || 0) + value
    })
    record[key] = cleaned
  })
  return record
}

function renderDashboardKPI(records) {
  const sumTotal = records.reduce((sum, item) => sum + (item.total || 0), 0)
  const uniqueUsers = rollingDistinctCount(records, rollingIdentityIndex, 'users')
  const uniqueSessions = rollingDistinctCount(records, rollingIdentityIndex, 'sessions')
  const rating = { good_cs: 0, good_native: 0, bad_cs: 0, bad_native: 0 }
  records.forEach(item => {
    const current = item.rating || {}
    Object.keys(rating).forEach(key => { rating[key] += current[key] || 0 })
  })
  setText('dk-total', fmtNum(sumTotal))
  setText('dk-yday', records.length ? fmtNum(allRecords[allRecords.length - 1]?.total || 0) : '—')
  setText('dk-users', uniqueUsers == null ? '—' : fmtNum(uniqueUsers))
  setText('dk-sessions', uniqueSessions == null ? '—' : fmtNum(uniqueSessions))
  identityCoverage.value = records.length > 1 && (uniqueUsers == null || uniqueSessions == null)
    ? '所选日期包含缺少 UID／对话明细的历史数据，无法跨天精确去重；总用户数和总对话数暂不显示'
    : ''
  const ratedDays = records.filter(item => item.rating).length
  ratingCoverage.value = ratedDays === records.length ? ''
    : ratedDays ? `所选日期中仅 ${ratedDays}/${records.length} 天提供评价字段，好评与差评只累计这些日期`
      : '所选日期的原始文件没有评价字段，好评与差评暂无法统计'
  setText('dk-gcs', ratedDays ? fmtNum(rating.good_cs) : '—')
  setText('dk-gn', ratedDays ? fmtNum(rating.good_native) : '—')
  setText('dk-bcs', ratedDays ? fmtNum(rating.bad_cs) : '—')
  setText('dk-bn', ratedDays ? fmtNum(rating.bad_native) : '—')
}

function renderDashboardCharts(records) {
  const merged = mergedDashboardRecord(records)
  const theme = chartTheme()
  const sceneAll = mergeSceneDistribution(records, 'scene_dist_all')
  const sceneSemantic = mergeSceneDistribution(records, 'scene_dist_semantic')
  const sceneActivity = mergeSceneDistribution(records, 'scene_dist_active_no_activity')
  sceneCoverage.value = sceneAll.readyRecords && sceneAll.missingRecords
    ? `仅统计 ${sceneAll.readyRecords} 个已重算日期；另有 ${sceneAll.missingRecords} 个日期缺少五场景数据`
    : ''
  sceneAllStatus.value = sceneChartStatus(sceneAll)
  sceneSemanticStatus.value = sceneChartStatus(sceneSemantic)
  sceneActivityStatus.value = sceneActivity.readyRecords && !sceneActivity.missingRecords
    ? Object.keys(sceneActivity.distribution).length ? '' : '当前日期没有去活动 Query 数据'
    : '去活动 Query 统计未就绪，需完整活动配置覆盖后重算'
  if (records.some(item => item.scene_stats_status === 'rules_only')) {
    sceneCoverage.value = `${sceneCoverage.value ? sceneCoverage.value + '；' : ''}最近日期仅有静态规则试算，完整活动入口配置接入后需复算`
  }
  queryTypeStatus.value = records.some(item => item.daily_query_type && Object.keys(item.daily_query_type).length) ? '' : 'Query 类型数据暂缺'
  productStatus.value = Object.keys(merged.product_dist).length ? '' : '当前日期没有可识别的商品咨询'
  if (!sceneAllStatus.value) donutChart('cTagAll', sceneAll.distribution, true, theme)
  else dashCharts.cTagAll?.clear()
  if (!sceneSemanticStatus.value) donutChart('cTagSem', sceneSemantic.distribution, true, theme)
  else dashCharts.cTagSem?.clear()
  donutChannel('cChannel', merged.channel_dist, theme)
  renderTag3Current(merged)
  renderDailyVolume(recordsInRange(trendFrom, trendTo), theme)
  renderTagTrend(recordsInRange(tagTrendFrom, tagTrendTo), theme)
  renderInteractionChart()
  renderApTrend(recordsInRange(apTrendFrom, apTrendTo), theme)
  renderAtTrend(recordsInRange(atTrendFrom, atTrendTo), theme)
  renderHotCurrent(merged)
  renderDistributionCharts(records, theme)
  renderBuDistribution(records, theme)
  hbarChart('cProduct', merged.product_dist, CHART_COLORS.blueMid, theme, 100)
}

function buColor(name) {
  return BU_COLORS[name] || CHART_COLORS.slate
}

function renderBuDistribution(records, theme) {
  const result = mergeBuDistribution(records, buMode.value)
  const total = Object.values(result.distribution).reduce((sum, count) => sum + count, 0)
  buStatus.value = !result.readyRecords ? '所选日期暂无 BU 分类数据'
    : !total ? '当前范围没有符合 BU 分析口径的 Query' : ''
  buCoverage.value = result.missingRecords && result.readyRecords
    ? `已统计 ${result.readyRecords}/${records.length} 个日期的 BU 数据` : ''
  buIncludedCount.value = total
  buBreakdown.value = Object.entries(result.distribution)
    .sort(([a], [b]) => (BU_ORDER.indexOf(a) + 1 || 99) - (BU_ORDER.indexOf(b) + 1 || 99))
    .map(([name, count]) => ({ name, count, share: total ? `${(count / total * 100).toFixed(1)}%` : '0%' }))
  const details = mergeBuDetails(records, buMode.value)
  buTopGroups.value = buBreakdown.value.filter(item => details[item.name]).map(item => ({
    name: item.name,
    dimensions: [['category', '大类'], ['product', '产品线'], ['query', '代表 Query']].map(([key, title]) => ({
      title,
      rows: Object.entries(details[item.name][key]).sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([name, count]) => ({ name, count }))
    }))
  }))
  if (buStatus.value) dashCharts.cBu?.clear()
  else donutChart('cBu', result.distribution, false, theme, BU_COLORS)
}

function showChartQueryExamples(field, name) {
  const covered = dashRecords.filter(record => record[field]).length
  showQueryEvidence(name, mergeQueryExamples(dashRecords, field, name), field === 'scene_query_examples' ? '主动' : '整体',
    covered < dashRecords.length ? `代表 Query 覆盖 ${covered}/${dashRecords.length} 个日期` : '')
}

async function showSceneQueryDetails(scene, mode) {
  const dates = dashRecords.map(record => record.date).sort()
  if (!dates.length) return
  const params = new URLSearchParams({ from: dates[0], to: dates[dates.length - 1], scene, mode, limit: '20' })
  try {
    const response = await fetch(`/api/pipeline/stats/scene-queries?${params}`)
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Query 明细读取失败')
    if (data.status !== 'ready') {
      showQueryEvidence(scene, [], mode, data.reason || '当前日期没有该场景的明细')
      return
    }
    const rows = data.top_queries.map(row => ({ query: row.query, count: row.count }))
    const versionNote = data.version_status === 'ready' ? '' : '；场景版本未核验或不一致'
    showQueryEvidence(scene, rows, mode, `已检索 ${data.total.toLocaleString('zh-CN')} 条分类明细；展示高频 Query，完整记录可分页查询${versionNote}`, true)
  } catch (error) {
    showQueryEvidence(scene, [], mode, error instanceof Error ? error.message : String(error))
  }
}

function showBuQueryExamples(bu, dimension, name) {
  const field = dimension === '大类' ? 'category_queries' : 'product_queries'
  const details = mergeBuDetails(dashRecords, buMode.value)
  const counts = details[bu]?.[field]?.[name] || {}
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([query, count]) => ({ query, count }))
  showQueryEvidence(`${bu} / ${name === '未细分' ? '产品线未识别' : name}`, rows, distributionModeLabel(buMode.value), buCoverage.value)
}

function showQueryEvidence(title, rows, mode, coverage = '', exact = false) {
  const dates = dashRecords.map(record => record.date).sort()
  const dateRange = dates.length ? `${dates[0]} 至 ${dates[dates.length - 1]}` : '当前范围无数据'
  aiStore.showQueryEvidence({ title, rows, mode, dateRange, coverage, exact })
}

function renderDistributionCharts(records, theme) {
  const source = distributionForMode(records, 'source', sourceMode.value)
  const medium = distributionForMode(records, 'medium', mediumMode.value)
  sourceMock.value = source.mock
  mediumMock.value = medium.mock
  sourceStatus.value = Object.values(source.distribution).some(Boolean) ? '' : '当前范围没有来源数据'
  mediumStatus.value = Object.values(medium.distribution).some(Boolean) ? '' : '当前范围没有终端数据'
  if (!sourceStatus.value) hbarChart('cSource', source.distribution, CHART_COLORS.purple, theme, 100)
  else dashCharts.cSource?.clear()
  if (!mediumStatus.value) hbarChart('cMedium', medium.distribution, CHART_COLORS.green, theme, 100)
  else dashCharts.cMedium?.clear()
}

function sceneChartStatus(result) {
  if (!result.readyRecords) return '五场景统计未就绪，需用原始 Query 重新标注并统计'
  if (!Object.keys(result.distribution).length) return '当前日期没有五场景 Query 数据'
  return ''
}

function mergedDashboardRecord(records) {
  const merged = {
    scene3_dist_semantic: {},
    scene3_dist_active_no_activity: {},
    channel_dist: {},
    product_dist: {},
    hot_queries_top20: { all: [], active: [], passive: [] }
  }
  mergeDist(records, merged.channel_dist, 'channel_dist')
  mergeDist(records, merged.product_dist, 'product_dist')
  mergeDist(records.filter(item => hasSceneMetric(item, 'scene3_dist_semantic')), merged.scene3_dist_semantic, 'scene3_dist_semantic')
  mergeDist(records.filter(item => hasSceneMetric(item, 'scene3_dist_active_no_activity')), merged.scene3_dist_active_no_activity, 'scene3_dist_active_no_activity')
  merged.hot_queries_top20 = mergeHotQueries(records)
  return merged
}

function mergeDist(records, target, key) {
  records.forEach(item => {
    Object.entries(item[key] || {}).forEach(([name, value]) => {
      const cleanName = name.trim()
      target[cleanName] = (target[cleanName] || 0) + value
    })
  })
}

function mergeHotQueries(records) {
  const maps = { all: {}, active: {}, passive: {} }
  records.forEach(item => {
    const hot = item.hot_queries_top20 || {}
    ;['all', 'active', 'passive'].forEach(mode => {
      ;(hot[mode] || []).forEach(row => {
        if (!row.query) return
        maps[mode][row.query] = (maps[mode][row.query] || 0) + row.count
      })
    })
  })
  return Object.fromEntries(Object.entries(maps).map(([mode, map]) => [
    mode,
    Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([query, count]) => ({ query, count }))
  ]))
}

function chartTheme() {
  return {
    backgroundColor: 'transparent',
    textStyle: { color: '#646a73' },
    legend: CHART_LEGEND,
    tooltip: { backgroundColor: '#fff', borderColor: '#e5e6eb', borderWidth: 1, textStyle: { color: '#1f2329', fontSize: 12 }, extraCssText: 'box-shadow:0 4px 12px rgba(0,0,0,.08)' }
  }
}

function sceneDisplayName(name) {
  return SCENE_ORDER.includes(name) ? name.slice(name.indexOf(' ') + 1) : name
}

function donutChart(id, data, useTagColor, theme, colorMap = null) {
  const chart = dashCharts[id]
  if (!chart) return
  const names = Object.keys(data || {}).sort((a, b) => {
    const ai = SCENE_ORDER.indexOf(a)
    const bi = SCENE_ORDER.indexOf(b)
    return ai < 0 && bi < 0 ? 0 : ai < 0 ? 1 : bi < 0 ? -1 : ai - bi
  })
  chart.setOption({
    ...theme,
    tooltip: { ...theme.tooltip, trigger: 'item', formatter: '{b}<br/>{c} ({d}%)' },
    legend: { ...CHART_LEGEND, type: 'scroll', formatter: name => useTagColor ? sceneDisplayName(name) : name },
    series: [{
      type: 'pie',
      radius: ['40%', '68%'],
      center: ['50%', '44%'],
      padAngle: 1.5,
      itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
      data: names.map((name, index) => ({ name, value: data[name], itemStyle: { color: colorMap?.[name] || (useTagColor ? tagColor(name) : PALETTE[index % PALETTE.length]) } })),
      label: { color: '#646a73', fontSize: 12, formatter: params => `${useTagColor ? sceneDisplayName(params.name) : params.name}\n${params.percent}%` }
    }]
  })
}

function donutChannel(id, data, theme) {
  donutChart(id, data, false, theme)
}

function hbarChart(id, data, color, theme, left) {
  const chart = dashCharts[id]
  if (!chart) return
  const sorted = Object.entries(data || {}).sort((a, b) => b[1] - a[1]).slice(0, 20)
  const names = sorted.map(item => item[0]).reverse()
  const values = sorted.map(item => item[1]).reverse()
  chart.setOption({
    ...theme,
    tooltip: { ...theme.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: left || 170, right: 16, top: 4, bottom: 20 },
    xAxis: { type: 'value', axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: '#e5e6eb', type: 'dashed' } }, axisLabel: { color: '#8f959e', fontSize: 11 } },
    yAxis: { type: 'category', data: names, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#646a73', fontSize: 12, width: (left || 170) - 24, overflow: 'truncate', formatter: name => id === 'cTag3' ? name.split(' / ').at(-1) : name } },
    series: [{ type: 'bar', data: values, itemStyle: { color: barGradient(color), borderRadius: [0, 3, 3, 0] }, barWidth: '55%' }]
  })
}

function renderTag3Current(record) {
  if (tag3Mode === 'noactivity' && sceneActivityStatus.value) {
    dashCharts.cTag3?.clear()
    return
  }
  const data = tag3Mode === 'noactivity' ? record.scene3_dist_active_no_activity : record.scene3_dist_semantic
  hbarChart('cTag3', data, tag3Mode === 'noactivity' ? CHART_COLORS.green : CHART_COLORS.blue, chartTheme(), 170)
}

function renderDailyVolume(records, theme) {
  const chart = dashCharts.cDaily
  if (!chart) return
  const map = {}
  records.forEach(item => {
    Object.entries(item.daily_volume || {}).forEach(([day, value]) => {
      if (day !== '1970-01-01') map[day] = (map[day] || 0) + value
    })
  })
  const dates = Object.keys(map).sort()
  chart.setOption(lineOption(dates, [{ name: '查询量', data: dates.map(day => map[day]), color: CHART_COLORS.blue }], theme, false))
}

function renderInteractionChart() {
  const chart = dashCharts.cInteraction
  if (!chart) return
  const rows = interactionDist?.periods?.[interactionMode.value] || []
  interactionStatus.value = rows.length ? '' : '过滤后人均交互数据暂缺，需从 Query 明细按 UID 去重统计'
  if (!rows.length) return chart.clear()
  chart.setOption({
    ...chartTheme(),
    tooltip: { ...chartTheme().tooltip, trigger: 'axis', formatter: params => {
      const item = rows[params[0]?.dataIndex]
      if (!item) return ''
      return `${item.period}<br/>过滤后 Query：${Number(item.queries).toLocaleString()}<br/>独立 UID：${Number(item.users).toLocaleString()}<br/>人均交互：${item.value == null ? '无有效 UID' : Number(item.value).toFixed(2) + ' 次'}<br/>覆盖日期：${item.covered_days} 天`
    } },
    grid: { left: 54, right: 22, top: 28, bottom: interactionMode.value === 'day' ? 68 : 42 },
    xAxis: { type: 'category', data: rows.map(item => item.period), axisLabel: { color: '#8f959e', fontSize: 10, hideOverlap: true }, axisTick: { show: false } },
    yAxis: { type: 'value', name: '次/人', nameTextStyle: { color: '#8f959e', fontSize: 10 }, min: 0, axisLabel: { color: '#8f959e', fontSize: 10 }, splitLine: { lineStyle: { color: '#e5e6eb', type: 'dashed' } } },
    dataZoom: interactionMode.value === 'day' && rows.length > 30 ? [{ type: 'inside', startValue: rows.length - 30, endValue: rows.length - 1 }, { type: 'slider', height: 12, bottom: 12, startValue: rows.length - 30, endValue: rows.length - 1 }] : [],
    series: [{ type: 'line', name: '人均交互次数', data: rows.map(item => item.value), connectNulls: false, smooth: false, symbol: 'circle', symbolSize: 6, lineStyle: { color: CHART_COLORS.blue, width: 2 }, itemStyle: { color: CHART_COLORS.blue } }]
  }, true)
}

function renderApTrend(records, theme) {
  const chart = dashCharts.cApTrend
  if (!chart) return
  const map = {}
  const availableTypes = new Set()
  records.forEach(item => {
    Object.entries(item.daily_query_type || {}).forEach(([day, dist]) => {
      map[day] ||= {}
      Object.entries(dist).forEach(([key, value]) => {
        if (!(key in AP_COLOR)) return
        availableTypes.add(key)
        map[day][key] = (map[day][key] || 0) + value
      })
    })
  })
  const dates = Object.keys(map).sort()
  chart.setOption(lineOption(dates, Object.keys(AP_COLOR).filter(key => availableTypes.has(key)).map(key => ({ name: key, data: dates.map(day => map[day][key] || 0), color: AP_COLOR[key] })), theme, true))
}

function lineOption(dates, series, theme, legend) {
  return {
    ...theme,
    tooltip: { ...theme.tooltip, trigger: 'axis' },
    legend: legend ? { ...CHART_LEGEND, type: 'scroll' } : undefined,
    grid: { left: 64, right: 16, top: 16, bottom: legend ? 54 : 24 },
    xAxis: { type: 'category', data: dates, axisLine: { lineStyle: { color: '#dee0e3' } }, axisTick: { show: false }, axisLabel: { color: '#8f959e', fontSize: 9 } },
    yAxis: { type: 'value', axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: '#e5e6eb', type: 'dashed' } }, axisLabel: { color: '#8f959e', fontSize: 9, formatter: value => value >= 10000 ? (value / 10000).toFixed(0) + '万' : value } },
    series: series.map(item => ({
      name: item.name,
      type: 'line',
      data: item.data,
      smooth: true,
      symbol: 'circle',
      symbolSize: 5,
      lineStyle: { color: item.color, width: 1.5 },
      itemStyle: { color: item.color, borderColor: '#fff', borderWidth: 1.5 },
      areaStyle: legend ? undefined : { color: areaGradient(item.color) }
    }))
  }
}

function renderTagTrend(records, theme) {
  renderStacked('cTagTrend', records.filter(item => hasSceneMetric(item, 'scene_dist_all')), 'scene_dist_all', theme)
}

function renderAtTrend(records, theme) {
  const chart = dashCharts.cAtTrend
  if (!chart) return
  sceneActivityTrendStatus.value = activityTrendReadiness(records)
  if (sceneActivityTrendStatus.value) {
    chart.clear()
    return
  }
  const dateMap = {}
  records.forEach(item => {
    Object.entries(item.scene_stats_status === 'ready' ? item.daily_active_scene_no_activity || {} : {}).forEach(([day, dist]) => {
      dateMap[day] ||= {}
      Object.entries(dist).forEach(([tag, count]) => { dateMap[day][tag] = (dateMap[day][tag] || 0) + count })
    })
  })
  renderStackedMap(chart, dateMap, theme)
}

function renderStacked(id, records, key, theme) {
  const chart = dashCharts[id]
  if (!chart) return
  const dateMap = {}
  records.forEach(item => {
    const day = item.date
    dateMap[day] ||= {}
    Object.entries(item[key] || {}).forEach(([tag, count]) => { dateMap[day][tag] = (dateMap[day][tag] || 0) + count })
  })
  renderStackedMap(chart, dateMap, theme)
}

function renderStackedMap(chart, dateMap, theme) {
  const dates = Object.keys(dateMap).sort()
  const tagSet = new Set()
  Object.values(dateMap).forEach(dist => Object.keys(dist).forEach(tag => tagSet.add(tag)))
  const tags = SCENE_ORDER.filter(tag => tagSet.has(tag))
  chart.setOption({
    ...theme,
    tooltip: { ...theme.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true },
    legend: { ...CHART_LEGEND, type: 'scroll' },
    grid: { left: 64, right: 16, top: 12, bottom: 54 },
    xAxis: { type: 'category', data: dates, axisLine: { lineStyle: { color: '#dee0e3' } }, axisTick: { show: false }, axisLabel: { color: '#8f959e', fontSize: 9 } },
    yAxis: { type: 'value', axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: '#e5e6eb', type: 'dashed' } }, axisLabel: { color: '#8f959e', fontSize: 9, formatter: value => value >= 10000 ? (value / 10000).toFixed(0) + '万' : value } },
    series: tags.map(tag => ({ name: tag, type: 'bar', stack: 't', itemStyle: { color: tagColor(tag) }, data: dates.map(day => (dateMap[day] || {})[tag] || 0) }))
  })
}

function renderHotCurrent(record) {
  const hot = record.hot_queries_top20 || {}
  const rows = hotMode === 'passive' ? hot.passive || [] : hotMode === 'all' ? hot.all || [] : hot.active || []
  const body = document.getElementById('hot-table-body')
  if (!body) return
  body.innerHTML = rows.slice(0, 10).map((row, index) => {
    const count = row.count >= 10000 ? (row.count / 10000).toFixed(1) + '万' : Number(row.count || 0).toLocaleString()
    const safeQuery = String(row.query || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
    return `<tr style="border-bottom:1px solid var(--border-light)"><td style="padding:8px 10px;color:${index < 3 ? 'var(--orange)' : 'var(--text-tertiary)'};font-weight:${index < 3 ? '600' : '400'};text-align:center">${index + 1}</td><td style="padding:8px 10px;max-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${safeQuery}">${safeQuery}</td><td style="padding:8px 10px;color:var(--primary);text-align:right;font-size:10px">${count}</td></tr>`
  }).join('')
}

function buildFallbackRecords() {
  return ['2026-06-10', '2026-06-11', '2026-06-12', '2026-06-13', '2026-06-14', '2026-06-15', '2026-06-16'].map((date, index) => sampleRecord(date, index))
}

function sampleRecord(date, index) {
  const total = 180000 + index * 14200
  const active = Math.round(total * 0.68)
  const passive = total - active
  const tagAll = split(total, { 电商: 0.32, 服务: 0.22, 会员: 0.16, 门店: 0.09, 咨询: 0.08, 其他: 0.08, 多模态: 0.05 })
  const tagSem = split(active, { 电商: 0.36, 服务: 0.2, 会员: 0.17, 门店: 0.08, 咨询: 0.07, 其他: 0.06, 多模态: 0.06 })
  return {
    date,
    total,
    total_users: Math.round(total * 0.24),
    total_sessions: Math.round(total * 0.21),
    rating: { good_cs: 8200 + index * 420, good_native: 7600 + index * 380, bad_cs: 1100 + index * 80, bad_native: 760 + index * 60 },
    tag_dist_all: tagAll,
    tag_dist_semantic: tagSem,
    channel_dist: split(total, { 主动: 0.58, 被动: 0.31, 口令活动: 0.11 }),
    source_dist: split(total, { 首页搜索: 0.34, 商品详情: 0.22, 订单页: 0.15, 活动页: 0.13, 售后页: 0.09, 其他: 0.07 }),
    product_dist: split(total, { 'ThinkPad X9': 0.18, 'YOGA Air 14': 0.15, '拯救者 R7000P': 0.13, '小新 Pro14': 0.11, 'ThinkPad P14s': 0.09, 其他商品: 0.34 }),
    medium_dist: split(total, { iOS: 0.36, Android: 0.34, PC: 0.18, 小程序: 0.12 }),
    tag3_dist_top20_semantic: split(active, { 商品参数: 0.14, 售后进度: 0.12, 优惠券: 0.1, 门店地址: 0.08, 订单查询: 0.08, 会员权益: 0.07, 驱动下载: 0.07, 活动规则: 0.06, 发票服务: 0.05, 其他: 0.23 }),
    tag3_dist_top20_no_kouling: split(total, { 商品参数: 0.16, 售后进度: 0.13, 优惠券: 0.11, 门店地址: 0.08, 订单查询: 0.08, 会员权益: 0.06, 驱动下载: 0.06, 活动规则: 0.05, 发票服务: 0.05, 其他: 0.22 }),
    daily_volume: { [date]: total },
    daily_active_passive: { [date]: { 主动: active, 被动: passive, 口令活动: Math.round(total * 0.08) } },
    daily_active_tag: { [date]: tagSem },
    hot_queries_top20: {
      all: hotRows(index, 'all'),
      active: hotRows(index, 'active'),
      passive: hotRows(index, 'passive')
    }
  }
}

function split(total, weights) {
  return Object.fromEntries(Object.entries(weights).map(([key, weight]) => [key, Math.round(total * weight)]))
}

function hotRows(index, mode) {
  const rows = [
    ['ThinkPad X1 Carbon 和 X1 Nano 区别', 3600, 'active'],
    ['联想小新 Pro14 优惠券怎么领', 3100, 'active'],
    ['订单什么时候发货', 2860, 'passive'],
    ['附近联想门店地址', 2540, 'active'],
    ['拯救者 R7000P 是否支持扩展内存', 2180, 'active'],
    ['驱动下载入口在哪里', 2040, 'passive'],
    ['ThinkBook 14+ 适合办公吗', 1910, 'active'],
    ['会员积分怎么兑换', 1760, 'active'],
    ['发票在哪里开', 1620, 'passive'],
    ['售后维修进度怎么查', 1480, 'passive'],
    ['YOGA Air 14 续航多久', 1360, 'active'],
    ['联想企业采购入口', 1240, 'active']
  ]
  return rows
    .filter(row => mode === 'all' || row[2] === mode)
    .map(([query, count]) => ({ query, count: count + index * 37 }))
}

function tagColor(name) {
  return TAG_COLORS[name] || PALETTE[Math.max(0, Object.keys(TAG_COLORS).indexOf(name)) % PALETTE.length]
}

function barGradient(color) {
  if (!window.echarts?.graphic) return color
  return new window.echarts.graphic.LinearGradient(0, 0, 1, 0, [
    { offset: 0, color: softenColor(color, 0.28) },
    { offset: 1, color }
  ])
}

function areaGradient(color) {
  if (!window.echarts?.graphic) return color
  return new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: hexToRgba(color, 0.16) },
    { offset: 1, color: hexToRgba(color, 0) }
  ])
}

function softenColor(hex, mix) {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  const mixed = rgb.map(value => Math.round(value + (255 - value) * mix))
  return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`
}

function hexToRgba(hex, alpha) {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`
}

function hexToRgb(hex) {
  const clean = String(hex).replace('#', '')
  if (clean.length !== 6) return null
  return [0, 2, 4].map(index => parseInt(clean.slice(index, index + 2), 16))
}

function fmtNum(value) {
  const number = Number(value) || 0
  if (number >= 100000000) return (number / 100000000).toFixed(1).replace(/\.0$/, '') + '亿'
  if (number >= 10000) return (number / 10000).toFixed(1).replace(/\.0$/, '') + '万'
  return number.toLocaleString()
}

function setText(id, value) {
  const el = document.getElementById(id)
  if (el) el.textContent = value
}

function activePillStyle(paddingX) {
  return `padding:3px ${paddingX};border-radius:4px;font-size:10px;cursor:pointer;color:var(--primary);background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06)`
}

function inactivePillStyle(paddingX) {
  return `padding:3px ${paddingX};border-radius:4px;font-size:10px;cursor:pointer;color:var(--text-tertiary)`
}
</script>

<style scoped>
.keyword-search-card { margin-top: 16px; }
.keyword-preview-button { font-size: 12px; padding: 4px 12px; }
.keyword-search-form { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.keyword-search-form label { color: var(--color-text-secondary); font-size: 13px; }
.keyword-search-form input { flex: 1; min-width: 180px; max-width: 360px; padding: 8px 12px; border: 1px solid var(--color-border); border-radius: 8px; background: var(--color-surface); color: var(--color-text); font-size: 13px; }
.keyword-search-form input:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.keyword-search-note { margin: 12px 0 0; color: var(--color-text-secondary); font-size: 12px; }
.keyword-preview-notice { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 16px; padding: 8px 12px; border: 1px solid var(--color-border-subtle); border-radius: 8px; background: var(--color-warning-bg); color: var(--color-warning); font-size: 12px; }
.keyword-preview-notice strong { font-size: 12px; }
.keyword-result-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 16px; }
.keyword-result-summary > div { min-width: 0; padding: 12px; border: 1px solid var(--color-border-subtle); border-radius: 8px; background: var(--color-surface); }
.keyword-result-summary span { display: block; color: var(--color-text-secondary); font-size: 12px; }
.keyword-result-summary strong { display: block; margin-top: 4px; color: var(--color-text); font-size: 16px; overflow-wrap: anywhere; }
.keyword-search-table-wrap { overflow-x: auto; margin-top: 16px; }
.keyword-search-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.keyword-search-table th, .keyword-search-table td { padding: 8px 12px; border-bottom: 1px solid var(--color-border-subtle); text-align: left; }
.keyword-search-table th:last-child, .keyword-search-table td:last-child { text-align: right; }
.keyword-search-table td:first-child { color: var(--color-text-secondary); width: 64px; }
.keyword-search-table td:last-child { min-width: 120px; }
.keyword-frequency { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.keyword-frequency-track { display: block; width: 88px; height: 6px; border-radius: 4px; background: var(--color-bg-muted); overflow: hidden; }
.keyword-frequency-track i { display: block; height: 100%; border-radius: 4px; background: var(--color-primary); }
@media (max-width: 900px) {
  .keyword-result-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.unified-overview-header { margin-bottom: 16px; }
.distribution-tabs { display:flex; gap:4px; margin-left:auto; padding:4px; border-radius:8px; background:var(--bg); }
.distribution-tabs button { padding:4px 8px; border:0; border-radius:4px; background:transparent; color:var(--text-tertiary); font-size:12px; cursor:pointer; }
.distribution-tabs button.selected { background:var(--color-surface); color:var(--primary); box-shadow:var(--shadow); }
.distribution-mock { margin-left:8px; color:var(--color-warning); font-size:12px; font-weight:400; }
.interaction-note { padding:0 16px 12px; color:var(--text-tertiary); font-size:12px; }
.query-header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.bu-top-groups { display: grid; gap: 16px; margin-top: 16px; }
.bu-top-group { border-top: 1px solid var(--color-border); padding-top: 12px; }
.bu-top-group h3 { margin: 0 0 12px; font-size: 16px; }
.bu-top-columns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.bu-top-columns h4 { margin: 0 0 8px; font-size: 13px; }
.bu-top-row { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; font-size: 12px; }
.bu-top-row span { overflow-wrap: anywhere; }
.bu-unidentified-button { border: 0; padding: 0; background: none; color: var(--color-primary); text-align: left; cursor: pointer; font: inherit; }
.bu-unidentified-queries { margin-top: 12px; padding: 12px; border-radius: 8px; background: var(--color-bg); }
@media (max-width: 900px) { .bu-top-columns { grid-template-columns: 1fr; } }
.query-date-field { display: flex; align-items: center; gap: 4px; height: 28px; box-sizing: border-box; padding: 0 8px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); }
.query-date-field:focus-within { border-color: var(--color-primary); box-shadow: var(--focus-ring); }
.scene-chart { position: relative; min-height: 300px; }
.scene-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; color: var(--text-tertiary); font-size: 12px; text-align: center; background: var(--color-surface); }
.scene-history-error { margin-bottom: 16px; padding: 8px 12px; color: var(--text-secondary); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); font-size: 12px; }
.bu-distribution-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, .8fr); gap: 24px; align-items: center; }
.bu-distribution-detail { padding: 8px 16px 12px 0; color: var(--text-secondary); font-size: 13px; }
.bu-distribution-total { margin-bottom: 20px; font-size: 14px; }
.bu-distribution-total strong { margin: 0 4px; color: var(--color-primary); font-size: 18px; }
.bu-distribution-row { display: grid; grid-template-columns: 1fr 90px 70px; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--color-border); }
.bu-distribution-row strong { color: var(--text-primary); text-align: right; }
.bu-distribution-row > span:nth-child(2) { text-align: right; font-variant-numeric: tabular-nums; }
.bu-distribution-name { display: inline-flex; align-items: center; gap: 8px; }
.bu-distribution-name i { width: 8px; height: 8px; flex: none; border-radius: 4px; }
.bu-distribution-coverage { margin-top: 12px; color: var(--text-tertiary); font-size: 12px; }
@media (max-width: 900px) { .bu-distribution-layout { grid-template-columns: 1fr; gap: 0; } .bu-distribution-detail { padding: 0 12px 16px; } }
</style>

<style>
/* Query analysis follows the legacy Operations dashboard's visual rhythm. */
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native {
  font-family: "Source Han Sans CN", "PingFang SC", "Microsoft YaHei", sans-serif;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .unified-overview-header {
  margin-bottom: 24px;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .content-page-header__title {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.3;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .content-page-header__description {
  margin-top: 8px;
  font-size: 16px;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-header-actions {
  gap: 8px;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-date-field {
  height: 40px;
  padding: 0 8px;
  border-color: var(--color-border);
  border-radius: 8px;
  background: var(--color-surface);
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-date-field > span {
  display: none;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-date-field input {
  width: 154px !important;
  padding: 4px !important;
  border: 0 !important;
  background: transparent;
  color: var(--color-text-secondary);
  font-family: inherit !important;
  font-size: 14px !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-header-actions > .btn {
  height: 40px;
  padding: 0 12px !important;
  border-radius: 8px !important;
  font-size: 13px !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-grid {
  gap: 16px;
  margin-bottom: 0;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-card {
  min-height: 138px;
  padding: 24px 20px;
  background: var(--color-surface) !important;
  border: 1px solid var(--color-border-subtle);
  border-radius: 12px;
  box-shadow: none;
  justify-content: flex-start;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-card::before {
  height: 4px;
  background: var(--color-primary) !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-label {
  display: flex;
  align-items: center;
  min-height: 20px;
  margin-bottom: 12px;
  color: var(--color-text-secondary);
  font-size: 14px;
  white-space: nowrap;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-label::before {
  content: "";
  width: 8px;
  height: 8px;
  margin-right: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--color-primary);
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-card:nth-child(2) .kpi-label::before { background: var(--color-success); }
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-card:nth-child(3) .kpi-label::before { background: var(--color-warning); }
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-card:nth-child(4) .kpi-label::before { background: var(--color-purple); }
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-value {
  font-size: 30px !important;
  line-height: 1.2;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .grid-2 {
  gap: 24px;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .card {
  padding: 24px;
  border: 1px solid var(--color-border-subtle);
  border-radius: 12px;
  background: var(--color-surface);
  box-shadow: none;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .card-header {
  min-height: 30px;
  margin-bottom: 12px;
  padding-bottom: 0;
  border-bottom: 0;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .card-header::before {
  display: none;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .card-title {
  color: var(--color-text);
  font-size: 20px;
  font-weight: 700;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native #cTagAll,
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native #cTagSem,
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native #cChannel,
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native #cTag3 {
  height: 420px !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-data-notes {
  margin: 8px 0 0;
  color: var(--color-text-secondary);
  font-size: 12px;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-data-notes summary {
  width: fit-content;
  cursor: pointer;
}
html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .query-data-notes > div {
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--color-surface);
}
@media (max-width: 1500px) {
  html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
  }
}
@media (max-width: 900px) {
  html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .grid-2 {
    grid-template-columns: 1fr;
  }
  html[data-product="leaibot"] body:not(.dark-mode) .pipeline-annotate-native .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
}
/* The workbench-wide data guard is intentionally overridden for this legacy dashboard. */
html[data-product="leaibot"] body:not(.dark-mode) .page-content .pipeline-annotate-native .kpi-card {
  background: var(--color-surface) !important;
  background-image: none !important;
  border-color: var(--color-border-subtle) !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .page-content .pipeline-annotate-native .kpi-card::before {
  display: block !important;
  background: var(--color-primary) !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .page-content .pipeline-annotate-native .kpi-label::before {
  display: inline-block !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .page-content .pipeline-annotate-native .card-header {
  min-height: 30px !important;
  padding-bottom: 0 !important;
  border-bottom: 0 !important;
}
html[data-product="leaibot"] body:not(.dark-mode) .page-content .pipeline-annotate-native .card-header::before {
  display: none !important;
}
</style>
