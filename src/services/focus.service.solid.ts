// ============================================================================
// FOCUS SERVICE — the studio & Pomodoro layer around the store's core (§11F).
// ----------------------------------------------------------------------------
// The STORE owns the running focus block (focusLenMin / focusLeft /
// focusRunning + startFocus / pauseFocus / resetFocus / setFocusLen / tickFocus)
// and its completion accounting (hoursToday, heatmap, notification, toast, XP).
// This service adds everything AROUND it without duplicating a single credit:
//
//  - Mode presets (FocusModePreset contract) and persisted Pomodoro interval
//    preferences (short break, long break, rounds before long break, auto-start
//    toggles) stored in `delta:focus:prefs@v1`.
//  - Wall-clock block accounting: ONE module-level `appStore.subscribe` observes
//    every start / pause / resume / reset that flows through the store (from
//    any view — Quest Hub, Telemetry Board widget, Focus Studio) and keeps an
//    open-block ledger of timestamps, so history's actualMin derives from wall
//    clock rather than tick counts.
//  - Break phase (service-owned, NOT the store timer): supports both short and
//    long breaks, staged or auto-started when a focus block completes (long
//    break triggers every N completed sessions today), counted down with
//    accumMs + lastAt so it survives tab switches.
//  - Session history (FocusSessionRecord) persisted through the versioned
//    storage area `delta:focus:sessions@v1`, capped at 100, newest first.
//  - `focus:completed` on the global bus + derived stats for the studio UI.
// ============================================================================
import { createStore, flush } from 'solid-js'
import { appStore, type DeltaState } from '@/state/store'
import { storageArea } from '@/platform/core/storage'
import { deltaBus } from '@/platform/core/event-bus'
import { logger } from '@/platform/core/logger'
import { toast } from '@/lib/toast'
import { playBreakChime } from '@/lib/sound'
import type { FocusModeId, FocusModePreset, FocusSessionRecord } from '@/api/contracts/entities'

const log = logger.scoped('focus-service')

// --- Interval bounds & defaults ------------------------------------------------

export const FOCUS_LIMITS = {
	focus: { min: 1, max: 120, fallback: 25 },
	shortBreak: { min: 1, max: 30, fallback: 5 },
	longBreak: { min: 5, max: 60, fallback: 15 },
	rounds: { min: 2, max: 8, fallback: 4 },
} as const

export type BreakKind = 'short' | 'long'

export interface PomodoroPrefs {
	mode: FocusModeId
	customBreakMin: number
	longBreakMin: number
	roundsBeforeLongBreak: number
	autoStartBreak: boolean
	autoStartFocus: boolean
}

export interface PomodoroSettingsInput {
	focusMin: number
	shortBreakMin: number
	longBreakMin: number
	roundsBeforeLongBreak: number
	autoStartBreak: boolean
	autoStartFocus: boolean
}

// --- Mode presets (contract: FocusModePreset) ----------------------------------

export const FOCUS_PRESETS: FocusModePreset[] = [
	{
		id: 'deep',
		label: 'Deep Work',
		focusMin: 50,
		breakMin: 10,
		description: 'One long immersion block, then a full reset.',
	},
	{
		id: 'standard',
		label: 'Standard',
		focusMin: 25,
		breakMin: 5,
		description: 'The classic pomodoro rhythm.',
	},
	{
		id: 'quick',
		label: 'Quick',
		focusMin: 15,
		breakMin: 3,
		description: 'A short sprint for warm-ups and low-energy days.',
	},
]

export const MODE_LABELS: Record<FocusModeId, string> = {
	deep: 'Deep Work',
	standard: 'Standard',
	quick: 'Quick',
	custom: 'Custom',
}

/** Resolve the live preset for a mode — Custom mirrors the store's focusLenMin
 *  and the user-set break length (1–30) instead of a fixed pair. */
