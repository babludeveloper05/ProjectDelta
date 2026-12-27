// OnboardingCrestVector — vector SVG layer of the Project Delta celestial crest.
// Aligned pixel-for-pixel with OnboardingCrestCanvas's stage center so every
// structural part of the emblem (orb, crescent, silk ribbon, Delta triangle
// logo, starburst flare, top finial, and bottom tassel) is crisp at any zoom
// and directly selectable in the DOM / element picker.

import { createMemo, createSignal, onSettled } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'
import { resolveTintPalette, rgba } from './onboarding-motion'
import {
  CREST_DELTA_SEAL,
  CREST_ORB_RADIUS,
  CREST_VECTOR_PATHS,
  CREST_VIEWBOX,
  computeCrestStageCenter,
} from './onboarding-crest-geometry'

interface OnboardingCrestVectorProps {
  visible: boolean
  exiting: boolean
  reduceMotion: boolean
  accent?: string
}

export default function OnboardingCrestVector(props: OnboardingCrestVectorProps): JSX.Element {
  let svgEl: SVGSVGElement | undefined

  const initialStage =
    typeof window !== 'undefined'
      ? computeCrestStageCenter(window.innerWidth, window.innerHeight)
      : { cx: 640, cy: 300, R: 96 }

  const [box, setBox] = createSignal(initialStage)

  const palette = createMemo(() => resolveTintPalette(props.accent))

  function syncBox() {
    const parent = svgEl?.parentElement
    if (!parent) return
    const w = parent.clientWidth || parent.getBoundingClientRect().width || window.innerWidth
    const h = parent.clientHeight || parent.getBoundingClientRect().height || window.innerHeight
    const next = computeCrestStageCenter(w, h)
    setBox((prev) =>
      Math.abs(prev.cx - next.cx) < 0.25 &&
      Math.abs(prev.cy - next.cy) < 0.25 &&
      Math.abs(prev.R - next.R) < 0.25
        ? prev
        : next,
    )
  }

  onSettled(() => {
    syncBox()
    let ro: ResizeObserver | undefined
    const parent = svgEl?.parentElement
    if (parent && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncBox)
      ro.observe(parent)
    }
    window.addEventListener('resize', syncBox)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', syncBox)
    }
  })

  const boxStyle = createMemo(() => {
    const { cx, cy, R } = box()
    const left = cx - 1.34 * R
    const top = cy - 1.28 * R
    const width = 2.68 * R
    const height = 2.86 * R
    return `left: ${left.toFixed(2)}px; top: ${top.toFixed(2)}px; width: ${width.toFixed(2)}px; height: ${height.toFixed(2)}px;`
  })

  const stateClass = createMemo(() => {
    if (!props.visible) return 'opacity-0'
    if (props.exiting) return 'onb-crest-out'
    if (props.reduceMotion) return 'onb-crest-settled'
    return 'onb-crest-play'
  })

  return (
    <svg
      ref={(el) => {
        svgEl = el
        queueMicrotask(syncBox)
      }}
      id="onboarding-crest-svg"
      viewBox={CREST_VIEWBOX}
      fill="none"
      aria-label="Project Delta emblem"
      style={boxStyle()}
      class={cn(
        'pointer-events-none absolute z-[12] overflow-visible select-none',
        stateClass(),
      )}
    >
      <defs>
        <radialGradient
          id="onb-crest-orb-grad"
          gradientUnits="userSpaceOnUse"
          cx={-CREST_ORB_RADIUS * 0.32}
          cy={-CREST_ORB_RADIUS * 0.35}
          fx={-CREST_ORB_RADIUS * 0.32}
          fy={-CREST_ORB_RADIUS * 0.35}
          r={CREST_ORB_RADIUS}
        >
          <stop offset="0%" stop-color={rgba(palette().core, 0.34)} />
          <stop offset="58%" stop-color={rgba(palette().secondary, 0.22)} />
          <stop offset="88%" stop-color={rgba(palette().muted, 0.14)} />
          <stop offset="100%" stop-color={rgba(palette().primary, 0.32)} />
        </radialGradient>

        <clipPath id="onb-crest-orb-clip">
          <circle cx="0" cy="0" r={CREST_ORB_RADIUS} />
        </clipPath>

        <linearGradient
          id="onb-crest-crescent-grad"
          gradientUnits="userSpaceOnUse"
          x1="-72"
          y1="-60"
          x2="68"
          y2="78"
        >
          <stop offset="0%" stop-color={rgba(palette().core, 0.98)} />
          <stop offset="28%" stop-color={rgba(palette().primary, 0.95)} />
          <stop offset="68%" stop-color={rgba(palette().secondary, 0.86)} />
          <stop offset="100%" stop-color={rgba(palette().core, 0.95)} />
        </linearGradient>

        <linearGradient
          id="onb-crest-ribbon-grad"
          gradientUnits="userSpaceOnUse"
          x1="-106"
          y1="-28"
          x2="112"
          y2="-8"
        >
          <stop offset="0%" stop-color={rgba(palette().core, 0.98)} />
          <stop offset="22%" stop-color={rgba(palette().core, 0.92)} />
          <stop offset="46%" stop-color={rgba(palette().secondary, 0.82)} />
          <stop offset="76%" stop-color={rgba(palette().primary, 0.92)} />
          <stop offset="92%" stop-color={rgba(palette().muted, 0.78)} />
          <stop offset="100%" stop-color={rgba(palette().core, 0.98)} />
        </linearGradient>

        <linearGradient
          id="onb-crest-tassel-grad"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1={CREST_VECTOR_PATHS.tasselOriginY + 33}
          x2="0"
          y2={CREST_VECTOR_PATHS.tasselOriginY + 66}
        >
          <stop offset="0%" stop-color={rgba(palette().core, 0.95)} />
          <stop offset="35%" stop-color={rgba(palette().primary, 0.84)} />
          <stop offset="100%" stop-color={rgba(palette().secondary, 0.36)} />
        </linearGradient>

        <linearGradient
          id="onb-crest-logo-lit-grad"
          gradientUnits="userSpaceOnUse"
          x1="-32"
          y1="-32"
          x2="8"
          y2="18"
        >
          <stop offset="0%" stop-color={rgba(palette().core, 1)} />
          <stop offset="55%" stop-color={rgba(palette().primary, 0.96)} />
          <stop offset="100%" stop-color={rgba(palette().secondary, 0.88)} />
        </linearGradient>

        <linearGradient
          id="onb-crest-logo-shade-grad"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="-34"
          x2="34"
          y2="18"
        >
          <stop offset="0%" stop-color={rgba(palette().primary, 0.92)} />
          <stop offset="52%" stop-color={rgba(palette().secondary, 0.78)} />
          <stop offset="100%" stop-color={rgba(palette().muted, 0.68)} />
        </linearGradient>

        <linearGradient
          id="onb-crest-logo-base-grad"
          gradientUnits="userSpaceOnUse"
          x1="-26"
          y1="14"
          x2="26"
          y2="17"
        >
          <stop offset="0%" stop-color={rgba(palette().primary, 0.9)} />
          <stop offset="50%" stop-color={rgba(palette().core, 0.96)} />
          <stop offset="100%" stop-color={rgba(palette().secondary, 0.74)} />
        </linearGradient>
      </defs>

      <g class="onb-crest-float">
        {/* 1. Inner luminous moon-orb cradling the Project Delta core */}
        <g id="onboarding-crest-orb" class="onb-crest-orb pointer-events-auto">
          <circle
            cx="0"
            cy="0"
            r={CREST_ORB_RADIUS}
            fill="url(#onb-crest-orb-grad)"
            stroke={rgba(palette().core, 0.38)}
            stroke-width="1"
            pointer-events="visible"
          />
          <ellipse
            cx={CREST_ORB_RADIUS * 0.22}
            cy={-CREST_ORB_RADIUS * 0.12}
            rx={CREST_ORB_RADIUS * 0.85}
            ry={CREST_ORB_RADIUS * 0.24}
            transform={`rotate(-20.63 ${(CREST_ORB_RADIUS * 0.22).toFixed(2)} ${(-CREST_ORB_RADIUS * 0.12).toFixed(2)})`}
            fill="#060708"
            fill-opacity="0.42"
            clip-path="url(#onb-crest-orb-clip)"
            class="pointer-events-none"
          />
        </g>

        {/* 2. Sculpted twin-horned sweeping crescent cradle & lower calyx tufts */}
        <g id="onboarding-crest-crescent" class="onb-crest-crescent pointer-events-auto">
          <path
            d={CREST_VECTOR_PATHS.crescentMain}
            fill="url(#onb-crest-crescent-grad)"
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.crescentShade}
            fill="#08090a"
            fill-opacity="0.22"
            class="pointer-events-none"
          />
          <path
            d={CREST_VECTOR_PATHS.crescentRim}
            fill={rgba(palette().core, 0.68)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.crescentOuterArc}
            fill={rgba(palette().secondary, 0.32)}
            pointer-events="visiblePainted"
          />
          <g class="onb-crest-tufts" pointer-events="visiblePainted">
            <path d={CREST_VECTOR_PATHS.calyxUpperLeft} fill={rgba(palette().primary, 0.82)} />
            <path d={CREST_VECTOR_PATHS.calyxUpperRight} fill={rgba(palette().primary, 0.82)} />
            <path d={CREST_VECTOR_PATHS.calyxLowerLeft} fill={rgba(palette().secondary, 0.58)} />
            <path d={CREST_VECTOR_PATHS.calyxLowerRight} fill={rgba(palette().secondary, 0.58)} />
            <circle cx="0" cy="84" r="6.8" fill="#060708" fill-opacity="0.72" class="pointer-events-none" />
          </g>
        </g>

        {/* 3. Flowing calligraphic silk ribbon sweeping diagonally & tip star glints */}
        <g id="onboarding-crest-ribbon" class="onb-crest-ribbon pointer-events-auto">
          <path
            d={CREST_VECTOR_PATHS.ribbonShadow}
            fill="#060708"
            fill-opacity="0.34"
            class="pointer-events-none"
          />
          <path
            d={CREST_VECTOR_PATHS.ribbonMain}
            fill="url(#onb-crest-ribbon-grad)"
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.ribbonHighlight}
            fill={rgba(palette().core, 0.76)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.ribbonWisp}
            fill={rgba(palette().secondary, 0.48)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.tipStarLeft}
            fill={rgba(palette().core, 0.98)}
            class="onb-crest-tip-l"
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.tipStarRight}
            fill={rgba(palette().core, 0.98)}
            class="onb-crest-tip-r"
            pointer-events="visiblePainted"
          />
        </g>

        {/* 4. Razor-sleek 4-point axial starburst flare behind the Delta core */}
        <g id="onboarding-crest-flare" class="onb-crest-flare pointer-events-auto">
          <path
            d={CREST_VECTOR_PATHS.flareOuter}
            fill={rgba(palette().core, 0.88)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.flareInner}
            fill={rgba(palette().core, 0.98)}
            class="pointer-events-none"
          />
        </g>

        {/* 5. Redesigned celestial sculpted Delta seal emblem (directly selectable brand core) */}
        <g
          id="onboarding-crest-logo"
          class="onb-crest-logo pointer-events-auto"
          style="filter: drop-shadow(0 0 3px rgba(6, 7, 8, 0.82))"
        >
          <path
            d={CREST_DELTA_SEAL.backdropGlass}
            fill="#07080a"
            fill-opacity="0.34"
            class="onb-crest-logo-glass"
            pointer-events="all"
          />
          <path
            d={CREST_DELTA_SEAL.leftBlade}
            fill="url(#onb-crest-logo-lit-grad)"
            class="onb-crest-logo-blade-l"
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_DELTA_SEAL.rightBlade}
            fill="url(#onb-crest-logo-shade-grad)"
            class="onb-crest-logo-blade-r"
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_DELTA_SEAL.baseLeft}
            fill="url(#onb-crest-logo-base-grad)"
            class="onb-crest-logo-base-l"
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_DELTA_SEAL.baseRight}
            fill="url(#onb-crest-logo-base-grad)"
            class="onb-crest-logo-base-r"
            pointer-events="visiblePainted"
          />
          <g class="onb-crest-logo-core" pointer-events="visiblePainted">
            <path
              d={CREST_DELTA_SEAL.innerChevron}
              fill={rgba(palette().core, 0.95)}
            />
            <path
              d={CREST_DELTA_SEAL.centerPin}
              fill={rgba(palette().primary, 0.92)}
            />
          </g>
          <path
            d={CREST_DELTA_SEAL.traceOutline}
            pathLength="100"
            fill="none"
            stroke={rgba(palette().core, 0.98)}
            stroke-width="1.3"
            stroke-linejoin="miter"
            class="onb-crest-logo-trace pointer-events-none"
          />
        </g>

        {/* 6. Top finial spearhead & flanking chevrons */}
        <g id="onboarding-crest-finial" class="onb-crest-finial pointer-events-auto">
          <path
            d={CREST_VECTOR_PATHS.finialSpear}
            fill={rgba(palette().core, 0.92)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.finialWings}
            stroke={rgba(palette().primary, 0.78)}
            stroke-width="1.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            pointer-events="visibleStroke"
          />
          <circle
            cx="0"
            cy={CREST_VECTOR_PATHS.finialDotY}
            r="1.6"
            fill={rgba(palette().core, 0.9)}
            pointer-events="visiblePainted"
          />
        </g>

        {/* 7. Bottom diamond-knot clasp & hanging silk tassel pendant */}
        <g id="onboarding-crest-tassel" class="onb-crest-tassel pointer-events-auto">
          <path
            d={CREST_VECTOR_PATHS.tasselClasp}
            stroke={rgba(palette().primary, 0.88)}
            stroke-width="1.3"
            stroke-linecap="round"
            pointer-events="visibleStroke"
          />
          <path
            d={CREST_VECTOR_PATHS.tasselBead}
            fill={rgba(palette().core, 0.96)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.tasselCord}
            stroke={rgba(palette().secondary, 0.72)}
            stroke-width="1"
            pointer-events="visibleStroke"
          />
          <circle
            cx="0"
            cy={CREST_VECTOR_PATHS.tasselSubBeadY}
            r="1.6"
            fill={rgba(palette().primary, 0.9)}
            pointer-events="visiblePainted"
          />
          <rect
            x="-2.8"
            y={CREST_VECTOR_PATHS.tasselOriginY + 32.5}
            width="5.6"
            height="2.8"
            fill={rgba(palette().core, 0.96)}
            pointer-events="visiblePainted"
          />
          <path
            d={CREST_VECTOR_PATHS.tasselSkirt}
            fill="url(#onb-crest-tassel-grad)"
            pointer-events="visiblePainted"
          />
        </g>
      </g>
    </svg>
  )
}
