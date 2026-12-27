import { createMemo, For, Repeat, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import type { HeatCell } from '@/data/content/content-types'
import { cn } from '@/lib/utils'

// Shared 15-week consistency grid — used on the dashboard and the analytics page.
// Rest days from the streak-week editor (Settings → streak chips) are dimmed in
// the grid and echoed in a M–S legend, so the weekly plan and the consistency
// data read as one system.
type StudyHeatmapProps = {
        class?: string
        size?: 'sm' | 'md' | 'lg'
}

export default function StudyHeatmap(props: StudyHeatmapProps): JSX.Element {
        // Cold-boot guard: before the catalog hydrates, studyHeatmap is [] on a
        // fresh install / cleared storage — studyHeatmap[0].date below would crash
        // (caught in cold-profile QA, same class as the WidgetNextClass fix). The
        // grid becomes a quiet pulsing placeholder; the weekly-plan legend is user
        // state (persisted), not DB content, so it renders immediately.
        const weeks = createMemo(() => {
                const hm = app.studyHeatmap
                const out: HeatCell[][] = []
                if (hm.length) {
                        // pad the front so week columns align to Sunday-start weeks
                        const firstDow = new Date(hm[0]!.date + 'T00:00:00').getDay()
                        let cur: HeatCell[] = Array.from({ length: firstDow }, () => ({ date: '', minutes: -1 }))
                        hm.forEach((c) => {
                                cur.push(c)
                                if (cur.length === 7) {
                                        out.push(cur)
                                        cur = []
                                }
                        })
                        if (cur.length) out.push(cur)
                }
                return out
        })

        const levelStyle = (m: number) =>
                m <= 0
                        ? 'background: oklch(1 0 0 / 0.055)'
                        : m < 60
                                ? 'background: color-mix(in oklch, var(--tint-signal) 22%, transparent)'
                                : m < 130
                                        ? 'background: color-mix(in oklch, var(--tint-signal) 44%, transparent)'
                                        : m < 220
                                                ? 'background: color-mix(in oklch, var(--tint-signal) 68%, transparent)'
                                                : 'background: color-mix(in oklch, var(--tint-signal) 92%, transparent)'
        const gapCls = () => (props.size === 'lg' ? 'gap-[4px] xl:gap-[5px]' : props.size === 'md' ? 'gap-[3.5px]' : 'gap-[3px]')
        const cellCls = () =>
                props.size === 'lg'
                        ? 'size-[16px] sm:size-[19px] xl:size-[22px] rounded-[4px]'
                        : props.size === 'md'
                                ? 'size-[14px] sm:size-[15px] rounded-[3px]'
                                : 'size-[13px] rounded-[3px]'

        // Today gets a quiet white ring so the grid reads as "live progress" —
        // matches the streak widget's today-ring (same visual language).
        const now = new Date()
        const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
        const todayIdx = (now.getDay() + 6) % 7 // Mon-first index, matches streakWeek

        // JS day (0=Sun) → rest set from the Mon-first streakWeek plan.
        const restJsDays = createMemo(
                () => new Set(Array.from({ length: 7 }, (_, d) => d).filter((d) => !app.streakWeek[(d + 6) % 7]))
        )
        const isRestCell = (date: string) => restJsDays().has(new Date(date + 'T00:00:00').getDay())

        const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
        const SUN_ROW_LABELS = ['', 'M', '', 'W', '', 'F', '']

        const monthLabels = createMemo(() => {
                const ws = weeks()
                let prevMonth = -1
                return ws.map((w, idx) => {
                        const firstValid = w.find((c) => c.minutes >= 0 && c.date)
                        if (!firstValid) return ''
                        const d = new Date(firstValid.date + 'T00:00:00')
                        const m = d.getMonth()
                        if (m !== prevMonth && (idx === 0 || idx >= 2)) {
                                prevMonth = m
                                return d.toLocaleDateString('en-US', { month: 'short' })
                        }
                        if (prevMonth === -1) prevMonth = m
                        return ''
                })
        })

        const showMonths = () => props.size === 'md' || props.size === 'lg'
        const showWeekdays = () => props.size === 'lg'

        return (
                <div class={cn('flex flex-col gap-2 w-fit', props.class)}>
                        <div
                                class={cn('flex items-start p-[2px] w-fit', gapCls())}
                                role="img"
                                aria-label={weeks().length ? 'Study consistency over the last 15 weeks' : 'Study consistency loading'}
                                aria-busy={!weeks().length ? 'true' : 'false'}
                        >
                                <Show when={showWeekdays() && weeks().length > 0}>
                                        <div class={cn('flex flex-col pr-1.5 select-none', gapCls())} aria-hidden="true">
                                                <Show when={showMonths()}>
                                                        <span class="h-[14px]" />
                                                </Show>
                                                <For each={SUN_ROW_LABELS}>
                                                        {(lbl) => (
                                                                <span class="h-[16px] sm:h-[19px] xl:h-[22px] flex items-center font-mono text-[9.5px] text-muted-foreground/65 leading-none">
                                                                        {lbl}
                                                                </span>
                                                        )}
                                                </For>
                                        </div>
                                </Show>
                                <Show
                                        when={!weeks().length}
                                        fallback={
                                                <For each={weeks()}>
                                                        {(w, wi) => (
                                                                <div class={cn('flex flex-col', gapCls())}>
                                                                        <Show when={showMonths()}>
                                                                                <span class="h-[14px] font-mono text-[9.5px] text-muted-foreground/70 leading-none whitespace-nowrap overflow-visible select-none">
                                                                                        {monthLabels()[wi()] ?? ''}
                                                                                </span>
                                                                        </Show>
                                                                        <For each={w}>
                                                                                {(c) => (
                                                                                        <Show
                                                                                                when={c.minutes < 0}
                                                                                                fallback={
                                                                                                        <span
                                                                                                                title={`${c.date}${c.date === todayKey ? ' · today' : ''}${isRestCell(c.date) && c.minutes === 0 ? ' · scheduled rest' : ''} · ${Math.floor(c.minutes / 60)}h ${c.minutes % 60}m`}
                                                                                                                class={cn(
                                                                                                                        'transition-transform duration-150 hover:scale-125',
                                                                                                                        cellCls(),
                                                                                                                        isRestCell(c.date) && c.minutes === 0 && 'opacity-40',
                                                                                                                        c.date === todayKey && 'ring-1 ring-white/80 ring-offset-1 ring-offset-background'
                                                                                                                )}
                                                                                                                style={levelStyle(c.minutes)}
                                                                                                        ></span>
                                                                                                }
                                                                                        >
                                                                                                <span class={cn('bg-transparent', cellCls())}></span>
                                                                                        </Show>
                                                                                )}
                                                                        </For>
                                                                </div>
                                                        )}
                                                </For>
                                        }
                                >
                                        <Repeat count={15}>
                                                {() => (
                                                        <div class={cn('flex flex-col', gapCls())}>
                                                                <Repeat count={7}>
                                                                        {() => (
                                                                                <span class={cn('bg-white/5 animate-pulse', cellCls())}></span>
                                                                        )}
                                                                </Repeat>
                                                        </div>
                                                )}
                                        </Repeat>
                                </Show>
                        </div>
                        <div class="flex items-center gap-2 pt-0.5" aria-label="Weekly study plan">
                                <For each={DAY_LETTERS}>
                                        {(d, i) => (
                                                <span class="flex items-center gap-1">
                                                        <span
                                                                class={cn('size-[6px] rounded-[1.5px]', !app.streakWeek[i()] && 'bg-white/20')}
                                                                style={app.streakWeek[i()] ? 'background: var(--tint-signal); opacity: 0.85' : undefined}
                                                        ></span>
                                                        <span class={cn('font-mono text-[10.5px]', i() === todayIdx ? 'text-foreground font-semibold' : 'text-muted-foreground/80')}>{d}</span>
                                                </span>
                                        )}
                                </For>
                                <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-muted-foreground/60 ml-0.5">· plan</span>
                        </div>
                </div>
        )
}
