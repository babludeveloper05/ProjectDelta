import { createMemo, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import Header from './Header'
import StudyHeatmap from './StudyHeatmap'
import StudyScopeHint from './StudyScopeHint'
import { CalendarDays } from '@/components/icons'

export default function WidgetHeatmap(): JSX.Element {
	// Task 29: the streak lives in the store and is DERIVED from this same
	// heatmap (computeStreak in store.ts) — every surface reads one number.
	const streak = createMemo(() => app.streak)

	// Cold-boot guard: on a fresh install / cleared storage the store's
	// studyHeatmap is [] until the catalog hydrates — the best-day reduce
	// below seeds with studyHeatmap[0] (undefined on an empty array) and
	// crashed on best.minutes (caught in cold-profile QA). A quiet skeleton
	// holds the card until the in-app DB lands (same as WidgetNextClass).
	const total = createMemo(() => app.studyHeatmap.reduce((a, c) => a + c.minutes, 0))
	const activeDays = createMemo(() => app.studyHeatmap.filter((c) => c.minutes > 0).length)
	// Empty-array fallback keeps the deriveds crash-free pre-hydration (the
	// skeleton branch renders first — this mirrors the legacy early return).
	const best = createMemo(() =>
		app.studyHeatmap.length
			? app.studyHeatmap.reduce((a, c) => (c.minutes > a.minutes ? c : a), app.studyHeatmap[0]!)
			: { date: '', minutes: 0 }
	)
	const stats = createMemo(() => [
		{ id: 'days', label: 'Active days', value: `${activeDays()}/105` },
		{ id: 'streak', label: 'Day streak', value: `${streak()}` },
		{ id: 'best', label: 'Best day', value: `${(best().minutes / 60).toFixed(1)}h` },
		{ id: 'total', label: 'Logged total', value: `${Math.round((total() / 60) * 10) / 10}h` },
	])

	return (
		<Show
			when={!app.studyHeatmap.length}
			fallback={
				<div class="@container flex flex-col h-full min-h-0">
					<Header
						title="Study Consistency · 15 weeks"
						icon={<CalendarDays class="size-3.5" aria-hidden="true" />}
						action={
							<div class="hidden @min-[420px]:flex items-center gap-1 font-mono text-[10px] text-muted-foreground shrink-0">
								<span>Less</span>
								<span class="size-[10px] rounded-[2px]" style="background: oklch(1 0 0 / 0.055)"></span>
								<span class="size-[10px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 22%, transparent)"></span>
								<span class="size-[10px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 44%, transparent)"></span>
								<span class="size-[10px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 68%, transparent)"></span>
								<span class="size-[10px] rounded-[2px]" style="background: color-mix(in oklch, var(--tint-signal) 92%, transparent)"></span>
								<span>More</span>
							</div>
						}
					/>
					<div class="flex-1 min-h-0 flex flex-col @min-[380px]:flex-row @min-[380px]:items-center gap-4 @min-[480px]:gap-6 min-w-0 mt-2">
						<div class="overflow-x-auto scroll-none min-w-0 flex-1 flex @min-[520px]:justify-center">
							<StudyHeatmap size="md" />
						</div>
						<div class="grid grid-cols-4 @min-[380px]:grid-cols-2 gap-x-6 gap-y-3.5 shrink-0 @min-[380px]:border-l @min-[380px]:border-white/[0.08] @min-[380px]:pl-6">
							<For each={stats()}>
								{(s) => (
									<div>
										<p class="font-heading text-[18px] font-semibold tracking-tight tabular leading-none text-foreground">{s.value}</p>
										<p class="kicker mt-1.5 flex items-center gap-1 whitespace-nowrap">
											<span>{s.label}</span>
											<Show when={s.id === 'total'}>
												<StudyScopeHint scope="15w" side="top" align="right" />
											</Show>
										</p>
									</div>
								)}
							</For>
						</div>
					</div>
				</div>
			}
		>
			<div class="flex flex-col h-full" aria-busy="true" aria-live="polite">
				<Header title="Study Consistency · 15 weeks" icon={<CalendarDays class="size-3.5" aria-hidden="true" />} />
				<div class="flex-1 flex items-center">
					<StudyHeatmap />
				</div>
			</div>
		</Show>
	)
}
