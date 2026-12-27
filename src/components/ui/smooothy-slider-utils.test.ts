import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clampSmooothySkew,
  computeSmooothyOverflow,
  computeSmooothyStepTarget,
  isHorizontalWheelGesture,
  shouldSuppressSliderClick,
} from './smooothy-slider-utils.ts'

test('computeSmooothyOverflow reports non-scrollable state when items fit inside wrapper', () => {
  const s = computeSmooothyOverflow(600, 800, 0)
  assert.equal(s.canScroll, false)
  assert.equal(s.maxScroll, 0)
  assert.equal(s.progress, 0)
  assert.equal(s.atStart, true)
  assert.equal(s.atEnd, true)
})

test('computeSmooothyOverflow tracks start, middle, and end positions cleanly', () => {
  const start = computeSmooothyOverflow(1400, 600, 0)
  assert.equal(start.canScroll, true)
  assert.equal(start.maxScroll, -800)
  assert.equal(start.progress, 0)
  assert.equal(start.atStart, true)
  assert.equal(start.atEnd, false)

  const mid = computeSmooothyOverflow(1400, 600, -400)
  assert.equal(mid.progress, 0.5)
  assert.equal(mid.atStart, false)
  assert.equal(mid.atEnd, false)

  const end = computeSmooothyOverflow(1400, 600, -800)
  assert.equal(end.progress, 1)
  assert.equal(end.atStart, false)
  assert.equal(end.atEnd, true)
})

test('computeSmooothyStepTarget glides left/right and clamps flush to bounds', () => {
  const maxScroll = -1000
  const next = computeSmooothyStepTarget(0, 500, maxScroll, 1, 0.8)
  assert.equal(next, -400)

  const nearEnd = computeSmooothyStepTarget(-610, 500, maxScroll, 1, 0.8)
  assert.equal(nearEnd, -1000)

  const prev = computeSmooothyStepTarget(-400, 500, maxScroll, -1, 0.8)
  assert.equal(prev, 0)

  assert.equal(computeSmooothyStepTarget(0, 500, 0, 1), 0)
})

test('clampSmooothySkew caps extreme velocities and handles invalid numbers', () => {
  assert.equal(clampSmooothySkew(0), 0)
  assert.equal(clampSmooothySkew(Number.NaN), 0)
  assert.ok(clampSmooothySkew(-100) === 2.2)
  assert.ok(clampSmooothySkew(100) === -2.2)
  assert.ok(Math.abs(clampSmooothySkew(2) - -0.9) < 1e-9)
})

test('isHorizontalWheelGesture allows vertical page scroll while capturing horizontal & shift-wheel', () => {
  assert.equal(isHorizontalWheelGesture(0, 120, false), false)
  assert.equal(isHorizontalWheelGesture(10, 40, false), false)
  assert.equal(isHorizontalWheelGesture(40, 8, false), true)
  assert.equal(isHorizontalWheelGesture(0, 60, true), true)
})

test('shouldSuppressSliderClick distinguishes taps from drags', () => {
  assert.equal(shouldSuppressSliderClick(0), false)
  assert.equal(shouldSuppressSliderClick(4), false)
  assert.equal(shouldSuppressSliderClick(6), true)
  assert.equal(shouldSuppressSliderClick(-18), true)
})
