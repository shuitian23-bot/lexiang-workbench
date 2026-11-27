import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import * as Vue from 'vue'
import { compileScript, compileStyle, compileTemplate, parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

const source = await readFile(new URL('../src/components/content/FilterField.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const setup = stripTypeScriptTypes(compileScript(descriptor, { id: 'filter-field-test' }).content)
  .replace(/import \{([^}]+)\} from ['"]vue['"];?/g, (_, bindings) =>
    `const {${bindings.replace(/\bas\b/g, ':')}} = Vue;`)
  .replace('export default', 'return')
const component = new Function('Vue', setup)(Vue)
const template = compileTemplate({ source: descriptor.template.content, filename: 'FilterField.vue', id: 'filter-field-test', compilerOptions: { mode: 'function' } })
assert.deepEqual(template.errors, [])
component.render = new Function('Vue', template.code)(Vue)
const style = compileStyle({ source: descriptor.styles[0].content, filename: 'FilterField.vue', id: 'filter-field-test', scoped: true })
assert.deepEqual(style.errors, [])
const rules = style.rawResult.root.nodes.filter(node => node.type === 'rule')
const render = props => renderToString(Vue.createSSRApp({ render: () => Vue.h(component, { label: '客户名称', ...props }, { default: () => Vue.h('input', { placeholder: '客户名称' }) }) }))

test('default stacked filters retain their semantic label and existing spacing', async () => {
  const html = await render({})
  assert.match(html, /^<label /)
  assert.match(html, /data-field-layout="stacked"/)
  assert.match(html, /<span class="cs-filter-field__label">客户名称<\/span>/)
  const base = rules.find(rule => /^\.cs-filter-field\[data-v-/.test(rule.selector) && !rule.selector.includes('data-field-layout'))
  assert.ok(base.nodes.some(node => node.prop === 'gap' && node.value === 'var(--space-2, 8px)'))
})

test('inset group filters retain accessible group labels and borderless contained dates', async () => {
  const html = await render({ layout: 'inset', group: true })
  assert.match(html, /^<div /)
  assert.match(html, /role="group" aria-label="客户名称"/)
  assert.match(html, /data-field-layout="inset"/)
  const dates = rules.find(rule => rule.selector.includes("data-field-layout='inset'") && rule.selector.includes("type='date'"))
  assert.ok(dates.nodes.some(node => node.prop === 'border' && node.value === '0' && node.important))
  assert.ok(dates.nodes.some(node => node.prop === 'border-radius' && node.value === '0' && node.important))
})

test('placeholder filters opt in to visually hidden labels without changing other layouts', async () => {
  const html = await render({ layout: 'placeholder' })
  assert.match(html, /^<label /)
  assert.match(html, /data-field-layout="placeholder"/)
  assert.match(html, /客户名称/)
  const placeholder = rules.filter(rule => rule.selector.includes("data-field-layout='placeholder'"))
  assert.ok(placeholder.length >= 2, 'The placeholder mode must supply scoped layout and label rules')
  const label = placeholder.find(rule => rule.selector.includes('.cs-filter-field__label'))
  assert.ok(label?.nodes.some(node => node.prop === 'clip-path' && node.value === 'inset(50%)'))
  assert.ok(label?.nodes.some(node => node.prop === 'position' && node.value === 'absolute'))
  assert.equal(placeholder.some(rule => rule.nodes.some(node => node.prop === 'display' && node.value === 'none')), false)
})
