import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { ProgressRing } from '@/components/ui'
import { streakMultiplierFor } from '@/domain/game-progression'
import {
	applyPomodoroSettings,
	breakMinFor,
	breakRemainingSec,
	enterBreak,
	FOCUS_LIMITS,
	focusStudio,
	formatClock,
	nextBreakKindFor,
	pauseBreak,
	presetFor,
	resetBreak,
	resetPomodoroDefaults,
	resumeBreak,
	selectMode,
	skipBreak,
	skipToNextPhase,
	tickBreak,
} from '@/services/focus.service.solid'
import { playActionTick } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import type { FocusModeId } from '@/api/contracts/entities'
import {
	ChevronRight,
	Minus,
	Pause,
	Play,
	Plus,
	RotateCcw,
	SkipForward,
	SlidersHorizontal,
	Timer,
	X,
} from '@/components/icons'

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'

type PhaseId = 'focus' | 'short' | 'long'

const PHASES: { id: PhaseId; label: string; shortLabel: string }[] = [
	{ id: 'focus', label: 'Focus', shortLabel: 'Focus' },
	{ id: 'short', label: 'Short break', shortLabel: 'Break' },
	{ id: 'long', label: 'Long break', shortLabel: 'Long' },
]

const QUICK_PRESETS: { id: Exclude<FocusModeId, 'custom'>; label: string; name: string }[] = [
	{ id: 'quick', label: '15/3', name: 'Quick 15m focus, 3m break' },
	{ id: 'standard', label: '25/5', name: 'Standard 25m focus, 5m break' },
	{ id: 'deep', label: '50/10', name: 'Deep Work 50m focus, 10m break' },
]

const numInputCls =
	'w-full min-w-0 bg-transparent text-center font-mono text-xs font-medium tabular-nums text-foreground outline-none disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'

function clamp(v: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, Math.round(v)))
}

interface IntervalStepperProps {
	id: string
	label: string
	unit: string
	value: number
	min: number
	max: number
	step: number
	disabled?: boolean
	compact?: boolean
	onChange: (value: number) => void
	onSubmit: () => void
}

function IntervalStepper(props: IntervalStepperProps): JSX.Element {
	const dec = () => {
		if (props.disabled) return
		const next = clamp(props.value - props.step, props.min, props.max)
		if (next !== props.value) {
			playActionTick(appStore.getState().soundEnabled)
			props.onChange(next)
		}
	}
	const inc = () => {
		if (props.disabled) return
		const next = clamp(props.value + props.step, props.min, props.max)
		if (next !== props.value) {
			playActionTick(appStore.getState().soundEnabled)
			props.onChange(next)
		}
	}

	return (
		<div class="flex flex-col gap-1 min-w-0">
			<div class="flex items-baseline justify-between gap-1 text-[11px] text-muted-foreground">
				<label for={props.id} class="font-medium text-foreground/80 truncate">
					{props.label}
				</label>
				<span class="tabular-nums shrink-0">{props.unit}</span>
			</div>
			<div
				class={cn(
					'flex items-center rounded-lg bg-white/[0.045] ring-1 ring-white/[0.09] transition-colors focus-within:ring-white/30',
					props.compact ? 'h-8' : 'h-9',
					props.disabled && 'opacity-50',
				)}
			>
				<button
					type="button"
					onClick={dec}
					disabled={props.disabled || props.value <= props.min}
					aria-label={`Decrease ${props.label.toLowerCase()}`}
					class={cn(
						'grid place-items-center shrink-0 h-full text-muted-foreground hover:text-foreground hover:bg-white/[0.07] rounded-l-lg transition-colors disabled:opacity-30 disabled:pointer-events-none',
						props.compact ? 'w-6' : 'w-7',
						focusRing,
					)}
				>
					<Minus class="size-3" aria-hidden="true" />
				</button>
				<input
					id={props.id}
					type="number"
					inputmode="numeric"
					min={props.min}
					max={props.max}
					step={1}
					disabled={props.disabled}
					value={props.value}
					aria-label={`${props.label} (${props.unit})`}
					class={numInputCls}
					onInput={(e) => {
						const v = e.currentTarget.valueAsNumber
						if (Number.isFinite(v)) props.onChange(v)
					}}
					onBlur={(e) => {
						const raw = e.currentTarget.valueAsNumber
						const safe = Number.isFinite(raw) ? clamp(raw, props.min, props.max) : props.min
						props.onChange(safe)
						e.currentTarget.value = String(safe)
					}}
					onKeyDown={(e) => {
						if (e.isComposing || e.keyCode === 229) return
						if (e.key === 'Enter') {
							e.preventDefault()
							props.onSubmit()
						}
					}}
				/>
				<button
					type="button"
					onClick={inc}
					disabled={props.disabled || props.value >= props.max}
					aria-label={`Increase ${props.label.toLowerCase()}`}
					class={cn(
						'grid place-items-center shrink-0 h-full text-muted-foreground hover:text-foreground hover:bg-white/[0.07] rounded-r-lg transition-colors disabled:opacity-30 disabled:pointer-events-none',
						props.compact ? 'w-6' : 'w-7',
						focusRing,
					)}
				>
					<Plus class="size-3" aria-hidden="true" />
				</button>
			</div>
		</div>
	)
}

