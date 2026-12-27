// QuestHub — gamified primary Dashboard view. Surfaces Player Rank/XP bar,
// interactive Daily Streak counter + 7-day cadence strip, Recommended Next
// Mission, claimable Daily Quests, Focus Sprint timer, Exam Milestone,
// interactive branching Skill Tree, Closest Trophies, and Recent Activity.
import { createMemo, For, Show, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app, derived } from '@/state/store.solid'
import { appStore } from '@/state/store'
import {
  buildDailyQuests,
  buildExperienceLadder,
  buildExperienceStreams,
  buildSkillTree,
  computePlayerLevel,
  pickRecommendedAction,
  type DailyQuest,
} from '@/domain/game-progression'
import { ensureCatalog, selectCourse, selectLecture } from '@/services/learning/learning.service.solid'
import { GlassCard } from '@/components/ui'
import WidgetFocusTimer from '@/components/widgets/WidgetFocusTimer'
import SkillTree from './SkillTree'
import { playActionTick, playQuestClaimChime } from '@/lib/sound'
import { cn } from '@/lib/utils'
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Sparkles,
  TrendingUp,
  Zap,
} from '@/components/icons'

const WEEK_DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const
const TODAY_WEEK_IDX = (new Date().getDay() + 6) % 7

function todayDateKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatTimeAgo(minutesAgo: number): string {
  if (minutesAgo <= 0) return 'Just now'
  if (minutesAgo < 60) return `${minutesAgo}m ago`
  const h = Math.floor(minutesAgo / 60)
  return `${h}h ago`
}

