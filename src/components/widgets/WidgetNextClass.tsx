import { createMemo, createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { toast } from '@/lib/toast'
import Header from './Header'
import { cn } from '@/lib/utils'
import { CalendarClock, ChevronLeft, ChevronRight } from '@/components/icons'

export default function WidgetNextClass(): JSX.Element {
        const upcoming = createMemo(() => app.liveSessions.filter((l) => !l.isLive))
        const live = createMemo(() => app.liveSessions.find((l) => l.isLive))
        const list = createMemo(() => (live() ? [live()!, ...upcoming()] : upcoming()))
        const cur = createMemo(() =>
                list().length ? list()[((app.nextClassIdx % list().length) + list().length) % list().length] : undefined
        )
        const [remindedFor, setRemindedFor] = createSignal<string | null>(null)

        // Cold-boot guard: before the catalog hydrates, liveSessions is [] and cur
        // is undefined (a fresh install / cleared storage would otherwise crash on
        // cur.subject). Render a quiet placeholder until hydration arrives.
        function remind() {
                const c = cur()
                if (!c) return
                // PORT-NOTE: svelte-sonner's toast.success → toast(msg, { description }).
                toast('Reminder set', {
                        description: `${c.subject} · ${c.topic} — in ${c.startsInHours}h`,
                })
                app.pushNotification({
                        kind: 'live',
                        title: 'Class reminder set',
                        body: `${c.subject} — ${c.topic} · starts in ${c.startsInHours}h`,
                        tab: 'learning',
                })
                setRemindedFor(c.id)
        }

        return (
                <Show
                        when={cur()}
                        fallback={
                                <div class="flex flex-col h-full">
                                        <Header title="Next Class" icon={<CalendarClock class="size-3.5" aria-hidden="true" />} />
                                        <div class="flex-1 min-h-[64px] space-y-2 mt-1" aria-busy="true" aria-live="polite">
                                                <div class="h-3.5 w-2/3 rounded bg-white/10 animate-pulse"></div>
                                                <div class="h-3 w-1/2 rounded bg-white/5 animate-pulse"></div>
                                                <div class="h-3 w-1/3 rounded bg-white/5 animate-pulse"></div>
                                        </div>
                                </div>
                        }
                >
                        {(c) => (
                                <div class="flex flex-col h-full">
                                        <Header
                                                title="Next Class"
                                                icon={<CalendarClock class="size-3.5" aria-hidden="true" />}
                                                action={
                                                        <div class="flex items-center gap-0.5">
                                                                <button
                                                                        onClick={() => app.cycleNextClass(-1)}
                                                                        class="grid place-items-center size-6 rounded-md bg-white/5 text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
                                                                        aria-label="Previous session"
                                                                >
                                                                        <ChevronLeft class="size-3" aria-hidden="true" />
                                                                </button>
                                                                <button
                                                                        onClick={() => app.cycleNextClass(1)}
                                                                        class="grid place-items-center size-6 rounded-md bg-white/5 text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
                                                                        aria-label="Next session"
                                                                >
                                                                        <ChevronRight class="size-3" aria-hidden="true" />
                                                                </button>
                                                        </div>
                                                }
                                        />
                                        <p class="flex items-center gap-2 font-heading text-sm font-semibold mt-1.5 text-foreground">
                                                <span
                                                        class="size-2 rounded-full shrink-0"
                                                        style={`background: ${app.subjects.find((s) => s.name === c().subject)?.color ?? 'var(--tint-signal)'}`}
                                                        aria-hidden="true"
                                                />
                                                <span class="truncate">{c().subject}</span>
                                        </p>
                                        <p class="text-xs text-muted-foreground line-clamp-2 mt-0.5">{c().topic}</p>
                                        <p class="text-[12px] text-muted-foreground/80 mt-1">{c().instructor}</p>
                                        <div class="mt-auto flex items-center justify-between pt-2">
                                                <Show
                                                        when={c().isLive}
                                                        fallback={<span class="text-xs text-muted-foreground tabular">in {c().startsInHours}h 00m</span>}
                                                >
                                                        <span class="flex items-center gap-1.5 text-xs text-foreground font-medium">
                                                                <span class="size-1.5 rounded-full bg-foreground text-foreground live-dot"></span>
                                                                Live now
                                                        </span>
                                                </Show>
                                                <Show
                                                        when={c().isLive}
                                                        fallback={
                                                                <button
                                                                        onClick={remind}
                                                                        class={cn(
                                                                                'rounded-lg px-3 py-1 text-xs font-medium transition-colors',
                                                                                remindedFor() === c().id ? 'bg-white/[0.08] text-foreground' : 'btn-tint-soft'
                                                                        )}
                                                                >
                                                                        {remindedFor() === c().id ? 'Reminder set' : 'Remind'}
                                                                </button>
                                                        }
                                                >
                                                        <button
                                                                onClick={() => {
                                                                        app.setTab('learning')
                                                                }}
                                                                class="rounded-lg btn-tint-soft px-3 py-1 text-xs font-semibold"
                                                        >
                                                                Join
                                                        </button>
                                                </Show>
                                        </div>
                                </div>
                        )}
                </Show>
        )
}
