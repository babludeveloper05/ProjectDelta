import { createEffect, createMemo, createSignal, Show, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { toast } from '@/lib/toast'
import Header from './Header'
import { ProgressRing } from '@/components/ui'
import { cn } from '@/lib/utils'
import { Target, Pencil, Flame } from '@/components/icons'

export default function WidgetDailyGoal(): JSX.Element {
        const [editing, setEditing] = createSignal(false)
        const [draft, setDraft] = createSignal(untrack(() => app.dailyGoalHours))

        // Re-sync the draft when the goal changes underneath (only while closed —
        // adjust-during-render parity with the legacy re-sync).
        createEffect(
                () => ({ goal: app.dailyGoalHours, editing: editing() }),
                (v) => {
                        if (!v.editing) setDraft(v.goal)
                },
        )

        // PORT-NOTE: svelte-sonner's toast.success → toast(msg, { description }).
        function save() {
                const g = Math.round(draft() * 2) / 2
                app.setDailyGoal(g)
                setEditing(false)
                toast(`Daily goal set to ${g}h`, {
                        description: 'Your progress ring now tracks the new target.',
                })
        }

        const pct = createMemo(() => Math.min(1, app.hoursToday / app.dailyGoalHours))
        const goalMet = createMemo(() => app.hoursToday >= app.dailyGoalHours)

        return (
                <Show
                        when={editing()}
                        fallback={
                                <div class="flex flex-col h-full items-center">
                                        <Header
                                                title="Daily Goal"
                                                icon={<Target class="size-3.5" aria-hidden="true" />}
                                                action={
                                                        <button
                                                                onClick={(e) => {
                                                                        e.stopPropagation()
                                                                        setDraft(app.dailyGoalHours)
                                                                        setEditing(true)
                                                                }}
                                                                class="grid place-items-center size-6 rounded-md bg-white/[0.05] text-muted-foreground hover:text-foreground hover:bg-white/[0.1] transition-colors"
                                                                aria-label="Edit daily goal"
                                                        >
                                                                <Pencil class="size-3" aria-hidden="true" />
                                                        </button>
                                                }
                                        />
                                        <ProgressRing value={pct()} size={92} stroke={9} class="my-1">
                                                <div class="text-center">
                                                        <span class="font-heading text-xl font-semibold tabular">{Math.round(pct() * 100)}%</span>
                                                </div>
                                        </ProgressRing>
                                        <p class="text-xs text-muted-foreground tabular">
                                                {app.hoursToday}h / {app.dailyGoalHours}h
                                        </p>
                                        <span class="mt-1.5 inline-flex items-center gap-1 text-[12px] text-muted-foreground tabular">
                                                <Flame class="size-3 text-foreground/85" aria-hidden="true" /> {app.streak}-day streak
                                        </span>
                                        <button
                                                onClick={() => app.setTab('learning')}
                                                class={cn(
                                                        'mt-auto w-full rounded-lg py-1.5 text-xs font-medium transition-colors',
                                                        goalMet()
                                                                ? 'btn-tint-soft'
                                                                : 'bg-white/[0.06] ring-1 ring-inset ring-white/[0.08] text-foreground hover:bg-white/[0.11]'
                                                )}
                                        >
                                                {goalMet() ? 'Goal met — keep going' : 'Study Now'}
                                        </button>
                                </div>
                        }
                >
                        <div class="flex flex-col h-full px-1">
                                <p class="text-[12.5px] font-medium text-muted-foreground flex items-center gap-1.5">
                                        <Target class="size-3.5" aria-hidden="true" /> Edit Goal
                                </p>
                                <div class="flex-1 flex flex-col items-center justify-center gap-2">
                                        <span class="font-heading text-3xl font-semibold tabular">
                                                {Math.round(draft() * 10) / 10}
                                                <span class="text-base font-normal text-muted-foreground ml-1">h</span>
                                        </span>
                                        <input
                                                type="range"
                                                min={2}
                                                max={12}
                                                step={0.5}
                                                value={draft()}
                                                onInput={(e) => setDraft(Number(e.currentTarget.value))}
                                                aria-label="Daily goal hours"
                                                class="w-full cursor-pointer"
                                                style="accent-color: var(--tint-signal)"
                                        />
                                        <div class="flex items-center justify-between w-full text-[12px] text-muted-foreground tabular">
                                                <span>2h</span>
                                                <span>12h</span>
                                        </div>
                                </div>
                                <div class="flex items-center gap-1.5">
                                        <button onClick={save} class="flex-1 rounded-lg btn-tint-solid py-1.5 text-[12px] font-medium">Save</button>
                                        <button onClick={() => setEditing(false)} class="flex-1 rounded-lg bg-white/[0.06] ring-1 ring-inset ring-white/[0.08] py-1.5 text-[12px] text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
                                </div>
                        </div>
                </Show>
        )
}