function CompactSwitch(props: { checked: boolean; label: string; onChange: (v: boolean) => void }): JSX.Element {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={props.checked ? 'true' : 'false'}
			onClick={() => {
				playActionTick(appStore.getState().soundEnabled)
				props.onChange(!props.checked)
			}}
			class={cn('inline-flex items-center gap-2 text-[11.5px] text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0 rounded-md py-0.5', focusRing)}
		>
			<span
				aria-hidden="true"
				class={cn(
					'relative h-4 w-7 rounded-full transition-colors duration-200 ring-1 ring-white/10',
					props.checked ? 'bg-primary' : 'bg-white/12',
				)}
				style={props.checked ? 'background: var(--tint-signal)' : undefined}
			>
				<span
					class={cn(
						'absolute left-0.5 top-1/2 size-3 -translate-y-1/2 rounded-full transition-transform duration-200',
						props.checked ? 'translate-x-3 bg-primary-foreground' : 'translate-x-0 bg-foreground/85',
					)}
				></span>
			</span>
			<span>{props.label}</span>
		</button>
	)
}

export interface WidgetFocusTimerProps {
	/** `hero` fills the Quest Hub card; `tile` fits the 2-row bento grid tile. */
	variant?: 'tile' | 'hero'
	/** Optional callback rendered as a quiet "Full Studio" link in hero mode. */
	onOpenStudio?: () => void
	/** Forwarded by the platform widget dispatcher. */
	type?: string
}

