import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateTourLayout, intersectRects } from './tourGeometry.js'

const viewport = { left: 0, top: 0, width: 1000, height: 700 }
const panel = { width: 320, height: 200 }

test('keeps a bottom bubble beside a central target', () => {
  const layout = calculateTourLayout({ left: 450, top: 200, width: 100, height: 40 }, viewport, panel)
  assert.equal(layout.placement, 'bottom')
  assert.deepEqual(layout.panel, { left: 340, top: 258, width: 320, height: 200 })
  assert.equal(layout.arrowVisible, true)
})

test('flips a bottom preference above a target near the viewport bottom', () => {
  const layout = calculateTourLayout({ left: 450, top: 640, width: 100, height: 40 }, viewport, panel)
  assert.equal(layout.placement, 'top')
  assert.equal(layout.panel.top, 422)
})

test('flips a left preference to the right and keeps the arrow at the target', () => {
  const layout = calculateTourLayout({ left: 4, top: 300, width: 80, height: 40 }, viewport, panel, 'left')
  assert.equal(layout.placement, 'right')
  assert.equal(layout.panel.left, 102)
  assert.equal(layout.arrowOffset, 100)
})

test('clamps a bubble and sequence marker inside a narrow viewport', () => {
  const layout = calculateTourLayout(
    { left: 280, top: 10, width: 35, height: 30 },
    { left: 0, top: 0, width: 320, height: 568 },
    panel
  )
  assert.deepEqual(layout.panel, { left: 12, top: 58, width: 296, height: 200 })
  assert.ok(layout.badge.left >= 4 && layout.badge.left + 24 <= 316)
  assert.ok(layout.badge.top >= 4)
  assert.ok(layout.arrowOffset <= 280)
})

test('respects the visual viewport origin when zoomed or the keyboard is open', () => {
  const layout = calculateTourLayout(
    { left: 140, top: 450, width: 80, height: 30 },
    { left: 100, top: 300, width: 360, height: 280 },
    { width: 320, height: 180 }
  )
  assert.ok(layout.panel.left >= 112)
  assert.ok(layout.panel.top >= 312)
  assert.ok(layout.panel.left + layout.panel.width <= 448)
  assert.ok(layout.panel.top + layout.panel.height <= 568)
})

test('clips a partially visible target to the scroll container', () => {
  assert.deepEqual(intersectRects(
    { left: 50, top: 70, width: 100, height: 60 },
    { left: 0, top: 100, width: 400, height: 300 }
  ), { left: 50, top: 100, width: 100, height: 30 })
})

test('does not create a highlight for an offscreen or zero-size target', () => {
  assert.equal(calculateTourLayout({ left: 1100, top: 30, width: 40, height: 40 }, viewport, panel), null)
  assert.equal(calculateTourLayout({ left: 100, top: 30, width: 0, height: 40 }, viewport, panel), null)
})

test('keeps tall content within the viewport without a misleading arrow', () => {
  const layout = calculateTourLayout(
    { left: 120, top: 90, width: 80, height: 40 },
    { left: 0, top: 0, width: 320, height: 240 },
    { width: 320, height: 600 }
  )
  assert.deepEqual(layout.panel, { left: 12, top: 12, width: 296, height: 216 })
  assert.equal(layout.arrowVisible, false)
})