export function presetFor(mode: FocusModeId, focusLenMin: number, customBreakMin: number): FocusModePreset {
	if (mode === 'custom') {
		return {
			id: 'custom',
			label: 'Custom',
			focusMin: clampInt(focusLenMin, FOCUS_LIMITS.focus.min, FOCUS_LIMITS.focus.max),
			breakMin: clampInt(customBreakMin, FOCUS_LIMITS.shortBreak.min, FOCUS_LIMITS.shortBreak.max),
			description: 'Your own mix of block and break.',
		}
	}
	const standard = FOCUS_PRESETS.find((p) => p.id === 'standard')
	return FOCUS_PRESETS.find((p) => p.id === mode) ?? standard ?? presetFor('custom', focusLenMin, customBreakMin)
}

/** Determine whether the next break after the current (or just-completed) focus
 *  session should be a long break. */
export function nextBreakKindFor(sessionsToday: number, rounds: number, includeCurrent: boolean): BreakKind {
	const safeRounds = clampInt(rounds, FOCUS_LIMITS.rounds.min, FOCUS_LIMITS.rounds.max)
	const count = Math.max(0, Math.floor(sessionsToday)) + (includeCurrent ? 1 : 0)
	return count > 0 && count % safeRounds === 0 ? 'long' : 'short'
}

