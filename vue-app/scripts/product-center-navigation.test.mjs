import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('product center exposes the three custom order and catalog pages', async () => {
  const store = await source('stores/app.ts')
  const menuItems = [...store.matchAll(/'(aiProduct\.[^']+)':\s*\{\s*label: '([^']+)',\s*path: '([^']+)'/g)]
  assert.deepEqual(menuItems.map(item => item.slice(1)), [
    ['aiProduct.governmentCustomList', '政企私定列表', '/ai-product/product-management/government-custom-list'],
    ['aiProduct.customProducts', '定制商品管理', '/ai-product/private-customization/products'],
    ['aiProduct.customModels', '机型维护', '/ai-product/private-customization/models']
  ])
  assert.match(store, /government-custom-list',\s*section: '商品管理'/)
})

test('product center routes use the existing signed-in workbench and group permission checks', async () => {
  const router = await source('router/index.ts')
  const routes = router.slice(router.indexOf('// 商品中心'), router.indexOf('// 订单管理'))
  const previews = router.slice(router.indexOf("path: '/ai-product/"), router.indexOf("path: '/',"))
  assert.match(router, /to\.path\.startsWith\('\/ai-product\/'\) && !appStore\.visibleMenus\.some/)
  assert.equal([...routes.matchAll(/meta: \{ pageId: 'aiProduct\./g)].length, 3)
  assert.equal([...previews.matchAll(/meta: governmentListMeta/g)].length, 2)
  assert.doesNotMatch(routes + previews, /public:\s*true/)
})
