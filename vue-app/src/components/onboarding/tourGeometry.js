/** @typedef {{ left: number, top: number, width: number, height: number }} Rect */
/** @typedef {'top' | 'bottom' | 'left' | 'right'} Placement */

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

/** Return only the portion that can actually be seen. @param {Rect} rect @param {Rect} bounds */
export function intersectRects(rect, bounds) {
  const left = Math.max(rect.left, bounds.left)
  const top = Math.max(rect.top, bounds.top)
  const right = Math.min(rect.left + rect.width, bounds.left + bounds.width)
  const bottom = Math.min(rect.top + rect.height, bounds.top + bounds.height)
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null
}

/**
 * Fixed geometry stays independent of DOM state so viewport boundaries are testable.
 * @param {Rect} target
 * @param {Rect} viewport
 * @param {{ width: number, height: number }} measuredPanel
 * @param {Placement} [preferred]
 */
export function calculateTourLayout(target, viewport, measuredPanel, preferred = 'bottom') {
  const visible = intersectRects(target, viewport)
  if (!visible || viewport.width <= 24 || viewport.height <= 24) return null
  const margin = 12
  const padding = 6
  const gap = 12
  const left = Math.max(viewport.left + 2, visible.left - padding)
  const top = Math.max(viewport.top + 2, visible.top - padding)
  const right = Math.min(viewport.left + viewport.width - 2, visible.left + visible.width + padding)
  const bottom = Math.min(viewport.top + viewport.height - 2, visible.top + visible.height + padding)
  const highlight = { left, top, width: right - left, height: bottom - top }
  const width = Math.min(measuredPanel.width, viewport.width - margin * 2)
  const height = Math.min(measuredPanel.height, viewport.height - margin * 2)
  const centerX = left + highlight.width / 2
  const centerY = top + highlight.height / 2
  const x = clamp(centerX - width / 2, viewport.left + margin, viewport.left + viewport.width - width - margin)
  const y = clamp(centerY - height / 2, viewport.top + margin, viewport.top + viewport.height - height - margin)
  const positions = {
    bottom: { left: x, top: bottom + gap },
    top: { left: x, top: top - height - gap },
    right: { left: right + gap, top: y },
    left: { left: left - width - gap, top: y }
  }
  const opposite = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' }
  const ordered = [...new Set([preferred, opposite[preferred], 'bottom', 'top', 'right', 'left'])]
  const overflow = (position) => Math.max(0, viewport.left + margin - position.left)
    + Math.max(0, viewport.top + margin - position.top)
    + Math.max(0, position.left + width - viewport.left - viewport.width + margin)
    + Math.max(0, position.top + height - viewport.top - viewport.height + margin)
  const placement = ordered.reduce((best, side) => overflow(positions[side]) < overflow(positions[best]) ? side : best)
  const position = positions[placement]
  const panel = {
    left: clamp(position.left, viewport.left + margin, viewport.left + viewport.width - width - margin),
    top: clamp(position.top, viewport.top + margin, viewport.top + viewport.height - height - margin),
    width,
    height
  }
  const horizontal = placement === 'top' || placement === 'bottom'
  const arrowOffset = horizontal ? clamp(centerX - panel.left, 16, width - 16) : clamp(centerY - panel.top, 16, height - 16)
  const separated = {
    bottom: panel.top >= bottom + gap - 1,
    top: panel.top + height <= top - gap + 1,
    right: panel.left >= right + gap - 1,
    left: panel.left + width <= left - gap + 1
  }
  return {
    highlight, panel, placement, arrowOffset, arrowVisible: separated[placement],
    badge: {
      left: clamp(right - 12, viewport.left + 4, viewport.left + viewport.width - 28),
      top: clamp(top - 12, viewport.top + 4, viewport.top + viewport.height - 28)
    }
  }
}
