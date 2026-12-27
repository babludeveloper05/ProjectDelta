// ProjectDeltaWordmark — razor-sharp stacked forward-italic kinetic wordmark.
// Draws with leading horizontal laser rails, staggered trace outlines, skewed
// solid-slab mask wipes, and counter cutouts that punch open cleanly through
// SVG masks (zero CSS filter blurs; stays crisp over the volumetric obsidian bg).
import { For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'
import {
  WORDMARK_ACCENTS,
  WORDMARK_GLYPHS,
  WORDMARK_SKEW_TRANSFORM,
  WORDMARK_VIEWBOX,
  reverseAccentDelayMs,
  reverseAccentDurationMs,
  reverseCounterDelayMs,
  reverseWipeDelayMs,
  reverseWipeDurationMs,
  wipeOriginForGlyph,
} from './wordmark-geometry'

interface ProjectDeltaWordmarkProps {
  active: boolean
  reversing?: boolean
  exiting: boolean
  reduceMotion: boolean
  class?: string
}

export default function ProjectDeltaWordmark(props: ProjectDeltaWordmarkProps): JSX.Element {
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      fill="none"
      aria-hidden="true"
      data-wordmark-state={
        props.exiting
          ? 'exit'
          : props.reduceMotion
            ? 'settled'
            : props.reversing
              ? 'reverse'
              : props.active
                ? 'play'
                : 'idle'
      }
      class={cn(
        'onb-wm block overflow-visible select-none',
        props.active && !props.reversing && !props.reduceMotion && 'onb-wm-play',
        props.reversing && !props.reduceMotion && 'onb-wm-reverse',
        props.reduceMotion && 'onb-wm-settled',
        props.exiting && 'onb-wm-exit',
        props.class,
      )}
    >
      <defs>
        <For each={WORDMARK_GLYPHS}>
          {(g) => {
            const [bx, by, bw, bh] = g.bbox
            const [ox, oy] = wipeOriginForGlyph(g)
            const rwd = reverseWipeDelayMs(g)
            const rwdur = reverseWipeDurationMs(g)
            const rcd = reverseCounterDelayMs(g)
            return (
              <mask
                id={`onb-wm-m-${g.id}`}
                maskUnits="userSpaceOnUse"
                x="-40"
                y="-20"
                width="660"
                height="190"
              >
                <rect
                  x={bx}
                  y={by}
                  width={bw}
                  height={bh}
                  fill="white"
                  class={`onb-wm-wipe onb-wm-wipe-${g.wipeDir}`}
                  style={`transform-origin: ${ox}px ${oy}px; --wm-wd: ${g.wipeDelayMs}ms; --wm-wdur: ${g.wipeDurationMs}ms; --wm-rwd: ${rwd}ms; --wm-rwdur: ${rwdur}ms;`}
                />
                <Show when={g.counter && g.counterOrigin}>
                  <path
                    d={g.counter}
                    fill="black"
                    class="onb-wm-counter"
                    style={`transform-origin: ${g.counterOrigin![0]}px ${g.counterOrigin![1]}px; --wm-cd: ${g.counterDelayMs ?? 0}ms; --wm-rcd: ${rcd}ms;`}
                  />
                </Show>
              </mask>
            )
          }}
        </For>
      </defs>

      <g transform={WORDMARK_SKEW_TRANSFORM}>
        {/* Ephemeral horizontal laser rails sweeping ahead of letter assembly */}
        <rect
          x="76"
          y="18"
          width="358"
          height="4.2"
          fill="currentColor"
          class="onb-wm-rail-main"
        />
        <rect
          x="84"
          y="32"
          width="172"
          height="3"
          fill="currentColor"
          class="onb-wm-rail-sub"
        />
        <rect
          x="26"
          y="60"
          width="478"
          height="2.8"
          fill="currentColor"
          class="onb-wm-rail-delta"
        />
        {/* Tiny micro-diamond spark flick popping briefly above the J crown finial */}
        <path
          d="M 273.5 -2 L 276 2.5 L 273.5 7 L 271 2.5 Z"
          fill="currentColor"
          class="onb-wm-spark"
        />

        {/* Staggered geometric glyph outlines (leading trace) & solid mask-carved slabs */}
        <For each={WORDMARK_GLYPHS}>
          {(g) => {
            const rtd = reverseWipeDelayMs(g)
            return (
              <g id={`onb-wm-glyph-${g.id}`} class="pointer-events-auto">
                <path
                  d={g.outer}
                  pathLength="100"
                  stroke="currentColor"
                  stroke-width={g.row === 'top' ? '1.35' : '1.65'}
                  stroke-linejoin="miter"
                  stroke-miterlimit="3"
                  class="onb-wm-trace"
                  style={`--wm-td: ${g.traceDelayMs}ms; --wm-rtd: ${rtd}ms;`}
                />
                <path
                  d={g.outer}
                  fill="currentColor"
                  mask={`url(#onb-wm-m-${g.id})`}
                  class="onb-wm-fill"
                />
              </g>
            )
          }}
        </For>

        {/* Persistent katana spurs & T crossbar that whip into place */}
        <For each={WORDMARK_ACCENTS}>
          {(acc) => (
            <path
              d={acc.path}
              fill="currentColor"
              class={`onb-wm-accent onb-wm-accent-${acc.dir}`}
              style={`transform-origin: ${acc.origin[0]}px ${acc.origin[1]}px; --wm-ad: ${acc.delayMs}ms; --wm-adur: ${acc.durationMs}ms; --wm-rad: ${reverseAccentDelayMs(acc)}ms; --wm-radur: ${reverseAccentDurationMs(acc)}ms;`}
            />
          )}
        </For>
      </g>
    </svg>
  )
}
