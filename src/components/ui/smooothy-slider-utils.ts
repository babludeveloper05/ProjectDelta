// Pure math and gesture helpers for SmooothySlider (unit-tested with node:test).

export interface SmooothyOverflowState {
  maxScroll: number
  canScroll: boolean
  progress: number
  atStart: boolean
  atEnd: boolean
}

export const DRAG_CLICK_THRESHOLD_PX = 6
export const MAX_VELOCITY_SKEW_DEG = 2.2

/** Compute flush-left overflow metrics for a variable-width horizontal Smooothy track. */
export function computeSmooothyOverflow(
  totalWidth: number,
  wrapperWidth: number,
  currentX: number,
): SmooothyOverflowState {
  const safeTotal = Math.max(0, Number.isFinite(totalWidth) ? totalWidth : 0)
  const safeWrap = Math.max(0, Number.isFinite(wrapperWidth) ? wrapperWidth : 0)
  const overflow = Math.max(0, safeTotal - safeWrap)
  const canScroll = overflow > 2
  const maxScroll = canScroll ? -overflow : 0

  if (!canScroll) {
    return {
      maxScroll: 0,
      canScroll: false,
      progress: 0,
      atStart: true,
      atEnd: true,
    }
  }

  const clampedX = Math.max(maxScroll, Math.min(0, Number.isFinite(currentX) ? currentX : 0))
  const progress = Math.max(0, Math.min(1, Math.abs(clampedX) / overflow))
  return {
    maxScroll,
    canScroll: true,
    progress,
    atStart: clampedX >= -2,
    atEnd: clampedX <= maxScroll + 2,
  }
}

/**
 * Compute the next damped target position when stepping prev/next via arrow
 * buttons or keyboard navigation. Glides by ~78% of the visible wrapper width.
 */
export function computeSmooothyStepTarget(
  targetX: number,
  wrapperWidth: number,
  maxScroll: number,
  direction: -1 | 1,
  stepRatio = 0.78,
): number {
  if (maxScroll >= 0 || wrapperWidth <= 0) return 0
  const step = Math.max(120, wrapperWidth * Math.max(0.25, Math.min(1, stepRatio)))
  const raw = targetX - direction * step
  const next = Math.max(maxScroll, Math.min(0, raw))
  // Snap cleanly to bounds when within a tiny tail distance so arrows settle flush.
  if (next > -14) return 0
  if (next < maxScroll + 14) return maxScroll
  return next
}

/** Clamp velocity-driven horizontal skew so drag/scroll momentum feels organic, never distorted. */
export function clampSmooothySkew(lerpedSpeed: number, maxDeg = MAX_VELOCITY_SKEW_DEG): number {
  if (!Number.isFinite(lerpedSpeed) || lerpedSpeed === 0) return 0
  const raw = -lerpedSpeed * 0.45
  const clamped = Math.max(-maxDeg, Math.min(maxDeg, raw))
  return clamped === 0 ? 0 : clamped
}

/** Decide whether a wheel gesture should drive the horizontal slider or let the page scroll vertically. */
export function isHorizontalWheelGesture(deltaX: number, deltaY: number, shiftKey: boolean): boolean {
  if (shiftKey && Math.abs(deltaY) > 0) return true
  return Math.abs(deltaX) > Math.abs(deltaY) * 1.1 && Math.abs(deltaX) > 0.5
}

/** Suppress accidental click activation when the user dragged past the movement threshold. */
export function shouldSuppressSliderClick(dragDistancePx: number, thresholdPx = DRAG_CLICK_THRESHOLD_PX): boolean {
  return Number.isFinite(dragDistancePx) && Math.abs(dragDistancePx) >= thresholdPx
}
