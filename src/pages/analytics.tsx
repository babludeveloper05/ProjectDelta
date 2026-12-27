// ============================================================================
// /analytics — the read-only "mirror" (rebuild #7 per the user's order).
// Ported faithfully from src/lib/_legacy/pages/analytics.svelte (429 lines).
// Spec: src/lib/pages/analytics/CONTRACT.md + UI-BRIEF.md.
// ============================================================================
// KEPT FROM LEGACY (must-not-lose): lifetime KPI row (white/white-80 tones),
// the week|month period toggle feeding periodDelta, the shared StudyHeatmap
// (single source for home + analytics) + Less→More legend, the four-chart
// language (AreaChart / LineChart / BarChart / RadialBarChart — reused, not
// rebuilt), subject mastery bars, subject momentum with the ±0.05pp
// dead-zone, the You-vs-You comparison list (delta pp vs own previous avg,
// PB flags), the personal-bests board (two different "hours" numbers on
// purpose — V1 is watched-video hours, V11 is heatmap hours), and the
// AchievementsSection close. No leaderboard anywhere (Task 15).
//
// REBUILD DECISIONS (from the brief, not invented):
// - Loading gate (S1) follows the /library pattern: skeleton only while
//   !contentHydrated AND every backing array is still empty — an offline
//   cache (S2) renders the full page from the persisted arrays.
// - Delta chips stay MONOCHROME (legacy parity): widget-content/shared.ts
//   GOOD/BAD are green/red oklch — they would break the strict black &
//   white design. Up/Down still differ by GLYPH, not color alone.
// - Honesty rule (brief §3): null/empty ⇒ "no data yet", 0 ⇒ a real zero.
//   · delta row shows "no data yet" when history AND heatmap are both empty
//   · avg-score card renders '—' when the window has no tests (d.tests
//     disambiguates the avgPct===0 trap), V1 avg card '—' when history is []
//   · V8 guards the "Your last 0 weeks" title trap (empty heatmap → empty state)
// - The page scrolls in the layout's <main> (legacy inner scroller gone per
//   brief §3; the only internal scroll is V10's max-h-72 list).
// - Charts keep their container contracts: explicit h-56/h-52 wrappers,
//   never zero-height flex children (they measure the wrapper and render
//   nothing until both dimensions > 0).
//
// UPGRADES (beyond the faithful port, all monochrome):
// - U1 KPI count-up on first paint (easeOutCubic ~700ms). Skipped entirely
//   when app.reduceMotion or prefers-reduced-motion — JS animations are NOT
//   covered by the .motion-reduced CSS kill-switch, so gated explicitly.
// - U2 "Export report (CSV)" on the You-vs-You header, mirroring the
//   syllabus exportCsv pattern (quoting, blob download, toast) — dumps the
//   period deltas, weekly totals, every-test comparisons + personal bests.
//   (Coordinator upgrade mandate; overrides the brief's export non-goal.)
// - U3 Staggered fadeUp entrances per section (inline animation-delay —
//   Tailwind can't statically extract runtime-built classes; collapsed
//   app-wide by the motion-reduced toggle).
// - U4 a11y pass: sr-only data summaries for the four pointer-only charts,
//   V10 as a real <ul>/<li> list with spoken row labels, aria-pressed +
//   role="group" on the period toggle, aria-labels on KPI/delta cards.
// ============================================================================
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js'
import type { Component } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
        Clock, TrendingUp, Flame, Target, Award, Activity, BookOpen, CalendarDays,
        ArrowUpRight, ArrowDownRight, UserRound, Trophy, CalendarCheck, ClipboardCheck,
        Download,
} from '@/components/icons'
import type { LucideIconProps } from '@/components/icons'
import { toast } from '@/lib/toast'
import { GlassCard } from '@/components/ui'
import { app, useSubjectProgress, useTotalHours } from '@/state/store.solid'
import { StudyHeatmap } from '@/components/widgets'
import StudyScopeHint, { type StudyScopeId } from '@/components/widgets/StudyScopeHint'
import ExperienceSection from '@/components/experience-section'
import { AreaChart, LineChart, BarChart, RadialBarChart } from '@/components/charts'
import {
        periodDelta, weeklyTotals, testComparisons, subjectMomentum, personalBests, dayLabel,
        type Period, type HistorySlice,
} from '@/domain/self-stats'
import { cn } from '@/lib/utils'

// PORT-NOTE: the original typed icon slots with `IconComponent` from
// '@/lib/icon-type'. Under strictFunctionTypes the vendored lucide components
// (props: LucideIconProps) do not assign to that wider Component<IconProps>
// (its aria-hidden accepts boolean), so this alias keeps the registry's own
// component type until the shared type is reconciled.
type IconComponent = Component<LucideIconProps>

const PERIODS: { id: Period; label: string }[] = [
        { id: 'week', label: 'This week' },
        { id: 'month', label: 'This month' },
]

// Shared focus-visible language for keyboard users (library U4 pattern).
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'

// Staggered entrance (upgrade U3) — snappy architectural rhythm.
const ANIM = 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]'

// PORT-NOTE: the three top-level {#snippet} blocks (kpiCard / deltaCard /
// pbTile) map to local components — Solid has no snippets; call sites are
// unchanged.
function KpiCard(props: { icon: IconComponent; label: string; value: number | string; suffix: string; tone: string; aria: string; scope?: StudyScopeId; scopeLabel?: string }): JSX.Element {
        const Ic = props.icon
        return (
                <div class="p-4 sm:p-5" aria-label={props.aria}>
                        <span class="flex items-center gap-1.5 kicker whitespace-nowrap">
                                <Ic class={cn('size-3.5 shrink-0 opacity-75', props.tone)} aria-hidden="true" />
                                <span class="truncate">{props.label}</span>
                                <Show when={props.scope}>
                                        {(s) => <StudyScopeHint scope={s()} label={props.scopeLabel} side="bottom" align="left" />}
                                </Show>
                        </span>
                        <div class="mt-2.5 flex items-baseline gap-1">
                                <span class="font-heading text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] tabular leading-none">{props.value}</span>
                                <Show when={props.value !== '—'}><span class="font-mono text-[13px] text-muted-foreground">{props.suffix}</span></Show>
                        </div>
                </div>
        )
}

