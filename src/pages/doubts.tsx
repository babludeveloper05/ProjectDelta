// ============================================================================
// /doubts — the peer Q&A forum (Phase C, rebuild #2 per the user's order).
// Ported faithfully from src/lib/_legacy/pages/doubts.svelte, which already
// carried the full Task 48 thread model. Spec: CONTRACT.md + UI-BRIEF.md.
// ============================================================================
// KEPT FROM LEGACY (must-not-lose): filter pills + full-text search (incl.
// reply text/author), vote rail with per-device toggle, thread expansion
// (slide 180ms) with accepted-answer highlight + asker-only Accept,
// inline reply composer (⌘/Ctrl+Enter, 500-char live counter), compose
// modal with subject pills + validation, answerCount = max(seed, replies).
// PORT-NOTE: svelte-sonner's toast.success → toast(msg, { description }).
import { toast } from '@/lib/toast'
// PORT-NOTE: svelte/transition's slide → CSS animation class on the thread
// wrapper below (rulebook: transitions become mount/unmount + app.css classes).
import { For, Show, createMemo, createSignal, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
        MessageCircleQuestion, Plus, ArrowBigUp, MessageSquare, CheckCircle2,
        Send, X, Clock, ChevronDown, BadgeCheck, CornerDownRight
} from '@/components/icons'
import { GlassCard, Pill, Avatar, EmptyState, SearchInput } from '@/components/ui'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { cn, timeAgo } from '@/lib/utils'
import type { DoubtItem } from '@/data/content/content-types'

const FILTERS = ['All', 'Unresolved', 'Resolved', 'My Doubts']
const MAX_REPLY = 500

