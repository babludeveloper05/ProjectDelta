// Pure, deterministic timeline, easing, particle-seed, and monochrome palette
// helpers for the full-screen animated onboarding crest sequence.

export type OnboardingPhase = 'intro' | 'ready' | 'exiting'

export const CREST_VECTOR_START_SEC = 1.26
export const INTRO_READY_SEC = 1.45
export const EXIT_DURATION_SEC = 0.68
export const SETTLED_PREVIEW_SEC = 2.2
export const WORDMARK_SETTLED_SEC = 2.04
export const REVERSE_HOLD_SEC = 0.005
export const REVERSE_START_SEC = Number((WORDMARK_SETTLED_SEC + REVERSE_HOLD_SEC).toFixed(3))
export const REVERSE_DURATION_SEC = 1.96
export const REVERSE_COMPLETE_SEC = Number((REVERSE_START_SEC + REVERSE_DURATION_SEC).toFixed(3))
export const BLACK_HOLE_DOT_PAUSE_SEC = 0.36
export const BLACK_HOLE_START_SEC = Number((REVERSE_COMPLETE_SEC + BLACK_HOLE_DOT_PAUSE_SEC).toFixed(3))
export const BLACK_HOLE_ABSORB_SEC = 1.78
export const BLACK_HOLE_FLASH_SEC = Number((BLACK_HOLE_START_SEC + BLACK_HOLE_ABSORB_SEC).toFixed(3))
export const BLACK_HOLE_REVEAL_SEC = Number((BLACK_HOLE_FLASH_SEC + 0.14).toFixed(3))
export const BLACK_HOLE_FLASH_FADE_SEC = 0.64
export const BLACK_HOLE_COMPLETE_SEC = Number((BLACK_HOLE_REVEAL_SEC + BLACK_HOLE_FLASH_FADE_SEC).toFixed(3))

export type BlackHoleStage = 'idle' | 'absorbing' | 'flash' | 'revealed'

export interface BlackHoleState {
  stage: BlackHoleStage
  bhTime: number
  absorbProgress: number
  collapsePull: number
  flashAlpha: number
}

export interface RgbTuple {
  r: number
  g: number
  b: number
}

export interface CrestPalette {
  core: RgbTuple
  primary: RgbTuple
  secondary: RgbTuple
  muted: RgbTuple
}

export interface AmbientMote {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  alpha: number
  phase: number
  twinkleSpeed: number
  star: boolean
}

export interface CrestStageWeights {
  sealSnap: number
  ringSplit: number
  antlerBloom: number
  antlerCollapse: number
  brushSweep: number
  crestAssemble: number
  ribbonDraw: number
  tasselUnfurl: number
  idleBreath: number
}

export function clamp01(v: number): number {
  if (v <= 0) return 0
  if (v >= 1) return 1
  return v
}

export function range01(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0
  return clamp01((t - start) / (end - start))
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t)
  return 1 - (1 - x) ** 3
}

export function easeInCubic(t: number): number {
  const x = clamp01(t)
  return x * x * x
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
}

export function easeOutExpo(t: number): number {
  const x = clamp01(t)
  return x === 1 ? 1 : 1 - 2 ** (-10 * x)
}

export function easeOutQuart(t: number): number {
  const x = clamp01(t)
  return 1 - (1 - x) ** 4
}

export function easeInQuart(t: number): number {
  const x = clamp01(t)
  return x * x * x * x
}

export function easeOutBack(t: number, overshoot = 1.45): number {
  const x = clamp01(t)
  const c3 = overshoot + 1
  return 1 + c3 * (x - 1) ** 3 + overshoot * (x - 1) ** 2
}

export function easeInOutSine(t: number): number {
  const x = clamp01(t)
  return -(Math.cos(Math.PI * x) - 1) / 2
}

