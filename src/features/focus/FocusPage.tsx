// ============================================================================
// Focus Studio — /focus (§11F). Timer hero with distraction-free Zen Mode,
// today strip, 7-day chart, and session history.
// ============================================================================
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { Portal } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { streakMultiplierFor } from '@/domain/game-progression'
import { GlassCard, ProgressRing } from '@/components/ui'
import { isEnabled } from '@/services/packages.service.solid'
import {
  FOCUS_LIMITS,
  focusStudio,
  selectMode,
  setAutoStartBreak,
  setAutoStartFocus,
  setCustomBreakMin,
  setCustomFocusMin,
  setLongBreakMin,
  setRoundsBeforeLongBreak,
  pauseBreak,
  resumeBreak,
  skipBreak,
  tickBreak,
  presetFor,
  deriveFocusStats,
} from '@/services/focus.service.solid'
import SessionHistory from './SessionHistory'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'
import type { IconComponent } from '@/lib/icon-type'
import type { FocusModeId } from '@/api/contracts/entities'
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Puzzle,
  Clock,
  Target,
  ListChecks,
  Flame,
  Activity,
  Maximize2,
  Minimize2,
  Zap,
  Check,
  Plus,
  X,
} from '@/components/icons'

const CHECKLIST_KEY = 'delta.focus.checklist.v1'

interface IntentionItem {
  id: string
  text: string
  done: boolean
}

const DEFAULT_INTENTIONS: IntentionItem[] = [
  { id: 'ci-1', text: 'Complete one active-recall block', done: false },
  { id: 'ci-2', text: 'Review formulas before solving drills', done: false },
  { id: 'ci-3', text: 'Write a 3-line recap in Notes', done: false },
]

function loadIntentions(): IntentionItem[] {
  try {
    const raw = localStorage.getItem(CHECKLIST_KEY)
    if (!raw) return DEFAULT_INTENTIONS
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_INTENTIONS
  } catch {
    return DEFAULT_INTENTIONS
  }
}

function saveIntentions(items: IntentionItem[]): void {
  try {
    localStorage.setItem(CHECKLIST_KEY, JSON.stringify(items))
  } catch {
    /* ignore storage quota errors */
  }
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'
const ANIM = 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]'

const primaryBtn =
  'btn-tint-solid flex items-center gap-1.5 rounded-[7px] px-4 py-2 text-xs font-semibold transition-transform active:scale-95 whitespace-nowrap'
const ghostBtn =
  'btn-surface-cta flex items-center gap-1.5 rounded-[7px] px-3.5 py-2 text-xs font-medium whitespace-nowrap'
const iconBtn =
  'btn-surface-cta grid place-items-center size-8 rounded-[7px]'
const inputCls =
  'w-14 rounded-[6px] border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-center font-mono text-xs tabular text-foreground outline-none focus:border-white/30'

const MODES: { id: FocusModeId; label: string }[] = [
  { id: 'deep', label: 'Deep Work' },
  { id: 'standard', label: 'Standard' },
  { id: 'quick', label: 'Quick' },
  { id: 'custom', label: 'Custom' },
]

function StatTile(props: {
  icon: IconComponent
  label: string
  value: string
  suffix: string
  barPct: number | null
}): JSX.Element {
  const Ic = props.icon
  const barPct = () => props.barPct ?? 0
  return (
    <div class="p-4 sm:p-5">
      <span class="flex items-center gap-1.5 kicker">
        <Ic class="size-3.5 text-primary/75 shrink-0" aria-hidden="true" /> {props.label}
      </span>
      <div class="mt-2.5 flex flex-wrap items-baseline gap-1.5">
        <span class="font-heading text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] tabular leading-none text-foreground">
          {props.value}
        </span>
        <Show when={props.suffix}>
          <span class="font-mono text-[11px] font-medium text-muted-foreground">{props.suffix}</span>
        </Show>
      </div>
      <Show when={props.barPct !== null}>
        <div
          class="mt-3 h-1 overflow-hidden rounded-[2px] bg-white/[0.07]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.max(0, barPct()))}
          aria-label={`${props.label} progress`}
        >
          <div
            class="h-full rounded-[2px] transition-all"
            style={`width: ${Math.min(100, Math.max(0, barPct()))}%; background: var(--tint-signal)`}
          ></div>
        </div>
      </Show>
    </div>
  )
}

