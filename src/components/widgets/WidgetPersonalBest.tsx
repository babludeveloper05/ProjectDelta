import { createMemo, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import type { HistorySlice } from '@/domain/self-stats'
import { personalBests } from '@/domain/self-stats'
import Header from './Header'
import { cn } from '@/lib/utils'
import { Trophy, ArrowUpRight } from '@/components/icons'

export default function WidgetPersonalBest(): JSX.Element {
        const pb = createMemo(() => personalBests(app.history as HistorySlice[], app.studyHeatmap))
        const recent = createMemo(() => app.history.slice(0, 5))
        const avg = createMemo(() =>
                app.history.length
                        ? app.history.reduce((a, h) => a + (h.total ? (h.score / h.total) * 100 : 0), 0) / app.history.length
                        : 0
        )
        const maxPct = createMemo(() => Math.max(1, ...recent().map((h) => (h.total ? (h.score / h.total) * 100 : 0))))
        const best = createMemo(() => pb().bestTest)

        return (
                <div class="flex flex-col h-full justify-between">
                        <div>
                                <Header title="Personal Best" onclick={() => app.setTab('analytics')} icon={<Trophy class="size-3.5" aria-hidden="true" />} />
                                <Show
                                        when={best()}
                                        fallback={<p class="text-xs text-muted-foreground mt-2">Attempt a test to set your first personal best.</p>}
                                >
                                        {(b) => (
                                                <>
                                                        <div class="flex items-baseline gap-2.5 mt-2">
                                                                <span class="font-heading text-[32px] font-bold tracking-[-0.03em] tabular leading-none">{Math.round(b().pct)}%</span>
                                                                <span class="font-mono text-[11px] font-medium text-foreground/85 flex items-center gap-0.5">
                                                                        <ArrowUpRight class="size-3" aria-hidden="true" />
                                                                        {`+${Math.max(0, Math.round(b().pct - avg()))} vs avg`}
                                                                </span>
                                                        </div>
                                                        <p class="text-[12.5px] text-foreground/85 font-medium truncate mt-1" title={b().name}>{b().name}</p>
                                                        <p class="font-mono text-[11px] text-muted-foreground mt-0.5 tabular">
                                                                {b().daysAgo === 0 ? 'set today' : `set ${b().daysAgo}d ago`} · avg {Math.round(avg())}%
                                                        </p>
                                                </>
                                        )}
                                </Show>
                        </div>
                        <div class="mt-auto pt-3 border-t border-white/[0.065]">
                                <div class="flex items-center justify-between mb-2">
                                        <p class="kicker">Last {recent().length} attempts</p>
                                        <span class="font-mono text-[10px] text-muted-foreground/75 tabular">avg {Math.round(avg())}%</span>
                                </div>
                                <div class="relative flex items-end gap-2.5 h-[56px]">
                                        <Show when={avg() > 0 && recent().length > 0}>
                                                <span
                                                        aria-hidden="true"
                                                        class="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/22"
                                                        style={`bottom: ${Math.max(4, (avg() / maxPct()) * 36)}px`}
                                                />
                                        </Show>
                                        <For each={recent()}>
                                                {(h) => {
                                                        const pct = () => (h.total ? (h.score / h.total) * 100 : 0)
                                                        const isBest = () => (best() ? pct() >= best()!.pct : false)
                                                        return (
                                                                <span class="relative z-10 flex h-full w-10 flex-col items-center justify-end gap-1 md:w-12" title={`${h.name} · ${Math.round(pct())}%`}>
                                                                        <span class={cn('font-mono text-[10.5px] leading-none tabular', isBest() ? 'text-foreground font-semibold' : 'text-muted-foreground/75')}>
                                                                                {Math.round(pct())}%
                                                                        </span>
                                                                        <span
                                                                                class="w-full rounded-t-[2px] transition-colors"
                                                                                style={`height: ${Math.max(4, (pct() / maxPct()) * 36)}px; background: ${isBest() ? 'var(--tint-signal)' : 'color-mix(in oklch, var(--tint-signal) 28%, transparent)'}`}
                                                                        ></span>
                                                                </span>
                                                        )
                                                }}
                                        </For>
                                </div>
                        </div>
                </div>
        )
}
