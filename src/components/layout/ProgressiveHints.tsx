// ProgressiveHints — zero-popup in-context Discovery Guide.
// Places subtle pulsing radar beacons directly on real controls and settings
// across the app so users see WHERE each setting lives and HOW to use it.
// Clicking a beacon opens a crisp anchored callout right beside that element,
// and a slim bottom-left "Guide" pill opens the full "Where settings live" map
// (positioned opposite bottom-right toasts so they never collide).
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
} from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import {
  ArrowRight,
  Check,
  MapPin,
  RotateCcw,
  Sparkles,
  X,
} from '@/components/icons'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'
import {
  computeDiscoveryProgress,
  getDiscoverySpot,
  PERSONA_PROFILES,
  resolveBeaconCoords,
  resolveBeaconsForTab,
  sortSpotsForPersona,
  type DiscoverySpot,
  type ProgressiveHintId,
} from './onboarding-profile'

interface BoxRect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

interface MeasuredBeacon {
  spot: DiscoverySpot
  rect: BoxRect
  x: number
  y: number
}

/** Picks the first visible DOM element matching selector (desktop vs mobile nav). */
function findVisibleElement(selector: string): HTMLElement | null {
  const nodes = document.querySelectorAll(selector)
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i] as HTMLElement
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

function measureToOverlay(el: HTMLElement, overlayEl: HTMLElement): BoxRect | null {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return null
  const ov = overlayEl.getBoundingClientRect()
  const cw = overlayEl.clientWidth || window.innerWidth
  const ch = overlayEl.clientHeight || window.innerHeight
  const sx = ov.width > 0 ? cw / ov.width : 1
  const sy = ov.height > 0 ? ch / ov.height : 1
  const left = (r.left - ov.left) * sx
  const top = (r.top - ov.top) * sy
  const width = r.width * sx
  const height = r.height * sy
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  }
}

