// Pure, deterministic vector geometry and staggered kinetic timing descriptors
// for the stacked, forward-italic "PROJECT / DELTA" onboarding wordmark.
// Every glyph is authored on an upright geometric grid and transformed together
// inside a single skewX(-20) group so slants, stroke weights, and kerning lock.

export type WordmarkWipeDir = 'ltr' | 'rtl' | 'ttb'

export interface WordmarkGlyph {
  id: string
  char: string
  row: 'top' | 'bottom'
  /** Solid outer silhouette (closed counters filled; carved via SVG mask). */
  outer: string
  /** Optional interior counter cutout that punches open after the slab wipe. */
  counter?: string
  /** Mask wipe bounding box in upright SVG user-space [x, y, width, height]. */
  bbox: [number, number, number, number]
  /** Counter mask transform-origin in upright SVG user-space [x, y]. */
  counterOrigin?: [number, number]
  wipeDir: WordmarkWipeDir
  /** Start delay (ms) of the thin leading trace-stroke relative to wordmark launch. */
  traceDelayMs: number
  /** Start delay (ms) of the solid parallelogram slab wipe. */
  wipeDelayMs: number
  /** Duration (ms) of the solid slab wipe. */
  wipeDurationMs: number
  /** Start delay (ms) for the counter cutout to snap open (closed-counter glyphs). */
  counterDelayMs?: number
}

export interface WordmarkSlashAccent {
  id: string
  path: string
  origin: [number, number]
  dir: 'ltr' | 'rtl'
  delayMs: number
  durationMs: number
}

export const WORDMARK_VIEWBOX = '0 0 580 144'
export const WORDMARK_SKEW_TRANSFORM = 'translate(52, 0) skewX(-20)'
export const WORDMARK_START_SEC = 0
export const WORDMARK_TEXT_DELAY_SEC = 0.82
export const WORDMARK_DIAL_OFFSET_MS = 0
export const WORDMARK_LOCK_MS = 1220

// Precomputed 12-tick radial astrolabe dial ring centered at (0, 0) in upright space
export const WORDMARK_DIAL_TICKS_PATH = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2
  const r0 = i % 3 === 0 ? 39 : 41.5
  const r1 = i % 3 === 0 ? 48 : 46
  return `M ${(Math.cos(a) * r0).toFixed(2)} ${(Math.sin(a) * r0).toFixed(2)} L ${(Math.cos(a) * r1).toFixed(2)} ${(Math.sin(a) * r1).toFixed(2)}`
}).join(' ')