export function rgba(c: RgbTuple, alpha: number): string {
  const a = clamp01(alpha)
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${a.toFixed(4)})`
}

export function resolveOnboardingPhase(
  elapsedSec: number,
  exiting: boolean,
  reduceMotion: boolean,
): OnboardingPhase {
  if (exiting) return 'exiting'
  if (reduceMotion || elapsedSec >= INTRO_READY_SEC) return 'ready'
  return 'intro'
}

export function computeCrestStageWeights(t: number): CrestStageWeights {
  const sealSnap = easeOutCubic(range01(t, 0.0, 0.36))
  const ringSplit = easeOutCubic(range01(t, 0.28, 0.62))
  const antlerBloom = easeOutQuart(range01(t, 0.5, 0.8))
  const antlerCollapse = easeInCubic(range01(t, 0.8, 1.06))
  const brushSweep = easeOutExpo(range01(t, 1.02, 1.54))
  const crestAssemble = easeOutCubic(range01(t, 1.26, 1.88))
  const ribbonDraw = easeInOutCubic(range01(t, 1.38, 1.94))
  const tasselUnfurl = easeOutCubic(range01(t, 1.5, 1.98))
  const idleBreath = easeInOutSine(range01(t, 1.85, 2.35))

  return {
    sealSnap,
    ringSplit,
    antlerBloom,
    antlerCollapse,
    brushSweep,
    crestAssemble,
    ribbonDraw,
    tasselUnfurl,
    idleBreath,
  }
}

export function computeBlackHoleState(t: number): BlackHoleState {
  if (t < BLACK_HOLE_START_SEC) {
    return {
      stage: 'idle',
      bhTime: 0,
      absorbProgress: 0,
      collapsePull: 0,
      flashAlpha: 0,
    }
  }
  const bhTime = t - BLACK_HOLE_START_SEC
  const absorbProgress = range01(t, BLACK_HOLE_START_SEC, BLACK_HOLE_FLASH_SEC)
  const collapsePull = easeInCubic(absorbProgress)

  let flashAlpha = 0
  const flashLeadStart = BLACK_HOLE_FLASH_SEC - 0.14
  if (t >= flashLeadStart && t < BLACK_HOLE_FLASH_SEC) {
    flashAlpha = easeInCubic(range01(t, flashLeadStart, BLACK_HOLE_FLASH_SEC))
  } else if (t >= BLACK_HOLE_FLASH_SEC && t < BLACK_HOLE_REVEAL_SEC) {
    flashAlpha = 1
  } else if (t >= BLACK_HOLE_REVEAL_SEC && t < BLACK_HOLE_COMPLETE_SEC) {
    flashAlpha = 1 - easeOutCubic(range01(t, BLACK_HOLE_REVEAL_SEC, BLACK_HOLE_COMPLETE_SEC))
  }

  const stage: BlackHoleStage =
    t >= BLACK_HOLE_COMPLETE_SEC
      ? 'revealed'
      : t >= BLACK_HOLE_FLASH_SEC - 0.06
        ? 'flash'
        : 'absorbing'

  return {
    stage,
    bhTime,
    absorbProgress,
    collapsePull,
    flashAlpha,
  }
}

// Pure achromatic monochrome by default; mirrors the optional accent presets
// configured in Settings > Appearance without introducing unrelated colors.
const TINT_PALETTES: Record<string, CrestPalette> = {
  mono: {
    core: { r: 255, g: 255, b: 255 },
    primary: { r: 232, g: 232, b: 232 },
    secondary: { r: 178, g: 178, b: 178 },
    muted: { r: 122, g: 122, b: 122 },
  },
  amber: {
    core: { r: 255, g: 250, b: 236 },
    primary: { r: 238, g: 214, b: 158 },
    secondary: { r: 186, g: 168, b: 128 },
    muted: { r: 128, g: 116, b: 92 },
  },
  rose: {
    core: { r: 255, g: 244, b: 246 },
    primary: { r: 240, g: 188, b: 196 },
    secondary: { r: 186, g: 146, b: 154 },
    muted: { r: 128, g: 102, b: 108 },
  },
  emerald: {
    core: { r: 244, g: 255, b: 250 },
    primary: { r: 184, g: 232, b: 210 },
    secondary: { r: 140, g: 184, b: 164 },
    muted: { r: 98, g: 128, b: 116 },
  },
  violet: {
    core: { r: 246, g: 245, b: 255 },
    primary: { r: 198, g: 194, b: 246 },
    secondary: { r: 152, g: 148, b: 196 },
    muted: { r: 106, g: 104, b: 138 },
  },
}

export function resolveTintPalette(tint: string | undefined): CrestPalette {
  if (tint && tint in TINT_PALETTES) {
    return TINT_PALETTES[tint]!
  }
  return TINT_PALETTES.mono!
}

// Deterministic Mulberry32 generator so floating dust motes stay reproducible.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let r = Math.imul(a ^ (a >>> 15), 1 | a)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

// Seed ambient dust motes weighted toward the center and upper-right drift field.
export function createAmbientMotes(count: number, seed = 20261219): AmbientMote[] {
  const rand = mulberry32(seed)
  const motes: AmbientMote[] = []
  for (let i = 0; i < count; i++) {
    const biased = i < Math.floor(count * 0.62)
    const x = biased ? 0.36 + rand() * 0.52 : 0.08 + rand() * 0.84
    const y = biased ? 0.16 + rand() * 0.48 : 0.1 + rand() * 0.78
    motes.push({
      x,
      y,
      vx: 0.004 + rand() * 0.011,
      vy: -(0.005 + rand() * 0.014),
      radius: 0.7 + rand() * 1.9,
      alpha: 0.18 + rand() * 0.58,
      phase: rand() * Math.PI * 2,
      twinkleSpeed: 1.2 + rand() * 2.4,
      star: rand() > 0.74,
    })
  }
  return motes
}