/** Format a whole-second countdown as MM:SS. */
export function formatClock(totalSec: number): string {
	const safe = Math.max(0, Math.floor(totalSec))
	const mm = Math.floor(safe / 60)
	const ss = safe % 60
	return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

/** Compute remaining break seconds from a break state slice. */
export function breakRemainingSec(b: {
	running: boolean
	lenMs: number
	accumMs: number
	lastAt: number | null
}): number {
	if (b.lenMs <= 0) return 0
	const live = b.running && b.lastAt !== null ? Math.max(0, Date.now() - b.lastAt) : 0
	const elapsed = Math.min(b.accumMs + live, b.lenMs)
	return Math.max(0, Math.ceil((b.lenMs - elapsed) / 1000))
}

// --- Session history & preferences (versioned storage areas) -------------------

const HISTORY_CAP = 100
/** Sub-30s blocks are noise (accidental resets), not sessions — dropped. */
const PARTIAL_MIN_MS = 30_000

const historyArea = storageArea<FocusSessionRecord[]>('focus:sessions', 1)
const prefsArea = storageArea<PomodoroPrefs>('focus:prefs', 1)

function isModeId(v: unknown): v is FocusModeId {
	return v === 'deep' || v === 'standard' || v === 'quick' || v === 'custom'
}

function isStoredRecord(v: unknown): v is FocusSessionRecord {
	if (typeof v !== 'object' || v === null) return false
	const r = v as Record<string, unknown>
	return (
		typeof r.id === 'string' &&
		(r.kind === 'focus' || r.kind === 'break') &&
		isModeId(r.mode) &&
		typeof r.startedAt === 'number' &&
		typeof r.endedAt === 'number' &&
		typeof r.plannedMin === 'number' &&
		typeof r.actualMin === 'number' &&
		typeof r.completed === 'boolean'
	)
}

function readInitialPrefs(): PomodoroPrefs {
	const bootLen = appStore.getState().focusLenMin
	const raw = prefsArea.get()
	const customBreakMin =
		raw && typeof raw.customBreakMin === 'number' && Number.isFinite(raw.customBreakMin)
			? clampInt(raw.customBreakMin, FOCUS_LIMITS.shortBreak.min, FOCUS_LIMITS.shortBreak.max)
			: FOCUS_LIMITS.shortBreak.fallback
	const longBreakMin =
		raw && typeof raw.longBreakMin === 'number' && Number.isFinite(raw.longBreakMin)
			? clampInt(raw.longBreakMin, FOCUS_LIMITS.longBreak.min, FOCUS_LIMITS.longBreak.max)
			: FOCUS_LIMITS.longBreak.fallback
	const roundsBeforeLongBreak =
		raw && typeof raw.roundsBeforeLongBreak === 'number' && Number.isFinite(raw.roundsBeforeLongBreak)
			? clampInt(raw.roundsBeforeLongBreak, FOCUS_LIMITS.rounds.min, FOCUS_LIMITS.rounds.max)
			: FOCUS_LIMITS.rounds.fallback
	const autoStartBreak = raw && typeof raw.autoStartBreak === 'boolean' ? raw.autoStartBreak : true
	const autoStartFocus = raw && typeof raw.autoStartFocus === 'boolean' ? raw.autoStartFocus : false

	let mode: FocusModeId
	if (raw && isModeId(raw.mode)) {
		if (raw.mode === 'custom') {
			// Preserve custom pairs such as 25m work / 10m break across reloads.
			mode = 'custom'
		} else {
			const preset = FOCUS_PRESETS.find((p) => p.id === raw.mode)
			mode = preset && preset.focusMin === bootLen ? raw.mode : (FOCUS_PRESETS.find((p) => p.focusMin === bootLen)?.id ?? 'custom')
		}
	} else {
		mode = FOCUS_PRESETS.find((p) => p.focusMin === bootLen)?.id ?? 'custom'
	}

	return { mode, customBreakMin, longBreakMin, roundsBeforeLongBreak, autoStartBreak, autoStartFocus }
}

// --- Service-owned reactive state ----------------------------------------------

const initialPrefs = readInitialPrefs()
const storedHistory = historyArea.get()
const initialHistory: FocusSessionRecord[] = Array.isArray(storedHistory) ? storedHistory.filter(isStoredRecord) : []

export const [focusStudio, setFocusStudio] = createStore({
	/** Active mode preset id (the studio's own slice — the store has none). */
	mode: initialPrefs.mode,
	/** Custom-mode short break length, user-set 1–30 (focus length lives in the
	 *  store's focusLenMin — single source of truth for block length). */
	customBreakMin: initialPrefs.customBreakMin,
	/** Long break length (5–60 min), triggered after `roundsBeforeLongBreak`. */
	longBreakMin: initialPrefs.longBreakMin,
	/** Completed focus sessions per Pomodoro cycle before a long break (2–8). */
	roundsBeforeLongBreak: initialPrefs.roundsBeforeLongBreak,
	/** Whether a break starts counting down automatically when focus finishes. */
	autoStartBreak: initialPrefs.autoStartBreak,
	/** Whether the next focus block starts automatically when a break finishes. */
	autoStartFocus: initialPrefs.autoStartFocus,
	/** Service-owned break countdown (never the store timer). lenMs 0 = no break. */
	break: {
		running: false,
		startedAt: 0,
		lenMs: 0,
		accumMs: 0,
		lastAt: null as number | null,
		mode: initialPrefs.mode as FocusModeId,
		kind: 'short' as BreakKind,
	},
	/** Newest-first session history (focus + break records), capped at 100. */
	history: initialHistory,
})

function persistPrefs(patch?: Partial<PomodoroPrefs>): void {
	prefsArea.set({
		mode: patch?.mode ?? focusStudio.mode,
		customBreakMin: patch?.customBreakMin ?? focusStudio.customBreakMin,
		longBreakMin: patch?.longBreakMin ?? focusStudio.longBreakMin,
		roundsBeforeLongBreak: patch?.roundsBeforeLongBreak ?? focusStudio.roundsBeforeLongBreak,
		autoStartBreak: patch?.autoStartBreak ?? focusStudio.autoStartBreak,
		autoStartFocus: patch?.autoStartFocus ?? focusStudio.autoStartFocus,
	})
}

// --- Open-block ledger (wall-clock accounting) ----------------------------------
// Not reactive on purpose: nothing renders from it — it exists so history can
// derive actualMin from timestamps instead of counting store ticks.

interface OpenBlock {
	mode: FocusModeId
	plannedMin: number
	startedAt: number
	/** Milliseconds the block actually spent RUNNING (pause intervals excluded). */
	accumMs: number
	/** Wall-clock stamp of the last resume; null while paused. */
	lastResumeAt: number | null
}

let block: OpenBlock | null = null
/** Prevents service-initiated `setFocusLen` calls from overwriting explicit custom mode. */
let suppressModeSync = false

// ONE module-level subscription. It sees every focus transition from every
// driver (this page's controls, the dashboard widget, day rollover, restores).
let seen = {
	running: appStore.getState().focusRunning,
	focusLeft: appStore.getState().focusLeft,
	lenMin: appStore.getState().focusLenMin,
	total: appStore.getState().focusSessionsTotal,
}

appStore.subscribe((s) => {
	const totalIncreased = s.focusSessionsTotal > seen.total

	if (totalIncreased && (block !== null || s.focusSessionsTotal === seen.total + 1)) {
		// tickFocus completed a block — the only writer that increments the
		// total. The exact-+1 guard (when no block is open) keeps bulk restores
		// or rehydrations that jump the counter from fabricating sessions.
		handleCompletion(s)
	} else if (seen.running && !s.focusRunning) {
		// Pause or reset-while-running — close the running interval first so the
		// ledger freezes at the moment of the pause.
		if (block && block.lastResumeAt !== null) {
			block.accumMs += Date.now() - block.lastResumeAt
			block.lastResumeAt = null
		}
		// A mid-run reset snaps focusLeft back to full — the open block was
		// abandoned mid-flight, so it logs now as a partial.
		if (block && s.focusLeft !== seen.focusLeft && s.focusLeft === s.focusLenMin * 60) {
			closeBlockAsPartial()
		}
	} else if (!seen.running && s.focusRunning) {
		// Ensure focus and break never run simultaneously.
		if (focusStudio.break.lenMs > 0) {
			finishBreak(false)
		}
		if (block) {
			if (block.lastResumeAt === null) block.lastResumeAt = Date.now()
		} else {
			block = {
				mode: focusStudio.mode,
				plannedMin: s.focusLenMin,
				startedAt: Date.now(),
				accumMs: 0,
				lastResumeAt: Date.now(),
			}
		}
	} else if (!s.focusRunning && block && block.lastResumeAt === null) {
		// Still paused: a changed focusLeft means the block was reset or its
		// length re-planned from elsewhere — either way it is abandoned.
		if (s.focusLeft !== seen.focusLeft) closeBlockAsPartial()
	}

	// Mode honesty for external focusLenMin edits (backup restore, legacy callers).
	if (!suppressModeSync && !s.focusRunning && block === null && s.focusLenMin !== seen.lenMin) {
		const match = FOCUS_PRESETS.find((p) => p.focusMin === s.focusLenMin)
		const mode = match?.id ?? (s.focusLenMin >= 1 ? 'custom' : focusStudio.mode)
		setFocusStudio((d) => {
			d.mode = mode
		})
		persistPrefs({ mode })
	}

	seen = { running: s.focusRunning, focusLeft: s.focusLeft, lenMin: s.focusLenMin, total: s.focusSessionsTotal }
})

// --- Block lifecycle handlers ---------------------------------------------------

function handleCompletion(s: DeltaState): void {
	const plannedMin = block ? block.plannedMin : s.focusLenMin
	const mode: FocusModeId = block ? block.mode : focusStudio.mode
	const startedAt = block ? block.startedAt : Date.now() - plannedMin * 60_000
	logRecord({
		kind: 'focus',
		mode,
		startedAt,
		endedAt: Date.now(),
		plannedMin,
		actualMin: plannedMin,
		completed: true,
	})
	block = null
	deltaBus.emit('focus:completed', { minutes: plannedMin, mode })

	const kind = nextBreakKindFor(s.focusSessionsToday, focusStudio.roundsBeforeLongBreak, false)
	const minutes = breakMinFor(mode, kind)
	const autoStart = focusStudio.autoStartBreak
	log.info(`block completed — ${plannedMin}m ${mode}; ${autoStart ? 'auto-starting' : 'staging'} ${kind} break (${minutes}m)`)
	openBreak(minutes, mode, kind, autoStart)
}

function closeBlockAsPartial(): void {
	if (!block) return
	if (block.lastResumeAt !== null) {
		block.accumMs += Date.now() - block.lastResumeAt
		block.lastResumeAt = null
	}
	const elapsedMs = block.accumMs
	if (elapsedMs >= PARTIAL_MIN_MS) {
		logRecord({
			kind: 'focus',
			mode: block.mode,
			startedAt: block.startedAt,
			endedAt: Date.now(),
			plannedMin: block.plannedMin,
			actualMin: Math.round(elapsedMs / 60_000),
			completed: false,
		})
		log.debug(`partial block closed — ${Math.round(elapsedMs / 60_000)}m of ${block.plannedMin}m`)
	}
	block = null
}

// --- History --------------------------------------------------------------------

function newId(): string {
	try {
		return crypto.randomUUID()
	} catch {
		return `fs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
	}
}

function logRecord(r: Omit<FocusSessionRecord, 'id'>): void {
	const record: FocusSessionRecord = { id: newId(), ...r }
	const next = [record, ...focusStudio.history].slice(0, HISTORY_CAP)
	historyArea.set(next)
	setFocusStudio((d) => {
		d.history = next
	})
}

// --- Break phase (service-owned countdown) ---------------------------------------

let breakTicker: ReturnType<typeof setInterval> | null = null

function startBreakTicker(): void {
	if (breakTicker !== null) return
	breakTicker = setInterval(() => tickBreak(), 1000)
}

function stopBreakTicker(): void {
	if (breakTicker === null) return
	clearInterval(breakTicker)
	breakTicker = null
}

export function breakMinFor(mode: FocusModeId, kind: BreakKind = 'short'): number {
	if (kind === 'long') {
		return clampInt(focusStudio.longBreakMin, FOCUS_LIMITS.longBreak.min, FOCUS_LIMITS.longBreak.max)
	}
	const preset = FOCUS_PRESETS.find((p) => p.id === mode)
	if (preset) return preset.breakMin
	return clampInt(focusStudio.customBreakMin, FOCUS_LIMITS.shortBreak.min, FOCUS_LIMITS.shortBreak.max)
}

function openBreak(breakMin: number, mode: FocusModeId, kind: BreakKind, autoStart: boolean): void {
	finishBreak(false)
	const max = kind === 'long' ? FOCUS_LIMITS.longBreak.max : FOCUS_LIMITS.shortBreak.max
	const min = kind === 'long' ? FOCUS_LIMITS.longBreak.min : FOCUS_LIMITS.shortBreak.min
	const minutes = clampInt(breakMin, min, max)
	const now = Date.now()
	setFocusStudio((d) => {
		d.break = {
			running: autoStart,
			startedAt: autoStart ? now : 0,
			lenMs: minutes * 60_000,
			accumMs: 0,
			lastAt: autoStart ? now : null,
			mode,
			kind,
		}
	})
	if (autoStart) startBreakTicker()
	else stopBreakTicker()
	log.debug(`break ${autoStart ? 'started' : 'staged'} — ${minutes}m ${kind} (${mode})`)
}

function finishBreak(completed: boolean): void {
	const b = focusStudio.break
	if (b.lenMs <= 0) return
	stopBreakTicker()
	const elapsedMs = b.running && b.lastAt !== null ? b.accumMs + (Date.now() - b.lastAt) : b.accumMs
	const wasLong = b.kind === 'long'
	const mode = b.mode
	if (completed || elapsedMs >= PARTIAL_MIN_MS) {
		logRecord({
			kind: 'break',
			mode,
			startedAt: b.startedAt || Date.now() - elapsedMs,
			endedAt: Date.now(),
			plannedMin: Math.round(b.lenMs / 60_000),
			actualMin: Math.round(elapsedMs / 60_000),
			completed,
		})
	}
	setFocusStudio((d) => {
		d.break = { running: false, startedAt: 0, lenMs: 0, accumMs: 0, lastAt: null, mode, kind: 'short' }
	})
	if (completed) {
		const autoFocus = focusStudio.autoStartFocus
		toast(wasLong ? 'Long break complete' : 'Break complete', {
			description: autoFocus ? 'Starting your next focus session.' : 'Ready for your next focus session.',
		})
		playBreakChime(appStore.getState().soundEnabled)
		if (autoFocus && !appStore.getState().focusRunning) {
			flush()
			queueMicrotask(() => {
				if (!appStore.getState().focusRunning && focusStudio.break.lenMs === 0) {
					appStore.getState().startFocus()
				}
			})
		}
	}
}

/** Enter a short or long break phase directly (staged by default, or running). */
export function enterBreak(kind: BreakKind = 'short', autoStart = false): void {
	if (appStore.getState().focusRunning) return
	const mode = focusStudio.mode
	const minutes = breakMinFor(mode, kind)
	const b = focusStudio.break
	if (b.lenMs === minutes * 60_000 && b.kind === kind && b.accumMs === 0) {
		if (autoStart && !b.running) resumeBreak()
		return
	}
	openBreak(minutes, mode, kind, autoStart)
}

/** Reset the current break phase back to its full configured duration. */
export function resetBreak(): void {
	const b = focusStudio.break
	if (b.lenMs <= 0) return
	stopBreakTicker()
	const minutes = breakMinFor(focusStudio.mode, b.kind)
	setFocusStudio((d) => {
		d.break = {
			running: false,
			startedAt: 0,
			lenMs: minutes * 60_000,
			accumMs: 0,
			lastAt: null,
			mode: focusStudio.mode,
			kind: b.kind,
		}
	})
}

/** Advance the break countdown by wall clock. Safe to call any time — a no-op
 *  unless a break is running. Also used on tab wake so a sleeping tab never
 *  desynchronizes the accounting. */
export function tickBreak(): void {
	const b = focusStudio.break
	if (!b.running || b.lastAt === null) return
	const now = Date.now()
	const accumMs = b.accumMs + (now - b.lastAt)
	setFocusStudio((d) => {
		d.break.accumMs = accumMs
		d.break.lastAt = now
	})
	if (accumMs >= b.lenMs) {
		flush()
		finishBreak(true)
	}
}

export function pauseBreak(): void {
	const b = focusStudio.break
	if (!b.running || b.lastAt === null) return
	const accumMs = b.accumMs + (Date.now() - b.lastAt)
	setFocusStudio((d) => {
		d.break.accumMs = accumMs
		d.break.lastAt = null
		d.break.running = false
	})
	stopBreakTicker()
}

export function resumeBreak(): void {
	const b = focusStudio.break
	if (b.running || b.lenMs <= 0 || b.accumMs >= b.lenMs) return
	const now = Date.now()
	setFocusStudio((d) => {
		if (d.break.startedAt === 0) d.break.startedAt = now
		d.break.lastAt = now
		d.break.running = true
	})
	startBreakTicker()
}

/** End the break now — logs as skipped if ≥30s elapsed and returns to focus. */
export function skipBreak(): void {
	finishBreak(false)
}

/** Jump forward to the next phase without awarding unearned focus XP. */
export function skipToNextPhase(): void {
	if (focusStudio.break.lenMs > 0) {
		finishBreak(false)
		return
	}
	const s = appStore.getState()
	const kind = nextBreakKindFor(s.focusSessionsToday, focusStudio.roundsBeforeLongBreak, true)
	if (s.focusRunning || s.focusLeft < s.focusLenMin * 60) {
		s.resetFocus()
	}
	openBreak(breakMinFor(focusStudio.mode, kind), focusStudio.mode, kind, false)
}

// --- Mode & interval actions ----------------------------------------------------

function syncStagedBreakLength(mode: FocusModeId, shortMin: number, longMin: number): void {
	const b = focusStudio.break
	if (b.lenMs <= 0 || b.running || b.accumMs > 0) return
	const targetMin = b.kind === 'long' ? longMin : shortMin
	setFocusStudio((d) => {
		d.break.lenMs = targetMin * 60_000
		d.break.mode = mode
	})
}

function writeFocusLenInternal(min: number): void {
	const s = appStore.getState()
	if (s.focusRunning || s.focusLenMin === min) return
	suppressModeSync = true
	try {
		s.setFocusLen(min)
	} finally {
		suppressModeSync = false
	}
}

/** Select a mode preset. Fixed presets write their focusMin to the store
 *  (never mid-run). */
export function selectMode(id: FocusModeId): void {
	const s = appStore.getState()
	if (s.focusRunning) return
	const preset = FOCUS_PRESETS.find((p) => p.id === id)
	if (id === focusStudio.mode) {
		if (preset) writeFocusLenInternal(preset.focusMin)
		return
	}
	setFocusStudio((d) => {
		d.mode = id
	})
	if (preset) {
		writeFocusLenInternal(preset.focusMin)
		syncStagedBreakLength(id, preset.breakMin, focusStudio.longBreakMin)
	} else {
		syncStagedBreakLength('custom', focusStudio.customBreakMin, focusStudio.longBreakMin)
	}
	persistPrefs({ mode: id })
}

/** Apply a complete set of Pomodoro intervals and auto-start toggles. */
export function applyPomodoroSettings(next: PomodoroSettingsInput): void {
	const s = appStore.getState()
	const focusMin = s.focusRunning
		? s.focusLenMin
		: clampInt(next.focusMin, FOCUS_LIMITS.focus.min, FOCUS_LIMITS.focus.max)
	const shortBreakMin = clampInt(next.shortBreakMin, FOCUS_LIMITS.shortBreak.min, FOCUS_LIMITS.shortBreak.max)
	const longBreakMin = clampInt(next.longBreakMin, FOCUS_LIMITS.longBreak.min, FOCUS_LIMITS.longBreak.max)
	const roundsBeforeLongBreak = clampInt(next.roundsBeforeLongBreak, FOCUS_LIMITS.rounds.min, FOCUS_LIMITS.rounds.max)
	const autoStartBreak = Boolean(next.autoStartBreak)
	const autoStartFocus = Boolean(next.autoStartFocus)

	const matched = FOCUS_PRESETS.find((p) => p.focusMin === focusMin && p.breakMin === shortBreakMin)
	const mode: FocusModeId = matched?.id ?? 'custom'

	setFocusStudio((d) => {
		d.mode = mode
		d.customBreakMin = shortBreakMin
		d.longBreakMin = longBreakMin
		d.roundsBeforeLongBreak = roundsBeforeLongBreak
		d.autoStartBreak = autoStartBreak
		d.autoStartFocus = autoStartFocus
	})
	if (!s.focusRunning) writeFocusLenInternal(focusMin)
	syncStagedBreakLength(mode, shortBreakMin, longBreakMin)
	persistPrefs({
		mode,
		customBreakMin: shortBreakMin,
		longBreakMin,
		roundsBeforeLongBreak,
		autoStartBreak,
		autoStartFocus,
	})
}

/** Restore classic 25/5/15 Pomodoro intervals (4 rounds, auto-start breaks). */
export function resetPomodoroDefaults(): void {
	applyPomodoroSettings({
		focusMin: FOCUS_LIMITS.focus.fallback,
		shortBreakMin: FOCUS_LIMITS.shortBreak.fallback,
		longBreakMin: FOCUS_LIMITS.longBreak.fallback,
		roundsBeforeLongBreak: FOCUS_LIMITS.rounds.fallback,
		autoStartBreak: true,
		autoStartFocus: false,
	})
}

/** Custom-mode focus length — lives in the store's focusLenMin (1–120). */
export function setCustomFocusMin(min: number): void {
	if (!Number.isFinite(min)) return
	const v = clampInt(min, FOCUS_LIMITS.focus.min, FOCUS_LIMITS.focus.max)
	const s = appStore.getState()
	if (s.focusRunning || s.focusLenMin === v) return
	if (focusStudio.mode !== 'custom') {
		setFocusStudio((d) => {
			d.mode = 'custom'
		})
		persistPrefs({ mode: 'custom' })
	}
	writeFocusLenInternal(v)
}

/** Custom-mode short break length, clamped to 1–30. */
export function setCustomBreakMin(min: number): void {
	if (!Number.isFinite(min)) return
	const v = clampInt(min, FOCUS_LIMITS.shortBreak.min, FOCUS_LIMITS.shortBreak.max)
	setFocusStudio((d) => {
		d.customBreakMin = v
	})
	if (focusStudio.mode === 'custom') {
		syncStagedBreakLength('custom', v, focusStudio.longBreakMin)
	}
	persistPrefs({ customBreakMin: v })
}

/** Long break length, clamped to 5–60. */
export function setLongBreakMin(min: number): void {
	if (!Number.isFinite(min)) return
	const v = clampInt(min, FOCUS_LIMITS.longBreak.min, FOCUS_LIMITS.longBreak.max)
	setFocusStudio((d) => {
		d.longBreakMin = v
	})
	syncStagedBreakLength(focusStudio.mode, breakMinFor(focusStudio.mode, 'short'), v)
	persistPrefs({ longBreakMin: v })
}

/** Number of focus sessions before a long break, clamped to 2–8. */
export function setRoundsBeforeLongBreak(rounds: number): void {
	if (!Number.isFinite(rounds)) return
	const v = clampInt(rounds, FOCUS_LIMITS.rounds.min, FOCUS_LIMITS.rounds.max)
	setFocusStudio((d) => {
		d.roundsBeforeLongBreak = v
	})
	persistPrefs({ roundsBeforeLongBreak: v })
}

export function setAutoStartBreak(enabled: boolean): void {
	setFocusStudio((d) => {
		d.autoStartBreak = enabled
	})
	persistPrefs({ autoStartBreak: enabled })
}

export function setAutoStartFocus(enabled: boolean): void {
	setFocusStudio((d) => {
		d.autoStartFocus = enabled
	})
	persistPrefs({ autoStartFocus: enabled })
}

// --- Derived stats (pure — recomputed by the page in a memo) -----------------------

export interface FocusDayPoint {
	key: string
	label: string
	minutes: number
	isToday: boolean
}

export interface FocusStats {
	todayMin: number
	weekMin: number
	/** Average completed block length in minutes (0 when none). */
	avgMin: number
	/** Highest focus-minutes day in the last 30 days (null when none). */
	bestDay: { label: string; minutes: number } | null
	/** Consecutive days with ≥1 completed session, ending today or yesterday. */
	streakDays: number
	/** Last 7 days, oldest first — bars for the mini chart. */
	series: FocusDayPoint[]
}

const DAY_MS = 86_400_000
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

function dayKey(ts: number): string {
	const d = new Date(ts)
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function weekdayOf(ts: number): string {
	const d = new Date(ts)
	return WEEKDAYS[d.getDay()] ?? ''
}

function monthDayOf(ts: number): string {
	const d = new Date(ts)
	return `${MONTHS[d.getMonth()] ?? ''} ${d.getDate()}`
}

export function deriveFocusStats(records: FocusSessionRecord[]): FocusStats {
	const perDay: Record<string, number> = {}
	for (const r of records) {
		if (r.kind !== 'focus') continue
		const k = dayKey(r.endedAt)
		perDay[k] = (perDay[k] ?? 0) + Math.max(0, r.actualMin)
	}

	const now = Date.now()
	const todayKey = dayKey(now)

	const series: FocusDayPoint[] = []
	for (let i = 6; i >= 0; i--) {
		const ts = now - i * DAY_MS
		series.push({
			key: dayKey(ts),
			label: weekdayOf(ts),
			minutes: perDay[dayKey(ts)] ?? 0,
			isToday: i === 0,
		})
	}

	const todayMin = perDay[todayKey] ?? 0
	const weekMin = series.reduce((a, p) => a + p.minutes, 0)

	const completed = records.filter((r) => r.kind === 'focus' && r.completed)
	const avgMin = completed.length
		? Math.round(completed.reduce((a, r) => a + Math.max(0, r.actualMin), 0) / completed.length)
		: 0

	let bestDay: FocusStats['bestDay'] = null
	for (let i = 0; i < 30; i++) {
		const ts = now - i * DAY_MS
		const minutes = perDay[dayKey(ts)] ?? 0
		if (minutes > 0 && (bestDay === null || minutes > bestDay.minutes)) {
			bestDay = { label: monthDayOf(ts), minutes }
		}
	}

	const completedDays: Record<string, boolean> = {}
	for (const r of completed) completedDays[dayKey(r.endedAt)] = true
	let streakDays = 0
	let offset = completedDays[todayKey] === true ? 0 : 1
	while (completedDays[dayKey(now - offset * DAY_MS)] === true) {
		streakDays++
		offset++
	}

	return { todayMin, weekMin, avgMin, bestDay, streakDays, series }
}

// --- helpers ------------------------------------------------------------------------

function clampInt(v: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, Math.round(v)))
}