// Upper row: PROJECT (y = 18..50, stem ~8, bar ~6.5, subtle 4.5 chamfer).
// Lower row: DELTA   (y = 60..122, stem ~15, bar ~12, sharp chamfer & dagger T).
export const WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
  // --- Upper row: P R O J E C T ---
  {
    id: 'p1',
    char: 'P',
    row: 'top',
    outer: 'M 82 18 H 126 L 130 22.5 V 33.5 L 125.5 38 H 96 V 50 H 88 V 24.5 H 77 Z',
    counter: 'M 96 24.5 H 119 L 121.5 27 V 29.5 L 119 31.5 H 96 Z',
    bbox: [75, 16, 57, 36],
    counterOrigin: [108.5, 28],
    wipeDir: 'ltr',
    traceDelayMs: 130,
    wipeDelayMs: 210,
    wipeDurationMs: 170,
    counterDelayMs: 325,
  },
  {
    id: 'r1',
    char: 'R',
    row: 'top',
    outer: 'M 139 18 H 176.5 L 181 22.5 V 32.5 L 176.5 37 H 168 L 181 50 H 171 L 158.5 37 H 147 V 50 H 139 Z',
    counter: 'M 147 24.5 H 170 L 172.5 26.8 V 28.8 L 170 30.8 H 147 Z',
    bbox: [137, 16, 46, 36],
    counterOrigin: [159.5, 27.6],
    wipeDir: 'ttb',
    traceDelayMs: 185,
    wipeDelayMs: 265,
    wipeDurationMs: 170,
    counterDelayMs: 380,
  },
  {
    id: 'o1',
    char: 'O',
    row: 'top',
    outer: 'M 195 18 H 229 L 234 23 V 45 L 229 50 H 195 L 190 45 V 23 Z',
    counter: 'M 199.5 24.5 H 224.5 L 226 26 V 42 L 224.5 43.5 H 199.5 L 198 42 V 26 Z',
    bbox: [188, 16, 48, 36],
    counterOrigin: [212, 34],
    wipeDir: 'ltr',
    traceDelayMs: 240,
    wipeDelayMs: 320,
    wipeDurationMs: 175,
    counterDelayMs: 440,
  },
  {
    id: 'j1',
    char: 'J',
    row: 'top',
    // Sharp slanted needle finial at crown echoes the signature upper-row flick.
    outer:
      'M 251 18 H 269 V 12 L 273.5 5 L 277 12 V 45 L 272 50 H 247.5 L 243 45.5 V 39 H 251 V 43.5 H 267.5 L 269 42 V 24.5 H 251 Z',
    bbox: [241, 3, 38, 49],
    wipeDir: 'ttb',
    traceDelayMs: 295,
    wipeDelayMs: 375,
    wipeDurationMs: 175,
  },
  {
    id: 'e1',
    char: 'E',
    row: 'top',
    outer: 'M 286 18 H 326 L 323.5 24.5 H 294 V 31 H 319 L 316.5 37 H 294 V 43.5 H 326 L 323.5 50 H 286 Z',
    bbox: [284, 16, 44, 36],
    wipeDir: 'ltr',
    traceDelayMs: 350,
    wipeDelayMs: 430,
    wipeDurationMs: 170,
  },
  {
    id: 'c1',
    char: 'C',
    row: 'top',
    outer: 'M 340 18 H 377 L 374.5 24.5 H 344.5 L 343 26 V 42 L 344.5 43.5 H 377 L 374.5 50 H 340 L 335 45 V 23 Z',
    bbox: [333, 16, 46, 36],
    wipeDir: 'ltr',
    traceDelayMs: 405,
    wipeDelayMs: 485,
    wipeDurationMs: 170,
  },
  {
    id: 't1',
    char: 'T',
    row: 'top',
    outer: 'M 384 18 H 432 L 427.5 24.5 H 411 V 50 H 403 V 24.5 H 381.5 Z',
    bbox: [379, 16, 55, 36],
    wipeDir: 'ltr',
    traceDelayMs: 460,
    wipeDelayMs: 540,
    wipeDurationMs: 180,
  },

  // --- Lower hero row: D E L T A ---
  {
    id: 'd2',
    char: 'D',
    row: 'bottom',
    outer: 'M 28 60 H 102 L 116 74 V 108 L 102 122 H 28 Z',
    counter: 'M 43 72.5 H 95 L 101.5 79 V 103 L 95 109.5 H 43 Z',
    bbox: [26, 58, 92, 66],
    counterOrigin: [72, 91],
    wipeDir: 'ltr',
    traceDelayMs: 310,
    wipeDelayMs: 410,
    wipeDurationMs: 215,
    counterDelayMs: 565,
  },
  {
    id: 'e2',
    char: 'E',
    row: 'bottom',
    outer: 'M 130 60 H 210 L 203 72 H 144.5 V 85 H 196 L 189.5 96.5 H 144.5 V 110 H 204 L 197 122 H 130 Z',
    bbox: [128, 58, 84, 66],
    wipeDir: 'ttb',
    traceDelayMs: 430,
    wipeDelayMs: 530,
    wipeDurationMs: 210,
  },
  {
    id: 'l2',
    char: 'L',
    row: 'bottom',
    outer: 'M 222 60 H 236.5 V 110 H 294 L 287 122 H 222 Z',
    bbox: [220, 58, 76, 66],
    wipeDir: 'ttb',
    traceDelayMs: 545,
    wipeDelayMs: 645,
    wipeDurationMs: 205,
  },
  {
    id: 't2',
    char: 'T',
    row: 'bottom',
    // Downward dagger-point stem; the crossbar whips across separately as a slash accent.
    outer: 'M 333 60 H 348 V 122 L 333 136 Z',
    bbox: [331, 58, 19, 80],
    wipeDir: 'ttb',
    traceDelayMs: 660,
    wipeDelayMs: 755,
    wipeDurationMs: 205,
  },
  {
    id: 'a2',
    char: 'A',
    row: 'bottom',
    outer: 'M 437 60 H 454 L 500 122 H 483 L 474 109 H 416 L 407 122 H 388 Z',
    counter: 'M 445.5 75 L 462 97 H 428.5 Z',
    bbox: [386, 58, 116, 66],
    counterOrigin: [445.5, 89],
    wipeDir: 'ltr',
    traceDelayMs: 770,
    wipeDelayMs: 865,
    wipeDurationMs: 215,
    counterDelayMs: 1020,
  },
] as const

// Persistent katana spurs & crossbars that whip out in crisp overlapping snaps.
export const WORDMARK_ACCENTS: readonly WordmarkSlashAccent[] = [
  {
    id: 'd-spur',
    path: 'M 30 110 H 16 L 4 122 H 30 Z',
    origin: [30, 116],
    dir: 'rtl',
    delayMs: 540,
    durationMs: 190,
  },
  {
    id: 't-bar',
    path: 'M 291 60 H 398 L 391 72 H 284 Z',
    origin: [284, 66],
    dir: 'ltr',
    delayMs: 815,
    durationMs: 210,
  },
  {
    id: 'a-spur',
    path: 'M 476 97 H 534 L 522 109 H 484 Z',
    origin: [476, 103],
    dir: 'ltr',
    delayMs: 1010,
    durationMs: 200,
  },
] as const

export function wipeOriginForGlyph(g: WordmarkGlyph): [number, number] {
  const [x, y, w, h] = g.bbox
  if (g.wipeDir === 'rtl') return [x + w, y + h / 2]
  if (g.wipeDir === 'ttb') return [x + w / 2, y]
  return [x, y + h / 2]
}

export function reverseWipeDelayMs(g: WordmarkGlyph): number {
  return Math.max(0, Math.round((890 - g.wipeDelayMs) * 0.72))
}

export function reverseWipeDurationMs(g: WordmarkGlyph): number {
  return Math.max(120, Math.round(g.wipeDurationMs * 0.78))
}

export function reverseCounterDelayMs(g: WordmarkGlyph): number {
  return Math.max(0, reverseWipeDelayMs(g) - 45)
}

export function reverseAccentDelayMs(acc: WordmarkSlashAccent): number {
  return Math.max(0, Math.round((1050 - acc.delayMs) * 0.56))
}

export function reverseAccentDurationMs(acc: WordmarkSlashAccent): number {
  return Math.max(130, Math.round(acc.durationMs * 0.8))
}
