// Pure mathematical geometry & SVG path builders for the Project Delta
// celestial crest. Shared by OnboardingCrestCanvas (stage alignment) and
// OnboardingCrestVector (individually selectable SVG crest components).

import { lerp } from './onboarding-motion'

export interface CrestStageCenter {
  cx: number
  cy: number
  R: number
}

export function computeCrestStageCenter(width: number, height: number): CrestStageCenter {
  const cx = width * 0.5
  const cy = height < 620 ? height * 0.31 : height * 0.375
  const R = Math.max(62, Math.min(114, Math.min(width * 0.24, height * 0.132)))
  return { cx, cy, R }
}

const f = (n: number): string => n.toFixed(2)

export function buildFourPointStarPath(
  x: number,
  y: number,
  rx: number,
  ry: number,
  waist: number,
): string {
  return [
    `M ${f(x)} ${f(y - ry)}`,
    `Q ${f(x + waist)} ${f(y - waist)} ${f(x + rx)} ${f(y)}`,
    `Q ${f(x + waist)} ${f(y + waist)} ${f(x)} ${f(y + ry)}`,
    `Q ${f(x - waist)} ${f(y + waist)} ${f(x - rx)} ${f(y)}`,
    `Q ${f(x - waist)} ${f(y - waist)} ${f(x)} ${f(y - ry)}`,
    'Z',
  ].join(' ')
}

export function buildTaperedArcPath(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  maxHalfWidth: number,
  widthFn: (u: number) => number,
  segments = 44,
): string {
  const span = endAngle - startAngle
  if (Math.abs(span) < 0.005 || maxHalfWidth <= 0.1) return ''
  const pts: string[] = []
  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const a = startAngle + span * u
    const hw = maxHalfWidth * widthFn(u)
    const x = cx + Math.cos(a) * (radius + hw)
    const y = cy + Math.sin(a) * (radius + hw)
    pts.push(`${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)}`)
  }
  for (let i = segments; i >= 0; i--) {
    const u = i / segments
    const a = startAngle + span * u
    const hw = maxHalfWidth * widthFn(u)
    const x = cx + Math.cos(a) * (radius - hw)
    const y = cy + Math.sin(a) * (radius - hw)
    pts.push(`L ${f(x)} ${f(y)}`)
  }
  pts.push('Z')
  return pts.join(' ')
}

function evalCubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  u: number,
): [number, number, number, number] {
  const mt = 1 - u
  const mt2 = mt * mt
  const u2 = u * u
  const x = mt2 * mt * p0[0] + 3 * mt2 * u * p1[0] + 3 * mt * u2 * p2[0] + u2 * u * p3[0]
  const y = mt2 * mt * p0[1] + 3 * mt2 * u * p1[1] + 3 * mt * u2 * p2[1] + u2 * u * p3[1]
  const dx = 3 * mt2 * (p1[0] - p0[0]) + 6 * mt * u * (p2[0] - p1[0]) + 3 * u2 * (p3[0] - p2[0])
  const dy = 3 * mt2 * (p1[1] - p0[1]) + 6 * mt * u * (p2[1] - p1[1]) + 3 * u2 * (p3[1] - p2[1])
  return [x, y, dx, dy]
}

export function buildTaperedCubicPath(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  uStart: number,
  uEnd: number,
  maxHalfWidth: number,
  widthFn: (u: number) => number,
  segments = 36,
): string {
  if (uEnd - uStart < 0.004) return ''
  const left: [number, number][] = []
  const right: [number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const frac = i / segments
    const u = lerp(uStart, uEnd, frac)
    const [x, y, dx, dy] = evalCubic(p0, p1, p2, p3, u)
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const hw = maxHalfWidth * widthFn(u)
    left.push([x + nx * hw, y + ny * hw])
    right.push([x - nx * hw, y - ny * hw])
  }
  const cmds: string[] = [`M ${f(left[0]![0])} ${f(left[0]![1])}`]
  for (let i = 1; i < left.length; i++) {
    cmds.push(`L ${f(left[i]![0])} ${f(left[i]![1])}`)
  }
  for (let i = right.length - 1; i >= 0; i--) {
    cmds.push(`L ${f(right[i]![0])} ${f(right[i]![1])}`)
  }
  cmds.push('Z')
  return cmds.join(' ')
}

// Normalized viewBox space: R = 100 centered at (0, 0)
const R = 100
const BOTTOM_ANGLE = Math.PI / 2
const HALF_SPAN = 2.34
const CRESCENT_R = R * 0.71

const RIB_P0: [number, number] = [-R * 1.06, -R * 0.28]
const RIB_P1: [number, number] = [-R * 0.42, R * 0.46]
const RIB_P2: [number, number] = [R * 0.56, R * 0.68]
const RIB_P3: [number, number] = [R * 1.12, -R * 0.08]

