// WorkspaceHeader — top shell chrome bar spanning above the sidebar rail and
// main viewport. Features quick tab navigation, a URL-bar-style address &
// command omnibar capsule, and live study telemetry.
import { createMemo, createSignal, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { goto, resolve } from '@/lib/navigation'
import { pathForTab } from '@/lib/routes'
import { computePlayerLevel } from '@/domain/game-progression'
import { playActionTick } from '@/lib/sound'
import { breakRemainingSec, focusStudio, formatClock } from '@/services/focus.service.solid'
import { clearLecture } from '@/services/learning'
import { openPalette } from '@/state/palette-state.solid'
import { openKnowledgeGraph, openOrCreateDailyNote } from '@/state/workspace-links.solid'
import { DeltaLogo, Segmented } from '@/components/ui'
import { TAB_LABELS } from './SideRail'
import {
  CalendarDays,
  Flame,
  Search,
  Timer,
  Zap,
} from '@/components/icons'

type HomeMode = 'quest' | 'focus' | 'analytics' | 'experience'

const HOME_MODES: { value: HomeMode; label: string }[] = [
  { value: 'quest', label: 'Quest Hub' },
  { value: 'focus', label: 'Focus' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'experience', label: 'Experience' },
]

type LearningMode = 'lectures' | 'doubts'

const LEARNING_MODES: { value: LearningMode; label: string }[] = [
  { value: 'lectures', label: 'Lectures' },
  { value: 'doubts', label: 'Doubts' },
]

export default function WorkspaceHeader(): JSX.Element {
  const title = createMemo(() => TAB_LABELS[app.activeTab] ?? 'Project Delta')
  const [now, setNow] = createSignal(new Date())

  onSettled(() => {
    const iv = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(iv)
  })

  const dateLabel = createMemo(() =>
    now().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }),
  )
  const timeLabel = createMemo(() =>
    now().toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }),
  )

  const levelInfo = createMemo(() => computePlayerLevel(app.points, app.streak))
  const daysLeft = createMemo(() => {
    const ts = new Date(app.customCountdownDate).getTime()
    return Number.isFinite(ts) ? Math.max(0, Math.ceil((ts - Date.now()) / 86_400_000)) : 0
  })
  const activeTimer = createMemo(() => {
    if (app.focusRunning) {
      return {
        label: formatClock(app.focusLeft),
        title: 'Focus session running — click to open Focus Studio',
        isBreak: false,
      }
    }
    if (focusStudio.break.running && focusStudio.break.lenMs > 0) {
      const left = breakRemainingSec({
        running: focusStudio.break.running,
        lenMs: focusStudio.break.lenMs,
        accumMs: focusStudio.break.accumMs,
        lastAt: focusStudio.break.lastAt,
      })
      return {
        label: `Break ${formatClock(left)}`,
        title: `${focusStudio.break.kind === 'long' ? 'Long break' : 'Break'} running — click to open Focus Studio`,
        isBreak: true,
      }
    }
    return null
  })

  const currentHomeMode = createMemo<HomeMode>(() => {
    const v = app.dashboardView
    if (!v || v === 'bento') return 'quest'
    if (v === 'trophies') return 'experience'
    return v
  })

  function changeHomeMode(v: HomeMode) {
    if (v === currentHomeMode()) return
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setDashboardView(v)
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'auto' })
  }

  const currentLearningMode = createMemo<LearningMode>(() => {
    return app.libraryView === 'doubts' ? 'doubts' : 'lectures'
  })

  function changeLearningMode(v: LearningMode) {
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setLibraryView(v)
    if (v === 'lectures') {
      clearLecture()
      goto(resolve('/learning'))
    } else {
      goto(resolve('/doubts'))
    }
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'auto' })
  }

  function openExperienceHub() {
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setDashboardView('experience')
    if (appStore.getState().activeTab !== 'home') {
      appStore.getState().syncActiveTab('home')
      goto(resolve('/'))
    }
  }

  return (
    <header class="hidden lg:flex items-center justify-between gap-4 h-12 pr-3 pl-0 shrink-0 select-none">
      {/* Left: Project Delta logo aligned with 68px rail + editorial mode tabs / page title */}
      <div class="flex items-center min-w-0 shrink-0">
        <div class="w-[68px] shrink-0 flex items-center justify-center">
          <a
            href={resolve(pathForTab('home'))}
            aria-label="Project Delta — go to Quest Hub"
            title="Project Delta"
            class="grid place-items-center size-8 rounded-[8px] transition-transform duration-150 hover:scale-105 active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <DeltaLogo class="size-6" />
          </a>
        </div>

        <Show
          when={app.activeTab === 'home'}
          fallback={
            <Show
              when={app.activeTab === 'learning'}
              fallback={
                <div class="flex items-center gap-2.5 min-w-0">
                  <span aria-hidden="true" class="h-3.5 w-px bg-white/[0.1]" />
                  <h1 class="font-heading text-[13.5px] font-semibold tracking-tight text-foreground truncate">
                    {title()}
                  </h1>
                </div>
              }
            >
              <Segmented
                compact
                blend
                options={LEARNING_MODES}
                value={currentLearningMode()}
                onchange={changeLearningMode}
              />
            </Show>
          }
        >
          <Segmented
            compact
            blend
            options={HOME_MODES}
            value={currentHomeMode()}
            onchange={changeHomeMode}
          />
        </Show>
      </div>

      {/* Center: compact command-palette trigger + Obsidian Daily Note & Graph shortcuts */}
      <div class="flex items-center gap-2 min-w-0 shrink">
        <button
          type="button"
          onClick={() => openPalette('topbar')}
          aria-label="Search or jump to anything"
          class="group flex items-center justify-between gap-4 h-8 w-52 xl:w-64 px-2.5 rounded-[8px] bg-white/[0.028] ring-1 ring-inset ring-white/[0.08] text-[12px] text-muted-foreground hover:bg-white/[0.055] hover:ring-white/[0.15] hover:text-foreground/90 transition-colors duration-150"
        >
          <span class="flex items-center gap-2 truncate">
            <Search class="size-3.5 shrink-0 text-muted-foreground/75 group-hover:text-foreground/80" aria-hidden="true" />
            <span class="truncate">Quick switch…</span>
          </span>
          <kbd class="shrink-0 rounded-[4px] bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground/80 ring-1 ring-inset ring-white/[0.08]">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => {
            playActionTick(appStore.getState().soundEnabled)
            openOrCreateDailyNote('ledger')
          }}
          title="Open or create today's Daily Note"
          aria-label="Open Daily Note"
          class="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] bg-white/[0.028] ring-1 ring-inset ring-white/[0.08] text-[11.5px] font-medium text-muted-foreground hover:bg-white/[0.065] hover:ring-white/[0.16] hover:text-foreground transition-colors shrink-0"
        >
          <CalendarDays class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="hidden xl:inline">Daily</span>
        </button>

        <button
          type="button"
          onClick={() => {
            playActionTick(appStore.getState().soundEnabled)
            openKnowledgeGraph()
          }}
          title="Open Knowledge Graph"
          aria-label="Open Knowledge Graph"
          class="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] bg-white/[0.028] ring-1 ring-inset ring-white/[0.08] text-[11.5px] font-medium text-muted-foreground hover:bg-white/[0.065] hover:ring-white/[0.16] hover:text-foreground transition-colors shrink-0"
        >
          <svg class="size-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true">
            <line x1="4" y1="5" x2="12" y2="4" opacity="0.65" />
            <line x1="4" y1="5" x2="8" y2="12" opacity="0.65" />
            <line x1="12" y1="4" x2="8" y2="12" opacity="0.65" />
            <circle cx="4" cy="5" r="2" fill="currentColor" />
            <circle cx="12" cy="4" r="1.6" fill="currentColor" />
            <circle cx="8" cy="12" r="1.8" fill="currentColor" />
          </svg>
          <span class="hidden xl:inline">Graph</span>
        </button>

        <div
          aria-label="Current date and time"
          class="hidden 2xl:flex items-center gap-2 text-[11.5px] tabular-nums whitespace-nowrap shrink-0 text-muted-foreground ml-1"
        >
          <span class="text-foreground/75 font-medium">{dateLabel()}</span>
          <span aria-hidden="true" class="h-3 w-px bg-white/[0.1]" />
          <span class="font-mono text-foreground/85">{timeLabel()}</span>
        </div>
      </div>

      {/* Right: crisp hairline-separated study telemetry + single XP action */}
      <div class="flex items-center gap-2.5 text-[12px] text-muted-foreground tabular-nums shrink-0">
        <Show when={activeTimer()}>
          {(timer) => (
            <a
              href={resolve(pathForTab('focus'))}
              class={
                'flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 font-medium transition-colors whitespace-nowrap ' +
                (timer().isBreak
                  ? 'bg-white/[0.11] text-foreground ring-1 ring-inset ring-white/25 hover:bg-white/[0.16]'
                  : 'btn-tint-soft')
              }
              title={timer().title}
            >
              <Timer class="size-3 shrink-0" aria-hidden="true" />
              <span class="font-mono text-[11.5px]">{timer().label}</span>
            </a>
          )}
        </Show>

        <span class="flex items-center gap-1 whitespace-nowrap" title="Daily study streak">
          <Flame class="size-3.5 text-foreground/80 shrink-0" aria-hidden="true" />
          <span class="text-foreground/90 font-medium">{app.streak}d</span>
        </span>

        <span aria-hidden="true" class="h-3 w-px bg-white/[0.1] hidden xl:inline-block" />

        <span class="whitespace-nowrap hidden xl:inline" title="Today's study progress">
          <span class="text-foreground/90 font-medium">{app.hoursToday.toFixed(1)}</span>
          <span class="text-muted-foreground/75">/{app.dailyGoalHours}h</span>
        </span>

        <span aria-hidden="true" class="h-3 w-px bg-white/[0.1] hidden xl:inline-block" />

        <span class="whitespace-nowrap hidden xl:inline text-muted-foreground/90">
          <span class="text-foreground/85 font-medium">{daysLeft()}d</span> to {app.countdownLabel || app.profile.examName || 'Exam Day'}
        </span>

        <button
          type="button"
          onClick={openExperienceHub}
          title={`${levelInfo().rankTitle} · ${levelInfo().xpIntoLevel}/${levelInfo().xpForNextLevel} XP to next level`}
          class="flex items-center gap-1.5 rounded-[7px] bg-white/[0.04] ring-1 ring-inset ring-white/[0.09] hover:bg-white/[0.085] hover:ring-white/[0.18] px-2.5 py-1 text-[12px] font-semibold text-foreground transition-colors duration-150 whitespace-nowrap shrink-0 ml-0.5"
        >
          <Zap class="size-3 shrink-0" style="color: var(--tint-signal)" aria-hidden="true" />
          <span>Lv.{levelInfo().level}</span>
          <span aria-hidden="true" class="h-2.5 w-px bg-white/[0.15]" />
          <span class="font-mono text-[11px] text-foreground/80 font-medium">{levelInfo().totalXp.toLocaleString()} XP</span>
        </button>
      </div>
    </header>
  )
}
