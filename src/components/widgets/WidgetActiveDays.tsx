import { createMemo, For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import type { HistorySlice } from '@/domain/self-stats'
import { periodDelta } from '@/domain/self-stats'
import { cn } from '@/lib/utils'

export default function WidgetActiveDays(): JSX.Element {
	// ACTIVE DAYS — the reference's customer strip: big count + consistency
	// share, then a waveform of the last 36 days (bars lit cream on goal-met
	// days). Header language now matches the Goal Usage sibling exactly.
	const d = createMemo(() => periodDelta(app.history as HistorySlice[], 'month', app.studyHeatmap))
	const consistency = createMemo(() => Math.round((d().activeDays / 30) * 100))
	const cells = createMemo(() => app.studyHeatmap.slice(-36))
	const max = createMemo(() => Math.max(1, ...cells().map((c) => c.minutes)))
	const goalMin = createMemo(() => app.dailyGoalHours * 60)

	return (
		<div class="flex h-full min-h-0 flex-col">
			<p class="text-[12.5px] font-medium text-muted-foreground">Active days</p>
			<div class="mt-1.5 flex items-baseline justify-between gap-2">
				<p class="font-heading text-[26px] font-semibold tracking-tight tabular leading-none text-foreground">
					{d().activeDays}
					<span class="text-xs font-medium text-muted-foreground ml-1">/ 30</span>
				</p>
				<span class="text-[12px] font-medium text-muted-foreground tabular">
					{consistency()}% consistency
				</span>
			</div>
			<div class="mt-auto flex h-8 items-end gap-[2px]" role="img" aria-label={`Last ${cells().length} days of study`} title="Last 36 days — highlighted bars hit your daily goal">
				<For each={cells()}>
					{(c, i) => (
						<span
							class={cn(
								'flex-1 rounded-t-[2px] rounded-b-[1px] min-w-[2px]',
								c.minutes >= goalMin() ? '' : c.minutes > 0 ? 'bg-white/35' : 'bg-white/[0.08]',
								i() === cells().length - 1 && c.minutes < goalMin() && 'ring-1 ring-white/40'
							)}
							style={`height: ${Math.max(9, (c.minutes / max()) * 100)}%;${c.minutes >= goalMin() ? ' background: var(--tint-signal)' : ''}`}
						></span>
					)}
				</For>
			</div>
			<div class="mt-1.5 flex items-center gap-3 text-[11.5px] text-muted-foreground">
				<span class="flex items-center gap-1.5"><span class="size-1.5 rounded-full" style="background: var(--tint-signal)"></span>Goal met</span>
				<span class="flex items-center gap-1.5"><span class="size-1.5 rounded-full bg-white/35"></span>Studied</span>
				<span class="flex items-center gap-1.5"><span class="size-1.5 rounded-full bg-white/[0.12]"></span>Rest</span>
			</div>
		</div>
	)
}
