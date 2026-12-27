// OnboardingCrestCanvas — DPR-scaled 2D canvas renderer for the full-screen
// cinematic Project Delta crest reveal, serene floating idle, and twin-arc
// spark dissolve exit. Uses a pre-baked offscreen radial glow sprite (zero
// per-frame ctx.filter blurs) so compositing stays silky smooth on every device.
import { createEffect, onSettled, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  BLACK_HOLE_ABSORB_SEC,
  BLACK_HOLE_FLASH_SEC,
  BLACK_HOLE_REVEAL_SEC,
  BLACK_HOLE_START_SEC,
  EXIT_DURATION_SEC,
  INTRO_READY_SEC,
  REVERSE_COMPLETE_SEC,
  REVERSE_START_SEC,
  SETTLED_PREVIEW_SEC,
  WORDMARK_SETTLED_SEC,
  clamp01,
  computeBlackHoleState,
  createAmbientMotes,
  easeInCubic,
  easeInOutCubic,
  easeInOutSine,
  easeInQuart,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuart,
  lerp,
  range01,
  rgba,
  resolveTintPalette,
  type AmbientMote,
  type CrestPalette,
  type RgbTuple,
} from './onboarding-motion'
import { WORDMARK_START_SEC, WORDMARK_TEXT_DELAY_SEC } from './wordmark-geometry'

interface OnboardingCrestCanvasProps {
  exiting: boolean
  reduceMotion: boolean
  accent?: string
  onWordmarkStart?: () => void
  onWordmarkReverse?: () => void
  onReverseDot?: () => void
  onBlackHoleAbsorb?: () => void
  onBlackHoleFlash?: () => void
  onBlackHoleReveal?: () => void
  onReady?: () => void
  onExitComplete?: () => void
}

interface BurstSpark {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  life: number
  maxLife: number
  star: boolean
}

function buildGlowSprite(color: RgbTuple): HTMLCanvasElement {
  const size = 128
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return c
  const half = size / 2
  const grad = g.createRadialGradient(half, half, 0, half, half, half)
  grad.addColorStop(0, rgba(color, 0.95))
  grad.addColorStop(0.22, rgba(color, 0.42))
  grad.addColorStop(0.55, rgba(color, 0.1))
  grad.addColorStop(1, rgba(color, 0))
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

function drawGlow(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  radius: number,
  alpha: number,
) {
  if (alpha <= 0.004 || radius <= 0.5) return
  ctx.save()
  ctx.globalAlpha = clamp01(alpha)
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2)
  ctx.restore()
}

