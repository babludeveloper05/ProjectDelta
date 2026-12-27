import test from 'node:test'
import assert from 'node:assert/strict'
import {
  INTRO_READY_SEC,
  computeCrestStageWeights,
  createAmbientMotes,
  resolveOnboardingPhase,
  resolveTintPalette,
} from './onboarding-motion'

test('resolveOnboardingPhase transitions from intro to ready and exiting cleanly', () => {
  assert.equal(resolveOnboardingPhase(0, false, false), 'intro')
  assert.equal(resolveOnboardingPhase(INTRO_READY_SEC - 0.05, false, false), 'intro')
  assert.equal(resolveOnboardingPhase(INTRO_READY_SEC, false, false), 'ready')
  assert.equal(resolveOnboardingPhase(0, false, true), 'ready')
  assert.equal(resolveOnboardingPhase(0.2, true, false), 'exiting')
  assert.equal(resolveOnboardingPhase(3.0, true, true), 'exiting')
})

test('computeCrestStageWeights progresses through ordered beats and settles at 1', () => {
  const early = computeCrestStageWeights(0.18)
  assert.ok(early.sealSnap > 0 && early.sealSnap < 1)
  assert.equal(early.antlerBloom, 0)
  assert.equal(early.crestAssemble, 0)

  const burst = computeCrestStageWeights(0.75)
  assert.equal(burst.sealSnap, 1)
  assert.ok(burst.antlerBloom > 0.8)
  assert.equal(burst.antlerCollapse, 0)
  assert.equal(burst.brushSweep, 0)

  const sweep = computeCrestStageWeights(1.18)
  assert.equal(sweep.antlerCollapse, 1)
  assert.ok(sweep.brushSweep > 0.5)

  const settled = computeCrestStageWeights(2.8)
  for (const [key, val] of Object.entries(settled)) {
    assert.equal(val, 1, `expected ${key} to settle at 1`)
  }
})

test('resolveTintPalette defaults to strict achromatic monochrome', () => {
  const mono = resolveTintPalette('mono')
  const fallback = resolveTintPalette('unknown')
  assert.deepEqual(fallback, mono)
  for (const swatch of [mono.core, mono.primary, mono.secondary, mono.muted]) {
    assert.equal(swatch.r, swatch.g)
    assert.equal(swatch.g, swatch.b)
  }
  assert.ok(mono.core.r > mono.primary.r && mono.primary.r > mono.secondary.r)
})

test('createAmbientMotes generates deterministic, in-bounds drifting particles', () => {
  const a = createAmbientMotes(24)
  const b = createAmbientMotes(24)
  assert.deepEqual(a, b)
  assert.equal(a.length, 24)
  for (const m of a) {
    assert.ok(m.x >= 0 && m.x <= 1)
    assert.ok(m.y >= 0 && m.y <= 1)
    assert.ok(m.vx > 0 && m.vy < 0)
    assert.ok(m.alpha > 0 && m.alpha <= 1)
  }
})

test('wordmark glyphs spell PROJECT DELTA with valid masks and ordered staggers', async () => {
  const {
    WORDMARK_ACCENTS,
    WORDMARK_DIAL_OFFSET_MS,
    WORDMARK_DIAL_TICKS_PATH,
    WORDMARK_GLYPHS,
    WORDMARK_LOCK_MS,
    WORDMARK_START_SEC,
    WORDMARK_TEXT_DELAY_SEC,
    wipeOriginForGlyph,
  } = await import('./wordmark-geometry')
  assert.equal(WORDMARK_START_SEC, 0)
  assert.ok(WORDMARK_TEXT_DELAY_SEC > 0.5 && WORDMARK_TEXT_DELAY_SEC < 1.2)
  assert.ok(WORDMARK_DIAL_TICKS_PATH.startsWith('M ') && !WORDMARK_DIAL_TICKS_PATH.includes('NaN'))
  const top = WORDMARK_GLYPHS.filter((g) => g.row === 'top')
  const bottom = WORDMARK_GLYPHS.filter((g) => g.row === 'bottom')
  assert.equal(top.map((g) => g.char).join(''), 'PROJECT')
  assert.equal(bottom.map((g) => g.char).join(''), 'DELTA')

  for (const row of [top, bottom]) {
    for (let i = 1; i < row.length; i++) {
      assert.ok(row[i]!.traceDelayMs > row[i - 1]!.traceDelayMs, 'trace delays advance monotonically')
      assert.ok(row[i]!.wipeDelayMs > row[i - 1]!.wipeDelayMs, 'wipe delays advance monotonically')
    }
  }

  for (const g of WORDMARK_GLYPHS) {
    assert.ok(g.outer.startsWith('M '), `glyph ${g.id} has valid SVG path`)
    assert.ok(g.traceDelayMs >= WORDMARK_DIAL_OFFSET_MS, `glyph ${g.id} waits for dial calibration`)
    assert.ok(g.wipeDelayMs > g.traceDelayMs, `glyph ${g.id} trace leads solid wipe`)
    const [ox, oy] = wipeOriginForGlyph(g)
    assert.ok(Number.isFinite(ox) && Number.isFinite(oy))
    if (g.counter) {
      assert.ok(g.counterOrigin && g.counterDelayMs !== undefined)
      assert.ok(g.counterDelayMs! > g.wipeDelayMs, `glyph ${g.id} counter carves after slab starts`)
    }
  }

  for (const acc of WORDMARK_ACCENTS) {
    assert.ok(acc.delayMs + acc.durationMs <= WORDMARK_LOCK_MS, `accent ${acc.id} finishes by lock time`)
  }
})