const FINIAL_Y = -R * 0.82
const TASSEL_Y = R * 0.8

export const CREST_VIEWBOX = '-134 -128 268 286'
export const CREST_ORB_RADIUS = R * 0.345

// Bespoke sculpted celestial Project Delta seal centered at (0, 0) inside the moon orb.
export const CREST_DELTA_SEAL = {
  backdropGlass: 'M 0 -33.2 L 32.0 17.6 L -32.0 17.6 Z',
  leftBlade: 'M 0 -34.0 L -34.5 18.6 L -26.4 17.2 L -20.8 11.2 L 0 -24.0 Z',
  rightBlade: 'M 0 -34.0 L 34.5 18.6 L 26.4 17.2 L 20.8 11.2 L 0 -24.0 Z',
  baseLeft: 'M -26.4 17.2 L -3.5 17.2 L -5.4 11.2 L -20.8 11.2 Z',
  baseRight: 'M 26.4 17.2 L 3.5 17.2 L 5.4 11.2 L 20.8 11.2 Z',
  innerChevron: 'M 0 -14.8 L 12.2 5.4 L 7.8 5.4 L 0 -7.6 L -7.8 5.4 L -12.2 5.4 Z',
  centerPin: 'M 0 4.4 L 2.8 9.2 L 0 14.0 L -2.8 9.2 Z',
  traceOutline: 'M 0 -34.0 L 34.5 18.6 L -34.5 18.6 Z',
} as const

