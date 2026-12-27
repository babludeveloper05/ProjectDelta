// SmooothySlider — smooth damped horizontal slider/rail powered by `smooothy`
// (https://smooothy.federic.ooo/). Preserves flush-left architectural rails,
// supports pointer drag/swipe with elastic edge bounce, horizontal wheel/trackpad
// gliding (without hijacking vertical page scroll), velocity-driven subtle skew,
// keyboard arrows, optional minimal prev/next controls & progress hairline, and
// safe cleanup + MutationObserver resync for dynamic SolidJS <For>/<Show> items.
import { Show, createSignal, onSettled, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import SmooothyCore, { damp } from 'smooothy'
import { ChevronLeft, ChevronRight } from '@/components/icons'
import { cn } from '@/lib/utils'
import {
  clampSmooothySkew,
  computeSmooothyOverflow,
  computeSmooothyStepTarget,
  isHorizontalWheelGesture,
  shouldSuppressSliderClick,
} from './smooothy-slider-utils'

export interface SmooothySliderProps {
  children: JSX.Element
  ariaLabel: string
  class?: string
  trackClass?: string
  /** Spacing applied via right padding on each direct child slide (smooothy avoids CSS gap). */
  itemGapClass?: string
  /** Optional subtle velocity skew tilt (defaults true; disabled under reduced motion). */
  velocitySkew?: boolean
  /** Render compact prev/next buttons & progress hairline when items overflow. */
  showControls?: boolean
  /** Show subtle hairline progress track beneath overflowing rails. */
  showProgress?: boolean
  /** Smoothness factor passed to smooothy (lower = snappier, higher = silkier glide). */
  lerpFactor?: number
  /** Horizontal bounce multiplier beyond start/end edges. */
  bounceLimit?: number
  /** Right/left fade edges indicating offscreen content. */
  edgeFade?: boolean
  /** Callback fired smoothly whenever the user switches to a different active slide index. */
  onSlideChange?: (current: number, previous: number) => void
}

export default function SmooothySlider(props: SmooothySliderProps): JSX.Element {
  let rootEl: HTMLDivElement | undefined
  let trackEl: HTMLDivElement | undefined
  let progressBarEl: HTMLDivElement | undefined
  let sliderRef: SmooothyCore | null = null

  const [canScroll, setCanScroll] = createSignal(false)
  const [atStart, setAtStart] = createSignal(true)
  const [atEnd, setAtEnd] = createSignal(true)
  const [dragging, setDragging] = createSignal(false)

  function prefersReducedMotion(): boolean {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  }

  function stepBy(direction: -1 | 1) {
    const s = sliderRef
    if (!s) return
    const next = computeSmooothyStepTarget(s.target, s.viewport.wrapperWidth, s.maxScroll, direction)
    s.target = next
  }

  onSettled(() => {
    const track = trackEl
    const root = rootEl
    if (!track || !root) return

    const reduced = prefersReducedMotion()
    const skewEnabled = untrack(() => props.velocitySkew !== false) && !reduced
    let lerpedSpeed = 0
    let rafId = 0
    let disposed = false
    let pointerDown = false
    let dragStartX = 0
    let lastDragDist = 0
    let suppressClick = false
    let lastCanScroll = false
    let lastAtStart = true
    let lastAtEnd = true
    let userInteracted = false

    // Read zoomed-consistent wrapper width (matches getBoundingClientRect on slide items under html zoom).
    const readWrapperWidth = () => {
      const r = track.getBoundingClientRect().width
      return r > 0 ? r : track.clientWidth
    }

    const applyEdgeState = (totalWidth: number, wrapperWidth: number, currentX: number) => {
      const state = computeSmooothyOverflow(totalWidth, wrapperWidth, currentX)
      if (state.canScroll !== lastCanScroll) {
        lastCanScroll = state.canScroll
        setCanScroll(state.canScroll)
      }
      if (state.atStart !== lastAtStart) {
        lastAtStart = state.atStart
        setAtStart(state.atStart)
      }
      if (state.atEnd !== lastAtEnd) {
        lastAtEnd = state.atEnd
        setAtEnd(state.atEnd)
      }
      if (progressBarEl) {
        progressBarEl.style.transform = `scaleX(${state.canScroll ? Math.max(0.08, state.progress) : 0})`
      }
      root.dataset.canScroll = state.canScroll ? 'true' : 'false'
      root.dataset.atStart = state.atStart ? 'true' : 'false'
      root.dataset.atEnd = state.atEnd ? 'true' : 'false'
      root.dataset.progress = state.progress.toFixed(3)
    }

    const syncFlushLeftBounds = (s: SmooothyCore) => {
      const total = s.viewport.totalWidth
      const wrap = readWrapperWidth()
      s.viewport.wrapperWidth = wrap
      const max = total > wrap + 2 ? -(total - wrap) : 0
      s.maxScroll = max
      if (max >= 0) {
        s.target = 0
        s.current = 0
        s.paused = true
        track.style.cursor = 'default'
      } else {
        s.paused = false
        track.style.cursor = pointerDown ? 'grabbing' : 'grab'
        if (!userInteracted) {
          s.target = 0
          s.current = 0
        } else {
          if (s.target > 0) s.target = 0
          if (s.target < max) s.target = max
          if (s.current > 0 && !s.isDragging) s.current = 0
          if (s.current < max && !s.isDragging) s.current = max
        }
      }
      applyEdgeState(total, wrap, s.current)
    }

    // Build SmooothyCore in flush-left variable-width mode. We handle horizontal wheel
    // events ourselves below so vertical page scrolling is never hijacked.
    const slider = new SmooothyCore(track, {
      infinite: false,
      variableWidth: true,
      snap: false,
      scrollInput: false,
      lerpFactor: reduced ? 0.01 : (untrack(() => props.lerpFactor) ?? 0.14),
      bounceLimit: reduced ? 0 : (untrack(() => props.bounceLimit) ?? 0.18),
      speedDecay: 0.86,
      setOffset: ({ wrapperWidth }) => wrapperWidth,
      onSlideChange: (cur, prev) => {
        untrack(() => props.onSlideChange)?.(cur, prev)
      },
      onResize: (core) => {
        syncFlushLeftBounds(core)
      },
      onUpdate: (core) => {
        const dt = Math.min(0.05, Math.max(0.001, core.deltaTime || 0.016))
        if (!userInteracted && !core.isDragging && Math.abs(core.speed) < 0.01) {
          core.current = 0
          core.target = 0
        }
        if (skewEnabled && core.maxScroll < 0) {
          lerpedSpeed = damp(lerpedSpeed, core.speed, 7.5, dt)
          if (Math.abs(lerpedSpeed) < 0.002) lerpedSpeed = 0
          const deg = clampSmooothySkew(lerpedSpeed)
          for (let i = 0; i < core.items.length; i++) {
            const el = core.items[i]
            if (!el) continue
            el.style.transform =
              Math.abs(deg) > 0.02
                ? `translate3d(${core.current.toFixed(2)}px, 0, 0) skewX(${deg.toFixed(2)}deg)`
                : `translate3d(${core.current.toFixed(2)}px, 0, 0)`
          }
        }
        applyEdgeState(core.viewport.totalWidth, readWrapperWidth(), core.current)
      },
    })

    // Override Smooothy's initial variable-width center offset so rails start cleanly flush-left.
    slider.current = 0
    slider.target = 0
    // Disable Smooothy's unconditional internal virtualScroll listener (we own smart wheel filtering).
    slider.virtualScroll?.destroy?.()
    sliderRef = slider
    syncFlushLeftBounds(slider)

    // Preserve flush-left position across Smooothy's resize() (its variableWidth resize
    // otherwise tries to re-center slide 0 via #s(currentSlide)).
    const resizePreservingScroll = () => {
      if (disposed || !sliderRef) return
      const prevTarget = userInteracted ? Math.min(0, sliderRef.target) : 0
      const prevCurrent = userInteracted ? Math.min(0, sliderRef.current) : 0
      sliderRef.resize()
      const total = sliderRef.viewport.totalWidth
      const wrap = readWrapperWidth()
      sliderRef.viewport.wrapperWidth = wrap
      const max = total > wrap + 2 ? -(total - wrap) : 0
      sliderRef.maxScroll = max
      sliderRef.target = Math.max(max, Math.min(0, prevTarget))
      sliderRef.current = Math.max(max, Math.min(0, prevCurrent))
      syncFlushLeftBounds(sliderRef)
    }

    // Watch direct children mutations so SolidJS dynamic <For>/<Show> items register immediately.
    const refreshItems = () => {
      if (disposed || !sliderRef) return
      const kids = Array.from(track.children) as HTMLElement[]
      sliderRef.items = kids
      resizePreservingScroll()
    }

    const mo = new MutationObserver(() => {
      refreshItems()
    })
    mo.observe(track, { childList: true })

    const ro = new ResizeObserver(() => {
      resizePreservingScroll()
    })
    ro.observe(root)

    // Click-vs-drag guard so dragging a card rail never triggers accidental navigation/clicks.
    const onPointerDown = (e: PointerEvent) => {
      if (slider.maxScroll >= 0) return
      userInteracted = true
      pointerDown = true
      dragStartX = e.clientX
      lastDragDist = 0
      suppressClick = false
      setDragging(true)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return
      lastDragDist = Math.abs(e.clientX - dragStartX)
      if (shouldSuppressSliderClick(lastDragDist)) {
        suppressClick = true
      }
    }
    const onPointerUp = () => {
      if (!pointerDown) return
      pointerDown = false
      setDragging(false)
      if (slider.maxScroll < 0) {
        track.style.cursor = 'grab'
      }
      if (suppressClick) {
        window.setTimeout(() => {
          suppressClick = false
        }, 40)
      }
    }
    const onClickCapture = (e: MouseEvent) => {
      if (suppressClick) {
        e.preventDefault()
        e.stopPropagation()
        suppressClick = false
      }
    }

    // Smooth horizontal wheel / trackpad glide (and Shift+wheel) without hijacking vertical scroll.
    const onWheel = (e: WheelEvent) => {
      if (slider.maxScroll >= 0) return
      if (!isHorizontalWheelGesture(e.deltaX, e.deltaY, e.shiftKey)) return
      const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (Math.abs(delta) < 0.2) return
      userInteracted = true
      e.preventDefault()
      const next = Math.max(slider.maxScroll, Math.min(0, slider.target - delta * 1.15))
      slider.target = next
      slider.speed += delta * 0.016
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (slider.maxScroll >= 0) return
      if (e.key === 'ArrowRight') {
        userInteracted = true
        e.preventDefault()
        stepBy(1)
      } else if (e.key === 'ArrowLeft') {
        userInteracted = true
        e.preventDefault()
        stepBy(-1)
      }
    }

    const onControlStep = () => {
      userInteracted = true
    }
    root.addEventListener('click', onControlStep, true)

    track.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    track.addEventListener('click', onClickCapture, true)
    track.addEventListener('wheel', onWheel, { passive: false })
    root.addEventListener('keydown', onKeyDown)

    const tick = () => {
      if (disposed) return
      // Make sure Smooothy updates smoothly whenever visible in viewport.
      if (slider.isVisible && slider.maxScroll < 0) {
        slider.update()
      }
      rafId = requestAnimationFrame(tick)
    }
    // Kick one immediate layout pass so cards sit flush-left on frame 0.
    slider.isVisible = true
    slider.update()
    rafId = requestAnimationFrame(tick)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      mo.disconnect()
      ro.disconnect()
      root.removeEventListener('click', onControlStep, true)
      track.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      track.removeEventListener('click', onClickCapture, true)
      track.removeEventListener('wheel', onWheel)
      root.removeEventListener('keydown', onKeyDown)
      slider.kill()
      slider.virtualScroll?.destroy?.()
      slider.observer?.disconnect()
      slider.destroy()
      sliderRef = null
    }
  })

  return (
    <div
      ref={(el) => {
        rootEl = el
      }}
      data-smooothy-slider=""
      data-dragging={dragging() ? 'true' : 'false'}
      data-can-scroll={canScroll() ? 'true' : 'false'}
      role="region"
      aria-roledescription="carousel"
      aria-label={props.ariaLabel}
      tabindex={0}
      class={cn(
        'group/smooothy relative min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25 rounded-[8px]',
        props.class,
      )}
    >
      {/* Overflow-hidden flex viewport driven by SmooothyCore translate3d transforms */}
      <div class="relative overflow-hidden w-full select-none">
        {/* Subtle architectural edge fades showing additional offscreen content */}
        <Show when={props.edgeFade !== false && canScroll() && !atStart()}>
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-[oklch(0.11_0_0/0.86)] to-transparent"
          />
        </Show>
        <Show when={props.edgeFade !== false && canScroll() && !atEnd()}>
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[oklch(0.11_0_0/0.9)] to-transparent"
          />
        </Show>

        <div
          ref={(el) => {
            trackEl = el
          }}
          class={cn(
            'flex items-stretch will-change-transform touch-pan-y',
            // Apply spacing as right-padding on slides (Smooothy calculates offsets without CSS gap)
            props.itemGapClass ?? '[&>*]:pr-2.5 [&>*:last-child]:pr-0',
            '[&>*]:shrink-0 [&>*]:will-change-transform',
            props.trackClass,
          )}
        >
          {props.children}
        </div>

        {/* Optional compact monochrome controls (centered cleanly on cards, revealed when overflowing) */}
        <Show when={props.showControls !== false && canScroll()}>
          <button
            type="button"
            onClick={() => stepBy(-1)}
            disabled={atStart()}
            aria-label={`Previous ${props.ariaLabel}`}
            class={cn(
              'absolute left-1.5 top-1/2 -translate-y-1/2 z-20 grid place-items-center size-7 rounded-[7px]',
              'border border-white/[0.14] bg-[oklch(0.12_0_0/0.88)] text-foreground/90 backdrop-blur-sm',
              'opacity-80 group-hover/smooothy:opacity-100 transition-all duration-150 hover:bg-[oklch(0.18_0_0/0.95)] hover:border-white/30 active:scale-95',
              'disabled:opacity-0 disabled:pointer-events-none',
              'focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
            )}
          >
            <ChevronLeft class="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => stepBy(1)}
            disabled={atEnd()}
            aria-label={`Next ${props.ariaLabel}`}
            class={cn(
              'absolute right-1.5 top-1/2 -translate-y-1/2 z-20 grid place-items-center size-7 rounded-[7px]',
              'border border-white/[0.14] bg-[oklch(0.12_0_0/0.88)] text-foreground/90 backdrop-blur-sm',
              'opacity-80 group-hover/smooothy:opacity-100 transition-all duration-150 hover:bg-[oklch(0.18_0_0/0.95)] hover:border-white/30 active:scale-95',
              'disabled:opacity-0 disabled:pointer-events-none',
              'focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
            )}
          >
            <ChevronRight class="size-3.5" aria-hidden="true" />
          </button>
        </Show>
      </div>

      {/* Hairline progress rail synced directly to Smooothy progress on rAF */}
      <Show when={props.showProgress !== false && canScroll()}>
        <div
          aria-hidden="true"
          class="mt-2 h-[2px] w-full rounded-full bg-white/[0.06] overflow-hidden"
        >
          <div
            ref={(el) => {
              progressBarEl = el
            }}
            class="h-full w-full origin-left rounded-full will-change-transform"
            style="background: var(--tint-signal); opacity: 0.65; transform: scaleX(0.08);"
          />
        </div>
      </Show>
    </div>
  )
}