function DeltaCard(props: {
        icon: IconComponent
        label: string
        value: string
        prev: string
        delta: number
        format: (v: number) => string
        deltaNeutral: boolean
        aria: string
        empty?: boolean
        scope?: StudyScopeId
}): JSX.Element {
        const Ic = props.icon
        const up = createMemo(() => props.delta > 0)
        const flat = createMemo(() => props.deltaNeutral || props.delta === 0)
        return (
                <div class="p-4 sm:p-5" aria-label={props.aria}>
                        <span class="flex items-center gap-1.5 kicker whitespace-nowrap">
                                <Ic class="size-3.5 shrink-0 opacity-75" aria-hidden="true" />
                                <span class="truncate">{props.label}</span>
                                <Show when={props.scope}>
                                        {(s) => <StudyScopeHint scope={s()} side="bottom" align="left" />}
                                </Show>
                        </span>
                        <Show
                                when={!props.empty}
                                fallback={
                                        <>
                                                <p class="mt-2.5 font-heading text-[28px] sm:text-[32px] font-bold leading-none text-muted-foreground">—</p>
                                                <p class="font-mono text-[11px] text-muted-foreground mt-2">no data yet</p>
                                        </>
                                }
                        >
                                <div class="mt-2.5 flex items-baseline justify-between gap-2 flex-wrap">
                                        <span class="font-heading text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] tabular leading-none">{props.value}</span>
                                        <span
                                                class={cn(
                                                        'flex items-center gap-0.5 font-mono text-[11px] font-medium tabular-nums',
                                                        flat()
                                                                ? 'text-muted-foreground'
                                                                : up()
                                                                        ? 'text-foreground'
                                                                        : 'text-muted-foreground'
                                                )}
                                        >
                                                <Show when={!flat()}>
                                                        <Show when={up()} fallback={<ArrowDownRight class="size-3" aria-hidden="true" />}>
                                                                <ArrowUpRight class="size-3" aria-hidden="true" />
                                                        </Show>
                                                </Show>
                                                {flat() ? '±0' : props.format(props.delta)}
                                        </span>
                                </div>
                                <p class="font-mono text-[11px] text-muted-foreground mt-2 truncate" title={props.prev}>{props.prev}</p>
                        </Show>
                </div>
        )
}

function PbTile(props: { title: string; value: string; sub: string }): JSX.Element {
        return (
                <div class="p-4">
                        <p class="kicker">{props.title}</p>
                        <p class="font-heading text-[22px] font-bold tracking-[-0.02em] tabular mt-1.5 leading-none">{props.value}</p>
                        <p class="font-mono text-[11px] text-muted-foreground mt-1.5 truncate" title={props.sub}>{props.sub}</p>
                </div>
        )
}

