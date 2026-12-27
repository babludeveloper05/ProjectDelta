// Onboarding — ceremonial Interstellar black-hole welcome reveal.
// Drops the user straight into the live, unobstructed Dashboard once the flash
// fades — ZERO blocking modal popups! All setting & feature discovery happens
// hands-on right inside the real interface via ProgressiveHints beacons.
import {
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  Show,
} from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { playQuestClaimChime } from '@/lib/sound'
import { cn } from '@/lib/utils'
import OnboardingCrestCanvas from './OnboardingCrestCanvas'
import ProjectDeltaWordmark from './ProjectDeltaWordmark'
import {
  BLACK_HOLE_FLASH_FADE_SEC,
  type BlackHoleStage,
  type OnboardingPhase,
} from './onboarding-motion'

// Stepped geometric corner lattice matching the ceremonial full-screen frame.
function CornerFretwork(props: { class?: string }): JSX.Element {
  return (
    <svg
      viewBox="0 0 60 60"
      fill="none"
      aria-hidden="true"
      class={cn('pointer-events-auto size-10 sm:size-[52px]', props.class)}
    >
      <path
        d="M 2 58 V 2 H 58 M 2 10 H 32 V 18 H 24 V 10 M 10 2 V 32 H 18 V 24 H 10 M 18 2 V 18 H 2 M 26 2 V 10 M 2 26 H 10 M 38 2 V 10 H 32 M 2 38 H 10 V 32 M 10 10 H 18 V 18 H 10 Z"
        stroke="currentColor"
        stroke-width="1.2"
        stroke-linecap="square"
        stroke-linejoin="miter"
        class="pointer-events-none"
      />
      <rect x="4" y="4" width="4" height="4" stroke="currentColor" stroke-width="0.9" opacity="0.65" class="pointer-events-none" />
    </svg>
  )
}