export default function WidgetFocusTimer(props: WidgetFocusTimerProps): JSX.Element {
	const isHero = () => props.variant === 'hero'
	const idPrefix = () => (isHero() ? 'pomo-hero' : 'pomo-tile')

	// Catch up a running break immediately if the browser tab wakes from sleep.
	onSettled(() => {
		const onWake = () => {
			if (document.visibilityState === 'visible') tickBreak()
		}
		document.addEventListener('visibilitychange', onWake)
		window.addEventListener('focus', onWake)
		return () => {
			document.removeEventListener('visibilitychange', onWake)
			window.removeEventListener('focus', onWake)
		}
	})

	// --- Inline interval editor state -------------------------------------------
	const [editing, setEditing] = createSignal(false)
	const [draftFocus, setDraftFocus] = createSignal<number>(FOCUS_LIMITS.focus.fallback)
	const [draftShort, setDraftShort] = createSignal<number>(FOCUS_LIMITS.shortBreak.fallback)
	const [draftLong, setDraftLong] = createSignal<number>(FOCUS_LIMITS.longBreak.fallback)
	const [draftRounds, setDraftRounds] = createSignal<number>(FOCUS_LIMITS.rounds.fallback)
	const [draftAutoBreak, setDraftAutoBreak] = createSignal(true)
	const [draftAutoFocus, setDraftAutoFocus] = createSignal(false)

	function openEditor(): void {
		playActionTick(appStore.getState().soundEnabled)
		const s = appStore.getState()
		setDraftFocus(s.focusLenMin)
		setDraftShort(breakMinFor(focusStudio.mode, 'short'))
		setDraftLong(focusStudio.longBreakMin)
		setDraftRounds(focusStudio.roundsBeforeLongBreak)
		setDraftAutoBreak(focusStudio.autoStartBreak)
		setDraftAutoFocus(focusStudio.autoStartFocus)
		setEditing(true)
	}

	function closeEditor(): void {
		setEditing(false)
	}

	function saveEditor(): void {
		const s = appStore.getState()
		const focusMin = s.focusRunning
			? s.focusLenMin
			: clamp(draftFocus(), FOCUS_LIMITS.focus.min, FOCUS_LIMITS.focus.max)
		const shortBreakMin = clamp(draftShort(), FOCUS_LIMITS.shortBreak.min, FOCUS_LIMITS.shortBreak.max)
		const longBreakMin = clamp(draftLong(), FOCUS_LIMITS.longBreak.min, FOCUS_LIMITS.longBreak.max)
		const roundsBeforeLongBreak = clamp(draftRounds(), FOCUS_LIMITS.rounds.min, FOCUS_LIMITS.rounds.max)
		applyPomodoroSettings({
			focusMin,
			shortBreakMin,
			longBreakMin,
			roundsBeforeLongBreak,
			autoStartBreak: draftAutoBreak(),
			autoStartFocus: draftAutoFocus(),
		})
		playActionTick(appStore.getState().soundEnabled)
		setEditing(false)
		toast('Pomodoro intervals saved', {
			description: `${focusMin}m focus · ${shortBreakMin}m break · ${longBreakMin}m long break (every ${roundsBeforeLongBreak})`,
		})
	}

	function restoreDefaults(): void {
		playActionTick(appStore.getState().soundEnabled)
		resetPomodoroDefaults()
		setDraftFocus(appStore.getState().focusLenMin)
		setDraftShort(FOCUS_LIMITS.shortBreak.fallback)
		setDraftLong(FOCUS_LIMITS.longBreak.fallback)
		setDraftRounds(FOCUS_LIMITS.rounds.fallback)
		setDraftAutoBreak(true)
		setDraftAutoFocus(false)
		toast('Pomodoro defaults restored', { description: '25m focus · 5m break · 15m long break.' })
	}

	// --- Derived timer state ----------------------------------------------------
	const inBreak = createMemo(() => focusStudio.break.lenMs > 0)
	const breakKind = createMemo(() => focusStudio.break.kind)
	const activePhase = createMemo<PhaseId>(() => {
		if (!inBreak()) return 'focus'
		return breakKind() === 'long' ? 'long' : 'short'
	})

	const activePreset = createMemo(() => presetFor(focusStudio.mode, app.focusLenMin, focusStudio.customBreakMin))
	const shortBreakMin = createMemo(() => activePreset().breakMin)
	const longBreakMin = createMemo(() => focusStudio.longBreakMin)
	const rounds = createMemo(() => focusStudio.roundsBeforeLongBreak)

	const focusTotalSec = createMemo(() => Math.max(1, app.focusLenMin * 60))
	const breakTotalSec = createMemo(() => Math.max(1, Math.round(focusStudio.break.lenMs / 1000)))
	const breakLeftSec = createMemo(() =>
		breakRemainingSec({
			running: focusStudio.break.running,
			lenMs: focusStudio.break.lenMs,
			accumMs: focusStudio.break.accumMs,
			lastAt: focusStudio.break.lastAt,
		}),
	)

	const isRunning = createMemo(() => (inBreak() ? focusStudio.break.running : app.focusRunning))
	const isPartiallyElapsed = createMemo(() => {
		if (inBreak()) return focusStudio.break.accumMs > 0 || (focusStudio.break.running && breakLeftSec() < breakTotalSec())
		return app.focusLeft < focusTotalSec()
	})

	const displaySec = createMemo(() => (inBreak() ? breakLeftSec() : Math.max(0, app.focusLeft)))
	const clock = createMemo(() => formatClock(displaySec()))

	const ringPct = createMemo(() => {
		if (inBreak()) {
			const total = breakTotalSec()
			return total > 0 ? Math.max(0, Math.min(1, 1 - breakLeftSec() / total)) : 0
		}
		return Math.max(0, Math.min(1, 1 - app.focusLeft / focusTotalSec()))
	})

	const ringStatus = createMemo(() => {
		if (inBreak()) {
			const label = breakKind() === 'long' ? 'Long break' : 'Break'
			if (focusStudio.break.running) return label
			return focusStudio.break.accumMs > 0 ? 'Paused' : `${label} ready`
		}
		if (app.focusRunning) return 'Focusing'
		return app.focusLeft < focusTotalSec() ? 'Paused' : 'Focus'
	})

	const primaryLabel = createMemo(() => {
		if (inBreak()) {
			if (focusStudio.break.running) return 'Pause'
			return focusStudio.break.accumMs > 0 ? 'Resume' : 'Start break'
		}
		if (app.focusRunning) return 'Pause'
		return app.focusLeft < focusTotalSec() ? 'Resume' : 'Start'
	})

	const cycleSlots = createMemo(() => Array.from({ length: rounds() }, (_, i) => i))
	const completedInCycle = createMemo(() => {
		const r = rounds()
		const mod = app.focusSessionsToday % r
		// While taking the earned long break, keep the completed cycle bar full.
		if (inBreak() && breakKind() === 'long' && app.focusSessionsToday > 0 && mod === 0) return r
		return mod
	})
	const currentRound = createMemo(() => Math.min(rounds(), completedInCycle() + (inBreak() ? 0 : 1)) || 1)

	const nextBreakKind = createMemo(() => nextBreakKindFor(app.focusSessionsToday, rounds(), true))
	const nextBreakMin = createMemo(() => (nextBreakKind() === 'long' ? longBreakMin() : shortBreakMin()))
	const expectedXp = createMemo(() => Math.max(10, Math.round(app.focusLenMin * 1.5 * streakMultiplierFor(app.streak))))

	// --- Timer handlers ---------------------------------------------------------
	function handlePhaseSelect(phase: PhaseId): void {
		if (phase === activePhase() || app.focusRunning) return
		playActionTick(appStore.getState().soundEnabled)
		if (phase === 'focus') {
			skipBreak()
		} else {
			enterBreak(phase, false)
		}
	}

	function handlePrimary(): void {
		playActionTick(appStore.getState().soundEnabled)
		if (inBreak()) {
			if (focusStudio.break.running) pauseBreak()
			else resumeBreak()
		} else {
			if (app.focusRunning) appStore.getState().pauseFocus()
			else appStore.getState().startFocus()
		}
	}

	function handleReset(): void {
		playActionTick(appStore.getState().soundEnabled)
		if (inBreak()) resetBreak()
		else appStore.getState().resetFocus()
	}

	function handleSkip(): void {
		playActionTick(appStore.getState().soundEnabled)
		skipToNextPhase()
	}

	function handlePreset(id: Exclude<FocusModeId, 'custom'>): void {
		if (app.focusRunning) return
		playActionTick(appStore.getState().soundEnabled)
		selectMode(id)
	}

	const renderRing = (size: number, stroke: number, clockCls: string, statusCls: string, ticks?: number) => (
		<div
			role="progressbar"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.round(ringPct() * 100)}
			aria-label={`${ringStatus()} — ${clock()} remaining`}
			class="shrink-0"
		>
			<ProgressRing
				value={ringPct()}
				size={size}
				stroke={stroke}
				ticks={ticks}
				trackClass={inBreak() ? 'text-white/14' : 'text-white/[0.09]'}
				valueClass={inBreak() ? 'text-white/75' : !isRunning() && isPartiallyElapsed() ? 'text-white/60' : undefined}
				glow={!inBreak() && isRunning()}
			>
				<div class="text-center px-2 select-none">
					<span class={cn('block font-mono tabular-nums tracking-[-0.03em] leading-none text-foreground', clockCls)}>
						{clock()}
					</span>
					<span class={cn('block font-mono uppercase tracking-[0.1em] text-muted-foreground leading-tight mt-1.5', statusCls)} aria-live="polite">
						{ringStatus()}
					</span>
				</div>
			</ProgressRing>
		</div>
	)

	return (
		<div class="@container flex flex-col h-full min-w-0">
			<Show
				when={editing()}
				fallback={
					<div class={cn('flex flex-col h-full min-w-0', isHero() ? 'gap-4' : 'gap-2.5')}>
						{/* Header */}
						<div class="flex items-start justify-between gap-2 min-w-0 shrink-0">
							<div class="flex items-center gap-2 min-w-0">
								<Show when={!isHero()}>
									<Timer class="size-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
								</Show>
								<div class="min-w-0">
									<Show when={isHero()}>
										<p class="kicker mb-1">Focus Instrument</p>
									</Show>
									<h3
										class={cn(
											'font-heading tracking-tight truncate pr-0.5 leading-tight',
											isHero()
												? 'text-[17px] font-semibold text-foreground'
												: 'text-[12.5px] font-semibold text-foreground/90',
										)}
									>
										Pomodoro Timer
									</h3>
								</div>
								<Show when={!isHero()}>
									<span class="hidden @min-[420px]:inline text-muted-foreground/45 text-xs" aria-hidden="true">·</span>
									<span class="hidden @min-[420px]:inline font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
										R{currentRound()}/{rounds()}
									</span>
								</Show>
							</div>

							<div class="flex items-center gap-1.5 shrink-0">
								<Show when={!isHero()}>
									<span class="hidden @min-[360px]:inline font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
										{app.focusSessionsToday} done
									</span>
								</Show>
								<button
									type="button"
									onClick={openEditor}
									aria-expanded="false"
									aria-label="Customize Pomodoro intervals"
									title="Customize work and break intervals"
									class={cn(
										'inline-flex items-center gap-1.5 rounded-[7px] transition-colors duration-150 whitespace-nowrap shrink-0',
										isHero() ? 'px-2.5 py-1.5 text-[12px] font-medium btn-surface-cta' : 'grid place-items-center size-7 bg-white/[0.05] text-muted-foreground hover:text-foreground hover:bg-white/[0.1]',
										focusRing,
									)}
								>
									<SlidersHorizontal class="size-3 shrink-0" aria-hidden="true" />
									<Show when={isHero()}>
										<span>Intervals</span>
									</Show>
								</button>
								<Show when={isHero() && props.onOpenStudio}>
									<button
										type="button"
										onClick={() => props.onOpenStudio?.()}
										class={cn(
											'inline-flex items-center gap-0.5 text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0 rounded-[6px] px-1.5 py-1',
											focusRing,
										)}
									>
										<span>Studio</span>
										<ChevronRight class="size-3.5 shrink-0" aria-hidden="true" />
									</button>
								</Show>
							</div>
						</div>

						{/* Hero variant: crisp segmented phase selector */}
						<Show when={isHero()}>
							<div
								role="group"
								aria-label="Pomodoro phase"
								class="grid grid-cols-3 gap-0.5 rounded-[8px] bg-white/[0.03] ring-1 ring-inset ring-white/[0.08] p-0.5 shrink-0"
							>
								<For each={PHASES}>
									{(p) => {
										const active = () => activePhase() === p.id
										return (
											<button
												type="button"
												disabled={app.focusRunning && !active()}
												aria-pressed={active() ? 'true' : 'false'}
												onClick={() => handlePhaseSelect(p.id)}
												class={cn(
													'rounded-[6px] px-2 py-1.5 text-[12px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed',
													active()
														? 'font-semibold text-foreground bg-white/[0.13] shadow-[inset_0_1px_0_oklch(1_0_0/0.15)]'
														: 'text-muted-foreground hover:text-foreground',
													focusRing,
												)}
											>
												<span class="hidden @min-[340px]:inline">{p.label}</span>
												<span class="@min-[340px]:hidden">{p.shortLabel}</span>
											</button>
										)
									}}
								</For>
							</div>
						</Show>

						{/* Main clock + controls */}
						<div
							class={cn(
								'flex-1 min-h-0 flex items-center min-w-0',
								isHero()
									? 'flex-col @min-[360px]:flex-row justify-center gap-5 py-1'
									: 'flex-col @min-[320px]:flex-row justify-center gap-2 @min-[320px]:gap-4',
							)}
						>
							<Show
								when={isHero()}
								fallback={
									<>
										<div class="hidden @min-[320px]:block shrink-0">
											{renderRing(116, 4, 'text-[20px] font-semibold', 'text-[9.5px]', 60)}
										</div>
										<div class="@min-[320px]:hidden shrink-0">
											{renderRing(80, 4.5, 'text-[15px] font-semibold', 'text-[9px]', 24)}
										</div>
									</>
								}
							>
								{renderRing(148, 4.5, 'text-[25px] font-semibold', 'text-[10px]', 60)}
							</Show>

							<div
								class={cn(
									'flex-1 min-w-0 w-full flex flex-col justify-center',
									isHero() ? 'gap-3.5' : 'gap-2',
								)}
							>
								{/* Tile variant: inline phase switcher beside the ring */}
								<Show when={!isHero()}>
									<div
										role="group"
										aria-label="Pomodoro phase"
										class="grid grid-cols-3 gap-0.5 rounded-lg surface-well p-0.5"
									>
										<For each={PHASES}>
											{(p) => {
												const active = () => activePhase() === p.id
												return (
													<button
														type="button"
														disabled={app.focusRunning && !active()}
														aria-pressed={active() ? 'true' : 'false'}
														onClick={() => handlePhaseSelect(p.id)}
														class={cn(
															'rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed',
															active() ? 'font-semibold text-foreground ring-1 ring-white/15' : 'text-muted-foreground hover:text-foreground',
															focusRing,
														)}
														style={
															active()
																? inBreak()
																	? 'background: oklch(0.92 0 0 / 13%)'
																	: 'background: color-mix(in oklch, var(--tint-signal) 18%, transparent)'
																: undefined
														}
													>
														{p.shortLabel}
													</button>
												)
											}}
										</For>
									</div>
								</Show>

								{/* Primary playback controls */}
								<div
									class={cn(
										'flex items-center gap-2',
										!isHero() && 'justify-center @min-[320px]:justify-start',
									)}
								>
									<button
										type="button"
										onClick={handlePrimary}
										class={cn(
											'inline-flex items-center justify-center gap-1.5 rounded-[7px] font-semibold whitespace-nowrap shrink-0',
											isHero() ? 'px-4 py-2 text-[12.5px] h-9 min-w-[108px]' : 'px-3.5 text-xs h-8 min-w-[92px]',
											isHero() && !isRunning() ? 'btn-instrument' : 'btn-tint-solid',
											focusRing,
										)}
										style={
											(!isHero() || isRunning()) && inBreak()
												? 'background: oklch(0.92 0 0); color: oklch(0.12 0 0)'
												: undefined
										}
									>
										<Show when={isRunning()} fallback={<Play class="size-3.5 fill-current shrink-0" aria-hidden="true" />}>
											<Pause class="size-3.5 fill-current shrink-0" aria-hidden="true" />
										</Show>
										<span>{primaryLabel()}</span>
									</button>

									<button
										type="button"
										onClick={handleReset}
										aria-label={inBreak() ? 'Reset break timer' : 'Reset focus timer'}
										title="Reset current phase"
										class={cn(
											'grid place-items-center rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-muted-foreground hover:text-foreground transition-colors shrink-0',
											isHero() ? 'size-9' : 'size-8',
											focusRing,
										)}
									>
										<RotateCcw class="size-3.5" aria-hidden="true" />
									</button>

									<button
										type="button"
										onClick={handleSkip}
										aria-label={inBreak() ? 'Skip break and return to focus' : 'Skip to break'}
										title={inBreak() ? 'Skip break' : 'Jump to break (no XP awarded)'}
										class={cn(
											'grid place-items-center rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-muted-foreground hover:text-foreground transition-colors shrink-0',
											isHero() ? 'size-9' : 'size-8',
											focusRing,
										)}
									>
										<SkipForward class="size-3.5" aria-hidden="true" />
									</button>
								</div>

								{/* Quick Pomodoro rhythm presets */}
								<div
									class={cn(
										'flex items-center gap-1.5 flex-wrap',
										!isHero() && 'hidden @min-[320px]:flex',
									)}
									role="group"
									aria-label="Interval presets"
								>
									<For each={QUICK_PRESETS}>
										{(preset) => {
											const active = () => focusStudio.mode === preset.id
											return (
												<button
													type="button"
													disabled={app.focusRunning}
													aria-pressed={active() ? 'true' : 'false'}
													title={preset.name}
													onClick={() => handlePreset(preset.id)}
													class={cn(
														'rounded-md font-mono text-[11.5px] font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed',
														isHero() ? 'px-2.5 py-1' : 'px-2 py-0.5 text-[11px]',
														active()
															? 'bg-white/[0.15] text-foreground ring-1 ring-white/25'
															: 'bg-white/[0.05] text-muted-foreground hover:text-foreground hover:bg-white/[0.1]',
														focusRing,
													)}
												>
													{preset.label}
												</button>
											)
										}}
									</For>
									<Show when={focusStudio.mode === 'custom'}>
										<button
											type="button"
											onClick={openEditor}
											aria-pressed="true"
											title="Edit custom intervals"
											class={cn(
												'rounded-md font-mono text-[11.5px] font-medium tabular-nums bg-white/[0.15] text-foreground ring-1 ring-white/25 hover:bg-white/[0.2] transition-colors whitespace-nowrap shrink-0',
												isHero() ? 'px-2.5 py-1' : 'px-2 py-0.5 text-[11px]',
												focusRing,
											)}
										>
											{app.focusLenMin}/{shortBreakMin()}
										</button>
									</Show>
									<Show when={isHero()}>
										<span class="hidden @min-[420px]:inline ml-auto text-[12px] text-muted-foreground tabular-nums whitespace-nowrap">
											{app.focusSessionsToday} done today
										</span>
									</Show>
								</div>

								{/* Cycle progress bars */}
								<div class={cn('flex flex-col gap-1.5', !isHero() && 'hidden @min-[320px]:flex')}>
									<div
										class="flex items-center gap-1.5"
										aria-label={`Cycle progress: ${completedInCycle()} of ${rounds()} focus sessions completed`}
									>
										<For each={cycleSlots()}>
											{(idx) => {
												const done = () => idx < completedInCycle()
												const isCurrent = () => !inBreak() && idx === completedInCycle()
												return (
													<span
														aria-hidden="true"
														class={cn(
															'h-1 flex-1 rounded-[2px] transition-colors duration-200',
															done()
																? 'bg-primary'
																: isCurrent()
																	? 'bg-white/32'
																	: 'bg-white/10',
														)}
														style={done() ? 'background: var(--tint-signal)' : undefined}
													></span>
												)
											}}
										</For>
									</div>
									<div class="flex items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground tabular-nums min-w-0">
										<Show
											when={isHero()}
											fallback={
												<span class="truncate">
													{inBreak()
														? `Next: ${app.focusLenMin}m focus`
														: `Next: ${nextBreakMin()}m ${nextBreakKind() === 'long' ? 'long break' : 'break'}`}
													{' · '}
													{app.focusLenMin}/{shortBreakMin()}m
												</span>
											}
										>
											<span class="truncate">
												<span class="hidden @min-[390px]:inline">Round {currentRound()} of {rounds()}</span>
												<span class="@min-[390px]:hidden">R{currentRound()}/{rounds()}</span>
												{' · '}
												{app.focusLenMin}/{shortBreakMin()}/{longBreakMin()}m
											</span>
											<span class="@min-[420px]:hidden shrink-0 whitespace-nowrap">
												{app.focusSessionsToday} done
											</span>
										</Show>
									</div>
								</div>
							</div>
						</div>

						{/* Narrow tile compact metadata line */}
						<Show when={!isHero()}>
							<p class="@min-[320px]:hidden text-center font-mono text-[10.5px] text-muted-foreground tabular-nums truncate shrink-0">
								R{currentRound()}/{rounds()} · {app.focusLenMin}/{shortBreakMin()}m · {app.focusSessionsToday} done
							</p>
						</Show>

						{/* Hero footer hairline */}
						<Show when={isHero()}>
							<div class="flex items-center justify-between gap-2 border-t border-white/[0.075] pt-3 font-mono text-[11px] text-muted-foreground tabular-nums shrink-0 min-w-0">
								<span class="truncate">
									{inBreak()
										? `Next: ${app.focusLenMin}m focus · step away and reset`
										: `Next: ${nextBreakMin()}m ${nextBreakKind() === 'long' ? 'long break' : 'break'} · +${expectedXp()} XP`}
								</span>
								<span class="hidden @min-[400px]:inline shrink-0 whitespace-nowrap">
									{focusStudio.autoStartBreak ? 'Auto-break on' : 'Manual breaks'}
								</span>
							</div>
						</Show>
					</div>
				}
			>
				{/* Inline Interval Customization View */}
				<div
					class={cn('flex flex-col h-full min-w-0 overflow-y-auto scroll-thin', isHero() ? 'gap-4' : 'gap-2.5')}
					onKeyDown={(e) => {
						if (e.key === 'Escape') {
							e.stopPropagation()
							closeEditor()
						}
					}}
				>
					<div class="flex items-center justify-between gap-2 shrink-0">
						<div class="flex items-center gap-2 min-w-0">
							<SlidersHorizontal class={cn('shrink-0', isHero() ? 'size-4 text-primary' : 'size-3.5 text-muted-foreground')} aria-hidden="true" />
							<h3 class={cn('font-heading tracking-tight truncate', isHero() ? 'text-[16px] font-semibold text-foreground' : 'text-[12.5px] font-semibold text-foreground/90')}>
								Timer Intervals
							</h3>
						</div>
						<button
							type="button"
							onClick={closeEditor}
							aria-label="Close interval settings"
							class={cn(
								'grid place-items-center size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors shrink-0',
								focusRing,
							)}
						>
							<X class="size-3.5" aria-hidden="true" />
						</button>
					</div>

					<div
						class={cn(
							'grid gap-2.5',
							isHero() ? 'grid-cols-2' : 'grid-cols-2 @min-[400px]:grid-cols-4 gap-2',
						)}
					>
						<IntervalStepper
							id={`${idPrefix()}-focus`}
							label="Focus"
							unit="min"
							value={draftFocus()}
							min={FOCUS_LIMITS.focus.min}
							max={FOCUS_LIMITS.focus.max}
							step={5}
							disabled={app.focusRunning}
							compact={!isHero()}
							onChange={setDraftFocus}
							onSubmit={saveEditor}
						/>
						<IntervalStepper
							id={`${idPrefix()}-short`}
							label="Short break"
							unit="min"
							value={draftShort()}
							min={FOCUS_LIMITS.shortBreak.min}
							max={FOCUS_LIMITS.shortBreak.max}
							step={1}
							compact={!isHero()}
							onChange={setDraftShort}
							onSubmit={saveEditor}
						/>
						<IntervalStepper
							id={`${idPrefix()}-long`}
							label="Long break"
							unit="min"
							value={draftLong()}
							min={FOCUS_LIMITS.longBreak.min}
							max={FOCUS_LIMITS.longBreak.max}
							step={5}
							compact={!isHero()}
							onChange={setDraftLong}
							onSubmit={saveEditor}
						/>
						<IntervalStepper
							id={`${idPrefix()}-rounds`}
							label="Rounds"
							unit="cycle"
							value={draftRounds()}
							min={FOCUS_LIMITS.rounds.min}
							max={FOCUS_LIMITS.rounds.max}
							step={1}
							compact={!isHero()}
							onChange={setDraftRounds}
							onSubmit={saveEditor}
						/>
					</div>

					<div class="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
						<CompactSwitch checked={draftAutoBreak()} label="Auto-start breaks" onChange={setDraftAutoBreak} />
						<CompactSwitch checked={draftAutoFocus()} label="Auto-start focus" onChange={setDraftAutoFocus} />
					</div>

					<Show when={app.focusRunning && isHero()}>
						<p class="text-[11.5px] text-muted-foreground">
							Pause or reset the running session to change the focus duration.
						</p>
					</Show>

					<div class="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 shrink-0">
						<button
							type="button"
							onClick={restoreDefaults}
							class={cn(
								'text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0 rounded-md px-1 py-1',
								focusRing,
							)}
						>
							Defaults
						</button>
						<div class="flex items-center gap-2 shrink-0">
							<button
								type="button"
								onClick={closeEditor}
								class={cn(
									'rounded-lg bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0',
									focusRing,
								)}
							>
								Cancel
							</button>
							<button
								type="button"
								onClick={saveEditor}
								class={cn(
									'rounded-lg px-3.5 py-1.5 text-[12px] font-semibold elev-1 transition-transform hover:scale-[1.01] active:scale-[0.98] whitespace-nowrap shrink-0',
									focusRing,
								)}
								style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
							>
								Save
							</button>
						</div>
					</div>
				</div>
			</Show>
		</div>
	)
}