export default function FocusStudioPage(props?: { embedded?: boolean; horizontal?: boolean }): JSX.Element {
  const [zenMode, setZenMode] = createSignal(false)
  const [intention, setIntention] = createSignal('')
  const [checklist, setChecklist] = createSignal<IntentionItem[]>(loadIntentions())
  const [newItemText, setNewItemText] = createSignal('')

  function updateChecklist(next: IntentionItem[]) {
    setChecklist(next)
    saveIntentions(next)
  }

  function toggleChecklistItem(id: string) {
    playActionTick(app.soundEnabled)
    updateChecklist(checklist().map((item) => (item.id === id ? { ...item, done: !item.done } : item)))
  }

  function removeChecklistItem(id: string) {
    playActionTick(app.soundEnabled)
    updateChecklist(checklist().filter((item) => item.id !== id))
  }

  function addChecklistItem(e: Event) {
    e.preventDefault()
    const text = newItemText().trim()
    if (!text) return
    playActionTick(app.soundEnabled)
    updateChecklist([...checklist(), { id: `ci-${Date.now()}`, text, done: false }])
    setNewItemText('')
  }

  function useAsIntention(text: string) {
    playActionTick(app.soundEnabled)
    setIntention(text)
  }

  // --- tab wake & Escape key for Zen Mode -----------------------------------
  onSettled(() => {
    const onWake = () => {
      if (document.visibilityState === 'visible') tickBreak()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && zenMode()) {
        setZenMode(false)
      }
    }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
      window.removeEventListener('keydown', onKey)
    }
  })

  // --- document.title mirror ------------------------------------------------
  createEffect(
    () => ({ running: app.focusRunning, left: app.focusLeft }),
    (v) => {
      if (!v.running) return
      const left = Math.max(0, v.left)
      const mmss = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`
      const prev = document.title
      document.title = `▸ ${mmss} · Focus — Project Delta`
      return () => {
        document.title = prev
      }
    },
  )

  // --- presentation state ---------------------------------------------------
  const preset = createMemo(() => presetFor(focusStudio.mode, app.focusLenMin, focusStudio.customBreakMin))
  const focusTotalSec = createMemo(() => Math.max(1, app.focusLenMin * 60))
  const inBreak = createMemo(() => focusStudio.break.lenMs > 0)

  const expectedXp = createMemo(() => {
    const mult = streakMultiplierFor(app.streak)
    return Math.max(10, Math.round(app.focusLenMin * 1.5 * mult))
  })

  const breakElapsedMs = createMemo(() => {
    const b = focusStudio.break
    if (b.lenMs <= 0) return 0
    const live = b.running && b.lastAt !== null ? Date.now() - b.lastAt : 0
    return Math.min(b.accumMs + live, b.lenMs)
  })
  const breakLeftSec = createMemo(() => Math.max(0, Math.ceil((focusStudio.break.lenMs - breakElapsedMs()) / 1000)))

  const ringPct = createMemo(() => {
    if (inBreak()) {
      const len = focusStudio.break.lenMs
      return len > 0 ? Math.min(1, breakElapsedMs() / len) : 0
    }
    return Math.max(0, 1 - app.focusLeft / focusTotalSec())
  })

  const displaySec = createMemo(() => (inBreak() ? breakLeftSec() : Math.max(0, app.focusLeft)))
  const clock = createMemo(
    () => `${String(Math.floor(displaySec() / 60)).padStart(2, '0')}:${String(displaySec() % 60).padStart(2, '0')}`,
  )

  const phaseLabel = createMemo(() => {
    if (inBreak()) {
      const mins = Math.round(focusStudio.break.lenMs / 60000)
      const kindLabel = focusStudio.break.kind === 'long' ? 'Long break' : 'Break'
      if (focusStudio.break.running) return `${kindLabel} · ${mins} min`
      return focusStudio.break.accumMs > 0 ? `${kindLabel} paused · ${mins} min` : `${kindLabel} ready · ${mins} min`
    }
    const tag = `${preset().label} ${preset().focusMin}/${preset().breakMin}`
    if (app.focusRunning) return `Focus · ${tag}`
    if (app.focusLeft < focusTotalSec()) return `Paused · ${tag}`
    return `Ready · ${tag}`
  })

  const stats = createMemo(() => deriveFocusStats(focusStudio.history))
  const goalMin = createMemo(() => Math.max(0, Math.round(app.dailyGoalHours * 60)))
  const goalPct = createMemo(() => (goalMin() > 0 ? Math.min(100, Math.round((stats().todayMin / goalMin()) * 100)) : 0))

  const targetLineMin = createMemo(() => Math.max(25, Math.min(goalMin() || 60, 120)))
  const weekMax = createMemo(() => Math.max(targetLineMin(), ...stats().series.map((p) => p.minutes)))
  const targetLineBottomPct = createMemo(() => {
    if (stats().weekMin === 0) return 68
    return Math.min(92, Math.max(18, Math.round((targetLineMin() / weekMax()) * 100)))
  })
  const chartSummary = createMemo(
    () => `Focus minutes per day, last 7 days: ${stats().series.map((p) => `${p.label} ${p.minutes}m`).join(', ')}`,
  )

  function barHeight(minutes: number): number {
    if (minutes <= 0) return 0
    return Math.max(4, Math.round((minutes / weekMax()) * 100))
  }

  function toggleFocus(): void {
    playActionTick(app.soundEnabled)
    if (app.focusRunning) appStore.getState().pauseFocus()
    else appStore.getState().startFocus()
  }

  function toggleBreak(): void {
    playActionTick(app.soundEnabled)
    if (focusStudio.break.running) pauseBreak()
    else resumeBreak()
  }

  function toggleZen(): void {
    playActionTick(app.soundEnabled)
    setZenMode((prev) => !prev)
  }

  return (
    <Show
      when={isEnabled('delta.focus')}
      fallback={
        <div class="grid place-items-center py-24">
          <GlassCard class="flex w-[92vw] max-w-md flex-col items-center gap-3 p-8 text-center">
            <span class="grid place-items-center size-12 rounded-2xl border border-border bg-white/5 text-muted-foreground">
              <Puzzle class="size-6" aria-hidden="true" />
            </span>
            <h2 class="text-lg font-light">Focus Studio is disabled</h2>
            <p class="text-balance text-sm text-muted-foreground">
              The Focus package is turned off. Enable it in Settings to use the timer, breaks and session history.
            </p>
            <button
              onClick={() => {
                appStore.getState().jumpToSettings()
                appStore.getState().setTab('profile')
              }}
              class={cn(primaryBtn, focusRing, 'mt-1')}
              style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
            >
              Enable in Settings
            </button>
          </GlassCard>
        </div>
      }
    >
      {/* Full-viewport distraction-free Zen Mode Overlay */}
      <Show when={zenMode()}>
        <Portal mount={document.body}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Focus Zen Mode"
            class="fixed inset-0 z-[120] ambient flex flex-col justify-between p-6 sm:p-10 animate-[fadeUp_0.18s_cubic-bezier(0.16,1,0.3,1)]"
          >
            {/* Top subtle bar */}
            <div class="flex items-center justify-between gap-4 max-w-4xl w-full mx-auto">
              <div class="flex items-center gap-2 text-[13px] text-muted-foreground">
                <Timer class="size-4 text-primary" aria-hidden="true" />
                <span class="font-medium text-foreground/90">Focus Sanctuary</span>
                <span aria-hidden="true">·</span>
                <span class="tabular-nums">{phaseLabel()}</span>
              </div>

              <button
                type="button"
                onClick={toggleZen}
                class={cn(ghostBtn, focusRing)}
              >
                <Minimize2 class="size-3.5" aria-hidden="true" />
                <span>Exit Zen</span>
              </button>
            </div>

            {/* Centerpiece Timer & Intention */}
            <div class="my-auto flex flex-col items-center gap-7 max-w-xl w-full mx-auto text-center">
              <Show
                when={intention().trim() || !app.focusRunning}
                fallback={null}
              >
                <input
                  type="text"
                  value={intention()}
                  onInput={(e) => setIntention(e.currentTarget.value)}
                  placeholder="Set your single focus intention for this sprint…"
                  maxlength={80}
                  aria-label="Session intention"
                  class="w-full max-w-md bg-transparent text-center text-base sm:text-lg font-medium text-foreground placeholder:text-muted-foreground/55 border-b border-white/[0.08] focus:border-white/30 pb-2 outline-none transition-colors"
                />
              </Show>

              <ProgressRing
                value={ringPct()}
                size={312}
                stroke={6}
                ticks={60}
                trackClass={inBreak() ? 'text-white/35' : 'text-white/10'}
                valueClass={inBreak() ? 'text-white/75' : undefined}
              >
                <div class="px-8 text-center">
                  <p class="font-heading text-6xl sm:text-[72px] font-semibold tabular leading-none tracking-[-0.035em] text-foreground">
                    {clock()}
                  </p>
                  <p class="kicker mt-3" aria-live="polite">
                    {inBreak() ? 'Recovery' : app.focusRunning ? 'Deep Focus' : 'Ready'}
                  </p>
                </div>
              </ProgressRing>

              <div class="flex items-center justify-center gap-2.5">
                <Show
                  when={inBreak()}
                  fallback={
                    <>
                      <button
                        type="button"
                        onClick={toggleFocus}
                        class={cn(primaryBtn, focusRing, 'px-6 py-2.5 text-[13px]')}
                        style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                      >
                        <Show when={app.focusRunning} fallback={<Play class="size-4 fill-current" aria-hidden="true" />}>
                          <Pause class="size-4 fill-current" aria-hidden="true" />
                        </Show>
                        <span>
                          {app.focusRunning ? 'Pause' : app.focusLeft < focusTotalSec() ? 'Resume' : 'Start Sprint'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playActionTick(app.soundEnabled)
                          appStore.getState().resetFocus()
                        }}
                        class={cn(iconBtn, focusRing, 'size-10')}
                        aria-label="Reset timer"
                      >
                        <RotateCcw class="size-4" aria-hidden="true" />
                      </button>
                    </>
                  }
                >
                  <button
                    type="button"
                    onClick={toggleBreak}
                    class={cn(primaryBtn, focusRing, 'px-6 py-2.5 text-[13px]')}
                    style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                  >
                    <Show when={focusStudio.break.running} fallback={<Play class="size-4 fill-current" aria-hidden="true" />}>
                      <Pause class="size-4 fill-current" aria-hidden="true" />
                    </Show>
                    <span>
                      {focusStudio.break.running
                        ? 'Pause break'
                        : focusStudio.break.accumMs > 0
                          ? 'Resume break'
                          : 'Start break'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      skipBreak()
                    }}
                    class={cn(ghostBtn, focusRing, 'py-2.5')}
                  >
                    <SkipForward class="size-4" aria-hidden="true" />
                    <span>Skip break</span>
                  </button>
                </Show>
              </div>
            </div>

            {/* Bottom calm XP & keyboard hint */}
            <div class="flex items-center justify-center gap-3 text-[12px] text-muted-foreground tabular-nums">
              <span class="flex items-center gap-1.5">
                <Zap class="size-3.5 text-primary" aria-hidden="true" />
                +{expectedXp()} XP on completion
              </span>
              <span aria-hidden="true">·</span>
              <span>Press Esc to exit Zen Mode</span>
            </div>
          </div>
        </Portal>
      </Show>

      <div
        class={cn(
          props?.horizontal
            ? 'flex flex-nowrap items-stretch gap-5 h-full'
            : 'mx-auto flex w-full max-w-5xl flex-col gap-4',
          !props?.horizontal && (props?.embedded ? 'py-1' : 'py-5'),
        )}
      >
        {/* ================= 1 · Timer hero ================= */}
        <GlassCard
          focal
          class={cn(
            'p-5 sm:p-6',
            ANIM,
            props?.horizontal && 'shrink-0 w-[min(90vw,460px)] snap-start flex flex-col justify-center',
          )}
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="kicker mb-1">Focus Instrument</p>
              <span class="flex items-center gap-2 font-heading text-[16px] font-semibold tracking-tight text-foreground">
                <Timer class="size-4 text-primary" aria-hidden="true" /> Focus Studio
              </span>
            </div>
            <div class="flex items-center gap-3">
              <span class="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                <Show when={app.focusRunning || focusStudio.break.running}>
                  <span
                    class={cn('live-dot size-2 rounded-full', inBreak() && 'bg-white/80 text-white/80')}
                    style={!inBreak() ? 'background: var(--tint-signal); color: var(--tint-signal)' : undefined}
                    aria-hidden="true"
                  ></span>
                </Show>
                <span>{app.focusSessionsToday} done today</span>
                <span aria-hidden="true" class="text-white/20">·</span>
                <span class="font-medium" style="color: var(--tint-signal)">+{expectedXp()} XP</span>
              </span>

              <button
                type="button"
                onClick={toggleZen}
                class={cn(
                  'btn-surface-cta flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap',
                  focusRing,
                )}
                title="Open distraction-free Zen Mode"
              >
                <Maximize2 class="size-3.5 text-primary" aria-hidden="true" />
                <span>Zen Mode</span>
              </button>
            </div>
          </div>

          <div class="mt-4 flex justify-center">
            <input
              type="text"
              value={intention()}
              onInput={(e) => setIntention(e.currentTarget.value)}
              placeholder="Optional session intention (e.g., Electrostatics Ch. 4)…"
              maxlength={80}
              aria-label="Session intention"
              class="w-full max-w-md bg-transparent rounded-none border-b border-white/[0.12] focus:border-white/35 px-2 py-2 text-center text-[13px] text-foreground placeholder:text-muted-foreground/55 outline-none transition-colors"
            />
          </div>

          <div class="relative my-5 grid place-items-center">
            <ProgressRing
              value={ringPct()}
              size={244}
              stroke={5.5}
              ticks={60}
              trackClass={inBreak() ? 'text-white/40' : 'text-white/10'}
              valueClass={inBreak() ? 'text-white/70' : undefined}
            >
              <div class="px-8 text-center">
                <p class="font-heading text-[52px] font-semibold tabular leading-none tracking-[-0.035em] text-foreground">
                  {clock()}
                </p>
                <p class="kicker mt-3" aria-live="polite">
                  {phaseLabel()}
                </p>
              </div>
            </ProgressRing>
          </div>

          <div class="flex flex-wrap items-center justify-center gap-2">
            <Show
              when={inBreak()}
              fallback={
                <>
                  <button
                    onClick={toggleFocus}
                    class={cn(primaryBtn, focusRing)}
                    style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                  >
                    <Show when={app.focusRunning} fallback={<Play class="size-3.5 fill-current" aria-hidden="true" />}>
                      <Pause class="size-3.5 fill-current" aria-hidden="true" />
                    </Show>
                    {app.focusRunning ? 'Pause' : app.focusLeft < focusTotalSec() ? 'Resume' : 'Start'}
                  </button>
                  <button
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      appStore.getState().resetFocus()
                    }}
                    class={cn(iconBtn, focusRing)}
                    aria-label="Reset timer"
                  >
                    <RotateCcw class="size-3.5" aria-hidden="true" />
                  </button>
                </>
              }
            >
              <button
                onClick={toggleBreak}
                class={cn(primaryBtn, focusRing)}
                style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
              >
                <Show when={focusStudio.break.running} fallback={<Play class="size-3.5 fill-current" aria-hidden="true" />}>
                  <Pause class="size-3.5 fill-current" aria-hidden="true" />
                </Show>
                {focusStudio.break.running
                  ? 'Pause break'
                  : focusStudio.break.accumMs > 0
                    ? 'Resume break'
                    : 'Start break'}
              </button>
              <button
                onClick={() => {
                  playActionTick(app.soundEnabled)
                  skipBreak()
                }}
                class={cn(ghostBtn, focusRing)}
              >
                <SkipForward class="size-3.5" aria-hidden="true" /> Skip break
              </button>
            </Show>
          </div>

          <div class="mt-4 flex flex-col items-center gap-3">
            <div class="inline-flex flex-wrap items-center justify-center gap-0.5 rounded-[8px] border border-white/[0.08] bg-white/[0.025] p-0.5" role="group" aria-label="Focus mode">
              <For each={MODES}>
                {(m) => {
                  const active = () => focusStudio.mode === m.id
                  return (
                    <button
                      onClick={() => {
                        playActionTick(app.soundEnabled)
                        selectMode(m.id)
                      }}
                      disabled={app.focusRunning}
                      aria-pressed={active() ? 'true' : 'false'}
                      class={cn(
                        'rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                        active()
                          ? 'bg-white/[0.12] text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                        app.focusRunning && 'cursor-not-allowed opacity-40',
                        focusRing,
                      )}
                    >
                      {m.label}
                    </button>
                  )
                }}
              </For>
            </div>
            <Show when={focusStudio.mode === 'custom'}>
              <div class="flex flex-col items-center gap-2.5">
                <div class="flex flex-wrap items-center justify-center gap-2 text-[12px] text-muted-foreground">
                  <label for="custom-focus-min">Focus</label>
                  <input
                    id="custom-focus-min"
                    type="number"
                    min={FOCUS_LIMITS.focus.min}
                    max={FOCUS_LIMITS.focus.max}
                    step={1}
                    value={app.focusLenMin}
                    disabled={app.focusRunning}
                    class={cn(inputCls, focusRing)}
                    onChange={(e) => {
                      const v = e.currentTarget.valueAsNumber
                      if (!Number.isFinite(v)) {
                        e.currentTarget.value = String(app.focusLenMin)
                        return
                      }
                      setCustomFocusMin(v)
                      e.currentTarget.value = String(appStore.getState().focusLenMin)
                    }}
                  />
                  <span>min</span>
                  <span class="text-muted-foreground/50" aria-hidden="true">·</span>
                  <label for="custom-break-min">Break</label>
                  <input
                    id="custom-break-min"
                    type="number"
                    min={FOCUS_LIMITS.shortBreak.min}
                    max={FOCUS_LIMITS.shortBreak.max}
                    step={1}
                    value={focusStudio.customBreakMin}
                    class={cn(inputCls, focusRing)}
                    onChange={(e) => {
                      const v = e.currentTarget.valueAsNumber
                      if (!Number.isFinite(v)) {
                        e.currentTarget.value = String(focusStudio.customBreakMin)
                        return
                      }
                      setCustomBreakMin(v)
                      e.currentTarget.value = String(
                        Math.min(FOCUS_LIMITS.shortBreak.max, Math.max(FOCUS_LIMITS.shortBreak.min, Math.round(v))),
                      )
                    }}
                  />
                  <span>min</span>
                  <span class="text-muted-foreground/50" aria-hidden="true">·</span>
                  <label for="custom-long-break-min">Long</label>
                  <input
                    id="custom-long-break-min"
                    type="number"
                    min={FOCUS_LIMITS.longBreak.min}
                    max={FOCUS_LIMITS.longBreak.max}
                    step={1}
                    value={focusStudio.longBreakMin}
                    class={cn(inputCls, focusRing)}
                    onChange={(e) => {
                      const v = e.currentTarget.valueAsNumber
                      if (!Number.isFinite(v)) {
                        e.currentTarget.value = String(focusStudio.longBreakMin)
                        return
                      }
                      setLongBreakMin(v)
                      e.currentTarget.value = String(
                        Math.min(FOCUS_LIMITS.longBreak.max, Math.max(FOCUS_LIMITS.longBreak.min, Math.round(v))),
                      )
                    }}
                  />
                  <span>min</span>
                  <span class="text-muted-foreground/50" aria-hidden="true">·</span>
                  <label for="custom-rounds">Rounds</label>
                  <input
                    id="custom-rounds"
                    type="number"
                    min={FOCUS_LIMITS.rounds.min}
                    max={FOCUS_LIMITS.rounds.max}
                    step={1}
                    value={focusStudio.roundsBeforeLongBreak}
                    class={cn(inputCls, focusRing)}
                    onChange={(e) => {
                      const v = e.currentTarget.valueAsNumber
                      if (!Number.isFinite(v)) {
                        e.currentTarget.value = String(focusStudio.roundsBeforeLongBreak)
                        return
                      }
                      setRoundsBeforeLongBreak(v)
                      e.currentTarget.value = String(
                        Math.min(FOCUS_LIMITS.rounds.max, Math.max(FOCUS_LIMITS.rounds.min, Math.round(v))),
                      )
                    }}
                  />
                </div>
                <div class="flex flex-wrap items-center justify-center gap-4 text-[12px] text-muted-foreground">
                  <label class="inline-flex items-center gap-1.5 cursor-pointer hover:text-foreground transition-colors">
                    <input
                      type="checkbox"
                      checked={focusStudio.autoStartBreak}
                      onChange={(e) => setAutoStartBreak(e.currentTarget.checked)}
                      class="accent-white rounded"
                    />
                    <span>Auto-start breaks</span>
                  </label>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer hover:text-foreground transition-colors">
                    <input
                      type="checkbox"
                      checked={focusStudio.autoStartFocus}
                      onChange={(e) => setAutoStartFocus(e.currentTarget.checked)}
                      class="accent-white rounded"
                    />
                    <span>Auto-start focus</span>
                  </label>
                </div>
              </div>
            </Show>
          </div>
          <p class="mt-4 text-center text-[12px] text-muted-foreground">
            Completed blocks credit Daily Energy and award streak-multiplied XP automatically.
          </p>
        </GlassCard>

        <div
          class={cn(
            'flex flex-col gap-4',
            props?.horizontal && 'shrink-0 w-[min(90vw,540px)] snap-start justify-center',
          )}
        >
          {/* ================= 2 · Today strip ================= */}
          <GlassCard class={cn('overflow-hidden', ANIM)} style="animation-delay: 40ms">
            <div class={cn('grid grid-cols-2 -mb-px -mr-px [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.075]', !props?.horizontal && 'lg:grid-cols-4')}>
              <StatTile icon={Clock} label="Focus today" value={String(stats().todayMin)} suffix="min" barPct={null} />
              <StatTile icon={Target} label="Daily goal" value={`${stats().todayMin} / ${goalMin()}`} suffix="min" barPct={goalPct()} />
              <StatTile icon={ListChecks} label="Sessions today" value={String(app.focusSessionsToday)} suffix="" barPct={null} />
              <StatTile icon={Flame} label="Focus streak" value={String(stats().streakDays)} suffix="d" barPct={null} />
            </div>
          </GlassCard>

          {/* ================= 3 · 7-day chart ================= */}
          <GlassCard class={cn('p-5 overflow-hidden', ANIM)} style="animation-delay: 80ms">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p class="kicker mb-0.5">Weekly Cadence</p>
                <p class="flex items-center gap-2 font-heading text-[14px] font-semibold tracking-tight">
                  <Activity class="size-4 text-primary" aria-hidden="true" /> Focus minutes
                </p>
              </div>
              <span class="font-mono text-[11px] tabular text-muted-foreground">{stats().weekMin} min · last 7 days</span>
            </div>
            <div
              class="relative -mx-5 border-y border-white/[0.075] px-5 pt-6 pb-3.5 overflow-hidden"
              style="background-color: oklch(0.118 0 0 / 0.65); background-image: radial-gradient(circle, oklch(1 0 0 / 0.065) 1px, transparent 1px), repeating-linear-gradient(-45deg, transparent 0px, transparent 10px, oklch(1 0 0 / 0.022) 10px, oklch(1 0 0 / 0.022) 11px); background-size: 16px 16px, auto"
              role="img"
              aria-label={chartSummary()}
            >
              <div class="relative flex items-end gap-2 sm:gap-3 h-24">
                {/* Dashed target reference line */}
                <div
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/[0.24] flex justify-end"
                  style={`bottom: ${targetLineBottomPct()}%`}
                >
                  <span class="-mt-4 bg-[oklch(0.12_0_0/0.9)] px-1.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-muted-foreground/85 tabular-nums">
                    {targetLineMin()}m target
                  </span>
                </div>

                <For each={stats().series}>
                  {(p) => {
                    const h = () => barHeight(p.minutes)
                    return (
                      <div
                        class="relative z-10 flex min-w-0 flex-1 flex-col items-center justify-end h-full"
                        title={`${p.label}${p.isToday ? ' (today)' : ''} · ${p.minutes} min`}
                      >
                        <Show
                          when={p.minutes > 0}
                          fallback={
                            <span
                              class={cn(
                                'w-full max-w-[28px] h-[3px] rounded-t-[1px]',
                                p.isToday ? 'bg-white/35' : 'bg-white/[0.11]',
                              )}
                            ></span>
                          }
                        >
                          <div
                            class={cn('w-full max-w-[28px] rounded-t-[2px] rounded-b-none transition-all', !p.isToday && 'bg-white/28')}
                            style={p.isToday ? `height: ${h()}%; background: var(--tint-signal)` : `height: ${h()}%`}
                          ></div>
                        </Show>
                      </div>
                    )
                  }}
                </For>
              </div>
              <div class="mt-2.5 flex items-center gap-2 sm:gap-3">
                <For each={stats().series}>
                  {(p) => (
                    <span class={cn('flex-1 text-center font-mono text-[11px]', p.isToday ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
                      {p.label}
                    </span>
                  )}
                </For>
              </div>
            </div>

            <Show when={stats().weekMin === 0}>
              <div class="mt-3.5 pt-3 border-b border-white/[0.065] pb-3.5 flex flex-col gap-2.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="kicker">Quick Session-Intention Checklist</span>
                  <span class="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    {checklist().filter((i) => i.done).length}/{checklist().length} checked
                  </span>
                </div>

                <ul class="divide-y divide-white/[0.055]">
                  <For each={checklist()}>
                    {(item) => (
                      <li class="group flex items-center gap-2.5 py-2 first:pt-0.5 last:pb-0.5">
                        <button
                          type="button"
                          onClick={() => toggleChecklistItem(item.id)}
                          aria-pressed={item.done ? 'true' : 'false'}
                          aria-label={item.done ? `Mark "${item.text}" incomplete` : `Mark "${item.text}" complete`}
                          class={cn(
                            'grid place-items-center size-4 rounded-[3px] border shrink-0 transition-colors',
                            item.done
                              ? 'border-white/70 bg-white/85 text-[oklch(0.1_0_0)]'
                              : 'border-white/25 bg-transparent hover:border-white/55',
                          )}
                        >
                          <Show when={item.done}>
                            <Check class="size-3" aria-hidden="true" />
                          </Show>
                        </button>
                        <button
                          type="button"
                          onClick={() => useAsIntention(item.text)}
                          title="Click to load as current session intention"
                          class={cn(
                            'flex-1 text-left text-[12.5px] truncate transition-colors',
                            item.done ? 'line-through text-muted-foreground/60' : 'text-foreground/90 hover:text-foreground',
                          )}
                        >
                          {item.text}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeChecklistItem(item.id)}
                          aria-label={`Remove "${item.text}"`}
                          class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 text-muted-foreground hover:text-foreground transition-opacity shrink-0"
                        >
                          <X class="size-3" aria-hidden="true" />
                        </button>
                      </li>
                    )}
                  </For>
                </ul>

                <form onSubmit={addChecklistItem} class="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newItemText()}
                    onInput={(e) => setNewItemText(e.currentTarget.value)}
                    placeholder="Add a quick focus task…"
                    maxlength={70}
                    aria-label="New focus checklist task"
                    class="flex-1 bg-transparent border-b border-white/[0.1] focus:border-white/35 py-1 text-[12px] text-foreground placeholder:text-muted-foreground/50 outline-none transition-colors"
                  />
                  <button
                    type="submit"
                    class="inline-flex items-center gap-1 rounded-[6px] btn-surface-cta px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0"
                  >
                    <Plus class="size-3" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </form>
              </div>
            </Show>
            <div class="mt-3.5 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-muted-foreground">
              <span>
                Avg block <span class="tabular text-foreground">{stats().avgMin}m</span> · completed only
              </span>
              <span>
                <Show when={stats().bestDay} keyed fallback={<>Best day —</>}>
                  {(best) => (
                    <>
                      Best day <span class="tabular text-foreground">{best.minutes}m</span> · {best.label}
                    </>
                  )}
                </Show>
              </span>
            </div>
          </GlassCard>
        </div>

        {/* ================= 4 · Session history ================= */}
        <div
          class={cn(
            ANIM,
            props?.horizontal && 'shrink-0 w-[min(90vw,460px)] snap-start flex flex-col justify-center',
          )}
          style="animation-delay: 110ms"
        >
          <SessionHistory records={focusStudio.history} />
        </div>
      </div>
    </Show>
  )
}