export const CREST_VECTOR_PATHS = {
  // Outer sweeping twin-horned crescent cradle & shaded volume layers
  crescentMain: buildTaperedArcPath(
    0,
    -R * 0.02,
    CRESCENT_R,
    BOTTOM_ANGLE - HALF_SPAN,
    BOTTOM_ANGLE + HALF_SPAN,
    R * 0.16,
    (u) => Math.sin(u * Math.PI) ** 1.58,
    68,
  ),
  crescentShade: buildTaperedArcPath(
    R * 0.03,
    R * 0.03,
    CRESCENT_R + R * 0.06,
    BOTTOM_ANGLE - HALF_SPAN * 0.58,
    BOTTOM_ANGLE + HALF_SPAN * 0.34,
    R * 0.055,
    (u) => Math.sin(u * Math.PI) ** 1.9,
    40,
  ),
  crescentRim: buildTaperedArcPath(
    0,
    -R * 0.02,
    CRESCENT_R - R * 0.118,
    BOTTOM_ANGLE - HALF_SPAN * 0.84,
    BOTTOM_ANGLE + HALF_SPAN * 0.84,
    R * 0.015,
    (u) => Math.sin(u * Math.PI) ** 1.55,
    44,
  ),
  crescentOuterArc: buildTaperedArcPath(
    0,
    -R * 0.02,
    CRESCENT_R + R * 0.145,
    BOTTOM_ANGLE - HALF_SPAN * 0.62,
    BOTTOM_ANGLE + HALF_SPAN * 0.62,
    R * 0.016,
    (u) => Math.sin(u * Math.PI) ** 2.4,
    36,
  ),
  calyxUpperLeft: buildTaperedCubicPath(
    [-R * 0.05, R * 0.79],
    [-R * 0.19, R * 0.86],
    [-R * 0.35, R * 0.9],
    [-R * 0.5, R * 0.84],
    0,
    1,
    R * 0.036,
    (u) => Math.sin(Math.min(1, u * 1.45) * (Math.PI / 2)) * (1 - u) ** 1.35,
    16,
  ),
  calyxUpperRight: buildTaperedCubicPath(
    [R * 0.05, R * 0.79],
    [R * 0.19, R * 0.86],
    [R * 0.35, R * 0.9],
    [R * 0.5, R * 0.84],
    0,
    1,
    R * 0.036,
    (u) => Math.sin(Math.min(1, u * 1.45) * (Math.PI / 2)) * (1 - u) ** 1.35,
    16,
  ),
  calyxLowerLeft: buildTaperedCubicPath(
    [-R * 0.04, R * 0.83],
    [-R * 0.15, R * 0.92],
    [-R * 0.27, R * 0.96],
    [-R * 0.38, R * 0.95],
    0,
    1,
    R * 0.022,
    (u) => (1 - u) ** 1.45,
    12,
  ),
  calyxLowerRight: buildTaperedCubicPath(
    [R * 0.04, R * 0.83],
    [R * 0.15, R * 0.92],
    [R * 0.27, R * 0.96],
    [R * 0.38, R * 0.95],
    0,
    1,
    R * 0.022,
    (u) => (1 - u) ** 1.45,
    12,
  ),

  // Sweeping silk ribbon & tip glints
  ribbonShadow: buildTaperedCubicPath(
    [RIB_P0[0], RIB_P0[1] + R * 0.04],
    [RIB_P1[0], RIB_P1[1] + R * 0.045],
    [RIB_P2[0], RIB_P2[1] + R * 0.045],
    [RIB_P3[0], RIB_P3[1] + R * 0.04],
    0.14,
    0.86,
    R * 0.062,
    (u) => Math.sin(u * Math.PI) ** 1.1,
    30,
  ),
  ribbonMain: buildTaperedCubicPath(
    RIB_P0,
    RIB_P1,
    RIB_P2,
    RIB_P3,
    0,
    1,
    R * 0.072,
    (u) => {
      const edge = Math.sin(u * Math.PI)
      const asymmetric = 0.78 + 0.34 * Math.sin(u * Math.PI * 1.15 - 0.15)
      const waist = 0.84 + 0.16 * Math.cos((u - 0.48) * Math.PI * 3.1)
      return edge ** 0.72 * asymmetric * waist
    },
    44,
  ),
  ribbonHighlight: buildTaperedCubicPath(
    RIB_P0,
    [RIB_P1[0] + R * 0.02, RIB_P1[1] - R * 0.025],
    [RIB_P2[0] - R * 0.02, RIB_P2[1] - R * 0.025],
    RIB_P3,
    0,
    1,
    R * 0.018,
    (u) => Math.sin(u * Math.PI) ** 0.95,
    34,
  ),
  ribbonWisp: buildTaperedCubicPath(
    [-R * 0.38, R * 0.24],
    [-R * 0.58, R * 0.5],
    [-R * 0.72, R * 0.82],
    [-R * 0.98, R * 0.86],
    0,
    1,
    R * 0.022,
    (u) => Math.sin(u * Math.PI) ** 0.85 * (1 - u * 0.52),
    22,
  ),
  tipStarLeft: buildFourPointStarPath(RIB_P0[0], RIB_P0[1], R * 0.072, R * 0.072, R * 0.008),
  tipStarRight: buildFourPointStarPath(RIB_P3[0], RIB_P3[1], R * 0.088, R * 0.088, R * 0.009),

  // Center 4-point axial starburst flare
  flareOuter: buildFourPointStarPath(0, 0, R * 0.48, R * 0.58, R * 0.019),
  flareInner: buildFourPointStarPath(0, 0, R * 0.48 * 0.26, R * 0.58 * 0.26, R * 0.022),

  // Top spearhead finial & flanking wing chevrons
  finialSpear: [
    `M 0 ${f(FINIAL_Y - R * 0.22)}`,
    `L ${f(R * 0.022)} ${f(FINIAL_Y - R * 0.02)}`,
    `L 0 ${f(FINIAL_Y + R * 0.08)}`,
    `L ${f(-R * 0.022)} ${f(FINIAL_Y - R * 0.02)}`,
    'Z',
  ].join(' '),
  finialWings: [
    `M ${f(-R * 0.095)} ${f(FINIAL_Y + R * 0.02)} L ${f(-R * 0.04)} ${f(FINIAL_Y + R * 0.1)}`,
    `M ${f(R * 0.095)} ${f(FINIAL_Y + R * 0.02)} L ${f(R * 0.04)} ${f(FINIAL_Y + R * 0.1)}`,
  ].join(' '),
  finialDotY: FINIAL_Y + R * 0.13,

  // Bottom diamond-knot clasp & silk tassel pendant
  tasselClasp: [
    `M ${f(-R * 0.065)} ${f(TASSEL_Y + R * 0.02)} L ${f(R * 0.065)} ${f(TASSEL_Y + R * 0.12)}`,
    `M ${f(R * 0.065)} ${f(TASSEL_Y + R * 0.02)} L ${f(-R * 0.065)} ${f(TASSEL_Y + R * 0.12)}`,
  ].join(' '),
  tasselBead: [
    `M 0 ${f(TASSEL_Y + R * 0.12)}`,
    `L ${f(R * 0.036)} ${f(TASSEL_Y + R * 0.175)}`,
    `L 0 ${f(TASSEL_Y + R * 0.23)}`,
    `L ${f(-R * 0.036)} ${f(TASSEL_Y + R * 0.175)}`,
    'Z',
  ].join(' '),
  tasselCord: `M 0 ${f(TASSEL_Y + R * 0.23)} L 0 ${f(TASSEL_Y + R * 0.34)}`,
  tasselSubBeadY: TASSEL_Y + R * 0.28,
  tasselSkirt: [
    `M ${f(-R * 0.022)} ${f(TASSEL_Y + R * 0.34)}`,
    `L ${f(R * 0.022)} ${f(TASSEL_Y + R * 0.34)}`,
    `L ${f(R * 0.072)} ${f(TASSEL_Y + R * 0.64)}`,
    `Q 0 ${f(TASSEL_Y + R * 0.67)} ${f(-R * 0.072)} ${f(TASSEL_Y + R * 0.64)}`,
    'Z',
  ].join(' '),
  tasselOriginY: TASSEL_Y,
} as const
