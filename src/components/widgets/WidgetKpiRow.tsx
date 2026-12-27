import { createMemo, createSignal, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import type { HistorySlice, Period } from '@/domain/self-stats'
import { periodDelta } from '@/domain/self-stats'
import DeltaChip from './DeltaChip'
import StudyScopeHint from './StudyScopeHint'
import { cn } from '@/lib/utils'
import { pctDelta } from './shared'
import { Clock, CalendarCheck, Target, ClipboardCheck } from '@/components/icons'

export default function WidgetKpiRow(): JSX.Element {
        // KPI BAND — the reference's top metrics row: four hairline-separated cells,
        // each a quiet label, a huge light number and a delta chip vs the prior
        // window. The 7D/30D toggle re-bases every number at once.
        const [period, setPeriod] = createSignal<Period>('month')
        const PERIODS: Period[] = ['week', 'month']

        const d = createMemo(() => periodDelta(app.history as HistorySlice[], period(), app.studyHeatmap))
        const hours = createMemo(() => Math.round((d().minutes / 60) * 10) / 10)
        const prevHours = createMemo(() => Math.round((d().prevMinutes / 60) * 10) / 10)
        const scoreDelta = createMemo(() => (d().prevAvgPct > 0 ? Math.round((d().avgPct - d().prevAvgPct) * 10) / 10 : null))

        const cells = createMemo(() => [
                { id: 'time', label: 'Study time', icon: Clock, value: `${hours()}h`, pct: pctDelta(hours(), prevHours()), unit: '%' as const, noPrior: false },
                { id: 'days', label: 'Active days', icon: CalendarCheck, value: `${d().activeDays}`, pct: pctDelta(d().activeDays, d().prevActiveDays), unit: '%' as const, noPrior: false },
                { id: 'score', label: 'Avg test score', icon: Target, value: `${Math.round(d().avgPct)}%`, pct: scoreDelta(), unit: ' pts' as const, noPrior: scoreDelta() === null },
                { id: 'tests', label: 'Tests taken', icon: ClipboardCheck, value: `${d().tests}`, pct: pctDelta(d().tests, d().prevTests), unit: '%' as const, noPrior: false },
        ])

        return (
                // @container decides the cell arrangement by CARD width, not viewport:
                //                                      on the 1400px canvas card the four cells share one hairline-divided row,
                //                                      but in a grid-mode column (~300–560px) they wrap into a 2×2 block — the
                //                                      old viewport-based `lg:flex-nowrap` forced all four onto one row inside
                //                                      narrow grid cards and painted the last cells over the neighbour widget.
                <div class="@container flex h-full min-h-0 items-center gap-3">
                        <div class="flex-1 flex flex-wrap @min-[540px]:flex-nowrap items-center @min-[540px]:divide-x @min-[540px]:divide-white/[0.06] gap-y-3 min-w-0">
                                <For each={cells()}>
                                        {(c) => {
                                                const Icon = c.icon
                                                return (
                                                        <div class="flex-1 basis-[42%] @min-[540px]:basis-auto min-w-[100px] @min-[540px]:px-4 @min-[760px]:px-6 @min-[540px]:first:pl-0 @min-[540px]:last:pr-0">
                                                                <p class="kicker flex items-center gap-1.5 whitespace-nowrap">
                                                                        <Icon class="size-3 shrink-0 text-muted-foreground/65" aria-hidden="true" />
                                                                        <span class="truncate">{c.label}</span>
                                                                        <Show when={c.id === 'time'}>
                                                                                <StudyScopeHint scope={period() === 'week' ? '7d' : '30d'} side="bottom" align="left" />
                                                                        </Show>
                                                                </p>
                                                                <p class="font-heading text-[24px] @min-[760px]:text-[28px] font-semibold tracking-[-0.025em] tabular leading-tight mt-1 text-foreground">{c.value}</p>
                                                                <div class="mt-0.5 truncate">
                                                                        <Show
                                                                                when={c.noPrior}
                                                                                fallback={<DeltaChip pct={c.pct} unit={c.unit} tail={`vs ${d().prevLabel}`} />}
                                                                        >
                                                                                <span class="font-mono text-[11px] text-muted-foreground">no prior data</span>
                                                                        </Show>
                                                                </div>
                                                        </div>
                                                )
                                        }}
                                </For>
                        </div>
                        {/* period re-base — the reference's "Last 30 days" control, miniaturized */}
                        <div class="hidden @min-[540px]:flex shrink-0 items-center gap-0.5 rounded-lg bg-white/[0.045] ring-1 ring-inset ring-white/[0.08] p-0.5">
                                <For each={PERIODS}>
                                        {(p) => (
                                                <button
                                                        onClick={() => setPeriod(p)}
                                                        aria-pressed={period() === p ? 'true' : 'false'}
                                                        class={cn(
                                                                'rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap',
                                                                period() === p
                                                                        ? 'bg-white/[0.14] text-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.14)]'
                                                                        : 'text-muted-foreground hover:text-foreground'
                                                        )}
                                                >
                                                        {p === 'week' ? '7 days' : '30 days'}
                                                </button>
                                        )}
                                </For>
                        </div>
                </div>
        )
}