export default function AnalyticsPage(props?: { embedded?: boolean; horizontal?: boolean }): JSX.Element {
        // --- data (inline app.* reads only — destructuring loses reactivity) ---
        const subjectProgress = createMemo(() => useSubjectProgress())
        const totalHours = createMemo(() => useTotalHours())
        const history = createMemo(() => app.history)
        const studyHours = createMemo(() => app.studyHours)
        const SUBJECTS = createMemo(() => app.subjects)
        const studyHeatmap = createMemo(() => app.studyHeatmap)

        const [period, setPeriod] = createSignal<Period>('week')

        // S1 vs S2 gate: skeleton ONLY while nothing is hydrated and nothing is
        // cached (all backing arrays empty). An offline persisted profile renders.
        const loading = createMemo(
                () =>
                        !app.contentHydrated &&
                        studyHeatmap().length === 0 &&
                        history().length === 0 &&
                        studyHours().length === 0 &&
                        SUBJECTS().length === 0
        )

        // "You vs. You" honesty gate (brief V2): with no history AND no heatmap the
        // delta row would fabricate confident zeros (0h / ±0) — show "no data yet".
        const noSelfData = createMemo(() => history().length === 0 && studyHeatmap().length === 0)

        const avgScore = createMemo(
                () =>
                        history().length
                                ? Math.round(history().reduce((a, h) => a + (h.score / h.total) * 100, 0) / history().length)
                                : 0
        )

        // V5/V7 feed from live video completion (useSubjectProgress) — NOT from
        // app.subjectCompletion (legacy truth; that DB series is ignored here).
        const subjectBars = createMemo(() =>
                SUBJECTS().slice(0, 5).map((s) => ({
                        subject: s.name.slice(0, 4),
                        value: Math.round((subjectProgress()[s.id] ?? 0) * 100),
                        fill: s.color,
                }))
        )

        // V6 builds from history (12 newest attempts, reversed to chronological) —
        // NOT from app.scoreTrend (whose values are raw marks/300, legacy truth).
        const accuracyData = createMemo(() =>
                history().slice(0, 12).reverse().map((h, i) => ({ t: `T${i + 1}`, score: Math.round((h.score / h.total) * 100) }))
        )

        // --- You vs. You (self-stats engine — zero other-learner inputs) ---
        const d = createMemo(() => periodDelta(history() as HistorySlice[], period(), studyHeatmap()))
        const weeks = createMemo(() => weeklyTotals(8, studyHeatmap()))
        const comparisons = createMemo(() => testComparisons(history() as HistorySlice[]))
        const momentum = createMemo(() =>
                subjectMomentum(history() as HistorySlice[], SUBJECTS().slice(0, 6).map((s) => s.name))
        )
        const pb = createMemo(() => personalBests(history() as HistorySlice[], studyHeatmap()))
        const weekAvg = createMemo(() => (weeks().length ? weeks().reduce((a, w) => a + w.hours, 0) / weeks().length : 0))

        // sr-only chart summaries (U4) — the chart kit's tooltips are pointer-only
        // and its SVG labels are generic, so the page speaks the numbers itself.
        const hoursAvg = createMemo(
                () =>
                        studyHours().length
                                ? Math.round((studyHours().reduce((a, s) => a + s.hours, 0) / studyHours().length) * 10) / 10
                                : 0
        )
        const bestAttempt = createMemo(() => (accuracyData().length ? Math.max(...accuracyData().map((a) => a.score)) : 0))
        const bestWeek = createMemo(() => (weeks().length ? Math.max(...weeks().map((w) => w.hours)) : 0))

        // --- U1: KPI count-up on first paint (motion-reduced safe) ---
        const [kpi, setKpi] = createSignal({ hours: 0, streak: 0, avg: 0, tests: 0 })
        let kpiAnimated = false
        // PORT-NOTE: Solid 2's createEffect splits compute (tracked reads) from
        // effect (imperative side effects + returned cleanup) — the Svelte $effect
        // body is divided accordingly; semantics are unchanged.
        createEffect(
                () => ({
                        targets: { hours: totalHours(), streak: app.streak, avg: avgScore(), tests: history().length },
                        loading: loading(),
                        reduceMotion: app.reduceMotion,
                }),
                ({ targets, loading, reduceMotion }) => {
                        if (loading) return // skeleton phase — save the first paint for real data
                        // After the first paint, live updates land instantly (no re-tween).
                        if (kpiAnimated) {
                                setKpi({ ...targets })
                                return
                        }
                        kpiAnimated = true
                        const reduced =
                                reduceMotion ||
                                (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
                        if (reduced) {
                                setKpi({ ...targets })
                                return
                        }
                        const t0 = performance.now()
                        const DUR = 220
                        let raf = 0
                        const step = (t: number) => {
                                const p = Math.min(1, (t - t0) / DUR)
                                const e = 1 - Math.pow(1 - p, 3) // easeOutCubic
                                setKpi({
                                        hours: Math.round(targets.hours * e),
                                        streak: Math.round(targets.streak * e),
                                        avg: Math.round(targets.avg * e),
                                        tests: Math.round(targets.tests * e),
                                })
                                if (p < 1) raf = requestAnimationFrame(step)
                        }
                        raf = requestAnimationFrame(step)
                        return () => cancelAnimationFrame(raf)
                }
        )

        // --- U2: export the You-vs-You report as CSV (syllabus exportCsv pattern) ---
        function exportReport() {
                const rows: (string | number)[][] = [
                        ['Project Delta — You vs. You report'],
                        ['Generated', new Date().toISOString()],
                        ['Period', period()],
                        [],
                        ['Period deltas', 'Current', `Previous (${d().prevLabel})`],
                        ['Study time (h)', (d().minutes / 60).toFixed(1), (d().prevMinutes / 60).toFixed(1)],
                        ['Active days', d().activeDays, d().prevActiveDays],
                        ['Tests taken', d().tests, d().prevTests],
                        ['Avg score (%)', d().tests ? Math.round(d().avgPct) : '—', d().prevTests ? Math.round(d().prevAvgPct) : '—'],
                        [],
                        ['Weekly totals', 'Hours', 'Active days'],
                        ...weeks().map((w) => [w.label, w.hours, w.activeDays]),
                        [],
                        ['Every test vs your past self', 'Subject', 'Score', 'Total', 'Percent', 'Delta (pp)', 'Personal best'],
                        ...comparisons().map((c) => [
                                c.name,
                                c.subject,
                                c.score,
                                c.total,
                                Math.round(c.pct),
                                c.delta === null ? 'first attempt' : c.delta.toFixed(1),
                                c.isPB ? 'PB' : '',
                        ]),
                        [],
                        ['Personal bests'],
                        ['Best test', pb().bestTest ? `${Math.round(pb().bestTest!.pct)}%` : '—', pb().bestTest?.name ?? 'no attempts yet'],
                        ['Best subject', pb().bestSubject ? `${Math.round(pb().bestSubject!.pct)}%` : '—', pb().bestSubject?.subject ?? 'no attempts yet'],
                        ['Best study day', pb().bestDay ? `${pb().bestDay!.hours}h` : '—', pb().bestDay?.date ?? '—'],
                        ['Active-day run', `${pb().longestRun}d`, `${pb().activeDays105}/105 active days`],
                        ['Lifetime (heatmap hours)', `${pb().totalHours}h`, `${app.points.toLocaleString()} pts earned`],
                ]
                const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `you-vs-you-report-${period()}.csv`
                a.click()
                URL.revokeObjectURL(url)
                // PORT-NOTE: svelte-sonner's toast.success maps to plain toast() —
                toast('Report exported', { description: 'Your self-comparison report was saved as CSV.' })
        }

        return (
                <>
                        <Show when={!props?.embedded}>
                                <h1 class="sr-only">Analytics</h1>
                        </Show>

                        <Show
                                when={!loading()}
                                fallback={
                                        /* V0 — pre-hydration skeleton: pulse placeholders shaped like V1–V12.
                                            Offline-with-cache never lands here (persisted arrays render fully). */
                                        <div class="flex flex-col gap-4" role="status" aria-busy="true">
                                                <span class="sr-only">Loading your analytics</span>
                                                <div class="h-[88px] rounded-[14px] bg-white/5 animate-pulse"></div>
                                                <div class="h-40 rounded-[14px] bg-white/5 animate-pulse"></div>
                                                <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                                        <div class="h-64 rounded-[14px] bg-white/5 animate-pulse lg:col-span-2"></div>
                                                        <div class="h-64 rounded-[14px] bg-white/5 animate-pulse"></div>
                                                </div>
                                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                                        <div class="h-60 rounded-[14px] bg-white/5 animate-pulse"></div>
                                                        <div class="h-60 rounded-[14px] bg-white/5 animate-pulse"></div>
                                                </div>
                                                <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                                        <div class="h-60 rounded-[14px] bg-white/5 animate-pulse lg:col-span-2"></div>
                                                        <div class="h-60 rounded-[14px] bg-white/5 animate-pulse"></div>
                                                </div>
                                        </div>
                                }
                        >
                                <div
                                        class={cn(
                                                props?.horizontal
                                                        ? 'flex flex-nowrap items-stretch gap-5 h-full'
                                                        : 'flex flex-col gap-4',
                                        )}
                                >
                                        <div class={cn(props?.horizontal ? 'shrink-0 w-[min(92vw,760px)] snap-start flex flex-col justify-center gap-4' : 'contents')}>
                                        {/* ===================== V1 — lifetime KPI row ===================== */}
                                        <GlassCard class={cn('relative z-20 overflow-visible', ANIM)}>
                                                <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.075] [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-white/[0.075] lg:[&>*:nth-child(odd)]:border-r-0 lg:[&>*:nth-child(n+3)]:border-t-0 [&>*:nth-child(-n+2)]:border-t-0">
                                                        <KpiCard icon={Clock} label="Watched Hours" scope="watched" value={kpi().hours} suffix="h" tone="text-primary" aria={`Watched video hours all time: ${kpi().hours} hours`} />
                                                        <KpiCard icon={Flame} label="Current Streak" value={kpi().streak} suffix="d" tone="text-primary" aria={`Current streak: ${kpi().streak} days`} />
                                                        <KpiCard icon={Target} label="Avg Test Score" value={history().length ? kpi().avg : '—'} suffix="%" tone="text-foreground/80" aria={history().length ? `Average test score: ${kpi().avg} percent across ${history().length} tests` : 'Average test score: no tests yet'} />
                                                        <KpiCard icon={Award} label="Tests Taken" value={kpi().tests} suffix="" tone="text-foreground/80" aria={`Tests taken: ${kpi().tests}`} />
                                                </div>
                                        </GlassCard>

                                        {/* ================ V3 — Study consistency heatmap ================= */}
                                        <GlassCard class={cn('p-5', ANIM)} style="animation-delay: 40ms">
                                                <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
                                                        <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2"><CalendarDays class="size-4 text-primary" aria-hidden="true" /> Study Consistency</p>
                                                        <span class="font-mono text-[11px] text-muted-foreground">Last 15 weeks · hover a day</span>
                                                </div>
                                                <div class="flex flex-col lg:flex-row lg:items-center gap-6 xl:gap-8">
                                                        <div class="min-w-0 shrink-0">
                                                                <div class="overflow-x-auto scroll-none pb-1">
                                                                        <StudyHeatmap size="lg" />
                                                                </div>
                                                                <div class="flex items-center gap-1.5 mt-3 font-mono text-[10.5px] text-muted-foreground flex-wrap">
                                                                        Less
                                                                        <span class="size-[11px] rounded-[2px] bg-white/[0.05]" aria-hidden="true"></span>
                                                                        <span class="size-[11px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 24%, transparent)" aria-hidden="true"></span>
                                                                        <span class="size-[11px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 46%, transparent)" aria-hidden="true"></span>
                                                                        <span class="size-[11px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 70%, transparent)" aria-hidden="true"></span>
                                                                        <span class="size-[11px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 94%, transparent)" aria-hidden="true"></span>
                                                                        More
                                                                        {/* U4: the shared grid is role="img" — speak the headline numbers */}
                                                                        <span class="sr-only">
                                                                                {pb().activeDays105} active days in the last {studyHeatmap().length} days · current run {app.streak} days
                                                                        </span>
                                                                </div>
                                                        </div>
                                                        <div class="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-5 pt-4 border-t border-white/[0.08] lg:pt-0 lg:border-t-0 lg:border-l lg:pl-7">
                                                                <div>
                                                                        <p class="kicker">Active days</p>
                                                                        <p class="font-heading text-2xl font-bold tracking-[-0.02em] tabular mt-1.5 leading-none">{pb().activeDays105}</p>
                                                                        <p class="font-mono text-[11px] text-muted-foreground mt-1.5 tabular">of {studyHeatmap().length || 105} days</p>
                                                                </div>
                                                                <div>
                                                                        <p class="kicker">Longest streak</p>
                                                                        <p class="font-heading text-2xl font-bold tracking-[-0.02em] tabular mt-1.5 leading-none">{pb().longestRun}d</p>
                                                                        <p class="font-mono text-[11px] text-muted-foreground mt-1.5 tabular">
                                                                                {Math.round((pb().activeDays105 / Math.max(1, studyHeatmap().length || 105)) * 100)}% consistency
                                                                        </p>
                                                                </div>
                                                                <div>
                                                                        <p class="kicker">Best day</p>
                                                                        <p class="font-heading text-2xl font-bold tracking-[-0.02em] tabular mt-1.5 leading-none">{pb().bestDay ? `${pb().bestDay!.hours}h` : '—'}</p>
                                                                        <p class="font-mono text-[11px] text-muted-foreground mt-1.5 truncate">{pb().bestDay?.date ?? 'no logs yet'}</p>
                                                                </div>
                                                                <div>
                                                                        <p class="kicker flex items-center gap-1.5 whitespace-nowrap">
                                                                                <span>Total logged</span>
                                                                                <StudyScopeHint scope="15w" side="top" align="right" />
                                                                        </p>
                                                                        <p class="font-heading text-2xl font-bold tracking-[-0.02em] tabular mt-1.5 leading-none">{pb().totalHours}h</p>
                                                                        <p class="font-mono text-[11px] text-muted-foreground mt-1.5 tabular">{Math.round(weekAvg() * 10) / 10}h weekly avg</p>
                                                                </div>
                                                        </div>
                                                </div>
                                        </GlassCard>
                                        </div>

                                        {/* ============ V4 + V5 — daily hours (area) & completion ========== */}
                                        <div
                                                class={cn(
                                                        'grid grid-cols-1 lg:grid-cols-3 gap-4',
                                                        props?.horizontal && 'shrink-0 w-[min(92vw,780px)] snap-start self-center',
                                                        ANIM,
                                                )}
                                                style="animation-delay: 70ms"
                                        >
                                                {/* Study hours area */}
                                                <GlassCard class="p-5 lg:col-span-2">
                                                        <div class="flex items-center justify-between mb-3 gap-2">
                                                                <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2"><Activity class="size-4 text-primary" aria-hidden="true" /> Daily Study Hours</p>
                                                                <span class="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                                                                        <span>Logged daily</span>
                                                                        <StudyScopeHint scope="30d" side="bottom" align="right" />
                                                                </span>
                                                        </div>
                                                        <div class="h-56">
                                                                <Show
                                                                        when={studyHours().length === 0}
                                                                        fallback={<AreaChart data={studyHours()} xKey="day" yKey="hours" suffix="h" xTickInterval={4} />}
                                                                >
                                                                        <div class="h-full grid place-items-center">
                                                                                <p class="text-xs text-muted-foreground">No study data yet — your daily hours will chart here.</p>
                                                                        </div>
                                                                </Show>
                                                        </div>
                                                        <span class="sr-only">Daily study hours over the last {studyHours().length} days, averaging {hoursAvg()} hours per day.</span>
                                                </GlassCard>

                                                {/* Subject completion radial */}
                                                <GlassCard class="p-5">
                                                        <p class="font-heading text-[14px] font-semibold tracking-tight mb-3 flex items-center gap-2"><BookOpen class="size-4 text-primary" aria-hidden="true" /> Subject Completion</p>
                                                        <div class="h-56">
                                                                <RadialBarChart data={subjectBars()} suffix="%" />
                                                        </div>
                                                        <div class="flex flex-wrap gap-x-3 gap-y-1.5 mt-2">
                                                                <For each={subjectBars()}>
                                                                        {(s) => (
                                                                                <span class="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground tabular">
                                                                                        <span class="size-2 rounded-[1.5px] shrink-0" style={`background: ${s.fill}`} aria-hidden="true"></span> {s.subject} {s.value}%
                                                                                </span>
                                                                        )}
                                                                </For>
                                                        </div>
                                                </GlassCard>
                                        </div>

                                        {/* ============ V6 + V7 — score trend (line) & mastery ============ */}
                                        <div
                                                class={cn(
                                                        'grid grid-cols-1 lg:grid-cols-2 gap-4',
                                                        props?.horizontal && 'shrink-0 w-[min(92vw,760px)] snap-start self-center',
                                                        ANIM,
                                                )}
                                                style="animation-delay: 100ms"
                                        >
                                                {/* Score trend */}
                                                <GlassCard class="p-5">
                                                        <div class="flex items-center justify-between mb-3 gap-2">
                                                                <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2"><TrendingUp class="size-4 text-primary" aria-hidden="true" /> Test Score Trend</p>
                                                                <span class="font-mono text-[11px] text-muted-foreground">Recent attempts</span>
                                                        </div>
                                                        <div class="h-52">
                                                                <Show
                                                                        when={accuracyData().length === 0}
                                                                        fallback={<LineChart data={accuracyData()} xKey="t" yKey="score" yDomain={[0, 100]} suffix="%" />}
                                                                >
                                                                        <div class="h-full grid place-items-center">
                                                                                <p class="text-xs text-muted-foreground">No attempts yet — your score trend will chart here.</p>
                                                                        </div>
                                                                </Show>
                                                        </div>
                                                        <span class="sr-only">Score trend across the last {accuracyData().length} attempts, best {bestAttempt()} percent. Scores are percentages of 100.</span>
                                                </GlassCard>

                                                {/* Per-subject mastery bars */}
                                                <GlassCard class="p-5">
                                                        <p class="font-heading text-[14px] font-semibold tracking-tight mb-3 flex items-center gap-2"><Target class="size-4 text-primary" aria-hidden="true" /> Subject Mastery</p>
                                                        <div class="space-y-3.5 mt-4">
                                                                <For each={SUBJECTS().slice(0, 5)}>
                                                                        {(s) => {
                                                                                const v = () => Math.round((subjectProgress()[s.id] ?? 0) * 100)
                                                                                return (
                                                                                        <div class="flex items-center gap-3">
                                                                                                <span class="w-28 text-[12.5px] text-muted-foreground truncate">{s.name}</span>
                                                                                                <span class="flex-1 h-1.5 rounded-[2px] bg-white/[0.06] overflow-hidden" aria-hidden="true">
                                                                                                        <span class="block h-full rounded-[2px] transition-all" style={`width: ${v()}%; background: ${s.color}`}></span>
                                                                                                </span>
                                                                                                <span class="w-10 text-right font-mono text-[11.5px] tabular">{v()}%</span>
                                                                                        </div>
                                                                                )
                                                                        }}
                                                                </For>
                                                        </div>
                                                </GlassCard>
                                        </div>

                                        <div class={cn(props?.horizontal ? 'shrink-0 w-[min(92vw,780px)] snap-start flex flex-col justify-center gap-4' : 'contents')}>
                                        {/* ========== You vs. You — merged from the Progress subsystem ===== */}
                                        <div class={cn('flex items-end justify-between flex-wrap gap-3 mt-2 pt-1', ANIM)} style="animation-delay: 120ms">
                                                <div>
                                                        <p class="kicker mb-1">Self-Comparison</p>
                                                        <h2 class="font-heading text-xl font-bold tracking-[-0.02em] flex items-center gap-2">
                                                                <UserRound class="size-[18px] text-primary" aria-hidden="true" /> You vs. You
                                                        </h2>
                                                        <p class="text-[12.5px] text-muted-foreground mt-0.5">
                                                                The only fair comparison — every number below measures you against your own past, nobody else.
                                                        </p>
                                                </div>
                                                <div class="flex items-center gap-2 flex-wrap">
                                                        <div class="inline-flex items-center gap-0.5 rounded-[8px] border border-white/[0.08] bg-white/[0.025] p-0.5" role="group" aria-label="Comparison period">
                                                                <For each={PERIODS}>
                                                                        {(p) => {
                                                                                const active = () => period() === p.id
                                                                                return (
                                                                                        <button
                                                                                                type="button"
                                                                                                onClick={() => { setPeriod(p.id) }}
                                                                                                aria-pressed={active() ? 'true' : 'false'}
                                                                                                class={cn(
                                                                                                        'rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                                                                                                        active() ? 'font-semibold' : 'text-muted-foreground hover:text-foreground',
                                                                                                        focusRing,
                                                                                                )}
                                                                                                style={active() ? 'background: var(--tint-signal); color: var(--tint-signal-foreground)' : undefined}
                                                                                        >
                                                                                                {p.label}
                                                                                        </button>
                                                                                )
                                                                        }}
                                                                </For>
                                                        </div>
                                                        {/* U2 — export the self-comparison report (syllabus CSV pattern) */}
                                                        <button
                                                                onClick={exportReport}
                                                                class={cn('btn-surface-cta flex items-center gap-2 rounded-[7px] px-3 py-2 text-xs font-medium whitespace-nowrap', focusRing)}
                                                                aria-label="Export your You versus You report as CSV"
                                                        >
                                                                <Download class="size-3.5" aria-hidden="true" /> Export CSV
                                                        </button>
                                                </div>
                                        </div>

                                        {/* ============ V2 — period deltas: this window vs YOUR last ======= */}
                                        <GlassCard class={cn('relative z-10 overflow-visible', ANIM)} style="animation-delay: 140ms">
                                                <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.075] [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-white/[0.075] lg:[&>*:nth-child(odd)]:border-r-0 lg:[&>*:nth-child(n+3)]:border-t-0 [&>*:nth-child(-n+2)]:border-t-0">
                                                <DeltaCard
                                                        icon={Clock}
                                                        label="Study time"
                                                        scope={period() === 'week' ? '7d' : '30d'}
                                                        value={`${(d().minutes / 60).toFixed(1)}h`}
                                                        prev={`was ${(d().prevMinutes / 60).toFixed(1)}h ${d().prevLabel}`}
                                                        delta={d().minutes - d().prevMinutes}
                                                        format={(v) => `${v > 0 ? '+' : '−'}${Math.abs(v / 60).toFixed(1)}h`}
                                                        deltaNeutral={false}
                                                        aria={`Study time ${period()}: ${(d().minutes / 60).toFixed(1)} hours, ${d().minutes - d().prevMinutes >= 0 ? 'up' : 'down'} ${Math.abs(d().minutes - d().prevMinutes) / 60} hours from ${d().prevLabel}`}
                                                        empty={noSelfData()}
                                                />
                                                <DeltaCard
                                                        icon={CalendarCheck}
                                                        label="Active days"
                                                        value={`${d().activeDays}`}
                                                        prev={`was ${d().prevActiveDays} ${d().prevLabel}`}
                                                        delta={d().activeDays - d().prevActiveDays}
                                                        format={(v) => `${v > 0 ? '+' : '−'}${Math.abs(v)} day${Math.abs(v) === 1 ? '' : 's'}`}
                                                        deltaNeutral={false}
                                                        aria={`Active days ${period()}: ${d().activeDays}, ${d().activeDays - d().prevActiveDays >= 0 ? 'up' : 'down'} ${Math.abs(d().activeDays - d().prevActiveDays)} from ${d().prevLabel}`}
                                                        empty={noSelfData()}
                                                />
                                                <DeltaCard
                                                        icon={ClipboardCheck}
                                                        label="Tests taken"
                                                        value={`${d().tests}`}
                                                        prev={`was ${d().prevTests} ${d().prevLabel}`}
                                                        delta={d().tests - d().prevTests}
                                                        format={(v) => `${v > 0 ? '+' : '−'}${Math.abs(v)}`}
                                                        deltaNeutral={false}
                                                        aria={`Tests taken ${period()}: ${d().tests}, ${d().tests - d().prevTests >= 0 ? 'up' : 'down'} ${Math.abs(d().tests - d().prevTests)} from ${d().prevLabel}`}
                                                        empty={noSelfData()}
                                                />
                                                <DeltaCard
                                                        icon={Target}
                                                        label="Avg score"
                                                        value={d().tests ? `${Math.round(d().avgPct)}%` : '—'}
                                                        prev={d().prevTests ? `was ${Math.round(d().prevAvgPct)}% ${d().prevLabel}` : `no tests ${d().prevLabel}`}
                                                        delta={d().tests && d().prevTests ? d().avgPct - d().prevAvgPct : 0}
                                                        format={(v) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pp`}
                                                        deltaNeutral={!d().tests || !d().prevTests}
                                                        aria={`Average score ${period()}: ${d().tests ? `${Math.round(d().avgPct)} percent` : 'no tests'}, previous ${d().prevLabel}: ${d().prevTests ? `${Math.round(d().prevAvgPct)} percent` : 'no tests'}`}
                                                        empty={noSelfData()}
                                                />
                                                </div>
                                        </GlassCard>

                                        </div>

                                        {/* ============ V8 + V9 — weekly rhythm & subject momentum ========= */}
                                        <div
                                                class={cn(
                                                        'grid grid-cols-1 lg:grid-cols-3 gap-4',
                                                        props?.horizontal && 'shrink-0 w-[min(92vw,780px)] snap-start self-center',
                                                        ANIM,
                                                )}
                                                style="animation-delay: 160ms"
                                        >
                                                {/* Weekly rhythm: your last weeks against your own average */}
                                                <GlassCard class="p-5 lg:col-span-2">
                                                        <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
                                                                <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2">
                                                                        <CalendarDays class="size-4 text-primary" aria-hidden="true" /> Your last {weeks().length} week{weeks().length === 1 ? '' : 's'}
                                                                </p>
                                                                <span class="font-mono text-[11px] text-muted-foreground">dashed = {Math.round(weekAvg() * 10) / 10}h weekly avg</span>
                                                        </div>
                                                        <Show
                                                                when={weeks().length === 0}
                                                                fallback={
                                                                        <>
                                                                                <div class="h-56">
                                                                                        <BarChart
                                                                                                data={weeks()}
                                                                                                xKey="label"
                                                                                                yKey="hours"
                                                                                                referenceLine={weekAvg()}
                                                                                                tooltipLabel={(wk) => `Week of ${wk.label}`}
                                                                                                tooltipDetail={(wk) => `${wk.hours}h · ${wk.activeDays} active day${wk.activeDays === 1 ? '' : 's'}`}
                                                                                        />
                                                                                </div>
                                                                                <span class="sr-only">Study hours across your last {weeks().length} weeks, averaging {Math.round(weekAvg() * 10) / 10} hours, best week {bestWeek()} hours.</span>
                                                                        </>
                                                                }
                                                        >
                                                                {/* brief V8 trap: never render "Your last 0 weeks" over bare axes */}
                                                                <div class="h-56 grid place-items-center">
                                                                        <p class="text-xs text-muted-foreground">No heatmap data yet — your weekly rhythm will chart here.</p>
                                                                </div>
                                                        </Show>
                                                </GlassCard>

                                                {/* Subject momentum: last-3 vs prior-3, per subject */}
                                                <GlassCard class="p-5">
                                                        <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
                                                                <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2"><Flame class="size-4 text-primary" aria-hidden="true" /> Subject momentum</p>
                                                                <span class="font-mono text-[11px] text-muted-foreground">last 3 vs prior 3</span>
                                                        </div>
                                                        <Show
                                                                when={momentum().length === 0}
                                                                fallback={
                                                                        <div class="space-y-3.5 mt-4">
                                                                                <For each={momentum()}>
                                                                                        {(m) => (
                                                                                                <div class="flex items-center gap-3">
                                                                                                        <span class="w-20 text-[12.5px] text-muted-foreground truncate">{m.subject}</span>
                                                                                                        <span class="flex-1 h-1.5 rounded-[2px] bg-white/[0.06] overflow-hidden" aria-hidden="true">
                                                                                                                <span class="block h-full rounded-[2px] transition-all" style={`width: ${Math.min(100, m.recent ?? 0)}%; background: ${SUBJECTS().find((s) => s.name === m.subject)?.color ?? 'var(--tint-signal)'}`}></span>
                                                                                                        </span>
                                                                                                        <span class="w-10 text-right font-mono text-[11.5px] tabular">{m.recent !== null ? `${Math.round(m.recent)}%` : '—'}</span>
                                                                                                        <span
                                                                                                                class={cn(
                                                                                                                        'w-12 text-right font-mono text-[11px] tabular flex items-center gap-0.5 justify-end',
                                                                                                                        m.delta > 0.05 ? 'text-foreground' : m.delta < -0.05 ? 'text-muted-foreground' : 'text-muted-foreground/70'
                                                                                                                )}
                                                                                                                title={m.before !== null ? `was ${Math.round(m.before)}%` : undefined}
                                                                                                        >
                                                                                                                <Show when={m.before !== null}>
                                                                                                                        <Show when={m.delta > 0.05} fallback={<Show when={m.delta < -0.05}><ArrowDownRight class="size-3" aria-hidden="true" /></Show>}>
                                                                                                                                <ArrowUpRight class="size-3" aria-hidden="true" />
                                                                                                                        </Show>
                                                                                                                </Show>
                                                                                                                {m.before !== null ? `${m.delta > 0 ? '+' : ''}${m.delta.toFixed(0)}` : '—'}
                                                                                                        </span>
                                                                                                </div>
                                                                                        )}
                                                                                </For>
                                                                        </div>
                                                                }
                                                        >
                                                                <p class="text-xs text-muted-foreground py-4">No attempts yet.</p>
                                                        </Show>
                                                </GlassCard>
                                        </div>

                                        {/* ========= V10 + V11 — every test vs your past self & PBs ======== */}
                                        <div
                                                class={cn(
                                                        'grid grid-cols-1 lg:grid-cols-3 gap-4',
                                                        props?.horizontal && 'shrink-0 w-[min(92vw,840px)] snap-start self-center',
                                                        ANIM,
                                                )}
                                                style="animation-delay: 180ms"
                                        >
                                                {/* Every test vs your past self */}
                                                <GlassCard class="p-5 lg:col-span-2">
                                                        <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
                                                                <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2">
                                                                        <UserRound class="size-4 text-primary" aria-hidden="true" /> Every test vs your past self
                                                                </p>
                                                                <span class="font-mono text-[11px] text-muted-foreground">delta vs prior avg · PB = best</span>
                                                        </div>
                                                        <Show
                                                                when={comparisons().length === 0}
                                                                fallback={
                                                                        /* U4: real list semantics; rows are non-interactive by design */
                                                                        <ul class="max-h-72 overflow-y-auto scroll-area divide-y divide-white/[0.065] border-t border-white/[0.075] -mx-5 px-5">
                                                                                <For each={comparisons()}>
                                                                                        {(c) => (
                                                                                                <li
                                                                                                        class={cn(
                                                                                                                'flex items-center gap-3 py-3 transition-colors',
                                                                                                                c.isPB && 'relative -mx-5 px-5 bg-white/[0.03] before:content-[""] before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-[var(--tint-signal)]'
                                                                                                        )}
                                                                                                        aria-label={`${c.name}, ${c.subject}, ${Math.round(c.pct)} percent, ${dayLabel(c.daysAgo)}, ${c.delta === null ? 'first attempt' : `${c.delta >= 0 ? 'up' : 'down'} ${Math.abs(c.delta).toFixed(1)} points versus your previous average`}${c.isPB ? ', personal best' : ''}`}
                                                                                                >
                                                                                                        <span
                                                                                                                class={cn(
                                                                                                                        'grid place-items-center size-9 rounded-[7px] shrink-0 font-mono text-[11.5px] tabular font-medium',
                                                                                                                        c.isPB ? 'btn-tint-soft font-semibold' : 'bg-white/[0.04] border border-white/[0.08] text-white/85'
                                                                                                                )}
                                                                                                                title={c.isPB ? 'Personal best at the time' : undefined}
                                                                                                        >
                                                                                                                {Math.round(c.pct)}%
                                                                                                        </span>
                                                                                                        <div class="min-w-0 flex-1">
                                                                                                                <p class="text-[13.5px] font-medium truncate flex items-center gap-1.5">
                                                                                                                        {c.name}
                                                                                                                        <Show when={c.isPB}>
                                                                                                                                <span class="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-primary shrink-0">
                                                                                                                                        <Trophy class="size-3" aria-hidden="true" /> PB
                                                                                                                                </span>
                                                                                                                        </Show>
                                                                                                                </p>
                                                                                                                <p class="font-mono text-[11px] text-muted-foreground mt-0.5 truncate">
                                                                                                                        {c.subject} · {c.score}/{c.total} · {dayLabel(c.daysAgo)}
                                                                                                                        {c.prevAvg !== null && <> · avg {Math.round(c.prevAvg)}%</>}
                                                                                                                </p>
                                                                                                        </div>
                                                                                                        <Show
                                                                                                                when={c.delta !== null}
                                                                                                                fallback={<span class="font-mono text-[11px] text-muted-foreground shrink-0">first</span>}
                                                                                                        >
                                                                                                                <span
                                                                                                                        class={cn(
                                                                                                                                'flex items-center gap-0.5 font-mono text-[11.5px] font-medium tabular shrink-0',
                                                                                                                                c.delta! > 0.05 ? 'text-foreground' : c.delta! < -0.05 ? 'text-muted-foreground' : 'text-muted-foreground/70'
                                                                                                                        )}
                                                                                                                >
                                                                                                                        <Show when={c.delta! > 0.05} fallback={<Show when={c.delta! < -0.05}><ArrowDownRight class="size-3" aria-hidden="true" /></Show>}>
                                                                                                                                <ArrowUpRight class="size-3" aria-hidden="true" />
                                                                                                                        </Show>
                                                                                                                        {c.delta! > 0 ? '+' : ''}{c.delta!.toFixed(1)} pp
                                                                                                                </span>
                                                                                                        </Show>
                                                                                                </li>
                                                                                        )}
                                                                                </For>
                                                                        </ul>
                                                                }
                                                        >
                                                                <p class="text-xs text-muted-foreground py-6 text-center">Attempt a test to start your self-comparison history.</p>
                                                        </Show>
                                                </GlassCard>

                                                {/* Personal bests board */}
                                                <GlassCard class="p-5 flex flex-col overflow-hidden">
                                                        <div class="flex items-center justify-between flex-wrap gap-2">
                                                                <p class="font-heading text-[14px] font-semibold tracking-tight flex items-center gap-2"><Trophy class="size-4 text-primary" aria-hidden="true" /> Personal bests</p>
                                                                <span class="font-mono text-[11px] text-muted-foreground">yours alone</span>
                                                        </div>
                                                        <div class="-mx-5 mt-3.5 overflow-hidden border-y border-white/[0.075] bg-white/[0.014]">
                                                                <div class="grid grid-cols-2 -mb-px -mr-px [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.075]">
                                                                        <PbTile
                                                                                title="Best test"
                                                                                value={pb().bestTest ? `${Math.round(pb().bestTest!.pct)}%` : '—'}
                                                                                sub={pb().bestTest ? `${pb().bestTest!.name} · ${dayLabel(pb().bestTest!.daysAgo)}` : 'no attempts yet'}
                                                                        />
                                                                        <PbTile title="Best subject" value={pb().bestSubject ? `${Math.round(pb().bestSubject!.pct)}%` : '—'} sub={pb().bestSubject ? pb().bestSubject!.subject : 'no attempts yet'} />
                                                                        <PbTile title="Best study day" value={pb().bestDay ? `${pb().bestDay!.hours}h` : '—'} sub={pb().bestDay ? pb().bestDay!.date : '—'} />
                                                                        <PbTile title="Active-day run" value={`${pb().longestRun}d`} sub={`${pb().activeDays105}/105 active days`} />
                                                                </div>
                                                        </div>
                                                        <div class="pt-3.5 mt-auto flex items-center gap-2">
                                                                <Flame class="size-3.5 text-primary shrink-0" aria-hidden="true" />
                                                                <p class="text-[12px] text-muted-foreground leading-relaxed">
                                                                        15W logged: <span class="font-mono text-[11.5px] text-foreground font-medium tabular">{pb().totalHours}h</span> ·{' '}
                                                                        All-time watched: <span class="font-mono text-[11.5px] text-foreground font-medium tabular">{totalHours()}h</span> ·{' '}
                                                                        <span class="font-mono text-[11.5px] text-foreground font-medium tabular">{app.points.toLocaleString()}</span> XP.
                                                                </p>
                                                        </div>
                                                </GlassCard>
                                        </div>

                                        {/* --- Infinite Experience: endless progression & XP channels --- */}
                                        <div
                                                class={cn(
                                                        ANIM,
                                                        props?.horizontal && 'shrink-0 h-full snap-start flex flex-col',
                                                )}
                                                style="animation-delay: 200ms"
                                        >
                                                <ExperienceSection />
                                        </div>
                                </div>
                        </Show>
                </>
        )
}
