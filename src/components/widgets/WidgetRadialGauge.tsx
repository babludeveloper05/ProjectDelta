import { createMemo, For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { monthStats } from './shared'
import { ArrowRight } from '@/components/icons'

export default function WidgetRadialGauge(): JSX.Element {
	const studyHeatmap = createMemo(() => app.studyHeatmap)
	const goal = createMemo(() => app.dailyGoalHours)
	const gauge = createMemo(() => monthStats(studyHeatmap(), goal()))
	const TICKS = 60
	const lit = createMemo(() => Math.round(gauge().pct * TICKS))
	const TICK_INDEXES = Array.from({ length: TICKS }, (_, i) => i)

	return (
		<div class="flex flex-col h-full min-h-0 items-center">
			<div class="relative w-full flex-1 min-h-0 grid place-items-center">
				<div class="relative aspect-square h-full max-h-[240px] max-w-full">
					<svg viewBox="0 0 220 220" class="h-full w-full" aria-hidden="true">
						<For each={TICK_INDEXES}>
							{(i) => {
								const isQuarter = i % 15 === 0
								const isMajor = i % 5 === 0
								const y1 = isQuarter ? 12 : isMajor ? 15 : 18
								return (
									<line
										x1="110"
										y1={y1}
										x2="110"
										y2="30"
										transform={`rotate(${(i / TICKS) * 360} 110 110)`}
										stroke={i < lit() ? 'var(--tint-signal)' : isMajor ? 'oklch(1 0 0 / 0.18)' : 'oklch(1 0 0 / 0.09)'}
										stroke-width={isQuarter ? 3 : isMajor ? 2.4 : 2}
										stroke-linecap="round"
									></line>
								)
							}}
						</For>
					</svg>
					<div class="absolute inset-0 flex flex-col items-center justify-center text-center">
						<p class="kicker">Monthly goal</p>
						<p class="mt-1.5 font-heading text-[34px] font-bold tracking-[-0.03em] tabular leading-none text-foreground">
							{gauge().hours}
							<span class="text-sm font-medium text-muted-foreground ml-0.5">h</span>
						</p>
						<p class="font-mono text-[11px] text-muted-foreground tabular mt-2">
							of {gauge().target}h · {Math.round(gauge().pct * 100)}%
						</p>
					</div>
				</div>
			</div>
			<div class="mt-2 w-full max-w-[260px] border-t border-white/[0.07] pt-2.5 flex items-center justify-between gap-3">
				<div class="flex items-center gap-3 font-mono text-[10.5px] text-muted-foreground whitespace-nowrap">
					<span class="flex items-center gap-1.5"><span class="size-1.5 rounded-[1.5px]" style="background: var(--tint-signal)"></span>Done</span>
					<span class="flex items-center gap-1.5"><span class="size-1.5 rounded-[1.5px] bg-white/18"></span>Left</span>
				</div>
				<button
					type="button"
					onClick={() => app.setTab('analytics')}
					class="inline-flex items-center gap-1.5 rounded-[7px] btn-surface-cta px-3 py-1.5 text-[11.5px] font-medium whitespace-nowrap shrink-0"
				>
					View Detail <ArrowRight class="size-3" aria-hidden="true" />
				</button>
			</div>
		</div>
	)
}
