<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { findAgreementCustomerOrder } from '@/services/customerOrders'

const route = useRoute()
const order = computed(() => findAgreementCustomerOrder(route.params.poNo))
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' })
const headline = computed(() => order.value?.contractStatus === '签署中' ? '等待签署合同' : order.value?.orderStatus)
const progress = computed(() => {
  const row = order.value
  if (!row) return []
  return [
    { title: '提交订单', time: row.orderedAt, complete: true },
    { title: '付款成功', time: row.paymentAt, complete: row.paidAmount >= row.payableAmount },
    { title: '发货', time: row.shippedAt, complete: row.shippedAt !== '—' },
    { title: '交易完成', time: '—', complete: row.orderStatus === '已完成' }
  ]
})
</script>

<template>
  <main class="sales-order-detail">
    <template v-if="order">
      <section class="order-detail-panel order-detail-summary">
        <p class="order-detail-reference">订单号：{{ order.poNo }} · 演示订单</p>
        <h1 :class="{ 'is-complete': order.orderStatus === '已完成' }">{{ headline }}</h1>
        <p class="order-detail-reference">应付金额 <strong>{{ money.format(order.payableAmount) }}</strong></p>
        <ol class="order-detail-progress" aria-label="订单进度">
          <li v-for="step in progress" :key="step.title" :class="{ 'is-complete': step.complete }">
            <span>{{ step.title }}</span>
            <small>{{ step.complete ? step.time : '未到达' }}</small>
          </li>
        </ol>
      </section>

      <div class="order-detail-panel order-detail-info">
        <section>
          <h2>收货信息</h2>
          <dl>
            <dt>采购单位</dt><dd>{{ order.purchasingUnit }}</dd>
            <dt>采购联系人</dt><dd>{{ order.buyerName }}</dd>
            <dt>收货单位</dt><dd>{{ order.deliverToName }}</dd>
            <dt>销售单位</dt><dd>{{ order.soldToName }}</dd>
            <dt>SI 名称</dt><dd>{{ order.si }}</dd>
          </dl>
        </section>
        <section>
          <h2>订单信息</h2>
          <dl>
            <dt>采购单编号（PO）</dt><dd>{{ order.poNo }}</dd>
            <dt>生产单（SO）</dt><dd>{{ order.soNo }}</dd>
            <dt>下单时间</dt><dd>{{ order.orderedAt }}</dd>
            <dt>订单类型</dt><dd>{{ order.orderType }}</dd>
            <dt>订单状态</dt><dd>{{ order.orderStatus }}</dd>
            <dt>付款时间</dt><dd>{{ order.paymentAt }}</dd>
            <dt>付款方式</dt><dd>{{ order.paymentMethod }}</dd>
            <dt>已付金额</dt><dd>{{ money.format(order.paidAmount) }}</dd>
            <dt>物流状态</dt><dd>{{ order.logisticsStatus }}</dd>
          </dl>
        </section>
        <section>
          <h2>发票信息</h2>
          <dl>
            <dt>发票类型</dt><dd>电子普通发票</dd>
            <dt>发票抬头</dt><dd>{{ order.customer }}</dd>
            <dt>纳税人识别号</dt><dd>—</dd>
            <dt>开票内容</dt><dd>商品明细</dd>
          </dl>
        </section>
      </div>

      <div class="order-detail-panel order-detail-info">
        <section>
          <h2>合同与核销</h2>
          <dl>
            <dt>合同单编号</dt><dd>{{ order.contractNo }}</dd>
            <dt>合同类型</dt><dd>{{ order.contractType }}</dd>
            <dt>合同状态</dt><dd>{{ order.contractStatus }}</dd>
            <dt>有效期</dt><dd>{{ order.validity }}</dd>
          </dl>
        </section>
        <section>
          <h2>核销信息</h2>
          <dl>
            <dt>核销状态</dt><dd>{{ order.verificationStatus }}</dd>
            <dt>核销时间</dt><dd>{{ order.verificationAt || '—' }}</dd>
            <dt>待核销金额/可核销金额</dt><dd>{{ order.verificationAmount }}</dd>
          </dl>
        </section>
        <section v-if="order.orderStatus === '下单失败'">
          <h2>失败订单处理</h2>
          <dl>
            <dt>处理状态</dt><dd>{{ order.failureStatus }}</dd>
            <dt>处理意见</dt><dd>{{ order.failureOpinion }}</dd>
            <dt>失败原因</dt><dd>{{ order.failureReason }}</dd>
          </dl>
        </section>
      </div>

      <section class="order-detail-panel">
        <h2>订单备注</h2>
        <p>{{ order.remark || '暂无用户备注' }}</p>
      </section>

      <section class="order-detail-panel">
        <h2>商品信息</h2>
        <div class="order-detail-table">
          <table aria-label="订单商品">
            <thead>
              <tr>
                <th scope="col">商品名称</th><th scope="col">物料编码</th>
                <th scope="col">单价（元）</th><th scope="col">数量</th><th scope="col">总价（元）</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{{ order.productName }}</td><td>{{ order.productCode }}</td>
                <td>{{ money.format(order.unitPrice) }}</td><td>{{ order.quantity }}</td>
                <td>{{ money.format(order.unitPrice * order.quantity) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
    <section v-else class="order-detail-panel" role="status">
      <h1>未找到订单</h1>
      <RouterLink to="/sales/customer-orders">返回客户订单管理</RouterLink>
    </section>
  </main>
</template>

<style scoped>
.sales-order-detail {
  box-sizing: border-box;
  display: grid;
  flex: 1;
  align-content: start;
  gap: var(--space-4, 16px);
  height: 100dvh;
  min-width: 0;
  max-width: 100dvw;
  overflow: auto;
  overscroll-behavior: contain;
  padding: var(--space-4, 16px);
  background: var(--color-bg-subtle);
  color: var(--color-text);
  font-size: var(--text-sm, 13px);
}
.order-detail-panel {
  min-width: 0;
  padding: var(--space-6, 24px);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}
.order-detail-panel h1, .order-detail-panel h2 {
  margin: 0 0 var(--space-3, 12px);
  font-weight: 600;
}
.order-detail-panel h1 { font-size: var(--text-xl, 24px); }
.order-detail-panel h2 { font-size: var(--text-base, 14px); }
.order-detail-summary h1 {
  margin-top: var(--space-4, 16px);
  color: var(--color-primary);
}
.order-detail-summary h1.is-complete { color: var(--color-success); }
.order-detail-panel p { margin: 0; }
.order-detail-reference { color: var(--color-text-secondary); }
.order-detail-reference strong {
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
}
.order-detail-progress, .order-detail-info {
  display: grid;
  gap: var(--space-4, 16px);
}
.order-detail-progress {
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  margin: var(--space-6, 24px) 0 0;
  padding: 0;
  list-style: none;
}
.order-detail-progress li {
  display: grid;
  gap: var(--space-1, 4px);
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border-top: 2px solid var(--color-border);
  color: var(--color-text-secondary);
}
.order-detail-progress li.is-complete {
  border-color: var(--color-primary);
  color: var(--color-primary);
}
.order-detail-info { grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
.order-detail-info section { min-width: 0; }
.order-detail-info dl {
  display: grid;
  grid-template-columns: minmax(92px, max-content) minmax(0, 1fr);
  gap: var(--space-2, 8px);
  margin: 0;
}
.order-detail-info dt { color: var(--color-text-secondary); }
.order-detail-info dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.order-detail-table { overflow: auto; }
.order-detail-table table {
  width: 100%;
  min-width: 530px;
  border-collapse: collapse;
  text-align: left;
}
.order-detail-table th, .order-detail-table td {
  padding: var(--space-3, 12px);
  border-bottom: 1px solid var(--color-border-subtle);
}
.order-detail-table th {
  background: var(--color-bg-subtle);
  color: var(--color-text-secondary);
  font-weight: 500;
}
</style>