export default function ProgressiveHints(): JSX.Element {
  const [beacons, setBeacons] = createSignal<MeasuredBeacon[]>([])
  const [activeId, setActiveId] = createSignal<ProgressiveHintId | null>(null)
  const [activeRect, setActiveRect] = createSignal<BoxRect | null>(null)
  const [ovSize, setOvSize] = createSignal<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  })
  const [mediaOpen, setMediaOpen] = createSignal(false)

  let overlayEl: HTMLDivElement | undefined
  let pendingShowTimer = 0

  const isVisible = createMemo(() => {
    if (!app.onboardingDone || app.onboardingActive) return false
    if (mediaOpen()) return false
    return true
  })

  const progress = createMemo(() =>
    computeDiscoveryProgress(
      app.onboardingPace,
      app.onboardingDismissedHints,
      app.onboardingCompletedHints,
    ),
  )

  const activeSpot = createMemo<DiscoverySpot | null>(() => {
    const id = activeId()
    return id ? getDiscoverySpot(id) : null
  })

  const mapSpots = createMemo(() =>
    sortSpotsForPersona(
      app.onboardingPersona,
      app.onboardingDismissedHints,
      app.onboardingCompletedHints,
    ),
  )

  function measureAll() {
    if (!overlayEl || !isVisible()) {
      setBeacons([])
      setActiveRect(null)
      return
    }
    const cw = overlayEl.clientWidth || window.innerWidth
    const ch = overlayEl.clientHeight || window.innerHeight
    setOvSize({ w: cw, h: ch })

    const s = appStore.getState()
    const eligible = resolveBeaconsForTab(
      s.activeTab,
      s.onboardingDismissedHints,
      s.onboardingCompletedHints,
      s.onboardingHintsMuted,
    )

    const measured: MeasuredBeacon[] = []
    for (const spot of eligible) {
      const el = findVisibleElement(spot.selector)
      if (!el) continue
      const rect = measureToOverlay(el, overlayEl)
      if (!rect) continue
      // Only show beacons whose anchor is actually within the viewport vertically
      if (rect.bottom < 0 || rect.top > ch || rect.right < 0 || rect.left > cw) continue
      const pos = resolveBeaconCoords(rect, spot.beaconCorner)
      measured.push({ spot, rect, x: pos.x, y: pos.y })
    }
    setBeacons(measured)

    const currId = activeId()
    if (currId) {
      const spot = getDiscoverySpot(currId)
      const el = spot ? findVisibleElement(spot.selector) : null
      if (spot && el) {
        setActiveRect(measureToOverlay(el, overlayEl))
      } else {
        setActiveRect(null)
      }
    } else {
      setActiveRect(null)
    }
  }

  // Track if a .media-01 video modal is currently open so beacons stay out of the way
  onSettled(() => {
    const checkMedia = () => {
      setMediaOpen(!!document.querySelector('.media-01.is-player-open'))
    }
    const mo = new MutationObserver(checkMedia)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })

    let rafId = 0
    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(measureAll)
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeId()) setActiveId(null)
        else if (appStore.getState().guideMapOpen) appStore.getState().setGuideMapOpen(false)
      }
    }

    window.addEventListener('resize', scheduleMeasure)
    window.addEventListener('scroll', scheduleMeasure, true)
    window.addEventListener('keydown', onKey)

    const poll = window.setInterval(scheduleMeasure, 800)

    return () => {
      mo.disconnect()
      cancelAnimationFrame(rafId)
      window.clearInterval(poll)
      window.clearTimeout(pendingShowTimer)
      window.removeEventListener('resize', scheduleMeasure)
      window.removeEventListener('scroll', scheduleMeasure, true)
      window.removeEventListener('keydown', onKey)
    }
  })

  // Re-measure whenever tab, hint state, mute, or map visibility changes
  createEffect(
    () => ({
      tab: app.activeTab,
      done: app.onboardingDone,
      muted: app.onboardingHintsMuted,
      dismissed: app.onboardingDismissedHints.length,
      completed: app.onboardingCompletedHints.length,
      active: activeId(),
      media: mediaOpen(),
    }),
    () => {
      window.setTimeout(measureAll, 80)
      window.setTimeout(measureAll, 360)
    },
  )

  function openBeacon(spot: DiscoverySpot) {
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setGuideMapOpen(false)
    setActiveId(spot.id)
    const el = findVisibleElement(spot.selector)
    if (el) {
      el.scrollIntoView({
        behavior: appStore.getState().reduceMotion ? 'auto' : 'smooth',
        block: 'center',
        inline: 'nearest',
      })
    }
    window.setTimeout(measureAll, 80)
    window.setTimeout(measureAll, 420)
  }

  function showMeSpot(spot: DiscoverySpot) {
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setGuideMapOpen(false)
    if (spot.tab !== 'global' && appStore.getState().activeTab !== spot.tab) {
      appStore.getState().setTab(spot.tab)
    }
    if (spot.openSettings) {
      appStore.getState().jumpToSettings()
    }
    window.clearTimeout(pendingShowTimer)
    setActiveId(spot.id)

    let tries = 0
    const locate = () => {
      const el = findVisibleElement(spot.selector)
      if (el) {
        el.scrollIntoView({
          behavior: appStore.getState().reduceMotion ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        })
        window.setTimeout(measureAll, 120)
        window.setTimeout(measureAll, 480)
        return
      }
      if (tries++ < 25) {
        pendingShowTimer = window.setTimeout(locate, 60)
      }
    }
    pendingShowTimer = window.setTimeout(locate, 120)
  }

  function handleGotIt(spot: DiscoverySpot) {
    appStore.getState().completeProgressiveHint(spot.id, spot.rewardXp)
    setActiveId(null)
    window.setTimeout(measureAll, 80)
  }

  function handleTryIt(spot: DiscoverySpot) {
    appStore.getState().completeProgressiveHint(spot.id, spot.rewardXp)
    setActiveId(null)
    const el = findVisibleElement(spot.selector)
    if (!el) return
    el.scrollIntoView({
      behavior: appStore.getState().reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    })
    if (spot.tryAction === 'click') {
      window.setTimeout(() => el.click(), 60)
    } else if (spot.tryAction === 'focus-input') {
      window.setTimeout(() => {
        const input = (el.querySelector('input, textarea') ?? el.querySelector('button')) as HTMLElement | null
        input?.focus({ preventScroll: true })
      }, 120)
    }
  }

  function handleDismissSpot(spot: DiscoverySpot) {
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().dismissProgressiveHint(spot.id)
    setActiveId(null)
  }

  const calloutStyle = createMemo(() => {
    const r = activeRect()
    const { w, h } = ovSize()
    const cardW = Math.min(304, w - 24)
    const estH = 176
    const pad = 16

    if (!r) {
      const left = Math.max(12, Math.min(w - cardW - 12, (w - cardW) / 2))
      const top = Math.max(16, Math.min(h - estH - 16, h * 0.25))
      return `width:${cardW}px;transform:translate3d(${Math.round(left)}px,${Math.round(top)}px,0);`
    }

    let left = r.right + pad
    let top = r.top

    // Flip left if overflowing right edge
    if (left + cardW > w - 12) {
      left = r.left - pad - cardW
    }
    // Otherwise place below or above centered horizontally
    if (left < 12) {
      left = Math.max(12, Math.min(w - cardW - 12, r.left + r.width / 2 - cardW / 2))
      top = r.bottom + pad
      if (top + estH > h - 16) {
        top = Math.max(16, r.top - pad - estH)
      }
    } else {
      top = Math.max(16, Math.min(h - estH - 16, top))
    }

    return `width:${cardW}px;transform:translate3d(${Math.round(left)}px,${Math.round(top)}px,0);`
  })

  const guideMapOpen = createMemo(() => app.guideMapOpen)

  return (
    <Show when={isVisible()}>
      {/* Transparent overlay carrying pulsing beacons & anchored callouts (never blocks app clicks) */}
      <div
        ref={overlayEl}
        class="pointer-events-none fixed inset-0 z-[58] overflow-hidden"
        aria-live="polite"
      >
        {/* Subtle hairline highlight ring around the actively selected setting/control */}
        <Show when={activeRect()}>
          {(r) => (
            <div
              aria-hidden="true"
              class="absolute rounded-xl border border-white/75 shadow-[0_0_0_3px_rgba(255,255,255,0.12),0_0_24px_rgba(255,255,255,0.18)] transition-[top,left,width,height] duration-200"
              style={`top:${Math.round(r().top - 4)}px;left:${Math.round(r().left - 4)}px;width:${Math.round(r().width + 8)}px;height:${Math.round(r().height + 8)}px;`}
            />
          )}
        </Show>

        {/* Pulsing radar beacons sitting directly on real controls & settings */}
        <For each={beacons()}>
          {(b) => {
            const isSelected = () => activeId() === b.spot.id
            return (
              <button
                type="button"
                data-discovery-beacon={b.spot.id}
                aria-label={`Discover ${b.spot.title}`}
                onClick={(e) => {
                  e.stopPropagation()
                  if (isSelected()) setActiveId(null)
                  else openBeacon(b.spot)
                }}
                style={`transform:translate3d(${Math.round(b.x - 12)}px,${Math.round(b.y - 12)}px,0);`}
                class="pointer-events-auto absolute top-0 left-0 grid size-6 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  class="delta-beacon-ring absolute size-2.5 rounded-full bg-white/70"
                />
                <span
                  aria-hidden="true"
                  class={cn(
                    'relative size-2.5 rounded-full border border-black/50 bg-white shadow-[0_0_10px_rgba(255,255,255,0.75)] transition-transform duration-150',
                    isSelected() ? 'scale-125' : 'hover:scale-125',
                  )}
                />
              </button>
            )
          }}
        </For>

        {/* Anchored WHERE & HOW callout directly beside the selected control */}
        <Show when={activeSpot()} keyed>
          {(spot) => (
            <aside
              role="dialog"
              aria-label={spot.title}
              data-discovery-callout={spot.id}
              style={calloutStyle()}
              class="pointer-events-auto fixed top-0 left-0 z-[62] rounded-2xl border border-white/[0.15] bg-[#0e0e10]/95 backdrop-blur-xl p-3.5 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.08)] animate-[fadeIn_0.16s_ease_both]"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-[10.5px] font-medium tracking-wide text-muted-foreground truncate">
                    {spot.location}
                  </p>
                  <h3 class="font-heading text-[13.5px] font-semibold tracking-tight text-foreground mt-0.5 leading-snug">
                    {spot.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss callout"
                  onClick={() => handleDismissSpot(spot)}
                  class="grid place-items-center size-6 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors shrink-0 -mr-1 -mt-0.5"
                >
                  <X class="size-3.5" aria-hidden="true" />
                </button>
              </div>

              <p class="text-[12px] text-muted-foreground leading-relaxed mt-1.5">
                {spot.how}
              </p>

              <div class="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/[0.08]">
                <span class="text-[11px] font-medium text-white/75 tabular-nums">
                  +{spot.rewardXp} XP
                </span>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleGotIt(spot)}
                    class={cn(
                      'min-h-7 inline-flex items-center gap-1 rounded-lg px-2.5 text-[11.5px] transition-colors whitespace-nowrap',
                      spot.tryLabel
                        ? 'text-muted-foreground hover:text-foreground hover:bg-white/[0.06]'
                        : 'bg-white font-medium text-black hover:bg-white/90',
                    )}
                  >
                    <Check class="size-3" aria-hidden="true" />
                    <span>Got it</span>
                  </button>
                  <Show when={spot.tryLabel}>
                    <button
                      type="button"
                      onClick={() => handleTryIt(spot)}
                      class="min-h-7 inline-flex items-center gap-1 rounded-lg bg-white px-2.5 text-[11.5px] font-medium text-black hover:bg-white/90 transition-colors whitespace-nowrap"
                    >
                      <span>{spot.tryLabel}</span>
                      <ArrowRight class="size-3" aria-hidden="true" />
                    </button>
                  </Show>
                </div>
              </div>
            </aside>
          )}
        </Show>
      </div>

      {/* Bottom-left collapsed Wayfinder pill & expandable "Where settings live" map */}
      <Show when={!app.onboardingHintsMuted || guideMapOpen()}>
        <div class="pointer-events-none fixed bottom-[60px] left-3 lg:bottom-4 lg:left-[76px] z-[60] flex flex-col items-start gap-2">
          <Show when={guideMapOpen()}>
            <aside
              role="dialog"
              aria-label="Where settings and controls live"
              data-guide-map="true"
              class="pointer-events-auto w-[min(372px,calc(100vw-1.5rem))] max-h-[min(560px,calc(100dvh-130px))] flex flex-col rounded-2xl border border-white/[0.14] bg-[#0d0d0f]/95 backdrop-blur-2xl shadow-[0_28px_70px_-16px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]"
            >
              {/* Header */}
              <div class="p-3.5 pb-2.5 border-b border-white/[0.08]">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground tabular-nums">
                      <Sparkles class="size-3 text-white/80" aria-hidden="true" />
                      <span>{progress().completed}/{progress().total} discovered</span>
                    </div>
                    <h2 class="font-heading text-[14px] font-semibold tracking-tight text-foreground mt-0.5">
                      Where everything lives
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close guide map"
                    onClick={() => appStore.getState().setGuideMapOpen(false)}
                    class="grid place-items-center size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors shrink-0"
                  >
                    <X class="size-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Progress bar */}
                <div class="h-[2px] w-full overflow-hidden rounded-full bg-white/[0.08] mt-2.5">
                  <div
                    class="h-full rounded-full bg-white transition-[width] duration-300"
                    style={`width: ${Math.max(4, progress().pct)}%`}
                  />
                </div>

                {/* Personalization chips to sort relevant controls first */}
                <div class="flex items-center gap-1 overflow-x-auto mt-2.5 pb-0.5">
                  <For each={PERSONA_PROFILES}>
                    {(p) => {
                      const active = () => app.onboardingPersona === p.id
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            playActionTick(appStore.getState().soundEnabled)
                            appStore.getState().setOnboardingPersona(p.id)
                          }}
                          class={cn(
                            'rounded-lg px-2 py-1 text-[10.5px] font-medium whitespace-nowrap transition-colors shrink-0',
                            active()
                              ? 'bg-white text-black'
                              : 'bg-white/[0.05] text-muted-foreground hover:text-foreground hover:bg-white/[0.09]',
                          )}
                        >
                          {p.title}
                        </button>
                      )
                    }}
                  </For>
                </div>
              </div>

              {/* Scrollable destination checklist */}
              <div class="overflow-y-auto divide-y divide-white/[0.06] flex-1">
                <For each={mapSpots()}>
                  {(spot) => {
                    const done = () =>
                      app.onboardingCompletedHints.includes(spot.id) ||
                      app.onboardingDismissedHints.includes(spot.id)
                    return (
                      <button
                        type="button"
                        onClick={() => showMeSpot(spot)}
                        class="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors group"
                      >
                        <div class="flex items-start gap-2.5 min-w-0">
                          <span
                            class={cn(
                              'mt-0.5 grid place-items-center size-4 rounded-full border shrink-0 transition-colors',
                              done()
                                ? 'border-white/50 bg-white/15 text-white'
                                : 'border-white/25 bg-transparent text-transparent',
                            )}
                            aria-hidden="true"
                          >
                            <Check class="size-2.5" />
                          </span>
                          <div class="min-w-0">
                            <div class={cn('text-[12.5px] font-medium truncate', done() ? 'text-muted-foreground' : 'text-foreground')}>
                              {spot.title}
                            </div>
                            <div class="text-[10.5px] text-muted-foreground/80 truncate">
                              {spot.location}
                            </div>
                          </div>
                        </div>
                        <span class="inline-flex items-center gap-1 text-[11px] font-medium text-white/70 group-hover:text-white whitespace-nowrap shrink-0">
                          <span>Show me</span>
                          <ArrowRight class="size-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                        </span>
                      </button>
                    )
                  }}
                </For>
              </div>

              {/* Footer controls */}
              <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 border-t border-white/[0.08] bg-white/[0.02]">
                <button
                  type="button"
                  onClick={() => {
                    playActionTick(appStore.getState().soundEnabled)
                    appStore.getState().setOnboardingHintsMuted(true)
                    appStore.getState().setGuideMapOpen(false)
                    setActiveId(null)
                  }}
                  class="text-[11px] text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                >
                  Hide beacons
                </button>
                <div class="flex items-center gap-3">
                  <button
                    type="button"
                    data-guide-replay="true"
                    onClick={() => {
                      playActionTick(appStore.getState().soundEnabled)
                      appStore.getState().replayOnboarding()
                    }}
                    class="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                  >
                    <span>Replay startup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playActionTick(appStore.getState().soundEnabled)
                      appStore.getState().resetOnboardingHints()
                      window.setTimeout(measureAll, 80)
                    }}
                    class="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                  >
                    <RotateCcw class="size-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </aside>
          </Show>

          {/* Compact non-blocking bottom-left Wayfinder pill */}
          <Show when={!app.onboardingHintsMuted}>
            <div class="pointer-events-auto inline-flex items-center rounded-full border border-white/[0.14] bg-[#0e0e10]/92 shadow-[0_10px_28px_-8px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl overflow-hidden">
              <button
                type="button"
                data-guide-pill="true"
                aria-expanded={guideMapOpen() ? 'true' : 'false'}
                onClick={() => {
                  playActionTick(appStore.getState().soundEnabled)
                  setActiveId(null)
                  appStore.getState().setGuideMapOpen(!guideMapOpen())
                }}
                class="inline-flex items-center gap-1.5 hover:bg-white/[0.06] pl-2.5 pr-2 py-1 text-[11px] font-medium text-foreground transition-colors"
              >
                <MapPin class="size-3 text-white/85 shrink-0" aria-hidden="true" />
                <span class="whitespace-nowrap">Guide</span>
                <span class="text-muted-foreground tabular-nums text-[10.5px]">
                  {progress().completed}/{progress().total}
                </span>
              </button>
              <button
                type="button"
                aria-label="Hide guide"
                title="Hide guide"
                onClick={() => {
                  playActionTick(appStore.getState().soundEnabled)
                  appStore.getState().setOnboardingHintsMuted(true)
                  appStore.getState().setGuideMapOpen(false)
                  setActiveId(null)
                }}
                class="grid place-items-center px-1.5 py-1.5 border-l border-white/[0.1] text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors"
              >
                <X class="size-3" aria-hidden="true" />
              </button>
            </div>
          </Show>
        </div>
      </Show>
    </Show>
  )
}