// Concave 4-point axial starburst flare (razor-sharp astrolabe glint).
function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  waist: number,
  fill: string,
) {
  if (rx <= 0.3 || ry <= 0.3) return
  ctx.beginPath()
  ctx.moveTo(x, y - ry)
  ctx.quadraticCurveTo(x + waist, y - waist, x + rx, y)
  ctx.quadraticCurveTo(x + waist, y + waist, x, y + ry)
  ctx.quadraticCurveTo(x - waist, y + waist, x - rx, y)
  ctx.quadraticCurveTo(x - waist, y - waist, x, y - ry)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

// Sculpted tapered arc along a circle (polygon strip from startAngle to endAngle).
function drawTaperedArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  maxHalfWidth: number,
  widthFn: (u: number) => number,
  segments = 44,
) {
  const span = endAngle - startAngle
  if (Math.abs(span) < 0.005 || maxHalfWidth <= 0.1) return
  ctx.beginPath()
  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const a = startAngle + span * u
    const hw = maxHalfWidth * widthFn(u)
    const x = cx + Math.cos(a) * (radius + hw)
    const y = cy + Math.sin(a) * (radius + hw)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  for (let i = segments; i >= 0; i--) {
    const u = i / segments
    const a = startAngle + span * u
    const hw = maxHalfWidth * widthFn(u)
    const x = cx + Math.cos(a) * (radius - hw)
    const y = cy + Math.sin(a) * (radius - hw)
    ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
}

// Soft ambient bloom behind centered PROJECT DELTA wordmark (dims out smoothly when reversing).
function drawWordmarkBloom(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  wR: number,
  t: number,
  glowSprite: HTMLCanvasElement,
) {
  const assemble = easeOutCubic(range01(t, WORDMARK_START_SEC + 0.72, WORDMARK_START_SEC + 1.5))
  const revFade = t >= REVERSE_START_SEC ? 1 - easeOutCubic(range01(t, REVERSE_START_SEC, REVERSE_START_SEC + 0.85)) : 1
  const a = assemble * revFade
  if (a <= 0.004) return
  const idle = easeInOutSine(range01(t, 1.5, 2.1))
  const breath = 0.5 + 0.5 * Math.sin((t - 1.5) * 1.45)
  const driftX = idle * Math.sin((t - 1.5) * 0.9) * wR * 0.08
  drawGlow(ctx, glowSprite, wx + driftX, wy, wR * (2.6 + breath * 0.2), a * (0.16 + breath * 0.05))
}

// Centered dot-to-dial entrance transitioning directly into the PROJECT DELTA laser rails:
// 1) Pinpoint star-dot & concentric ripple halo emerge at wordmark center (0.00s..0.34s)
// 2) Outer 12-tick astrolabe ring & inner vernier crosshair counter-rotate with sweeping arc (0.06s..0.88s)
// 3) Dial locks at 0deg and stretches horizontally into a crisp axial flare as PROJECT DELTA ignites (0.68s..1.12s)
function renderWordmarkEntrance(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  wR: number,
  t: number,
  palette: CrestPalette,
  glowSprite: HTMLCanvasElement,
  onRailBurst: () => void,
) {
  const wt = t - WORDMARK_START_SEC
  if (wt < 0 || wt >= 1.16) return

  // 1) Pinpoint emerging dot & expanding ripple halo (0.00s–0.34s)
  if (wt < 0.34) {
    const dotIn = easeOutCubic(range01(wt, 0.0, 0.09))
    const dotFade = 1 - easeInCubic(range01(wt, 0.18, 0.34))
    const dotA = dotIn * dotFade
    if (dotA > 0.01) {
      drawGlow(ctx, glowSprite, wx, wy, wR * 0.58 * dotIn, dotA * 0.58)
      ctx.save()
      ctx.globalAlpha = dotA
      ctx.fillStyle = rgba(palette.core, 0.98)
      ctx.beginPath()
      ctx.arc(wx, wy, Math.max(1.8, wR * 0.068 * lerp(0.45, 1.35, dotIn)), 0, Math.PI * 2)
      ctx.fill()
      drawFourPointStar(
        ctx,
        wx,
        wy,
        wR * 0.24 * dotIn,
        wR * 0.24 * dotIn,
        wR * 0.024 * dotIn,
        rgba(palette.core, dotA * 0.9),
      )
      ctx.strokeStyle = rgba(palette.primary, 0.56 * (1 - wt / 0.34))
      ctx.lineWidth = 1.15
      ctx.beginPath()
      ctx.arc(wx, wy, wR * lerp(0.12, 0.85, easeOutCubic(wt / 0.34)), 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  // 2) Counter-rotating calibration dial + vernier crosshair + sweeping crescent arc (0.06s–1.06s)
  if (wt >= 0.06 && wt < 1.06) {
    const openP = easeOutCubic(range01(wt, 0.06, 0.34))
    const morphP = easeInCubic(range01(wt, 0.72, 1.06))
    const dialA = openP * (1 - morphP)

    if (dialA > 0.01) {
      const sx = lerp(0.1, 1.0, openP) * lerp(1, 2.45, morphP)
      const sy = lerp(0.1, 1.0, openP) * lerp(1, 0.06, morphP)
      const outerRot = lerp(-Math.PI * 0.86, 0, easeOutBack(range01(wt, 0.06, 0.68), 1.08))
      const innerRot = lerp(Math.PI * 0.76, 0, easeOutBack(range01(wt, 0.08, 0.7), 1.08))
      const outerR = wR * 0.92
      const innerR = wR * 0.54

      // Outer 12-tick orbital dial rotating clockwise then compressing into rail plane
      ctx.save()
      ctx.translate(wx, wy)
      ctx.scale(sx, sy)
      ctx.rotate(outerRot)
      ctx.globalAlpha = dialA * 0.88
      ctx.strokeStyle = rgba(palette.primary, 0.82)
      ctx.lineWidth = 1.25
      ctx.setLineDash([wR * 0.96, wR * 0.5])
      ctx.beginPath()
      ctx.arc(0, 0, outerR, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const r0 = outerR * (i % 3 === 0 ? 1.07 : 1.12)
        const r1 = outerR * (i % 3 === 0 ? 1.25 : 1.19)
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)
        ctx.stroke()
      }
      ctx.restore()

      // Inner counter-rotating vernier crosshair ring
      ctx.save()
      ctx.translate(wx, wy)
      ctx.scale(sx, sy)
      ctx.rotate(innerRot)
      ctx.globalAlpha = dialA * 0.92
      ctx.strokeStyle = rgba(palette.core, 0.88)
      ctx.lineWidth = 1.3
      ctx.setLineDash([wR * 0.44, wR * 0.25])
      ctx.beginPath()
      ctx.arc(0, 0, innerR, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      const ch0 = innerR * 0.78
      const ch1 = innerR * 1.34
      ctx.beginPath()
      ctx.moveTo(-ch1, 0)
      ctx.lineTo(-ch0, 0)
      ctx.moveTo(ch0, 0)
      ctx.lineTo(ch1, 0)
      ctx.moveTo(0, -ch1)
      ctx.lineTo(0, -ch0)
      ctx.moveTo(0, ch0)
      ctx.lineTo(0, ch1)
      ctx.stroke()
      ctx.restore()

      // Crisp luminous axial core star (pure geometric focal point, zero logo icon)
      const coreScale = lerp(0.18, 1.0, easeOutBack(range01(wt, 0.1, 0.5), 1.12))
      drawFourPointStar(
        ctx,
        wx,
        wy,
        wR * 0.26 * coreScale * lerp(1, 2.2, morphP),
        wR * 0.26 * coreScale * lerp(1, 0.14, morphP),
        wR * 0.025 * coreScale,
        rgba(palette.core, dialA * 0.94),
      )

      // Sweeping orbital crescent stroke wrapping around the calibrating dial
      const arcSw = easeOutQuart(range01(wt, 0.18, 0.74))
      if (arcSw > 0.02) {
        const arcHead = -Math.PI * 0.35 + arcSw * Math.PI * 1.55
        const arcSpan = lerp(0.38, 2.35, arcSw) * (1 - morphP * 0.65)
        ctx.save()
        ctx.globalAlpha = dialA * 0.85
        ctx.fillStyle = rgba(palette.core, 0.92)
        drawTaperedArc(
          ctx,
          wx,
          wy,
          outerR * 0.86 * lerp(0.55, 1, openP),
          arcHead - arcSpan,
          arcHead,
          wR * 0.055 * (1 - morphP * 0.7),
          (u) => Math.sin(u * Math.PI) ** 1.05,
          28,
        )
        ctx.restore()
      }
    }
  }

  // 3) Horizontal laser-rail ignition flash launching into PROJECT DELTA text (0.68s–1.14s)
  if (wt >= 0.68 && wt < 1.14) {
    if (wt >= 0.78) {
      onRailBurst()
    }
    const p = range01(wt, 0.68, 1.14)
    const flareA = Math.sin(p * Math.PI) * 0.94
    if (flareA > 0.01) {
      const rx = wR * lerp(0.65, 4.45, easeOutExpo(p))
      const ry = wR * lerp(0.24, 0.04, p)
      drawGlow(ctx, glowSprite, wx, wy, wR * 1.35, flareA * 0.36)
      drawFourPointStar(ctx, wx, wy, rx, ry, wR * 0.032, rgba(palette.core, flareA))
    }
  }
}

// Mirror reverse sequence starting 5ms after wordmark settles:
// 1) Horizontal rail convergence flash pulls inward right as PROJECT DELTA's rails collapse (0.42s..1.02s)
// 2) Axial flash opens vertically back into counter-rotating astrolabe dial & crescent (0.74s..1.66s)
// 3) Dial & contracting ripple collapse into a calm glowing pinpoint dot at center (1.48s..1.96s+)
function renderWordmarkReverse(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  wR: number,
  t: number,
  palette: CrestPalette,
  glowSprite: HTMLCanvasElement,
  onImplodeBurst: () => void,
) {
  const rt = t - REVERSE_START_SEC
  if (rt < 0) return

  // 1) Horizontal laser convergence flash as text rails sweep inward (0.42s–1.02s)
  if (rt >= 0.42 && rt < 1.02) {
    if (rt >= 0.48) {
      onImplodeBurst()
    }
    const p = range01(rt, 0.42, 1.02)
    const flareA = Math.sin(p * Math.PI) * 0.94
    if (flareA > 0.01) {
      const rx = wR * lerp(4.45, 0.65, easeInCubic(p))
      const ry = wR * lerp(0.04, 0.24, p)
      drawGlow(ctx, glowSprite, wx, wy, wR * 1.25, flareA * 0.36)
      drawFourPointStar(ctx, wx, wy, rx, ry, wR * 0.03, rgba(palette.core, flareA))
    }
  }

  // 2) Horizontal line expands back into rotating astrolabe dial & crescent, then closes into center (0.74s–1.66s)
  if (rt >= 0.74 && rt < 1.66) {
    const expandP = easeOutCubic(range01(rt, 0.74, 1.04))
    const closeP = easeInCubic(range01(rt, 1.34, 1.66))
    const dialA = expandP * (1 - closeP)

    if (dialA > 0.01) {
      const morphBack = 1 - expandP
      const contract = 1 - closeP
      const sx = lerp(1, 2.45, morphBack) * lerp(0.1, 1.0, contract)
      const sy = lerp(1, 0.06, morphBack) * lerp(0.1, 1.0, contract)
      const rotP = easeInCubic(range01(rt, 0.82, 1.64))
      const outerRot = lerp(0, -Math.PI * 0.86, rotP)
      const innerRot = lerp(0, Math.PI * 0.76, rotP)
      const outerR = wR * 0.92
      const innerR = wR * 0.54

      // Outer 12-tick orbital dial unwinding counter-clockwise
      ctx.save()
      ctx.translate(wx, wy)
      ctx.scale(sx, sy)
      ctx.rotate(outerRot)
      ctx.globalAlpha = dialA * 0.88
      ctx.strokeStyle = rgba(palette.primary, 0.82)
      ctx.lineWidth = 1.25
      ctx.setLineDash([wR * 0.96, wR * 0.5])
      ctx.beginPath()
      ctx.arc(0, 0, outerR, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const r0 = outerR * (i % 3 === 0 ? 1.07 : 1.12)
        const r1 = outerR * (i % 3 === 0 ? 1.25 : 1.19)
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)
        ctx.stroke()
      }
      ctx.restore()

      // Inner counter-rotating vernier crosshair ring unwinding
      ctx.save()
      ctx.translate(wx, wy)
      ctx.scale(sx, sy)
      ctx.rotate(innerRot)
      ctx.globalAlpha = dialA * 0.92
      ctx.strokeStyle = rgba(palette.core, 0.88)
      ctx.lineWidth = 1.3
      ctx.setLineDash([wR * 0.44, wR * 0.25])
      ctx.beginPath()
      ctx.arc(0, 0, innerR, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      const ch0 = innerR * 0.78
      const ch1 = innerR * 1.34
      ctx.beginPath()
      ctx.moveTo(-ch1, 0)
      ctx.lineTo(-ch0, 0)
      ctx.moveTo(ch0, 0)
      ctx.lineTo(ch1, 0)
      ctx.moveTo(0, -ch1)
      ctx.lineTo(0, -ch0)
      ctx.moveTo(0, ch0)
      ctx.lineTo(0, ch1)
      ctx.stroke()
      ctx.restore()

      // Central axial star tapering smoothly inward
      const starS = lerp(0.24, 1.0, contract)
      drawFourPointStar(
        ctx,
        wx,
        wy,
        wR * 0.24 * starS * lerp(1, 2.2, morphBack),
        wR * 0.24 * starS * lerp(1, 0.14, morphBack),
        wR * 0.024 * starS,
        rgba(palette.core, dialA * 0.92),
      )

      // Sweeping orbital crescent retracting back to its tip
      const arcSw = 1 - easeInQuart(range01(rt, 0.9, 1.52))
      if (arcSw > 0.02) {
        const arcHead = -Math.PI * 0.35 + arcSw * Math.PI * 1.55
        const arcSpan = lerp(0.32, 2.35, arcSw) * (1 - morphBack * 0.65)
        ctx.save()
        ctx.globalAlpha = dialA * 0.85
        ctx.fillStyle = rgba(palette.core, 0.92)
        drawTaperedArc(
          ctx,
          wx,
          wy,
          outerR * 0.86 * lerp(0.55, 1, contract),
          arcHead - arcSpan,
          arcHead,
          wR * 0.055 * (1 - morphBack * 0.7),
          (u) => Math.sin(u * Math.PI) ** 1.05,
          28,
        )
        ctx.restore()
      }
    }
  }

  // 3) Contracting ripple halo pulling inward onto the point dot (1.48s–1.88s)
  if (rt >= 1.48 && rt < 1.88) {
    const p = range01(rt, 1.48, 1.88)
    const ringA = Math.sin(p * Math.PI) * 0.62
    if (ringA > 0.01) {
      ctx.save()
      ctx.strokeStyle = rgba(palette.primary, ringA)
      ctx.lineWidth = 1.15
      ctx.beginPath()
      ctx.arc(wx, wy, wR * lerp(0.84, 0.08, easeInCubic(p)), 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  // 4) Settled pinpoint luminous dot at exact center (1.56s..BLACK_HOLE_START_SEC)
  if (rt >= 1.56 && t < BLACK_HOLE_START_SEC) {
    const dotIn = easeOutCubic(range01(rt, 1.56, 1.84))
    const glintOut = 1 - easeOutCubic(range01(rt, 1.76, 2.28))
    const breath = 0.5 + 0.5 * Math.sin(Math.max(0, rt - 1.84) * 1.8)
    const dotR = Math.max(2.4, wR * 0.055 * (0.94 + breath * 0.14))
    drawGlow(ctx, glowSprite, wx, wy, wR * (0.36 + breath * 0.08), dotIn * (0.34 + breath * 0.1))

    if (glintOut > 0.01) {
      drawFourPointStar(
        ctx,
        wx,
        wy,
        wR * 0.22 * glintOut,
        wR * 0.22 * glintOut,
        wR * 0.02 * glintOut,
        rgba(palette.core, dotIn * glintOut * 0.9),
      )
    }

    ctx.save()
    ctx.globalAlpha = dotIn * 0.98
    ctx.fillStyle = rgba(palette.core, 1)
    ctx.beginPath()
    ctx.arc(wx, wy, dotR, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

interface InfallRibbon {
  angle: number
  distFrac: number
  spin: number
  lengthScale: number
  alpha: number
  width: number
}

const INFALL_RIBBONS: InfallRibbon[] = Array.from({ length: 32 }, (_, i) => {
  const seed = (i * 0.61803398875) % 1
  return {
    angle: (i / 32) * Math.PI * 2 + seed * 0.35,
    distFrac: 0.42 + ((i * 7) % 13) * 0.048,
    spin: 1.55 + (i % 5) * 0.32,
    lengthScale: 0.65 + ((i * 3) % 7) * 0.14,
    alpha: 0.45 + ((i * 5) % 6) * 0.09,
    width: i % 4 === 0 ? 1.8 : 1.15,
  }
})

interface PlasmaArc {
  phase: number
  speed: number
  span: number
  radiusFrac: number
  band: 'disk' | 'upper' | 'lower'
  widthScale: number
  alpha: number
  warmth: number
}

const GARGANTUA_ARCS: PlasmaArc[] = Array.from({ length: 44 }, (_, i) => {
  const s = (i * 0.61803398875) % 1
  const band: PlasmaArc['band'] = i % 3 === 0 ? 'upper' : i % 5 === 0 ? 'lower' : 'disk'
  return {
    phase: s * Math.PI * 2,
    speed: (band === 'disk' ? 2.4 : 1.35) + (i % 7) * 0.28,
    span: (band === 'disk' ? 0.36 : 0.65) + (i % 5) * 0.16,
    radiusFrac: (i % 13) / 12,
    band,
    widthScale: 0.35 + ((i * 3) % 5) * 0.22,
    alpha: 0.18 + ((i * 5) % 6) * 0.085,
    warmth: (i * 0.37) % 1,
  }
})

// Interstellar Gargantua palette: blazing cream-white -> pale champagne gold -> molten honey -> deep copper ember.
const GARGANTUA_WHITE: RgbTuple = { r: 255, g: 251, b: 240 }
const GARGANTUA_CREAM: RgbTuple = { r: 255, g: 234, b: 192 }
const GARGANTUA_GOLD: RgbTuple = { r: 252, g: 194, b: 108 }
const GARGANTUA_AMBER: RgbTuple = { r: 224, g: 122, b: 44 }
const GARGANTUA_EMBER: RgbTuple = { r: 138, g: 52, b: 16 }

// Draw a smoothly feathered elliptical plasma sheet using a scaled radial gradient so
// top/bottom/left/right ALL dissolve organically to zero with zero hard oval edges.
function fillFeatheredSheet(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  stops: Array<[number, RgbTuple, number]>,
  cx = 0,
  cy = 0,
) {
  if (rx <= 0.5 || ry <= 0.5) return
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(1, ry / rx)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
  for (const [pos, col, alpha] of stops) {
    g.addColorStop(pos, rgba(col, clamp01(alpha)))
  }
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, rx, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

// Draw a silky continuous gravitationally-lensed hemisphere (zero onion-skin stepping,
// zero pointed crown) by combining a continuous radial gradient centered on the photon
// sphere with a gentle elliptical horizontal stretch so it melts into the equatorial disk.
function drawSmoothLensedArch(
  ctx: CanvasRenderingContext2D,
  bhR: number,
  outerR: number,
  dir: 1 | -1,
  scaleX: number,
  scaleY: number,
  diskAlpha: number,
  strength: number,
) {
  ctx.save()
  ctx.scale(scaleX, scaleY)
  // Softly clip to the hemisphere extending slightly past the equator so both wings blend seamlessly.
  ctx.beginPath()
  if (dir === -1) {
    ctx.rect(-outerR * 1.2, -outerR * 1.2, outerR * 2.4, outerR * 1.28)
  } else {
    ctx.rect(-outerR * 1.2, -outerR * 0.08, outerR * 2.4, outerR * 1.28)
  }
  ctx.clip()

  const g = ctx.createRadialGradient(0, 0, bhR * 0.94, 0, 0, outerR)
  g.addColorStop(0.0, rgba(GARGANTUA_WHITE, 0.96 * strength * diskAlpha))
  g.addColorStop(0.06, rgba(GARGANTUA_CREAM, 0.82 * strength * diskAlpha))
  g.addColorStop(0.18, rgba(GARGANTUA_GOLD, 0.56 * strength * diskAlpha))
  g.addColorStop(0.36, rgba(GARGANTUA_AMBER, 0.34 * strength * diskAlpha))
  g.addColorStop(0.62, rgba(GARGANTUA_EMBER, 0.14 * strength * diskAlpha))
  g.addColorStop(1.0, rgba(GARGANTUA_EMBER, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, outerR, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

// Interstellar-inspired Gargantua sequence: the settled point dot ignites into a gravitationally-lensed
// supermassive black hole with soaring smooth upper/lower arches, a Doppler-beamed white-gold-amber
// equatorial accretion disk, fine striated swirling plasma lanes, razor-sharp photon sphere, warm
// warp star streaks, and a first-person plunge straight into a blinding white horizon flash.
function renderBlackHoleSequence(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  wR: number,
  width: number,
  height: number,
  t: number,
  palette: CrestPalette,
  glowSprite: HTMLCanvasElement,
  warmGlowSprite: HTMLCanvasElement,
) {
  const bh = computeBlackHoleState(t)
  if (bh.stage === 'idle' || bh.stage === 'revealed') return

  const bht = bh.bhTime
  const absorb = bh.absorbProgress
  const maxSpan = Math.hypot(width, height) * 0.56
  const collapseWave = easeOutCubic(range01(bht, 0.0, 0.36))
  // First-person camera dive: hold Gargantua prominently so its lensed arches shine clearly,
  // then accelerate headlong through the photon ring into the white horizon flash.
  const dive = easeInCubic(range01(bht, 0.38, BLACK_HOLE_ABSORB_SEC - 0.06))
  const lateDive = easeInQuart(range01(bht, 0.88, BLACK_HOLE_ABSORB_SEC))
  const horizonFlash = range01(t, BLACK_HOLE_FLASH_SEC - 0.3, BLACK_HOLE_FLASH_SEC)

  // Gargantua event horizon shadow grows decisively into the frame, then looms to swallow the screen.
  const bhR = Math.max(
    4,
    wR * lerp(0.14, 1.56, easeOutQuart(range01(bht, 0.03, 0.86))) +
      maxSpan * 1.15 * lateDive,
  )
  // Iconic Interstellar diagonal tilt across the viewport.
  const tilt = -0.11 - dive * 0.08
  const diskRx = bhR * lerp(3.45, 4.35, easeOutCubic(range01(bht, 0.06, 0.95)))
  const diskAlpha = easeOutCubic(range01(bht, 0.04, 0.3)) * (1 - horizonFlash * 0.32)

  // 1) Initial ignition snap bloom as the dot collapses dark and ignites the accretion plane
  if (bht < 0.45) {
    const snapP = range01(bht, 0.0, 0.45)
    const snapA = Math.sin(snapP * Math.PI) * 0.9
    if (snapA > 0.01) {
      drawGlow(ctx, warmGlowSprite, wx, wy, wR * lerp(0.45, 2.5, snapP), snapA * 0.72)
      drawGlow(ctx, glowSprite, wx, wy, wR * lerp(0.25, 1.35, snapP), snapA * 0.55)
    }
  }

  // 2) Deep volumetric amber-ember atmospheric nebula glow behind Gargantua (fills space naturally)
  if (diskAlpha > 0.01) {
    ctx.save()
    ctx.translate(wx, wy)
    ctx.rotate(tilt)
    ctx.globalCompositeOperation = 'lighter'
    // Wide oval warm atmospheric haze echoing the equatorial plane
    fillFeatheredSheet(ctx, diskRx * 1.38, bhR * 2.15, [
      [0.0, GARGANTUA_GOLD, 0.24 * diskAlpha],
      [0.24, GARGANTUA_AMBER, 0.16 * diskAlpha],
      [0.58, GARGANTUA_EMBER, 0.075 * diskAlpha],
      [1.0, GARGANTUA_EMBER, 0],
    ])
    // Soft spherical gravitational lensing halo
    fillFeatheredSheet(ctx, bhR * 2.65, bhR * 2.55, [
      [0.0, GARGANTUA_CREAM, 0.14 * diskAlpha],
      [0.42, GARGANTUA_GOLD, 0.18 * diskAlpha],
      [0.68, GARGANTUA_AMBER, 0.09 * diskAlpha],
      [1.0, GARGANTUA_EMBER, 0],
    ])
    // Stronger Doppler-beamed white-gold ambient wash on the approaching left limb
    fillFeatheredSheet(
      ctx,
      bhR * 2.35,
      bhR * 1.45,
      [
        [0.0, GARGANTUA_WHITE, 0.26 * diskAlpha],
        [0.35, GARGANTUA_CREAM, 0.14 * diskAlpha],
        [1.0, GARGANTUA_AMBER, 0],
      ],
      -bhR * 1.1,
      0,
    )
    ctx.restore()
  }

  // 3) Subtle optical lensing shimmer waves (only 2 ultra-soft rings, zero HUD-like wireframe circles)
  const waveAlpha = easeOutCubic(range01(bht, 0.18, 0.5)) * (1 - horizonFlash * 0.85)
  if (waveAlpha > 0.01) {
    ctx.save()
    for (let k = 0; k < 2; k++) {
      const cycle = (bht * lerp(0.55, 1.35, dive) + k * 0.5) % 1
      const depth = Math.exp(cycle * 2.6) / Math.exp(2.6)
      const rr = lerp(Math.max(24, bhR * 1.25), maxSpan * 1.28, depth)
      const ra = Math.sin(cycle * Math.PI) * (0.045 + 0.08 * dive) * waveAlpha
      if (ra <= 0.005) continue
      const wg = ctx.createRadialGradient(wx, wy, rr * 0.9, wx, wy, rr * 1.08)
      wg.addColorStop(0, rgba(GARGANTUA_AMBER, 0))
      wg.addColorStop(0.5, rgba(GARGANTUA_GOLD, ra))
      wg.addColorStop(1, rgba(GARGANTUA_AMBER, 0))
      ctx.fillStyle = wg
      ctx.beginPath()
      ctx.arc(wx, wy, rr * 1.08, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // 4) Gravitational warp star streaks rushing outward past the viewer (mixed crisp white & warm gold)
  if (absorb > 0.02 && absorb < 1) {
    const streamFade = easeOutCubic(range01(bht, 0.04, 0.24)) * (1 - horizonFlash * 0.5)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < INFALL_RIBBONS.length; i++) {
      const rb = INFALL_RIBBONS[i]!
      const cycle = (bht * (0.9 + dive * 2.15) + rb.distFrac * 1.7 + (i % 5) * 0.19) % 1
      const accel = easeInCubic(cycle)
      const rInner = lerp(Math.max(wR * 0.65, bhR * 1.05), maxSpan * 0.98, accel)
      const streakLen = (26 + accel * 235 * (0.36 + dive * 1.3)) * rb.lengthScale
      const rOuter = rInner + streakLen
      const theta = rb.angle - dive * 0.18 + accel * 0.06
      const x0 = wx + Math.cos(theta) * rInner
      const y0 = wy + Math.sin(theta) * rInner
      const x1 = wx + Math.cos(theta - 0.024 * dive) * rOuter
      const y1 = wy + Math.sin(theta - 0.024 * dive) * rOuter
      const a = Math.sin(cycle * Math.PI) * rb.alpha * (0.32 + 0.72 * dive) * streamFade
      if (a <= 0.01) continue
      const col = i % 3 === 0 ? GARGANTUA_WHITE : i % 3 === 1 ? GARGANTUA_CREAM : GARGANTUA_GOLD
      const sg = ctx.createLinearGradient(x0, y0, x1, y1)
      sg.addColorStop(0, rgba(col, 0))
      sg.addColorStop(0.65, rgba(col, Math.min(1, a * 0.9)))
      sg.addColorStop(1, rgba(GARGANTUA_WHITE, Math.min(1, a)))
      ctx.strokeStyle = sg
      ctx.lineWidth = Math.max(0.75, rb.width * (0.48 + accel * 1.2 * (0.38 + dive)))
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.stroke()
    }
    ctx.restore()
  }

  // 5) Iconic Gargantua gravitationally-lensed UPPER & LOWER arches (silky continuous radial falloff)
  if (diskAlpha > 0.01 && bhR > 3) {
    ctx.save()
    ctx.translate(wx, wy)
    ctx.rotate(tilt)
    ctx.globalCompositeOperation = 'lighter'

    // Back soft wide equatorial wing bed so arches melt seamlessly into the outer disk plane
    fillFeatheredSheet(ctx, diskRx * 1.24, bhR * 0.62, [
      [0.0, GARGANTUA_GOLD, 0.34 * diskAlpha],
      [0.36, GARGANTUA_AMBER, 0.24 * diskAlpha],
      [0.72, GARGANTUA_EMBER, 0.1 * diskAlpha],
      [1.0, GARGANTUA_EMBER, 0],
    ])

    // Primary smooth upper gravitationally-lensed halo (far side of disk bent overhead)
    drawSmoothLensedArch(ctx, bhR, bhR * 1.88, -1, 1.04, 1.03, diskAlpha, 1.0)
    // Secondary slightly dimmer lower gravitationally-lensed halo (light bent underneath)
    drawSmoothLensedArch(ctx, bhR, bhR * 1.66, 1, 1.03, 0.98, diskAlpha, 0.78)
    // Tight inner incandescent shoulder glow wrapping smoothly around left/right horizons
    fillFeatheredSheet(
      ctx,
      bhR * 1.62,
      bhR * 1.28,
      [
        [0.0, GARGANTUA_WHITE, 0.42 * diskAlpha],
        [0.45, GARGANTUA_CREAM, 0.16 * diskAlpha],
        [1.0, GARGANTUA_GOLD, 0],
      ],
      -bhR * 0.34,
      -bhR * 0.18,
    )

    // Fine striated swirling plasma filaments curving smoothly along the circular lensed arches
    ctx.lineCap = 'round'
    for (const arc of GARGANTUA_ARCS) {
      if (arc.band === 'disk') continue
      const isUpper = arc.band === 'upper'
      const dir = isUpper ? -1 : 1
      const radial = 1.02 + arc.radiusFrac * (isUpper ? 0.46 : 0.34)
      const drift = (arc.phase + bht * arc.speed) % (Math.PI * 2)
      const span = arc.span * 1.25
      const u0 = (drift / (Math.PI * 2)) * Math.max(0.15, Math.PI - span)
      const a0 = u0
      const a1 = u0 + span
      const rx = bhR * radial * 1.035
      const ry = bhR * radial * (isUpper ? 1.025 : 0.975)
      const col = arc.warmth > 0.62 ? GARGANTUA_WHITE : arc.warmth > 0.28 ? GARGANTUA_CREAM : GARGANTUA_GOLD
      const midA = Math.PI - (a0 + a1) * 0.5
      // Brighter on left approaching side (-PI..-PI/2)
      const doppler = 0.62 + 0.55 * Math.max(0, -Math.cos(midA))
      ctx.strokeStyle = rgba(col, Math.min(0.85, arc.alpha * doppler * (isUpper ? 0.65 : 0.48) * diskAlpha))
      ctx.lineWidth = Math.max(0.6, Math.min(2.2, bhR * 0.009 * arc.widthScale))
      ctx.beginPath()
      const steps = 20
      for (let s = 0; s <= steps; s++) {
        const a = Math.PI - lerp(a0, a1, s / steps)
        const px = Math.cos(a) * rx
        const py = Math.sin(a) * ry * dir
        if (s === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.stroke()
    }

    ctx.restore()
  }

  // 6) Pitch-black Event Horizon shadow (#000000) + razor-sharp Doppler-beamed Photon Ring
  if (bhR > 2 && bh.flashAlpha < 0.96) {
    ctx.save()
    ctx.translate(wx, wy)
    ctx.rotate(tilt)

    // Smooth dark gravitational shadow interior that feathers cleanly right at the photon boundary
    const shadowGrad = ctx.createRadialGradient(0, 0, bhR * 0.94, 0, 0, bhR * 1.028)
    shadowGrad.addColorStop(0.0, 'rgba(0, 0, 0, 1)')
    shadowGrad.addColorStop(0.76, 'rgba(0, 0, 0, 1)')
    shadowGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = shadowGrad
    ctx.beginPath()
    ctx.arc(0, 0, bhR * 1.028, 0, Math.PI * 2)
    ctx.fill()

    // Crisp pure-black inner core meeting the photon sphere flush (eliminates dark double-ring gap)
    ctx.fillStyle = '#000000'
    ctx.beginPath()
    ctx.arc(0, 0, bhR * 0.996, 0, Math.PI * 2)
    ctx.fill()

    // Seamless Doppler-beamed photon sphere glowing right along the horizon boundary
    ctx.globalCompositeOperation = 'lighter'
    const photonBloom = ctx.createRadialGradient(0, 0, bhR * 0.975, 0, 0, bhR * 1.06)
    photonBloom.addColorStop(0.0, rgba(GARGANTUA_WHITE, 0))
    photonBloom.addColorStop(0.28, rgba(GARGANTUA_WHITE, 0.56 * diskAlpha))
    photonBloom.addColorStop(0.55, rgba(GARGANTUA_GOLD, 0.24 * diskAlpha))
    photonBloom.addColorStop(1.0, rgba(GARGANTUA_AMBER, 0))
    ctx.fillStyle = photonBloom
    ctx.beginPath()
    ctx.arc(0, 0, bhR * 1.06, 0, Math.PI * 2)
    ctx.fill()

    const photonGrad = ctx.createLinearGradient(-bhR, 0, bhR, 0)
    photonGrad.addColorStop(0.0, rgba(GARGANTUA_WHITE, 0.96 * diskAlpha))
    photonGrad.addColorStop(0.32, rgba(GARGANTUA_CREAM, 0.84 * diskAlpha))
    photonGrad.addColorStop(0.68, rgba(GARGANTUA_GOLD, 0.58 * diskAlpha))
    photonGrad.addColorStop(1.0, rgba(GARGANTUA_AMBER, 0.36 * diskAlpha))
    ctx.strokeStyle = photonGrad
    ctx.lineWidth = Math.max(1.1, Math.min(3.4, bhR * 0.015))
    ctx.beginPath()
    ctx.arc(0, 0, bhR * 0.998, 0, Math.PI * 2)
    ctx.stroke()

    ctx.restore()
  }

  // 7) Blazing feathered horizontal equatorial accretion disk cutting right across the front of Gargantua
  if (diskAlpha > 0.01 && bhR > 3) {
    ctx.save()
    ctx.translate(wx, wy)
    ctx.rotate(tilt)
    ctx.globalCompositeOperation = 'lighter'

    // Outer ultra-soft amber-ember plasma sheet (fades smoothly to zero on all 4 sides)
    fillFeatheredSheet(ctx, diskRx * 1.18, Math.max(12, bhR * 0.36), [
      [0.0, GARGANTUA_CREAM, 0.42 * diskAlpha],
      [0.24, GARGANTUA_GOLD, 0.3 * diskAlpha],
      [0.58, GARGANTUA_AMBER, 0.14 * diskAlpha],
      [1.0, GARGANTUA_EMBER, 0],
    ])

    // Mid incandescent golden belt (tapered softly across equator)
    fillFeatheredSheet(ctx, diskRx * 1.0, Math.max(7, bhR * 0.165), [
      [0.0, GARGANTUA_WHITE, 0.72 * diskAlpha],
      [0.28, GARGANTUA_CREAM, 0.5 * diskAlpha],
      [0.64, GARGANTUA_GOLD, 0.2 * diskAlpha],
      [1.0, GARGANTUA_AMBER, 0],
    ])

    // Doppler-beamed left flare across the front of the sphere (approaching gas blazing hottest)
    fillFeatheredSheet(
      ctx,
      diskRx * 0.74,
      Math.max(6, bhR * 0.175),
      [
        [0.0, GARGANTUA_WHITE, 0.85 * diskAlpha],
        [0.26, GARGANTUA_CREAM, 0.48 * diskAlpha],
        [0.62, GARGANTUA_GOLD, 0.16 * diskAlpha],
        [1.0, GARGANTUA_AMBER, 0],
      ],
      -bhR * 0.88,
      0,
    )

    // Razor-fine luminous equatorial midline filament sweeping smoothly edge-to-edge
    fillFeatheredSheet(ctx, diskRx * 0.96, Math.max(2.6, bhR * 0.048), [
      [0.0, GARGANTUA_WHITE, 0.96 * diskAlpha],
      [0.32, GARGANTUA_WHITE, 0.72 * diskAlpha],
      [0.68, GARGANTUA_CREAM, 0.32 * diskAlpha],
      [1.0, GARGANTUA_GOLD, 0],
    ])

    // Fine striated gas lanes sweeping across the foreground accretion disk (vinyl-groove fiery texture)
    ctx.lineCap = 'round'
    for (const arc of GARGANTUA_ARCS) {
      if (arc.band !== 'disk') continue
      const u = ((arc.phase + bht * arc.speed * 0.75) % (Math.PI * 2)) / (Math.PI * 2)
      const xCenter = lerp(-diskRx * 0.82, diskRx * 0.82, u)
      const segHalf = diskRx * (0.12 + arc.span * 0.18)
      const yOffset = (arc.radiusFrac - 0.5) * bhR * 0.17
      const edgeFade = Math.sin(u * Math.PI) ** 1.15
      if (edgeFade <= 0.04) continue
      const leftBoost = 1.25 - u * 0.62
      const col = u < 0.42 ? GARGANTUA_WHITE : u < 0.72 ? GARGANTUA_CREAM : GARGANTUA_GOLD
      const laneGrad = ctx.createLinearGradient(xCenter - segHalf, yOffset, xCenter + segHalf, yOffset)
      const peakA = Math.min(0.85, arc.alpha * edgeFade * leftBoost * diskAlpha)
      laneGrad.addColorStop(0, rgba(col, 0))
      laneGrad.addColorStop(0.5, rgba(col, peakA))
      laneGrad.addColorStop(1, rgba(col, 0))
      ctx.strokeStyle = laneGrad
      ctx.lineWidth = Math.max(0.6, Math.min(2.1, bhR * 0.0085 * arc.widthScale))
      ctx.beginPath()
      ctx.moveTo(xCenter - segHalf, yOffset)
      ctx.lineTo(xCenter + segHalf, yOffset)
      ctx.stroke()
    }

    // Subtle cinematic anamorphic horizontal lens flare anchored at the bright left limb
    fillFeatheredSheet(
      ctx,
      diskRx * lerp(1.12, 1.52, dive),
      Math.max(1.8, bhR * 0.022),
      [
        [0.0, GARGANTUA_WHITE, 0.58 * diskAlpha],
        [0.35, GARGANTUA_CREAM, 0.28 * diskAlpha],
        [1.0, GARGANTUA_AMBER, 0],
      ],
      -bhR * 0.35,
      0,
    )

    ctx.restore()
  }

  // 8) Subtle peripheral darkening only right before plunging through the horizon
  if (absorb < 1 && lateDive > 0.02) {
    const innerR = Math.max(wR * 0.85, maxSpan * lerp(0.86, 0.38, lateDive))
    const outerR = Math.max(innerR + 60, maxSpan * lerp(1.22, 0.94, lateDive))
    const vig = ctx.createRadialGradient(wx, wy, innerR, wx, wy, outerR)
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vig.addColorStop(1, `rgba(0, 0, 0, ${(0.52 * lateDive * collapseWave).toFixed(3)})`)
    ctx.save()
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  // 9) Crossing the event horizon -> blinding incandescent white-gold flare erupting straight into the Dashboard
  if (horizonFlash > 0.01) {
    const burstScale = easeInCubic(horizonFlash)
    drawGlow(ctx, warmGlowSprite, wx, wy, maxSpan * lerp(0.3, 1.85, burstScale), burstScale)
    drawGlow(ctx, glowSprite, wx, wy, maxSpan * lerp(0.24, 1.65, burstScale), burstScale * 0.92)
    drawFourPointStar(
      ctx,
      wx,
      wy,
      maxSpan * 1.05 * burstScale,
      maxSpan * 0.34 * burstScale,
      wR * 0.24 * burstScale,
      rgba(palette.core, burstScale),
    )
  }

  if (bh.flashAlpha > 0.005 || t >= BLACK_HOLE_FLASH_SEC) {
    ctx.save()
    ctx.fillStyle = `rgba(255, 252, 245, ${t >= BLACK_HOLE_FLASH_SEC ? '1' : clamp01(bh.flashAlpha).toFixed(4)})`
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
}

export default function OnboardingCrestCanvas(props: OnboardingCrestCanvasProps): JSX.Element {
  let canvasEl: HTMLCanvasElement | undefined
  let cachedCtx: CanvasRenderingContext2D | null = null
  let rafId = 0
  let started = false
  let lastFrameAt = 0
  let elapsed = 0
  let wordmarkWallStart = 0
  let reverseWallStart = 0
  let flashWallStart = 0
  let exitingActive = false
  let exitElapsed = 0
  let wordmarkFired = false
  let reverseFired = false
  let reverseDotFired = false
  let blackHoleFired = false
  let flashFired = false
  let revealFired = false
  let readyFired = false
  let exitFired = false
  let wordmarkBurstSpawned = false
  let reverseBurstSpawned = false
  let exitBurstSpawned = false
  let width = 1280
  let height = 800
  let dpr = 1
  let wmBox: { cx: number; cy: number; R: number } | null = null
  let palette: CrestPalette = resolveTintPalette('mono')
  let glowSprite: HTMLCanvasElement | null = null
  let warmGlowSprite: HTMLCanvasElement | null = null
  const motes: AmbientMote[] = createAmbientMotes(54)
  const sparks: BurstSpark[] = []

  function measureWordmarkCenter() {
    if (!canvasEl || typeof document === 'undefined') return
    const wmEl = document.querySelector('#onboarding-welcome-title svg.onb-wm') as SVGSVGElement | null
    if (!wmEl) return
    const cRect = canvasEl.getBoundingClientRect()
    const wRect = wmEl.getBoundingClientRect()
    if (cRect.width <= 0 || wRect.width <= 0) return
    const scaleX = width / cRect.width
    const scaleY = height / cRect.height
    wmBox = {
      cx: (wRect.left + wRect.width * 0.5 - cRect.left) * scaleX,
      cy: (wRect.top + wRect.height * 0.5 - cRect.top) * scaleY,
      R: Math.max(46, Math.min(78, wRect.height * scaleY * 0.62)),
    }
  }

  function wordmarkCenter(): [number, number, number] {
    if (!wmBox) measureWordmarkCenter()
    if (wmBox) return [wmBox.cx, wmBox.cy, wmBox.R]
    return [width * 0.5, height * 0.5, Math.max(48, Math.min(76, Math.min(width, height) * 0.085))]
  }

  function spawnRingSparks(
    cx: number,
    cy: number,
    R: number,
    count: number,
    radiusScale: number,
    speedScale: number,
    maxLifeBase: number,
  ) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28
      const dist = R * radiusScale * (0.72 + Math.random() * 0.42)
      const spd = R * speedScale * (0.35 + Math.random() * 0.95)
      sparks.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        vx: Math.cos(a) * spd + R * (0.1 + Math.random() * 0.22),
        vy: Math.sin(a) * spd - R * (0.08 + Math.random() * 0.28),
        radius: 0.9 + Math.random() * 2.1,
        life: 0,
        maxLife: maxLifeBase * (0.65 + Math.random() * 0.7),
        star: Math.random() > 0.62,
      })
    }
  }

  function resize() {
    if (!canvasEl) return
    const rect = canvasEl.getBoundingClientRect()
    // Cancel CSS zoom on <html> by using offsetWidth/offsetHeight when available.
    width = canvasEl.clientWidth || rect.width || window.innerWidth
    height = canvasEl.clientHeight || rect.height || window.innerHeight
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvasEl.width = Math.max(1, Math.round(width * dpr))
    canvasEl.height = Math.max(1, Math.round(height * dpr))
    wmBox = null
    measureWordmarkCenter()
  }

  function renderFrame(t: number, dt: number, exitProgress: number | null) {
    if (!canvasEl) return
    if (!cachedCtx) {
      cachedCtx = canvasEl.getContext('2d', { willReadFrequently: true })
    }
    const ctx = cachedCtx
    if (!ctx) return
    if (!glowSprite) glowSprite = buildGlowSprite(palette.core)
    if (!warmGlowSprite) warmGlowSprite = buildGlowSprite(GARGANTUA_AMBER)

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const [wx, wy, wR] = wordmarkCenter()
    const bh = exitProgress === null ? computeBlackHoleState(t) : null
    const bhPull = bh ? bh.collapsePull : 0

    // --- Ambient drifting dust motes (drawn inward & stretched into streaks during black hole absorption) ---
    const moteFieldAlpha =
      exitProgress !== null
        ? (1 - easeInCubic(exitProgress)) * 0.9
        : bh && bh.stage !== 'idle'
          ? (1 - easeInCubic(range01(t, BLACK_HOLE_FLASH_SEC - 0.18, BLACK_HOLE_FLASH_SEC))) * 0.95
          : easeOutCubic(range01(t, 0.35, 1.3))
    if (moteFieldAlpha > 0.005) {
      const driftTime = bh && bh.stage !== 'idle' ? BLACK_HOLE_START_SEC : t
      for (const m of motes) {
        const baseX = (((m.x + m.vx * driftTime) % 1.08) - 0.04) * width
        const baseY = ((((m.y + m.vy * driftTime) % 1.08) + 1.08) % 1.08 - 0.04) * height
        const twinkle = 0.45 + 0.55 * Math.sin(t * m.twinkleSpeed + m.phase)
        const a = m.alpha * twinkle * moteFieldAlpha
        if (a <= 0.01) continue

        if (bhPull > 0.002) {
          // Hyperspace parallax warp: as the viewer plunges INTO the black hole, stars stream
          // radially OUTWARD past the viewer's peripheral vision with slight spiral roll.
          const dx = baseX - wx
          const dy = baseY - wy
          const dist0 = Math.max(18, Math.hypot(dx, dy))
          const baseAngle = Math.atan2(dy, dx)
          const dive = bhPull ** 1.05
          const theta = baseAngle - dive * (0.24 + (m.phase % 0.18))
          const r = dist0 * (1 + dive * 3.15)
          const stretch = Math.min(r * 0.65, 10 + dive * 115 * (0.6 + m.radius * 0.35))
          const rTail = Math.max(10, r - stretch)
          const mx = wx + Math.cos(theta) * r
          const my = wy + Math.sin(theta) * r
          const tx = wx + Math.cos(theta + 0.03 * dive) * rTail
          const ty = wy + Math.sin(theta + 0.03 * dive) * rTail

          ctx.strokeStyle = rgba(palette.core, Math.min(1, a * (1 + dive * 0.6)))
          ctx.lineWidth = Math.max(0.9, m.radius * (1 + dive * 1.15))
          ctx.beginPath()
          ctx.moveTo(tx, ty)
          ctx.lineTo(mx, my)
          ctx.stroke()
        } else if (m.star) {
          if (m.radius > 1.25 && glowSprite) {
            drawGlow(ctx, glowSprite, baseX, baseY, m.radius * 5.2, a * 0.34)
          }
          drawFourPointStar(
            ctx,
            baseX,
            baseY,
            m.radius * 2.2,
            m.radius * 2.2,
            m.radius * 0.24,
            rgba(palette.core, a),
          )
        } else {
          ctx.fillStyle = rgba(palette.primary, a)
          ctx.beginPath()
          ctx.arc(baseX, baseY, m.radius, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }

    if (exitProgress !== null) {
      // --- Exit dissolve centered around the PROJECT DELTA wordmark ---
      if (!exitBurstSpawned) {
        exitBurstSpawned = true
        spawnRingSparks(wx, wy, wR * 1.45, 42, 0.72, 0.9, 0.72)
      }

      const flash = Math.sin(range01(exitProgress, 0.0, 0.3) * Math.PI)
      if (flash > 0.01) {
        drawGlow(ctx, glowSprite, wx, wy, wR * 1.85, flash * 0.42)
      }

      const arcPhase = range01(exitProgress, 0.02, 0.72)
      if (arcPhase < 1) {
        const arcAlpha = (1 - easeInCubic(range01(exitProgress, 0.38, 0.72))) * 0.94
        const arcR = wR * lerp(1.15, 1.35, easeOutCubic(arcPhase))
        const thick = wR * lerp(0.055, 0.009, easeOutCubic(arcPhase))
        const span = lerp(1.75, 0.52, easeInOutCubic(arcPhase))
        const rightCenter = lerp(0.15, 0.34, arcPhase)
        const leftCenter = lerp(Math.PI - 0.15, Math.PI - 0.34, arcPhase)

        ctx.save()
        ctx.globalAlpha = clamp01(arcAlpha)
        ctx.fillStyle = rgba(palette.core, 0.95)
        drawTaperedArc(ctx, wx, wy, arcR, rightCenter - span * 0.5, rightCenter + span * 0.5, thick, (u) => Math.sin(u * Math.PI) ** 1.4, 34)
        drawTaperedArc(ctx, wx, wy, arcR, leftCenter - span * 0.5, leftCenter + span * 0.5, thick, (u) => Math.sin(u * Math.PI) ** 1.4, 34)
        ctx.restore()
      }
    } else {
      // --- Centered dot-to-dial entrance + horizontal laser-rail handoff into PROJECT DELTA ---
      renderWordmarkEntrance(ctx, wx, wy, wR, t, palette, glowSprite, () => {
        if (!wordmarkBurstSpawned) {
          wordmarkBurstSpawned = true
          for (let i = 0; i < 18; i++) {
            const side = i % 2 === 0 ? 1 : -1
            sparks.push({
              x: wx + side * wR * (0.28 + Math.random() * 1.85),
              y: wy + (Math.random() - 0.5) * 14,
              vx: side * wR * (1.35 + Math.random() * 2.1),
              vy: (Math.random() - 0.5) * 16,
              radius: 0.95 + Math.random() * 1.6,
              life: 0,
              maxLife: 0.55 + Math.random() * 0.35,
              star: Math.random() > 0.52,
            })
          }
        }
      })

      drawWordmarkBloom(ctx, wx, wy, wR, t, glowSprite)

      // --- 5ms after settle: mirror reverse sequence back to a single point dot ---
      if (t >= REVERSE_START_SEC) {
        renderWordmarkReverse(ctx, wx, wy, wR, t, palette, glowSprite, () => {
          if (!reverseBurstSpawned) {
            reverseBurstSpawned = true
            for (let i = 0; i < 16; i++) {
              const side = i % 2 === 0 ? 1 : -1
              const startX = wx + side * wR * (0.9 + Math.random() * 1.4)
              sparks.push({
                x: startX,
                y: wy + (Math.random() - 0.5) * 12,
                vx: -side * wR * (1.35 + Math.random() * 1.85),
                vy: (Math.random() - 0.5) * 12,
                radius: 0.9 + Math.random() * 1.4,
                life: 0,
                maxLife: 0.42 + Math.random() * 0.25,
                star: Math.random() > 0.55,
              })
            }
          }
        })
      }

      // --- Point dot -> Interstellar Gargantua plunge -> blinding horizon flash ---
      if (t >= BLACK_HOLE_START_SEC) {
        renderBlackHoleSequence(ctx, wx, wy, wR, width, height, t, palette, glowSprite, warmGlowSprite)
      }
    }

    // --- Update & render burst sparks / dissolve embers ---
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]!
      s.life += dt
      if (s.life >= s.maxLife) {
        sparks.splice(i, 1)
        continue
      }
      const u = s.life / s.maxLife
      const drag = Math.exp(-dt * 2.1)
      s.vx *= drag
      s.vy = s.vy * drag - dt * 18
      s.x += s.vx * dt
      s.y += s.vy * dt
      const a = Math.sin(Math.min(1, u * 5) * (Math.PI / 2)) * (1 - u) ** 1.35
      if (s.star) {
        drawFourPointStar(ctx, s.x, s.y, s.radius * 2.6, s.radius * 2.6, s.radius * 0.35, rgba(palette.core, a))
      } else {
        ctx.fillStyle = rgba(palette.primary, a * 0.92)
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.radius * (1 - u * 0.4), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  function tick(now: number) {
    if (!started) {
      started = true
      lastFrameAt = now
      renderFrame(0, 0, exitingActive ? 0 : null)
      rafId = requestAnimationFrame(tick)
      return
    }
    const rawDeltaMs = now - lastFrameAt
    const inHoldWindow = elapsed >= WORDMARK_SETTLED_SEC && elapsed < REVERSE_START_SEC - 0.05
    const inDotPause = elapsed >= REVERSE_COMPLETE_SEC + 0.04 && elapsed < BLACK_HOLE_START_SEC - 0.05
    const isIdle = (inHoldWindow || inDotPause) && !exitingActive && sparks.length === 0
    if (isIdle && rawDeltaMs < 65) {
      rafId = requestAnimationFrame(tick)
      return
    }
    lastFrameAt = now

    let dt = Math.max(0.001, rawDeltaMs / 1000)
    if (!wordmarkFired) {
      // Keep early dot & dial frames deterministic during initial hydration.
      dt = Math.min(elapsed < 0.35 ? 0.06 : 0.1, dt)
      elapsed += dt
      if (elapsed >= WORDMARK_START_SEC + WORDMARK_TEXT_DELAY_SEC) {
        wordmarkFired = true
        wordmarkWallStart = now
        elapsed = WORDMARK_START_SEC + WORDMARK_TEXT_DELAY_SEC
        props.onWordmarkStart?.()
      }
    } else if (!reverseFired && !exitingActive) {
      // Hold 5ms in real wall-clock after CSS wordmark finishes settling.
      const sinceWordmark = Math.max(0, (now - wordmarkWallStart) / 1000)
      const nextElapsed = Math.min(REVERSE_START_SEC, WORDMARK_START_SEC + WORDMARK_TEXT_DELAY_SEC + sinceWordmark)
      dt = Math.max(0.001, nextElapsed - elapsed)
      elapsed = nextElapsed
      if (elapsed >= REVERSE_START_SEC) {
        reverseFired = true
        reverseWallStart = now
        props.onWordmarkReverse?.()
      }
    } else if (reverseFired && !blackHoleFired && !exitingActive) {
      // Lock reverse Canvas beats and dot pause to the same wall clock as CSS .onb-wm-reverse.
      const sinceReverse = Math.max(0, (now - reverseWallStart) / 1000)
      const nextElapsed = Math.min(BLACK_HOLE_START_SEC, REVERSE_START_SEC + sinceReverse)
      dt = Math.max(0.001, nextElapsed - elapsed)
      elapsed = nextElapsed
      if (elapsed >= BLACK_HOLE_START_SEC) {
        blackHoleFired = true
        props.onBlackHoleAbsorb?.()
      }
    } else if (blackHoleFired && !exitingActive) {
      // Advance black hole absorption smoothly (clamped against heavy main-thread stalls)
      // so accretion, frame implosion, and peak white flash always render cleanly.
      dt = Math.min(0.08, dt)
      elapsed += dt
      if (!flashFired && elapsed >= BLACK_HOLE_FLASH_SEC - 0.14) {
        flashFired = true
        flashWallStart = now
        props.onBlackHoleFlash?.()
      }
      if (!revealFired && flashFired && elapsed >= BLACK_HOLE_REVEAL_SEC && now - flashWallStart >= 135) {
        revealFired = true
        props.onBlackHoleReveal?.()
      }
    } else {
      dt = Math.min(0.08, dt)
      elapsed += dt
    }

    if (!readyFired && elapsed >= INTRO_READY_SEC) {
      readyFired = true
      props.onReady?.()
    }

    if (!reverseDotFired && !exitingActive && elapsed >= REVERSE_COMPLETE_SEC) {
      reverseDotFired = true
      props.onReverseDot?.()
    }

    let exitProgress: number | null = null
    if (exitingActive) {
      exitElapsed += dt
      exitProgress = clamp01(exitElapsed / EXIT_DURATION_SEC)
    }

    renderFrame(elapsed, dt, exitProgress)

    if (exitProgress !== null && exitProgress >= 1) {
      if (!exitFired) {
        exitFired = true
        props.onExitComplete?.()
      }
      return
    }

    rafId = requestAnimationFrame(tick)
  }

  createEffect(
    () => props.accent,
    (accent) => {
      palette = resolveTintPalette(accent)
      if (typeof document !== 'undefined') {
        glowSprite = buildGlowSprite(palette.core)
      }
      if (untrack(() => props.reduceMotion) && canvasEl) {
        renderFrame(SETTLED_PREVIEW_SEC, 0, null)
      }
    },
  )

  createEffect(
    () => props.exiting,
    (exiting) => {
      if (!exiting || exitingActive) return
      if (untrack(() => props.reduceMotion)) {
        if (!exitFired) {
          exitFired = true
          props.onExitComplete?.()
        }
        return
      }
      exitingActive = true
      exitElapsed = 0
      lastFrameAt = performance.now()
    },
  )

  onSettled(() => {
    palette = resolveTintPalette(untrack(() => props.accent))
    glowSprite = buildGlowSprite(palette.core)
    warmGlowSprite = buildGlowSprite(GARGANTUA_AMBER)
    resize()

    const onResize = () => {
      resize()
      if (untrack(() => props.reduceMotion)) {
        renderFrame(SETTLED_PREVIEW_SEC, 0, null)
      }
    }
    window.addEventListener('resize', onResize)

    if (untrack(() => props.reduceMotion)) {
      renderFrame(SETTLED_PREVIEW_SEC, 0, null)
      if (!wordmarkFired) {
        wordmarkFired = true
        props.onWordmarkStart?.()
      }
      if (!readyFired) {
        readyFired = true
        props.onReady?.()
      }
    } else {
      rafId = requestAnimationFrame(tick)
    }

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  })

  return (
    <canvas
      ref={(el) => {
        canvasEl = el
      }}
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 size-full block"
    />
  )
}