export default function DoubtsPage(props?: { embedded?: boolean }): JSX.Element {
        const subjectOptions = createMemo(() => {
                const names = app.subjects.map((s) => s.name)
                return names.length > 0 ? names : ['General']
        })
        const subjectColorMap = createMemo(() => new Map(app.subjects.map((s) => [s.name, s.color] as const)))
        // Doubts live in the persisted store: posts, votes, threads and resolves
        // survive reloads and feed the Doubt Destroyer achievement (doubtsAsked).
        const [filter, setFilter] = createSignal('All')
        const [composing, setComposing] = createSignal(false)
        const [draft, setDraft] = createSignal({ text: '', subject: untrack(() => app.subjects[0]?.name ?? 'General') })
        const [query, setQuery] = createSignal('')

        // Task 48 — thread UI state (local, not persisted): which threads are
        // expanded and the in-progress reply text per doubt.
        const [openThreads, setOpenThreads] = createSignal<Record<string, boolean>>({})
        const [replyDrafts, setReplyDrafts] = createSignal<Record<string, string>>({})

        const list = createMemo(() => {
                let l = app.doubts
                if (filter() === 'Unresolved') l = l.filter((d) => !d.resolved)
                if (filter() === 'Resolved') l = l.filter((d) => d.resolved)
                if (filter() === 'My Doubts') l = l.filter((d) => d.mine)
                const q = query().trim().toLowerCase()
                if (q) {
                        l = l.filter(
                                (d) =>
                                        d.text.toLowerCase().includes(q) ||
                                        d.asker.toLowerCase().includes(q) ||
                                        d.subject.toLowerCase().includes(q) ||
                                        (d.replies ?? []).some((r) => r.text.toLowerCase().includes(q) || r.author.toLowerCase().includes(q))
                        )
                }
                return l
        })

        // Seeded rows carry a pre-thread `answers` count; real rows derive it.
        const answerCount = (d: DoubtItem) => Math.max(d.answers, d.replies?.length ?? 0)

        function toggleThread(id: string) {
                setOpenThreads((o) => ({ ...o, [id]: !o[id] }))
        }

        function sendReply(d: DoubtItem) {
                const text = (replyDrafts()[d.id] ?? '').trim()
                if (!text) return
                appStore.getState().replyDoubt(d.id, text)
                setReplyDrafts((r) => ({ ...r, [d.id]: '' }))
                toast('Reply posted', {
                        description: d.mine ? 'Added to your thread.' : 'The asker can now accept your answer.'
                })
        }

        function onReplyKeydown(d: DoubtItem, e: KeyboardEvent) {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault()
                        sendReply(d)
                }
        }

        function acceptAnswer(d: DoubtItem, replyId: string) {
                appStore.getState().acceptReply(d.id, replyId)
                toast('Answer accepted', { description: 'The doubt is now marked resolved.' })
        }

        function postDoubt() {
                const d = draft()
                if (!d.text.trim()) return
                appStore.getState().addDoubt(d.text, d.subject)
                toast('Doubt posted to the forum', {
                        description: `Doubt Destroyer progress: ${appStore.getState().doubtsAsked}/100 asked`
                })
                setDraft({ text: '', subject: subjectOptions()[0] ?? 'General' })
                setComposing(false)
        }

        return (
                <>
                        <h1 class="sr-only">Doubt Forum</h1>

                        <div class={cn('h-full flex flex-col', !props?.embedded && 'gap-4')}>
                                <div class={cn(
                                        'flex items-center gap-2.5 flex-wrap',
                                        props?.embedded && 'px-4 py-3 border-b border-white/[0.075] bg-white/[0.01] shrink-0',
                                )}>
                                        <div class="inline-flex items-center rounded-[8px] border border-white/[0.08] bg-white/[0.025] p-0.5 flex-wrap">
                                                <For each={FILTERS}>
                                                        {(f) => (
                                                                <button
                                                                        type="button"
                                                                        onClick={() => setFilter(f)}
                                                                        aria-pressed={filter() === f ? 'true' : 'false'}
                                                                        class={cn(
                                                                                'rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap',
                                                                                filter() === f
                                                                                        ? 'bg-white/[0.11] text-foreground'
                                                                                        : 'text-muted-foreground hover:text-foreground',
                                                                        )}
                                                                >
                                                                        {f}
                                                                </button>
                                                        )}
                                                </For>
                                        </div>
                                        <SearchInput value={query()} onInput={setQuery} placeholder="Search doubts, askers…" class="w-full sm:w-56" />
                                        <button onClick={() => setComposing(true)} class="ml-auto flex items-center gap-1.5 rounded-[7px] btn-tint-solid px-3.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap shrink-0">
                                                <Plus class="size-3.5" /> Ask a Doubt
                                        </button>
                                </div>

                                <div class={cn('flex-1 min-h-0 overflow-y-auto scroll-area', !props?.embedded && 'pr-1')}>
                                        <Show
                                                when={list().length === 0}
                                                fallback={
                                                        <div class={cn(
                                                                'divide-y divide-white/[0.075]',
                                                                props?.embedded ? 'w-full' : 'glass rounded-[14px] overflow-hidden',
                                                        )}>
                                                                <For each={list()}>
                                                                        {(d) => {
                                                                                const replies = () => d.replies ?? []
                                                                                const replyLen = () => (replyDrafts()[d.id] ?? '').length
                                                                                return (
                                                                                        <article class={cn(props?.embedded ? 'px-4 py-4' : 'px-4 sm:px-6 py-4', 'hover:bg-white/[0.018] transition-colors')}>
                                                                                                <div class="flex gap-4">
                                                                                                        <div class="flex flex-col items-center gap-1 shrink-0 w-8">
                                                                                                                <button
                                                                                                                        onClick={() => appStore.getState().voteDoubt(d.id)}
                                                                                                                        class={cn(
                                                                                                                                'grid place-items-center size-8 rounded-[7px] border transition-colors',
                                                                                                                                app.votedDoubts[d.id] ? 'bg-primary/15 border-primary/40 text-primary' : 'bg-white/[0.03] border-white/[0.085] text-muted-foreground hover:text-foreground hover:border-white/20'
                                                                                                                        )}
                                                                                                                        aria-label="Upvote"
                                                                                                                        aria-pressed={app.votedDoubts[d.id] ? 'true' : 'false'}
                                                                                                                >
                                                                                                                        <ArrowBigUp class={cn('size-4', app.votedDoubts[d.id] && 'fill-current')} />
                                                                                                                </button>
                                                                                                                <span class={cn('font-mono text-[11px] font-medium tabular', app.votedDoubts[d.id] ? 'text-foreground' : 'text-muted-foreground')}>{d.upvotes}</span>
                                                                                                        </div>
                                                                                                        <div class="min-w-0 flex-1">
                                                                                                                <p class="text-[14.5px] leading-relaxed text-foreground/95">{d.text}</p>
                                                                                                                <div class="flex items-center gap-2.5 mt-2.5 flex-wrap text-[12px] text-muted-foreground">
                                                                                                                        <span class="flex items-center gap-1.5 text-foreground/85 font-medium">
                                                                                                                                <Avatar name={d.asker} size={18} /> {d.asker}
                                                                                                                                <Show when={d.mine}><span class="font-mono text-[10.5px] text-muted-foreground">· You</span></Show>
                                                                                                                        </span>
                                                                                                                        <span aria-hidden="true" class="text-white/20">·</span>
                                                                                                                        <span class="font-medium text-foreground/75" style={subjectColorMap().get(d.subject) ? `color: ${subjectColorMap().get(d.subject)}` : undefined}>{d.subject}</span>
                                                                                                                        <span aria-hidden="true" class="text-white/20">·</span>
                                                                                                                        {/* answers chip → thread toggle */}
                                                                                                                        <button
                                                                                                                                onClick={() => toggleThread(d.id)}
                                                                                                                                class={cn(
                                                                                                                                        'flex items-center gap-1.5 -mx-1 rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] tabular transition-colors hover:text-foreground hover:bg-white/[0.06]',
                                                                                                                                        openThreads()[d.id] && 'text-foreground bg-white/[0.06]'
                                                                                                                                )}
                                                                                                                                aria-expanded={openThreads()[d.id] ? 'true' : 'false'}
                                                                                                                                aria-controls={`thread-${d.id}`}
                                                                                                                        >
                                                                                                                                <MessageSquare class="size-3" /> {answerCount(d)} {answerCount(d) === 1 ? 'answer' : 'answers'}
                                                                                                                                <ChevronDown class={cn('size-3 transition-transform duration-150', openThreads()[d.id] && 'rotate-180')} />
                                                                                                                        </button>
                                                                                                                        <span aria-hidden="true" class="text-white/20">·</span>
                                                                                                                        <span class="flex items-center gap-1 font-mono text-[11px] tabular"><Clock class="size-3" /> {d.hoursAgo === 0 ? 'just now' : `${d.hoursAgo}h ago`}</span>
                                                                                                                        <Show
                                                                                                                                when={d.resolved}
                                                                                                                                fallback={
                                                                                                                                        <Show when={d.mine}>
                                                                                                                                                <button
                                                                                                                                                        onClick={() => appStore.getState().toggleDoubtResolved(d.id)}
                                                                                                                                                        class="ml-auto flex items-center gap-1 rounded-[6px] btn-surface-cta px-2.5 py-1 text-[11.5px] font-medium"
                                                                                                                                                >
                                                                                                                                                        <CheckCircle2 class="size-3" /> Mark resolved
                                                                                                                                                </button>
                                                                                                                                        </Show>
                                                                                                                                }
                                                                                                                        >
                                                                                                                                <span class="flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-foreground/90 font-medium ml-auto"><CheckCircle2 class="size-3.5" /> Resolved</span>
                                                                                                                        </Show>
                                                                                                                </div>
                                                                                                        </div>
                                                                                                </div>

                                                                                                {/* Thread: replies + inline composer */}
                                                                                                <Show when={openThreads()[d.id]}>
                                                                                                        <div id={`thread-${d.id}`} class="mt-3.5 ml-12 pl-4 border-l border-white/[0.12] space-y-2.5 animate-[fadeUp_0.16s_cubic-bezier(0.16,1,0.3,1)]">
                                                                                                                <Show
                                                                                                                        when={replies().length === 0}
                                                                                                                        fallback={
                                                                                                                                <div class="divide-y divide-white/[0.055]">
                                                                                                                                <For each={replies()}>
                                                                                                                                        {(r) => (
                                                                                                                                                <div class={cn(
                                                                                                                                                        'py-2.5 transition-colors',
                                                                                                                                                        d.acceptedReplyId === r.id && 'border-l-2 border-[var(--tint-signal)] bg-white/[0.03] pl-3 pr-3 -ml-[17px] rounded-r-[7px]'
                                                                                                                                                )}>
                                                                                                                                                        <div class="flex items-center gap-2 text-[12px] text-muted-foreground">
                                                                                                                                                                <Avatar name={r.author} size={18} />
                                                                                                                                                                <span class="font-medium text-foreground/90">{r.author}</span>
                                                                                                                                                                <Show when={r.mine}><span class="font-mono text-[10.5px] text-muted-foreground">· You</span></Show>
                                                                                                                                                                <span class="font-mono text-[10.5px] tabular">{timeAgo(r.at)}</span>
                                                                                                                                                                <Show
                                                                                                                                                                        when={d.acceptedReplyId === r.id}
                                                                                                                                                                        fallback={
                                                                                                                                                                                <Show when={d.mine && !d.acceptedReplyId}>
                                                                                                                                                                                        <button
                                                                                                                                                                                                onClick={() => acceptAnswer(d, r.id)}
                                                                                                                                                                                                class="ml-auto flex items-center gap-1 rounded-[6px] btn-surface-cta px-2 py-0.5 text-[11.5px] font-medium"
                                                                                                                                                                                        >
                                                                                                                                                                                                <CheckCircle2 class="size-3" aria-hidden="true" /> Accept
                                                                                                                                                                                        </button>
                                                                                                                                                                                </Show>
                                                                                                                                                                        }
                                                                                                                                                                >
                                                                                                                                                                        <span class="ml-auto flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-foreground font-medium"><BadgeCheck class="size-3.5" aria-hidden="true" /> Accepted</span>
                                                                                                                                                                </Show>
                                                                                                                                                        </div>
                                                                                                                                                        <p class="text-[13px] leading-relaxed mt-1.5 text-foreground/90">{r.text}</p>
                                                                                                                                                </div>
                                                                                                                                        )}
                                                                                                                                </For>
                                                                                                                                </div>
                                                                                                                        }
                                                                                                                >
                                                                                                                        <p class="text-xs text-muted-foreground flex items-center gap-1.5 py-1">
                                                                                                                                <CornerDownRight class="size-3.5" aria-hidden="true" />
                                                                                                                                No answers yet — share what you know.
                                                                                                                        </p>
                                                                                                                </Show>

                                                                                                                {/* inline reply composer */}
                                                                                                                <div class="flex items-end gap-2 pt-1.5">
                                                                                                                        <div class="flex-1 min-w-0">
                                                                                                                                <textarea
                                                                                                                                        id={`reply-box-${d.id}`}
                                                                                                                                        rows={2}
                                                                                                                                        maxlength={MAX_REPLY}
                                                                                                                                        value={replyDrafts()[d.id] ?? ''}
                                                                                                                                        onInput={(e) => setReplyDrafts((r) => ({ ...r, [d.id]: e.currentTarget.value }))}
                                                                                                                                        onKeyDown={(e) => onReplyKeydown(d, e)}
                                                                                                                                        placeholder="Write a helpful answer…"
                                                                                                                                        aria-label={`Reply to ${d.asker}'s doubt`}
                                                                                                                                        class="w-full resize-none rounded-[8px] bg-white/[0.03] border border-white/[0.09] p-2.5 text-[13px] outline-none focus:border-white/30 scroll-area placeholder:text-muted-foreground/60"
                                                                                                                                ></textarea>
                                                                                                                                <div class="flex items-center justify-between mt-1 font-mono text-[10.5px] text-muted-foreground">
                                                                                                                                        <span class="hidden sm:inline">⌘/Ctrl + Enter to post</span>
                                                                                                                                        <Show when={replyLen() > 420}>
                                                                                                                                                <span class={cn('ml-auto tabular', replyLen() >= MAX_REPLY && 'text-destructive')}>
                                                                                                                                                        {replyLen() >= MAX_REPLY ? 'Limit reached' : `${MAX_REPLY - replyLen()} left`}
                                                                                                                                                </span>
                                                                                                                                        </Show>
                                                                                                                                </div>
                                                                                                                        </div>
                                                                                                                        <button
                                                                                                                                onClick={() => sendReply(d)}
                                                                                                                                disabled={!(replyDrafts()[d.id] ?? '').trim()}
                                                                                                                                class="grid place-items-center size-9 rounded-[7px] btn-tint-solid disabled:opacity-40 shrink-0"
                                                                                                                                aria-label="Post reply"
                                                                                                                        >
                                                                                                                                <Send class="size-3.5" aria-hidden="true" />
                                                                                                                        </button>
                                                                                                                </div>
                                                                                                        </div>
                                                                                                </Show>
                                                                                        </article>
                                                                                )
                                                                        }}
                                                                </For>
                                                        </div>
                                                }
                                        >
                                                <EmptyState
                                                        title={query().trim() ? 'No doubts match' : 'No doubts here'}
                                                        hint={query().trim() ? `Nothing matches “${query().trim()}” in this filter.` : 'Be the first to ask a question.'}
                                                        icon={<MessageCircleQuestion class="size-6" />}
                                                />
                                        </Show>
                                </div>

                                {/* Compose modal */}
                                <Show when={composing()}>
                                        <div class="fixed inset-0 z-[80] grid place-items-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setComposing(false)} role="presentation">
                                                <GlassCard strong class="w-full max-w-lg p-5" onClick={(e) => e.stopPropagation()}>
                                                        <div class="flex items-center justify-between mb-4">
                                                                <p class="font-heading text-lg font-semibold tracking-tight">Ask a Doubt</p>
                                                                <button onClick={() => setComposing(false)} class="grid place-items-center size-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] transition-colors" aria-label="Close">
                                                                        <X class="size-4" />
                                                                </button>
                                                        </div>
                                                        <div class="flex items-center gap-2 flex-wrap mb-3">
                                                                <span class="text-xs text-muted-foreground">Subject</span>
                                                                <For each={subjectOptions()}>
                                                                        {(s) => <Pill active={draft().subject === s} onclick={() => setDraft((d) => ({ ...d, subject: s }))}>{s}</Pill>}
                                                                </For>
                                                        </div>
                                                        {/* svelte-ignore a11y_autofocus */}
                                                        <textarea
                                                                value={draft().text}
                                                                onInput={(e) => setDraft((d) => ({ ...d, text: e.currentTarget.value }))}
                                                                autofocus
                                                                placeholder="Describe your doubt clearly. Mention the chapter and what you've tried..."
                                                                class="w-full h-32 resize-none rounded-xl bg-white/5 border border-border p-3 text-sm outline-none focus:border-white/25 scroll-area"
                                                        ></textarea>
                                                        <div class="flex items-center justify-end gap-2 mt-4">
                                                                <button onClick={() => setComposing(false)} class="rounded-lg bg-white/[0.06] ring-1 ring-inset ring-white/[0.08] px-4 py-2 text-sm hover:bg-white/[0.11] transition-colors">Cancel</button>
                                                                <button onClick={postDoubt} disabled={!draft().text.trim()} class="flex items-center gap-2 rounded-lg btn-tint-solid px-4 py-2 text-sm font-medium disabled:opacity-40">
                                                                        <Send class="size-4" /> Post Doubt
                                                                </button>
                                                        </div>
                                                </GlassCard>
                                        </div>
                                </Show>
                        </div>
                </>
        )
}