export default function QuestHub(): JSX.Element {
  const firstName = createMemo(() => app.profile.name.trim().split(/\s+/)[0] || '')
  const levelInfo = createMemo(() => computePlayerLevel(app.points, app.streak))
  const xpLadder = createMemo(() => buildExperienceLadder(app.points, 4))
  const xpStreams = createMemo(() => buildExperienceStreams(levelInfo().streakMultiplier))
  const claimedToday = createMemo(() => app.claimedQuestsByDate[todayDateKey()] ?? [])

  const quests = createMemo(() =>
    buildDailyQuests({
      hoursToday: app.hoursToday,
      dailyGoalHours: app.dailyGoalHours,
      focusSessionsToday: app.focusSessionsToday,
      history: app.history,
      notes: app.notes,
      claimedTodayIds: claimedToday(),
    }),
  )

  const skills = createMemo(() => {
    const _hydrated = app.contentHydrated
    const _subLen = app.subjects.length
    const vp = app.videoProgress
    const subjectProgress = { ...derived.subjectProgress }
    void _hydrated
    void _subLen
    return buildSkillTree(app.subjects, app.chapters, app.videos, vp, subjectProgress)
  })

  const recommended = createMemo(() => pickRecommendedAction(quests(), skills()))

  const completedQuestCount = createMemo(() => quests().filter((q) => q.completed).length)

  const daysToExam = createMemo(() => {
    const ts = new Date(app.customCountdownDate).getTime()
    return Number.isFinite(ts) ? Math.max(0, Math.ceil((ts - Date.now()) / 86_400_000)) : 0
  })

  const dailyEnergyPct = createMemo(() =>
    Math.min(100, Math.round((app.hoursToday / Math.max(1, app.dailyGoalHours)) * 100)),
  )

  const resumeLecture = createMemo(() => {
    const vids = app.videos
    if (!vids.length) return null
    const vp = app.videoProgress
    const inProgress = vids
      .filter((v) => {
        const p = vp[v.id]
        return p && !p.completed && p.fraction > 0
      })
      .sort((a, b) => (vp[b.id]?.fraction ?? 0) - (vp[a.id]?.fraction ?? 0))
    const target = inProgress[0] ?? vids.find((v) => !vp[v.id]?.completed) ?? vids[0]!
    const subjectName = app.subjects.find((s) => s.id === target.subjectId)?.name ?? ''
    const pct = Math.round((vp[target.id]?.fraction ?? 0) * 100)
    return { video: target, subjectName, pct, started: pct > 0 }
  })

  const weekSpark = createMemo(() => {
    const byDate = new Map(app.studyHeatmap.map((c) => [c.date, Math.max(0, c.minutes)]))
    const days: { date: string; minutes: number; isToday: boolean }[] = []
    const now = new Date()
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(now.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      days.push({ date: key, minutes: byDate.get(key) ?? 0, isToday: i === 0 })
    }
    const maxMin = Math.max(1, ...days.map((c) => c.minutes))
    const totalMin = days.reduce((acc, c) => acc + c.minutes, 0)
    const bars = days.map((c) => ({
      date: c.date,
      minutes: c.minutes,
      heightPct: c.minutes > 0 ? Math.max(16, Math.round((c.minutes / maxMin) * 100)) : 8,
      isToday: c.isToday,
    }))
    return { bars, totalHours: Math.round((totalMin / 60) * 10) / 10 }
  })

  async function launchResumeLecture() {
    const rec = resumeLecture()
    if (!rec) return
    playActionTick(app.soundEnabled)
    await ensureCatalog('delta-local')
    selectLecture('delta-local', rec.video.id)
    app.setTab('learning')
  }

  async function launchRecommended() {
    const rec = recommended()
    if (rec.claimQuestId && rec.claimQuestTitle && rec.claimRewardXp) {
      playQuestClaimChime(app.soundEnabled)
      appStore.getState().claimQuestReward(rec.claimQuestId, rec.claimQuestTitle, rec.claimRewardXp)
      return
    }
    playActionTick(app.soundEnabled)
    if (rec.videoId) {
      await ensureCatalog('delta-local')
      selectLecture('delta-local', rec.videoId)
    } else if (rec.subjectId) {
      await ensureCatalog('delta-local')
      selectCourse('delta-local', rec.subjectId)
    }
    app.setTab(rec.route)
  }

  function claimQuest(q: DailyQuest) {
    if (!q.completed || q.claimed) return
    playQuestClaimChime(app.soundEnabled)
    appStore.getState().claimQuestReward(q.id, q.title, q.rewardXp)
  }

  function launchQuestRoute(q: DailyQuest) {
    playActionTick(app.soundEnabled)
    app.setTab(q.route)
  }

  function toggleWeekdayCadence(idx: number) {
    playActionTick(app.soundEnabled)
    const next = [...app.streakWeek]
    next[idx] = !next[idx]
    appStore.getState().setStreakWeek(next)
  }

  return (
    <div class="flex flex-col gap-4 sm:gap-5">
      {/* 1. HERO BAND: Player Rank / XP Progression + Recommended Next Mission */}
      <div data-home-section="overview" class="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <GlassCard
          class="lg:col-span-8 flex flex-col justify-between relative overflow-hidden"
          style="background: radial-gradient(80% 90% at 4% -20%, color-mix(in oklab, var(--tint-wash) 95%, transparent), transparent 58%), linear-gradient(180deg, color-mix(in oklab, var(--card) 96%, oklch(1 0 0) 2%), color-mix(in oklab, var(--card) 94%, oklch(0 0 0) 4%))"
        >
          <div class="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-6">
            <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted-foreground mb-2.5">
                  <Show when={app.profile.batch.trim()}>
                    <span class="font-medium text-foreground/85">{app.profile.batch}</span>
                    <span aria-hidden="true" class="text-white/20">/</span>
                  </Show>
                  <span>{app.profile.examName || 'Set your exam or goal'}</span>
                  <Show when={app.profile.targetYear.trim()}>
                    <span aria-hidden="true" class="text-white/20">/</span>
                    <span class="font-mono text-[11px]">Target {app.profile.targetYear}</span>
                  </Show>
                  <span aria-hidden="true" class="text-white/20">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      appStore.getState().openOnboarding(0)
                    }}
                    class="text-[11.5px] underline decoration-white/25 underline-offset-4 hover:decoration-white font-medium transition-colors"
                    style="color: var(--tint-signal)"
                  >
                    Guided setup
                  </button>
                </div>
                <h2 class="font-heading text-[30px] sm:text-[38px] font-bold tracking-[-0.032em] leading-[1.06] text-foreground text-balance">
                  {firstName() ? `Welcome back, ${firstName()}` : 'Welcome back'}
                </h2>
              </div>

              <div class="flex items-center gap-3 shrink-0 sm:border-l sm:border-white/[0.09] sm:pl-4 pb-0.5">
                <div class="text-left sm:text-right">
                  <p class="kicker">Rank Standing</p>
                  <p class="font-heading text-[15px] font-semibold text-foreground tabular-nums leading-tight mt-1">
                    {levelInfo().rankTitle}
                  </p>
                  <p class="font-mono text-[11px] text-muted-foreground tabular-nums mt-0.5">
                    LV.{String(levelInfo().level).padStart(2, '0')} · {levelInfo().streakMultiplier}x streak
                  </p>
                </div>
              </div>
            </div>

            {/* Mid-band: Last-opened lecture resume + 7-day sparkline & today's task split */}
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5 py-3.5 border-t border-white/[0.065]">
              <Show
                when={resumeLecture()}
                keyed
                fallback={
                  <button
                    type="button"
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      app.setTab('learning')
                    }}
                    class="sm:col-span-6 group text-left flex flex-col justify-between gap-1.5 min-w-0 hover:opacity-95 transition-opacity"
                  >
                    <span class="kicker">Next Lecture</span>
                    <span class="flex items-center justify-between gap-2 text-[13px] font-medium text-foreground">
                      <span class="truncate">Open Learning Library</span>
                      <ArrowRight class="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                }
              >
                {(lec) => (
                  <button
                    type="button"
                    onClick={() => void launchResumeLecture()}
                    class="sm:col-span-6 group text-left flex flex-col justify-between gap-1.5 min-w-0"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="kicker">{lec.started ? 'Continue Lecture' : 'Up Next in Library'}</span>
                      <span class="font-mono text-[10.5px] text-muted-foreground tabular-nums shrink-0">
                        {lec.started ? `${lec.pct}%` : 'New'}
                      </span>
                    </div>
                    <div class="flex items-center justify-between gap-2 min-w-0">
                      <span class="font-heading text-[13.5px] font-semibold tracking-tight text-foreground truncate group-hover:underline decoration-white/30 underline-offset-4">
                        {lec.video.title}
                      </span>
                      <ArrowRight class="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground shrink-0" aria-hidden="true" />
                    </div>
                    <span class="font-mono text-[10.5px] text-muted-foreground/80 truncate">
                      {lec.subjectName || 'Library'} · {Math.max(1, Math.round(lec.video.durationSec / 60))}m
                    </span>
                  </button>
                )}
              </Show>

              <div class="sm:col-span-6 sm:border-l sm:border-white/[0.075] sm:pl-5 flex flex-col justify-between gap-1.5 min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <span class="kicker">Last 7 Days</span>
                  <span class="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    {weekSpark().totalHours}h logged
                  </span>
                </div>
                <div class="flex items-end gap-1.5 h-7" role="img" aria-label={`7-day study sparkline totaling ${weekSpark().totalHours} hours`}>
                  <For each={weekSpark().bars}>
                    {(bar) => (
                      <span
                        title={`${bar.date}${bar.isToday ? ' · today' : ''} · ${Math.round((bar.minutes / 60) * 10) / 10}h`}
                        class={cn(
                          'flex-1 rounded-t-[2px] transition-opacity',
                          bar.minutes === 0 && 'bg-white/[0.08]',
                          !bar.isToday && bar.minutes > 0 && 'bg-white/[0.28] hover:bg-white/[0.45]',
                        )}
                        style={
                          bar.isToday && bar.minutes > 0
                            ? `height: ${bar.heightPct}%; background: var(--tint-signal)`
                            : `height: ${bar.heightPct}%`
                        }
                      ></span>
                    )}
                  </For>
                </div>
                <p class="font-mono text-[10.5px] text-muted-foreground/80 tabular-nums truncate">
                  Today: {completedQuestCount()}/{quests().length} quests · {app.focusSessionsToday} focus {app.focusSessionsToday === 1 ? 'block' : 'blocks'}
                </p>
              </div>
            </div>

            {/* XP Level Progression Gauge */}
            <div class="pt-4 border-t border-white/[0.075]">
              <div class="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                <div class="flex items-baseline gap-2 tabular-nums">
                  <Zap class="size-3.5 shrink-0 self-center" style="color: var(--tint-signal)" aria-hidden="true" />
                  <span class="font-heading text-[22px] font-bold tracking-[-0.02em] leading-none text-foreground">
                    {levelInfo().totalXp.toLocaleString()}
                  </span>
                  <span class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">XP</span>
                  <Show when={app.pointsToday > 0}>
                    <span class="font-mono text-[11px] text-foreground/75 ml-1">
                      +{app.pointsToday} today
                    </span>
                  </Show>
                </div>
                <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {levelInfo().xpIntoLevel} / {levelInfo().xpForNextLevel} to Lv.{levelInfo().level + 1}
                  <Show when={levelInfo().nextRankTitle}>
                    {(nextRank) => <span class="hidden sm:inline text-muted-foreground/75"> · {nextRank()}</span>}
                  </Show>
                </span>
              </div>

              <div
                class="relative h-1.5 w-full rounded-[2px] bg-white/[0.08] overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={levelInfo().progressPct}
                aria-valuetext={`${levelInfo().progressPct}%`}
                aria-label={`Level ${levelInfo().level} experience progress`}
              >
                <div
                  class="h-full rounded-[2px] transition-[width] duration-500"
                  style={`width: ${levelInfo().progressPct}%; background: var(--tint-signal)`}
                ></div>
                <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-black/45" />
                <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 left-2/4 w-px bg-black/45" />
                <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-black/45" />
              </div>
            </div>
          </div>

          {/* Flush 3-column hairline-divided KPI ledger (zero nested card boxes) */}
          <div class="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.075] border-t border-white/[0.075] bg-white/[0.014]">
            <div class="flex flex-col justify-between gap-2.5 px-5 sm:px-6 py-4">
              <div class="flex items-center justify-between gap-2">
                <span class="kicker flex items-center gap-1.5">
                  <Flame class="size-3 text-foreground/75 shrink-0" aria-hidden="true" />
                  Daily Streak
                </span>
                <span class="font-heading text-[20px] font-semibold tracking-tight leading-none text-foreground tabular-nums">
                  {app.streak}
                  <span class="text-[11.5px] font-normal text-muted-foreground ml-1">days</span>
                </span>
              </div>
              <div class="grid grid-cols-7 gap-1 pt-0.5" role="group" aria-label="Weekly study cadence">
                <For each={WEEK_DAYS}>
                  {(day, i) => {
                    const active = () => Boolean(app.streakWeek[i()])
                    const isToday = untrack(i) === TODAY_WEEK_IDX
                    return (
                      <button
                        type="button"
                        onClick={() => toggleWeekdayCadence(i())}
                        aria-pressed={active() ? 'true' : 'false'}
                        aria-label={`Toggle ${day} study day`}
                        class={cn(
                          'flex items-center justify-center h-6 w-full rounded-[5px] text-[10.5px] font-mono font-medium transition-colors duration-150',
                          active()
                            ? 'bg-white/[0.15] text-foreground ring-1 ring-inset ring-white/[0.22]'
                            : 'bg-white/[0.03] text-muted-foreground/75 hover:bg-white/[0.08] hover:text-foreground',
                          isToday && 'ring-1 ring-white/70 ring-offset-1 ring-offset-[oklch(0.14_0_0)]',
                        )}
                      >
                        {day}
                      </button>
                    )
                  }}
                </For>
              </div>
            </div>

            <div class="flex flex-col justify-between gap-3 px-5 sm:px-6 py-4">
              <span class="kicker flex items-center gap-1.5">
                <Clock class="size-3 text-foreground/75 shrink-0" aria-hidden="true" />
                Daily Energy
              </span>
              <div class="flex flex-col gap-2">
                <div class="flex items-baseline justify-between gap-2 tabular-nums">
                  <span class="font-heading text-[22px] font-semibold tracking-tight leading-none text-foreground">
                    {app.hoursToday.toFixed(1)}
                    <span class="text-[12.5px] font-normal text-muted-foreground ml-1">/ {app.dailyGoalHours}h</span>
                  </span>
                  <span class="font-mono text-[11px] text-muted-foreground">
                    {dailyEnergyPct()}%
                  </span>
                </div>
                <div class="h-1 w-full rounded-[2px] bg-white/[0.08] overflow-hidden">
                  <div
                    class="h-full rounded-[2px] transition-[width] duration-500"
                    style={`width: ${dailyEnergyPct()}%; background: var(--tint-signal)`}
                  ></div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                appStore.getState().setDashboardView('experience')
              }}
              class="group hover:bg-white/[0.035] transition-colors duration-150 px-5 sm:px-6 py-4 flex flex-col justify-between gap-3 text-left"
            >
              <div class="flex items-center justify-between gap-2 w-full">
                <span class="kicker flex items-center gap-1.5">
                  <TrendingUp class="size-3 text-foreground/75 shrink-0" aria-hidden="true" />
                  Next Milestone
                </span>
                <ChevronRight class="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
              </div>
              <div class="flex flex-col gap-1">
                <span class="font-heading text-[22px] font-semibold tracking-tight leading-none text-foreground tabular-nums">
                  {xpLadder().nextMilestone.toLocaleString()}
                  <span class="text-[11.5px] font-normal text-muted-foreground ml-1">XP</span>
                </span>
                <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {xpLadder().xpToNext.toLocaleString()} XP remaining
                </span>
              </div>
            </button>
          </div>
        </GlassCard>

        {/* Primary Recommended Next Mission Card (Single Dominant Focal CTA) */}
        <GlassCard
          focal
          class="lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div class="flex flex-col gap-2.5">
            <span class="kicker flex items-center gap-1.5">
              <Sparkles class="size-3 shrink-0" style="color: var(--tint-signal)" aria-hidden="true" />
              <span>Recommended Mission</span>
            </span>
            <h3 class="font-heading text-[22px] sm:text-[24px] font-semibold leading-[1.18] tracking-[-0.022em] text-foreground text-balance">
              {recommended().title}
            </h3>
            <p class="text-[13px] text-muted-foreground leading-relaxed">
              {recommended().subtitle}
            </p>
          </div>

          <div class="divide-y divide-white/[0.075] border-y border-white/[0.075] text-[12px]">
            <div class="flex items-center justify-between gap-3 py-2">
              <span class="text-muted-foreground">Status</span>
              <span class="font-medium text-foreground">
                {recommended().claimRewardXp ? 'Ready to claim' : 'Up next'}
              </span>
            </div>
            <div class="flex items-center justify-between gap-3 py-2">
              <span class="text-muted-foreground">
                {recommended().claimRewardXp ? 'Bounty payout' : 'Daily pace'}
              </span>
              <span class="font-mono text-[11.5px] font-medium text-foreground tabular-nums">
                {recommended().claimRewardXp ? `+${recommended().claimRewardXp} XP` : `${dailyEnergyPct()}% of goal`}
              </span>
            </div>
            <div class="flex items-center justify-between gap-3 py-2">
              <span class="text-muted-foreground">Quests cleared</span>
              <span class="font-mono text-[11.5px] text-foreground/85 tabular-nums">
                {completedQuestCount()} / {quests().length}
              </span>
            </div>
          </div>

          <div class="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void launchRecommended()}
              class="w-full flex items-center justify-center gap-2 rounded-[8px] px-5 py-2.5 text-[13.5px] font-semibold btn-tint-solid whitespace-nowrap"
            >
              <span>{recommended().ctaLabel}</span>
              <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
            </button>

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  playActionTick(app.soundEnabled)
                  app.setTab('tests')
                }}
                class="rounded-[8px] bg-white/[0.04] ring-1 ring-inset ring-white/[0.09] hover:bg-white/[0.09] hover:ring-white/[0.16] px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors duration-150 whitespace-nowrap"
              >
                Practice Test
              </button>
              <button
                type="button"
                onClick={() => {
                  playActionTick(app.soundEnabled)
                  app.setTab('syllabus')
                }}
                class="rounded-[8px] bg-white/[0.04] ring-1 ring-inset ring-white/[0.09] hover:bg-white/[0.09] hover:ring-white/[0.16] px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors duration-150 whitespace-nowrap"
              >
                Syllabus Map
              </button>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* 2. QUESTS & ACTION STUDIO BAND */}
      <div data-home-section="quests" class="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Daily Quests */}
        <GlassCard class="lg:col-span-7 p-5 sm:p-6 flex flex-col gap-3">
          <div class="flex items-end justify-between gap-3 pb-3 border-b border-white/[0.075]">
            <div>
              <p class="kicker mb-1">Daily Bounties</p>
              <h3 class="font-heading text-[17px] font-semibold tracking-tight text-foreground leading-tight">
                Daily Quests
              </h3>
            </div>
            <span class="font-mono text-[11.5px] text-muted-foreground tabular-nums whitespace-nowrap">
              <span class="text-foreground font-semibold">{completedQuestCount()}</span> / {quests().length} completed
            </span>
          </div>

          <div class="divide-y divide-white/[0.07] flex-1 flex flex-col justify-between">
            <For each={quests()} keyed={(q) => q.id}>
              {(q, idx) => (
                <div class="py-3.5 first:pt-1.5 last:pb-0.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-5">
                  <div class="min-w-0 flex-1 flex items-start gap-3">
                    <span class="font-mono text-[11px] text-muted-foreground/55 tabular-nums pt-0.5 shrink-0 select-none">
                      {String(idx() + 1).padStart(2, '0')}
                    </span>
                    <div class="min-w-0 flex-1 flex flex-col gap-1">
                      <div class="flex flex-wrap items-baseline gap-x-2 text-[13.5px]">
                        <span class="font-semibold text-foreground">{q().title}</span>
                        <span
                          class="font-mono text-[11.5px] font-medium tabular-nums whitespace-nowrap"
                          style="color: var(--tint-signal)"
                        >
                          +{q().rewardXp} XP
                        </span>
                      </div>
                      <p class="text-[12.5px] text-muted-foreground leading-snug">{q().subtitle}</p>
                      <div class="flex items-center gap-3 pt-1">
                        <div class="flex-1 h-1 rounded-[2px] bg-white/[0.08] overflow-hidden">
                          <div
                            class="h-full rounded-[2px] transition-[width] duration-500"
                            style={`width: ${q().progressPct}%; background: ${q().completed ? 'var(--success)' : 'var(--tint-signal)'}`}
                          ></div>
                        </div>
                        <span class="font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                          {q().current}/{q().target} {q().unit}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div class="shrink-0 flex items-center justify-end sm:min-w-[134px]">
                    <Show
                      when={q().claimed}
                      fallback={
                        <Show
                          when={q().completed}
                          fallback={
                            <button
                              type="button"
                              onClick={() => launchQuestRoute(q())}
                              aria-label={`${q().actionLabel} for ${q().title}`}
                              class="w-full sm:w-auto sm:min-w-[128px] flex items-center justify-center gap-1.5 rounded-[7px] btn-surface-cta px-3 py-2 text-[12px] font-medium whitespace-nowrap shrink-0"
                            >
                              <span>{q().actionLabel}</span>
                              <ArrowRight class="size-3 shrink-0" aria-hidden="true" />
                            </button>
                          }
                        >
                          <button
                            type="button"
                            onClick={() => claimQuest(q())}
                            class="w-full sm:w-auto sm:min-w-[128px] flex items-center justify-center gap-1.5 rounded-[7px] btn-tint-soft px-3 py-2 text-[12px] font-semibold active:scale-[0.985] whitespace-nowrap shrink-0"
                          >
                            <Sparkles class="size-3 shrink-0" aria-hidden="true" />
                            <span>Claim +{q().rewardXp} XP</span>
                          </button>
                        </Show>
                      }
                    >
                      <span class="flex items-center gap-1.5 font-mono text-[11.5px] font-medium text-muted-foreground whitespace-nowrap px-2">
                        <CheckCircle2 class="size-3.5 shrink-0" aria-hidden="true" />
                        Claimed
                      </span>
                    </Show>
                  </div>
                </div>
              )}
            </For>
          </div>
        </GlassCard>

        {/* Right Stack: Pomodoro Timer + Exam Milestone */}
        <div class="lg:col-span-5 flex flex-col gap-4">
          <GlassCard class="p-5 sm:p-6 flex flex-col flex-1">
            <WidgetFocusTimer
              variant="hero"
              onOpenStudio={() => {
                playActionTick(app.soundEnabled)
                app.setTab('focus')
              }}
            />
          </GlassCard>

          <GlassCard class="px-5 py-4 flex items-center justify-between gap-4">
            <div class="flex items-center gap-4 min-w-0">
              <div class="flex flex-col items-start shrink-0 tabular-nums min-w-[52px]">
                <span class="font-heading text-[30px] font-bold tracking-[-0.03em] leading-none text-foreground">
                  {daysToExam()}
                </span>
                <span class="kicker mt-1">Days left</span>
              </div>
              <span aria-hidden="true" class="h-9 w-px bg-white/[0.09] shrink-0" />
              <div class="min-w-0">
                <p class="kicker">Target Milestone</p>
                <p class="font-heading text-[14px] font-semibold text-foreground truncate mt-0.5">
                  {app.countdownLabel || app.profile.examName || 'Exam Day'}
                </p>
                <p class="font-mono text-[11px] text-muted-foreground tabular-nums mt-0.5">
                  {app.customCountdownDate || 'No date set'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                app.setTab('analytics')
              }}
              class="rounded-[7px] btn-surface-cta px-3 py-1.5 text-[12px] font-medium whitespace-nowrap shrink-0"
            >
              Analytics
            </button>
          </GlassCard>
        </div>
      </div>

      {/* 3. INTERACTIVE BRANCHING SKILL MASTERY TREE */}
      <div data-home-section="skill-tree" data-guide="skill-tree" class="scroll-mt-20">
        <SkillTree />
      </div>

      {/* 4. INFINITE EXPERIENCE & RECENT ACTIVITY */}
      <div data-home-section="experience" class="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <GlassCard class="lg:col-span-6 flex flex-col justify-between overflow-hidden">
          <div class="p-5 flex flex-col gap-4">
            <div class="flex items-end justify-between gap-2">
              <div>
                <p class="kicker mb-1">Progression</p>
                <h3 class="font-heading text-[15.5px] font-semibold tracking-tight text-foreground leading-tight">
                  Experience Horizon
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  playActionTick(app.soundEnabled)
                  appStore.getState().setDashboardView('experience')
                }}
                class="text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 whitespace-nowrap"
              >
                Open Experience <ChevronRight class="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <div class="flex flex-col gap-2">
              <div class="flex items-baseline justify-between gap-2 tabular-nums">
                <span class="text-[12.5px] font-medium text-foreground">
                  Next target: <span class="font-heading font-semibold">{xpLadder().nextMilestone.toLocaleString()} XP</span>
                </span>
                <span class="font-mono text-[11px] text-muted-foreground">
                  {xpLadder().xpToNext.toLocaleString()} XP left
                </span>
              </div>
              <div class="h-1.5 w-full rounded-[2px] bg-white/[0.08] overflow-hidden">
                <div
                  class="h-full rounded-[2px] transition-[width] duration-500"
                  style={`width: ${xpLadder().progressPct}%; background: var(--tint-signal)`}
                ></div>
              </div>
              <div class="flex items-center justify-between gap-2 font-mono text-[10.5px] text-muted-foreground/85 tabular-nums">
                <span>{xpLadder().prevMilestone.toLocaleString()} XP cleared</span>
                <span>Next rank: {levelInfo().nextRankTitle} (Lv.{levelInfo().nextRankLevel})</span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 border-t border-white/[0.075] divide-y sm:divide-y-0 bg-white/[0.014] [&>*:nth-child(odd)]:sm:border-r [&>*:nth-child(n+3)]:sm:border-t [&>*]:border-white/[0.075]">
            <For each={xpStreams()}>
              {(stream) => (
                <button
                  type="button"
                  onClick={() => {
                    playActionTick(app.soundEnabled)
                    if (stream.route !== 'home') {
                      app.setTab(stream.route)
                    } else {
                      appStore.getState().setDashboardView('experience')
                    }
                  }}
                  class="group hover:bg-white/[0.04] px-5 py-3 text-left transition-colors duration-150 flex items-center justify-between gap-2"
                >
                  <div class="min-w-0">
                    <p class="text-[12.5px] font-semibold text-foreground truncate">{stream.title}</p>
                    <p class="font-mono text-[11px] font-medium tabular-nums mt-0.5" style="color: var(--tint-signal)">
                      {stream.rateLabel}
                    </p>
                  </div>
                  <ArrowRight class="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground shrink-0" aria-hidden="true" />
                </button>
              )}
            </For>
          </div>
        </GlassCard>

        <GlassCard class="lg:col-span-6 p-5 flex flex-col gap-3">
          <div class="flex items-end justify-between gap-2 pb-3 border-b border-white/[0.075]">
            <div>
              <p class="kicker mb-1">Timeline</p>
              <h3 class="font-heading text-[15.5px] font-semibold tracking-tight text-foreground leading-tight">
                Recent Activity
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                app.setTab('notes')
              }}
              class="text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              Open Notes <ChevronRight class="size-3.5" aria-hidden="true" />
            </button>
          </div>

          <Show
            when={app.activity.length > 0}
            fallback={
              <p class="text-[13px] text-muted-foreground py-2">
                Complete a lesson, focus sprint, or test to record activity here.
              </p>
            }
          >
            <div class="divide-y divide-white/[0.065]">
              <For each={app.activity.slice(0, 4)} keyed={(item) => item.id}>
                {(item, idx) => (
                  <div class="py-3 first:pt-1 last:pb-0.5 flex items-baseline justify-between gap-3">
                    <span class="flex items-baseline gap-2.5 min-w-0 text-[13px] text-foreground/90">
                      <span class="font-mono text-[10.5px] text-muted-foreground/50 tabular-nums shrink-0">
                        {String(idx() + 1).padStart(2, '0')}
                      </span>
                      <span class="truncate">{item().label}</span>
                    </span>
                    <span class="font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                      {formatTimeAgo(item().minutesAgo)}
                    </span>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </GlassCard>
      </div>
    </div>
  )
}