export default function Onboarding(): JSX.Element {
  const [launchingWelcome, setLaunchingWelcome] = createSignal(false)
  const [wordmarkActive, setWordmarkActive] = createSignal(appStore.getState().reduceMotion)
  const [wordmarkReverse, setWordmarkReverse] = createSignal(false)
  const [reverseDot, setReverseDot] = createSignal(false)
  const [blackHoleStage, setBlackHoleStage] = createSignal<BlackHoleStage>('idle')
  const [welcomeRevealed, setWelcomeRevealed] = createSignal(false)
  const [welcomePhase, setWelcomePhase] = createSignal<OnboardingPhase>(
    appStore.getState().reduceMotion ? 'ready' : 'intro',
  )

  let launchTimer = 0
  let flashTimer = 0
  let hydratePollTimer = 0
  let reduceMotionTimer = 0
  let revealFinished = false

  const showWelcomeStage = createMemo(
    () => app.onboardingActive && !welcomeRevealed(),
  )

  function clearTimers() {
    window.clearTimeout(launchTimer)
    window.clearTimeout(flashTimer)
    window.clearTimeout(hydratePollTimer)
    window.clearTimeout(reduceMotionTimer)
  }

  function finishToLiveDashboard() {
    if (revealFinished) return
    revealFinished = true
    clearTimers()
    setWelcomeRevealed(true)
    setBlackHoleStage('revealed')
    // Land straight on the unobstructed live workspace — pulsing beacons show where settings live
    appStore.getState().finishOnboarding()
  }

  function dissolveFlashWhenHydrated() {
    const startDissolve = () => {
      if (revealFinished) return
      setWelcomeRevealed(true)
      setBlackHoleStage('flash')
      appStore.getState().revealDashboardUnderFlash()
      window.clearTimeout(flashTimer)
      flashTimer = window.setTimeout(() => {
        finishToLiveDashboard()
      }, Math.round(BLACK_HOLE_FLASH_FADE_SEC * 1000) + 60)
    }

    if (appStore.getState().contentHydrated) {
      startDissolve()
      return
    }

    setBlackHoleStage('flash')
    window.clearTimeout(hydratePollTimer)
    const poll = () => {
      if (revealFinished) return
      if (appStore.getState().contentHydrated) {
        startDissolve()
      } else {
        hydratePollTimer = window.setTimeout(poll, 40)
      }
    }
    hydratePollTimer = window.setTimeout(poll, 40)
  }

  function skipOnboarding() {
    if (revealFinished || welcomeRevealed()) return
    const s = appStore.getState()
    if (s.reduceMotion) {
      if (s.contentHydrated) {
        finishToLiveDashboard()
      } else {
        dissolveFlashWhenHydrated()
      }
      return
    }
    setLaunchingWelcome(true)
    setWelcomePhase('exiting')
    playQuestClaimChime(s.soundEnabled)
    clearTimers()
    dissolveFlashWhenHydrated()
  }

  function triggerBlackHoleReveal() {
    if (revealFinished || welcomeRevealed()) return
    dissolveFlashWhenHydrated()
  }

  // If the user has reduced motion enabled, show the crisp static wordmark briefly
  // on startup and automatically enter the Dashboard once SQLite has hydrated.
  createEffect(
    () => ({
      active: app.onboardingActive,
      reduce: app.reduceMotion,
      hydrated: app.contentHydrated,
      revealed: welcomeRevealed(),
    }),
    ({ active, reduce, hydrated, revealed }) => {
      if (!active || !reduce || !hydrated || revealFinished || revealed) return
      window.clearTimeout(reduceMotionTimer)
      reduceMotionTimer = window.setTimeout(() => {
        finishToLiveDashboard()
      }, 650)
    },
  )

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = appStore.getState()
      if (s.onboardingActive && !welcomeRevealed()) {
        if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          skipOnboarding()
        } else if (e.key === 'Tab') {
          e.preventDefault()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimers()
      window.removeEventListener('keydown', onKey)
    }
  })

  return (
    <>
      <Show when={showWelcomeStage()}>
        <div
          ref={(el) => {
            queueMicrotask(() => el.focus({ preventScroll: true }))
          }}
          tabindex="-1"
          data-phase={welcomePhase()}
          data-blackhole-stage={blackHoleStage()}
          data-dashboard-revealed={welcomeRevealed() ? 'true' : 'false'}
          class={cn(
            'onb-stage-bg fixed inset-0 z-[120] overflow-hidden outline-none select-none bg-black',
            launchingWelcome() ? 'onb-stage-out' : 'onb-stage-in',
            blackHoleStage() === 'absorbing' || blackHoleStage() === 'flash'
              ? 'onb-bh-absorbing'
              : undefined,
          )}
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-welcome-title"
        >
          <div
            aria-hidden="true"
            data-blackhole-view={blackHoleStage() === 'absorbing' || blackHoleStage() === 'flash' ? 'absorbing' : 'steady'}
            class="onb-stage-view pointer-events-none absolute inset-0 z-10 overflow-hidden"
          >
            <div class="onb-stage-view-grid pointer-events-none absolute inset-0" />
            <div class="onb-stage-beam pointer-events-none absolute inset-0" />
            <div class="onb-frame-in pointer-events-none absolute inset-0 z-10">
              <div class="onb-bh-corner onb-bh-tl absolute top-4 left-4 sm:top-6 sm:left-6 z-10">
                <CornerFretwork class="text-foreground/55" />
              </div>
              <div class="onb-bh-corner onb-bh-tr absolute top-4 right-4 sm:top-6 sm:right-6 z-10">
                <CornerFretwork class="scale-x-[-1] text-foreground/36" />
              </div>
              <div class="onb-bh-corner onb-bh-bl absolute bottom-4 left-4 sm:bottom-6 sm:left-6 z-10">
                <CornerFretwork class="scale-y-[-1] text-foreground/32" />
              </div>
              <div class="onb-bh-corner onb-bh-br absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-10">
                <CornerFretwork class="scale-x-[-1] scale-y-[-1] text-foreground/24" />
              </div>
              <div class="onb-frame-top-line pointer-events-auto absolute top-[9px] left-[54px] right-[54px] sm:top-[17px] sm:left-[74px] sm:right-[74px] h-px py-2 box-content" />
              <div class="onb-frame-bottom-line pointer-events-auto absolute bottom-[9px] left-[54px] right-[54px] sm:bottom-[17px] sm:left-[74px] sm:right-[74px] h-px py-2 box-content" />
              <div class="onb-frame-tail onb-bh-tl pointer-events-auto absolute top-[56px] left-[9px] sm:top-[76px] sm:left-[17px] h-20 sm:h-28 w-px px-2 box-content bg-gradient-to-b from-white/32 to-transparent" />
              <div class="onb-frame-tail onb-bh-tr pointer-events-auto absolute top-[56px] right-[9px] sm:top-[76px] sm:right-[17px] h-20 sm:h-28 w-px px-2 box-content bg-gradient-to-b from-white/22 to-transparent" />
              <div class="onb-frame-tail onb-bh-bl pointer-events-auto absolute bottom-[56px] left-[9px] sm:bottom-[76px] sm:left-[17px] h-16 sm:h-24 w-px px-2 box-content bg-gradient-to-t from-white/20 to-transparent" />
              <div class="onb-frame-tail onb-bh-br pointer-events-auto absolute bottom-[56px] right-[9px] sm:bottom-[76px] sm:right-[17px] h-16 sm:h-24 w-px px-2 box-content bg-gradient-to-t from-white/15 to-transparent" />
            </div>
          </div>

          <div class="pointer-events-none absolute inset-0 z-20">
            <OnboardingCrestCanvas
              exiting={launchingWelcome()}
              reduceMotion={app.reduceMotion}
              accent={app.accent}
              onWordmarkStart={() => setWordmarkActive(true)}
              onWordmarkReverse={() => setWordmarkReverse(true)}
              onReverseDot={() => setReverseDot(true)}
              onBlackHoleAbsorb={() => setBlackHoleStage('absorbing')}
              onBlackHoleFlash={() => setBlackHoleStage('flash')}
              onBlackHoleReveal={triggerBlackHoleReveal}
              onReady={() => {
                if (!launchingWelcome()) setWelcomePhase('ready')
              }}
              onExitComplete={finishToLiveDashboard}
            />
          </div>

          <div
            data-reverse-dot={reverseDot() ? 'true' : 'false'}
            class={cn(
              'pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center',
              launchingWelcome() && 'onb-copy-out',
            )}
          >
            <h2
              id="onboarding-welcome-title"
              class="pointer-events-auto flex items-center justify-center"
            >
              <span class="sr-only">Project Delta</span>
              <ProjectDeltaWordmark
                active={wordmarkActive()}
                reversing={wordmarkReverse()}
                exiting={launchingWelcome()}
                reduceMotion={app.reduceMotion}
                class="w-[min(360px,calc(100vw-4rem))] sm:w-[490px] md:w-[540px] h-auto"
              />
            </h2>
          </div>

          <button
            type="button"
            data-onboarding-skip="true"
            onClick={skipOnboarding}
            aria-label="Skip startup animation"
            class={cn(
              'absolute bottom-9 sm:bottom-11 left-1/2 -translate-x-1/2 z-30 min-h-[44px] px-4 py-2 text-[11px] font-medium tracking-[0.14em] uppercase text-white/45 hover:text-white/95 focus-visible:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 transition-opacity duration-200 cursor-pointer whitespace-nowrap',
              blackHoleStage() === 'absorbing' || blackHoleStage() === 'flash'
                ? 'opacity-0 pointer-events-none'
                : 'opacity-100',
            )}
          >
            Skip <span aria-hidden="true" class="ml-1 text-white/30 font-mono text-[10px] tracking-normal">Esc</span>
          </button>
        </div>
      </Show>

      {/* Blinding white-gold supernova flash veil bridges the black-hole implosion directly into the live Dashboard */}
      <Show when={blackHoleStage() === 'flash'}>
        <div
          aria-hidden="true"
          data-blackhole-flash="true"
          class={cn(
            'onb-bh-flash pointer-events-none fixed inset-0 z-[130]',
            welcomeRevealed() ? 'onb-bh-flash-fade' : 'onb-bh-flash-in',
          )}
        />
      </Show>
    </>
  )
}