test('wordmark reverse choreography starts 5ms after settle and unwinds cleanly', async () => {
  const {
    REVERSE_COMPLETE_SEC,
    REVERSE_DURATION_SEC,
    REVERSE_HOLD_SEC,
    REVERSE_START_SEC,
    WORDMARK_SETTLED_SEC,
  } = await import('./onboarding-motion')
  const {
    WORDMARK_ACCENTS,
    WORDMARK_GLYPHS,
    reverseAccentDelayMs,
    reverseAccentDurationMs,
    reverseCounterDelayMs,
    reverseWipeDelayMs,
    reverseWipeDurationMs,
  } = await import('./wordmark-geometry')

  assert.equal(REVERSE_HOLD_SEC, 0.005)
  assert.ok(Math.abs(REVERSE_START_SEC - WORDMARK_SETTLED_SEC - 0.005) < 0.0005)
  assert.ok(REVERSE_COMPLETE_SEC > REVERSE_START_SEC + 1.5 && REVERSE_DURATION_SEC > 1.5)

  const top = WORDMARK_GLYPHS.filter((g) => g.row === 'top')
  const bottom = WORDMARK_GLYPHS.filter((g) => g.row === 'bottom')
  for (const row of [top, bottom]) {
    for (let i = 1; i < row.length; i++) {
      assert.ok(
        reverseWipeDelayMs(row[i]!) < reverseWipeDelayMs(row[i - 1]!),
        'reverse wipes unwind strictly right-to-left',
      )
    }
  }

  for (const g of WORDMARK_GLYPHS) {
    assert.ok(reverseWipeDelayMs(g) + reverseWipeDurationMs(g) < 700, `${g.id} retracts before rail collapse`)
    if (g.counter) {
      assert.ok(reverseCounterDelayMs(g) <= reverseWipeDelayMs(g), `${g.id} counter closes before wipe finishes`)
    }
  }

  for (let i = 1; i < WORDMARK_ACCENTS.length; i++) {
    assert.ok(
      reverseAccentDelayMs(WORDMARK_ACCENTS[i]!) < reverseAccentDelayMs(WORDMARK_ACCENTS[i - 1]!),
      'accents retract in reverse order',
    )
    assert.ok(reverseAccentDurationMs(WORDMARK_ACCENTS[i]!) >= 130)
  }
})

test('crest vector geometry builds valid paths and bounded stage centers', async () => {
  const { CREST_DELTA_SEAL, CREST_VECTOR_PATHS, computeCrestStageCenter } = await import(
    './onboarding-crest-geometry'
  )
  const desktop = computeCrestStageCenter(1600, 1000)
  assert.equal(desktop.cx, 800)
  assert.equal(desktop.cy, 375)
  assert.equal(desktop.R, 114)

  const compact = computeCrestStageCenter(360, 580)
  assert.ok(compact.R >= 62 && compact.R <= 114)
  assert.equal(compact.cy, 580 * 0.31)

  for (const [key, val] of Object.entries(CREST_VECTOR_PATHS)) {
    if (typeof val === 'string') {
      assert.ok(val.startsWith('M '), `crest path ${key} should start with M command`)
      assert.ok(!val.includes('NaN') && !val.includes('Infinity'), `crest path ${key} has finite numbers`)
    } else {
      assert.ok(Number.isFinite(val), `crest metric ${key} is finite`)
    }
  }

  for (const [key, val] of Object.entries(CREST_DELTA_SEAL)) {
    assert.ok(val.startsWith('M '), `delta seal path ${key} starts with M command`)
    assert.ok(!val.includes('NaN') && !val.includes('Infinity'), `delta seal path ${key} has finite numbers`)
  }
})

test('black hole transforms from settled dot, absorbs frame, flashes to 1, and reveals dashboard', async () => {
  const {
    BLACK_HOLE_COMPLETE_SEC,
    BLACK_HOLE_FLASH_SEC,
    BLACK_HOLE_REVEAL_SEC,
    BLACK_HOLE_START_SEC,
    REVERSE_COMPLETE_SEC,
    computeBlackHoleState,
  } = await import('./onboarding-motion')

  assert.ok(BLACK_HOLE_START_SEC > REVERSE_COMPLETE_SEC)
  assert.ok(BLACK_HOLE_FLASH_SEC > BLACK_HOLE_START_SEC + 1.2)
  assert.ok(BLACK_HOLE_COMPLETE_SEC > BLACK_HOLE_REVEAL_SEC)

  const before = computeBlackHoleState(REVERSE_COMPLETE_SEC + 0.1)
  assert.equal(before.stage, 'idle')
  assert.equal(before.absorbProgress, 0)
  assert.equal(before.flashAlpha, 0)

  const early = computeBlackHoleState(BLACK_HOLE_START_SEC + 0.6)
  const late = computeBlackHoleState(BLACK_HOLE_START_SEC + 1.4)
  assert.equal(early.stage, 'absorbing')
  assert.equal(late.stage, 'absorbing')
  assert.ok(late.collapsePull > early.collapsePull && late.collapsePull < 1)

  const peak = computeBlackHoleState(BLACK_HOLE_FLASH_SEC + 0.04)
  assert.equal(peak.stage, 'flash')
  assert.equal(peak.flashAlpha, 1)

  const fading = computeBlackHoleState(BLACK_HOLE_REVEAL_SEC + 0.25)
  assert.equal(fading.stage, 'flash')
  assert.ok(fading.flashAlpha > 0 && fading.flashAlpha < 1)

  const revealed = computeBlackHoleState(BLACK_HOLE_COMPLETE_SEC)
  assert.equal(revealed.stage, 'revealed')
  assert.equal(revealed.flashAlpha, 0)
})
