// ============================================================================
// /learning (legacy /library) — one integrated learning page: the three-pane
// library browser, live classroom and the integrated lecture detail (player,
// prev/next, bookmarks, per-lecture notes).
// ============================================================================
// KEPT FROM LEGACY (must-not-lose): three-pane lecture browser (subjects →
// chapters → lecture cards with progress), global lecture finder (flat
// all-subjects results with subject chip + chapter context), the live
// classroom (inline stage + live chat + upcoming sessions with local
// reminders), libraryView toggle reactive to notification deep-links,
// theater hand-off via openTheater (the page NEVER renders a video player).
//
// REBUILD DECISIONS (all from the brief, not invented):
// - Search RESETS when switching sub-views (CONTRACT edge case; legacy kept
//   the query alive but hidden).
// - Attended tracking (OQ3): any direct interaction with the live stage
//   calls setLiveAttended(true) (persisted by the store) and the stage meta
//   shows an "Attended" chip afterwards.
// - Like button (T9): wired as a local ephemeral toggle — same family as
//   the legacy local reminders (no persistence, no fake counters).
// - Chat composer capped at 300 chars (the brief flags legacy's missing cap).
// - Upcoming list gets an empty hint when nothing is scheduled (T8).
// - Loading (S1): pre-hydration with empty catalog arrays renders skeleton
//   panes — never the empty states (they would flash); offline-cache (S2)
//   renders the full UI from the persisted arrays regardless of
//   contentHydrated.
//
// UPGRADES (beyond the faithful port, all in the monochrome system):
// - U1 "Continue watching" row: in-progress lectures (completed latched by
//   the store at ≥0.98 are excluded) surface above the grid with
//   resume-percentage bars; one click resumes in the global VideoLayer.
// - U2 Hover resume affordance: lecture cards reveal a bottom-gradient
//   caption ("Resume · 35%" / "Play lecture") on hover/focus.
// - U3 Staggered fadeUp entrances on card grids (global fadeUp keyframes;
//   motion-reduced collapses it app-wide).
// - U4 Keyboard focus rings (focus-visible) on every interactive element,
//   aria-pressed on all selection pills/rows, chat log as role="log" +
//   aria-live, dynamic reminder-bell labels.
// ============================================================================
import { For, Show, createEffect, createMemo, createSignal, onSettled, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { toast } from '@/lib/toast'
import { playActionTick } from '@/lib/sound'
import {
        Atom, FlaskConical, Sigma, Dna, Cpu, BookOpen, Play, Pause, Check,
        ChevronDown, ChevronRight, GraduationCap, History, X,
        Radio, Users, Heart, Send, MessageSquare, Bell, BellRing, ArrowLeft,
} from '@/components/icons'
import { GlassCard, ProgressRing, EmptyState, Avatar, SearchInput } from '@/components/ui'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { fmtDuration, type SubjectId, type Subject, type Video } from '@/data/content/content-types'
import type { IconComponent } from '@/lib/icon-type'
import { cn } from '@/lib/utils'
import type { LearningChapter, LearningCourse, LearningLecture } from '@/api/contracts/entities'
import { Key } from '@/lib/solid/key'
import { LectureDetail } from '@/features/learning'
import DoubtsPage from '@/pages/doubts'
import { goto } from '@/lib/navigation'
import {
        clearLecture,
        ensureCatalog,
        learning,
        providerById,
        selectLecture,
} from '@/services/learning'
import type { ProviderCatalog } from '@/services/learning'

const ICONS: Record<string, IconComponent> = { Atom, FlaskConical, Sigma, Dna, Cpu, BookOpen }

// Live chat seeds (moved from the old Live page — Task 19 merged the Live
// subsystem into the Library; the stream now opens as a view of this page).
const CHAT_SEED = [
        { user: 'Aarav S.', msg: 'Sir please explain torque again', mine: false },
        { user: 'Diya M.', msg: 'This is so clear now thank you!', mine: false },
        { user: 'Rohan K.', msg: 'What about angular momentum conservation?', mine: false },
        { user: 'Saanvi P.', msg: 'PYQ 2023 had this exact concept', mine: false },
        { user: 'Ishaan R.', msg: 'Can you share these notes?', mine: false },
]
const AUTO_MSGS = [
        { user: 'Kabir V.', msg: 'Got it, makes sense now' },
        { user: 'Tara N.', msg: 'Please solve one more example' },
        { user: 'Myra J.', msg: 'Best explanation ever' },
        { user: 'Arjun D.', msg: 'Doubt cleared, thanks NV sir!' },
        { user: 'Neha B.', msg: 'Is this part of the exam syllabus?' },
]

const CHAT_MAX = 300 // composer cap (legacy shipped uncapped)

// Subject accent for live-session chips, in the same color-mix language the
// Subjects pane uses. LiveSession.subject is a DISPLAY STRING, not a
// SubjectId — the subjects[0] fallback degrades colors, never crashes.
const accentOf = (subjects: Subject[], name: string): Subject => subjects.find((s) => s.name === name) ?? subjects[0]!

const FILTERS = [
        ['all', 'All'],
        ['inprogress', 'In Progress'],
        ['completed', 'Completed'],
        ['notstarted', 'Not Started'],
] as const

// Shared focus-visible language for keyboard users (U4).
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'

const skeletonRows = Array.from({ length: 6 }, (_, i) => i)
const EMPTY_CATALOG: ProviderCatalog = { courses: [], chapters: {}, lectures: {} }

export default function LibraryPage(): JSX.Element {
        // The merged page has two views: the beloved three-pane lecture browser,
        // and the live classroom dressed in the same card language. Deep jumps
        // (Join buttons, live notifications) set the view through the store — this
        // derived keeps the page reactive to them (setTab('library') → remount →
        // setLibraryView('live') lands the fresh mount straight in the live view).
        const live = () => false
        const doubtsView = createMemo(() => app.libraryView === 'doubts')

        // The local learning catalog powers the integrated lecture detail
        // (player, prev/next, notes, bookmarks). The browser panes read the live
        // store arrays directly.
        const catalogData = createMemo<ProviderCatalog>(() => learning.catalogs['delta-local'] ?? EMPTY_CATALOG)
        const lectureProvider = providerById('delta-local')?.descriptor ?? null

        // S1 vs S2 gate: skeleton ONLY while the catalog is neither hydrated nor
        // cached (all arrays empty). A persisted offline catalog renders fully.
        const catalogLoading = createMemo(
                () => !app.contentHydrated && app.videos.length === 0 && app.chapters.length === 0 && app.subjects.length === 0
        )

        // Catalog content hydrates from the in-app DB via the store (Task 27)
        const [subject, setSubject] = createSignal<SubjectId>(untrack(() => app.subjects[0]?.id ?? 'physics'))
        const [chapterId, setChapterId] = createSignal(untrack(() => app.chapters[0]?.id ?? 'physics-c1'))

        createEffect(
                () => ({ subs: app.subjects, chs: app.chapters }),
                ({ subs, chs }) => {
                        const curSub = untrack(() => subject())
                        const curCh = untrack(() => chapterId())
                        if (subs.length > 0 && !subs.some((s) => s.id === curSub)) {
                                const nextSub = subs[0]!.id
                                setSubject(nextSub)
                                const firstCh = chs.find((c) => c.subjectId === nextSub)
                                if (firstCh) setChapterId(firstCh.id)
                        } else if (chs.length > 0 && !chs.some((c) => c.id === curCh && c.subjectId === curSub)) {
                                const firstCh = chs.find((c) => c.subjectId === curSub)
                                if (firstCh) setChapterId(firstCh.id)
                        }
                },
        )
        const [filter, setFilter] = createSignal<'all' | 'inprogress' | 'completed' | 'notstarted'>('all')
        // Global lecture finder (Task 42): a non-empty query swaps the lecture
        // pane from the chapter drill-down to a flat, all-subjects result grid.
        const [query, setQuery] = createSignal('')
        const searching = createMemo(() => !live() && query().trim().length > 0)

        // Raw-field snapshots (NOT store proxies) — row callbacks must never touch
        // proxy objects, or the map node re-registers their reads every pass.
        const chapterById = createMemo(() => new Map(app.chapters.map((c) => [c.id, { number: c.number, title: c.title }] as const)))
        const subjectById = createMemo(() => new Map(app.subjects.map((s) => [s.id, { name: s.name, color: s.color, icon: s.icon }] as const)))

        // PORT-PERF (Solid 2.0-rc): row callbacks (For children) run untracked and
        // their cross-node store reads (app.videos / app.videoProgress lookups) get
        // routed through the map node — re-registered on every pass, which feeds an
        // infinite post-settle retry cascade (the /library tab wedge). The original
        // Svelte each-blocks DID re-run on these deps, so precomputing the same
        // numbers here in tracked memos restores Svelte-parity reactivity AND takes
        // the store reads out of the row callbacks. Children below read only raw
        // item fields + these plain Maps + local signals.
        // Subject palette per id — powers the colored lecture thumbnails.
        const subjectColorMap = createMemo(() => {
                const m = new Map<string, string>()
                for (const s of app.subjects) m.set(s.id, s.color)
                return m
        })
        function thumbStyle(v: Video) {
                return `--thumb-color: ${subjectColorMap().get(v.subjectId) ?? 'oklch(0.75 0 0)'}`
        }

        const subjectStats = createMemo(() => {
                const m = new Map<string, { icon: string; done: number; total: number }>()
                for (const s of app.subjects) {
                        const subVids = app.videos.filter((v) => v.subjectId === s.id)
                        const done = subVids.filter((v) => app.videoProgress[v.id]?.completed).length
                        m.set(s.id, { icon: s.icon, done, total: subVids.length })
                }
                return m
        })

        const chapterProgressMap = createMemo(() => {
                const m = new Map<string, number>()
                for (const c of app.chapters) {
                        const vids = app.videos.filter((v) => v.chapterId === c.id)
                        const done = vids.filter((v) => app.videoProgress[v.id]?.completed).length
                        m.set(c.id, vids.length ? done / vids.length : 0)
                }
                return m
        })

        const videoPctMap = createMemo(() => {
                const m = new Map<string, { pct: number; completed: boolean }>()
                for (const v of app.videos) {
                        const p = app.videoProgress[v.id]
                        m.set(v.id, { pct: p ? Math.round(p.fraction * 100) : 0, completed: !!p?.completed })
                }
                return m
        })

        const searchResults = createMemo(() => {
                const q = query().trim().toLowerCase()
                if (!q) return []
                return app.videos.filter((v) => {
                        const ch = createMemo(() => chapterById().get(v.chapterId))
                        const sub = createMemo(() => subjectById().get(v.subjectId))
                        return (
                                v.title.toLowerCase().includes(q) ||
                                v.instructor.toLowerCase().includes(q) ||
                                (sub()?.name.toLowerCase().includes(q) ?? false) ||
                                (ch()?.title.toLowerCase().includes(q) ?? false)
                        )
                })
        })

        // --- integrated lecture detail -----------------------------------------------
        const activeLecture = createMemo<LearningLecture | null>(() => {
                const data = catalogData()
                const id = learning.activeLectureId
                if (!data || !id) return null
                for (const list of Object.values(data.lectures)) {
                        const found = list.find((l) => l.id === id)
                        if (found) return found
                }
                return null
        })
        const detailCourse = createMemo<LearningCourse | null>(() => {
                const data = catalogData()
                const l = activeLecture()
                if (!data || !l) return null
                return data.courses.find((c) => c.id === l.courseId) ?? null
        })
        const detailChapter = createMemo<LearningChapter | null>(() => {
                const data = catalogData()
                const l = activeLecture()
                if (!data || !l) return null
                return (data.chapters[l.courseId] ?? []).find((ch) => ch.id === l.chapterId) ?? null
        })
        const lectureSequence = createMemo<LearningLecture[]>(() => {
                const data = catalogData()
                const course = detailCourse()
                if (!data || !course) return []
                const chs = (data.chapters[course.id] ?? []).toSorted((a, b) => a.index - b.index)
                return chs.flatMap((ch) => (data.lectures[ch.id] ?? []).toSorted((a, b) => a.index - b.index))
        })
        const seqIndex = createMemo(() => {
                const l = activeLecture()
                return l ? lectureSequence().findIndex((x) => x.id === l.id) : -1
        })
        const prevLecture = createMemo(() => (seqIndex() > 0 ? (lectureSequence()[seqIndex() - 1] ?? null) : null))
        const nextLecture = createMemo(() =>
                seqIndex() >= 0 && seqIndex() < lectureSequence().length - 1 ? (lectureSequence()[seqIndex() + 1] ?? null) : null
        )
        const subjectChapters = createMemo(() => app.chapters.filter((c) => c.subjectId === subject()))

        const chapterVideos = createMemo(() => {
                let list = app.videos.filter((v) => v.chapterId === chapterId())
                if (filter() !== 'all') {
                        list = list.filter((v) => {
                                const p = app.videoProgress[v.id]
                                if (filter() === 'completed') return p?.completed
                                if (filter() === 'inprogress') return p && !p.completed && p.fraction > 0
                                if (filter() === 'notstarted') return !p || p.fraction === 0
                                return true
                        })
                }
                return list
        })

        function chapterProgress(cid: string) {
                const vids = app.videos.filter((v) => v.chapterId === cid)
                const done = vids.filter((v) => app.videoProgress[v.id]?.completed).length
                return vids.length ? done / vids.length : 0
        }
        void chapterProgress // superseded by chapterProgressMap (row-callback store reads) — kept for reference

        // U1 — Continue watching: started-but-not-finished lectures across ALL
        // subjects (completed latches at ≥0.98 in the store, so finished videos
        // never reappear here). Closest-to-done first, capped to keep the rail tidy.
        const continueWatching = createMemo(() => {
                return app.videos
                        .filter((v) => {
                                const p = app.videoProgress[v.id]
                                return !!p && !p.completed && p.fraction > 0
                        })
                        .sort((a, b) => (app.videoProgress[b.id]?.fraction ?? 0) - (app.videoProgress[a.id]?.fraction ?? 0))
                        .slice(0, 8)
        })

        // Include in-progress continue cards at the top of the unified grid
        // when viewing All or In Progress, and deduplicate against the active chapter.
        const visibleContinue = createMemo(() =>
                filter() === 'all' || filter() === 'inprogress' ? continueWatching() : [],
        )
        const continueIds = createMemo(() => new Set(visibleContinue().map((v) => v.id)))
        const remainingChapterVideos = createMemo(() => chapterVideos().filter((v) => !continueIds().has(v.id)))
        const totalGridCount = () =>
                visibleContinue().length +
                (filter() === 'all' ? (liveNow() ? 1 : 0) + upcoming().length : 0) +
                remainingChapterVideos().length

        function pctOf(id: string) {
                return videoPctMap().get(id)?.pct ?? 0
        }

        const [playerOpen, setPlayerOpen] = createSignal(untrack(() => Boolean(learning.activeLectureId)))
        const showingPlayer = createMemo(() => Boolean(activeLecture()) && playerOpen() && !live())

        createEffect(
                () => learning.activeLectureId,
                (id) => {
                        setPlayerOpen(Boolean(id))
                },
        )

        // CONTRACT edge case: search resets when switching sub-views. Watching
        // the STORE view (not just the pill handlers) makes the reset
        // unconditional — it also covers notification deep-links that flip
        // libraryView directly while the page is mounted (legacy kept the
        // query alive but hidden — OQ4 resolved to reset).
        createEffect(
                () => app.libraryView,
                () => {
                        setQuery('')
                },
        )

        const [mobilePickerOpen, setMobilePickerOpen] = createSignal(false)
        const [swipeAnim, setSwipeAnim] = createSignal<'left' | 'right' | null>(null)
        let swipeStart: { x: number; y: number; t: number; ignore: boolean } | null = null

        function hapticTap(ms = 7) {
                try {
                        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                                navigator.vibrate(ms)
                        }
                } catch {
                        /* vibrate unsupported */
                }
        }

        function setView(v: 'lectures' | 'doubts', direction?: 'left' | 'right') {
                if (direction) {
                        setSwipeAnim(direction)
                        setTimeout(() => setSwipeAnim(null), 260)
                        hapticTap(8)
                        playActionTick(app.soundEnabled)
                }
                // reset itself lives in the effect above (single source of truth)
                app.setLibraryView(v)
                if (v === 'doubts') goto('/doubts')
                else if (v === 'lectures') goto('/learning')
        }

        const VIEW_ORDER: readonly ('lectures' | 'doubts')[] = ['lectures', 'doubts']

        function shouldIgnoreSwipe(target: EventTarget | null): boolean {
                if (!(target instanceof HTMLElement)) return false
                if (target.closest('input, textarea, select, pre, code, [contenteditable="true"], [data-no-swipe], [data-smooothy-slider]')) return true
                // Skip if touch begins inside a horizontally scrollable strip (carousels, tables, code blocks)
                let el: HTMLElement | null = target
                while (el && el !== document.body) {
                        if (el.scrollWidth > el.clientWidth + 6) {
                                const style = window.getComputedStyle(el)
                                if (style.overflowX === 'auto' || style.overflowX === 'scroll') return true
                        }
                        el = el.parentElement
                }
                return false
        }

        function onPaneTouchStart(e: TouchEvent) {
                if (e.touches.length !== 1) {
                        swipeStart = null
                        return
                }
                const touch = e.touches[0]!
                swipeStart = {
                        x: touch.clientX,
                        y: touch.clientY,
                        t: Date.now(),
                        ignore: shouldIgnoreSwipe(e.target),
                }
        }

        function onPaneTouchEnd(e: TouchEvent) {
                if (!swipeStart || swipeStart.ignore || e.changedTouches.length !== 1) {
                        swipeStart = null
                        return
                }
                const touch = e.changedTouches[0]!
                const dx = touch.clientX - swipeStart.x
                const dy = touch.clientY - swipeStart.y
                const dt = Date.now() - swipeStart.t
                swipeStart = null
                if (dt > 480 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.45) return
                const currentIdx = VIEW_ORDER.indexOf(
                        doubtsView() ? 'doubts' : 'lectures',
                )
                if (dx < 0 && currentIdx < VIEW_ORDER.length - 1) {
                        setView(VIEW_ORDER[currentIdx + 1]!, 'left')
                } else if (dx > 0 && currentIdx > 0) {
                        setView(VIEW_ORDER[currentIdx - 1]!, 'right')
                }
        }

        onSettled(() => {
                const onEsc = (e: KeyboardEvent) => {
                        if (e.key === 'Escape' && mobilePickerOpen()) setMobilePickerOpen(false)
                }
                window.addEventListener('keydown', onEsc)
                return () => window.removeEventListener('keydown', onEsc)
        })

        // --- live classroom state (kept here so toggling views never loses the
        // stream context; the tickers only run while the live view is open) ---
        const liveNow = createMemo(() => app.liveSessions.find((s) => s.isLive))
        const upcoming = createMemo(() => app.liveSessions.filter((s) => !s.isLive))
        // Accent color per upcoming session (raw string — row-callback safe).
        const upcomingAccent = createMemo(() => {
                const m = new Map<string, string>()
                for (const s of app.liveSessions) {
                        if (!s.isLive) m.set(s.id, accentOf(app.subjects, s.subject)?.color ?? '')
                }
                return m
        })
        const [playing, setPlaying] = createSignal(true)
        // Same seed the legacy useState initializer captured at mount (the store's
        // current value) — read from the vanilla store to keep it a one-shot init.
        const [viewers, setViewers] = createSignal(appStore.getState().liveSessions.find((s) => s.isLive)?.viewers ?? 0)
        createEffect(
                () => liveNow()?.viewers,
                (count) => {
                        if (count && untrack(() => viewers()) === 0) setViewers(count)
                },
        )
        const [reminders, setReminders] = createSignal<Record<string, boolean>>({})
        const [chat, setChat] = createSignal(CHAT_SEED.map((c) => ({ ...c })))
        const [chatInput, setChatInput] = createSignal('')
        const [chatRef, setChatRef] = createSignal<HTMLDivElement>()
        const [elapsed, setElapsed] = createSignal(2734) // seconds into stream
        const [liked, setLiked] = createSignal(false) // ephemeral Like (T9) — same family as reminders

        createEffect(
                () => live(),
                (isLive) => {
                        if (!isLive) return
                        const iv = setInterval(() => {
                                setViewers((v) => Math.max(500, v + Math.floor(Math.random() * 7) - 3))
                                setElapsed((e) => e + 2)
                                if (Math.random() > 0.55) {
                                        const msg = AUTO_MSGS[Math.floor(Math.random() * AUTO_MSGS.length)]!
                                        setChat((prev) => [...prev.slice(-40), { ...msg, mine: false }])
                                }
                        }, 2600)
                        return () => clearInterval(iv)
                },
        )

        createEffect(
                () => ({ live: live(), chatLen: chat().length, ref: chatRef() }),
                (v) => {
                        if (!v.live) return
                        // Dependency: log length — the scroll fires on every appended
                        // message (the legacy effect only re-ran on view flips).
                        if (v.chatLen >= 0) v.ref?.scrollTo({ top: v.ref?.scrollHeight, behavior: 'smooth' })
                },
        )

        function send() {
                if (!chatInput().trim()) return
                setChat((prev) => [...prev, { user: 'You', msg: chatInput().trim(), mine: true }])
                setChatInput('')
        }

        function toggleReminder(id: string, topic: string) {
                const wasOn = reminders()[id]
                setReminders((r) => ({ ...r, [id]: !r[id] }))
                // PORT-NOTE: svelte-sonner's toast.success maps to plain toast() —
                toast(wasOn ? 'Reminder removed' : 'Reminder set', { description: topic })
        }

        function toggleStagePlay() {
                setPlaying(!playing())
                // OQ3 decision: any direct interaction with the live stage marks the
                // session attended (app.liveAttended is persisted by the store).
                if (!app.liveAttended) appStore.getState().setLiveAttended(true)
        }

        const hh = createMemo(() => Math.floor(elapsed() / 3600))
        const mm = createMemo(() => Math.floor((elapsed() % 3600) / 60))
        const ss = createMemo(() => elapsed() % 60)
        const liveAccent = createMemo(() => (liveNow() ? accentOf(app.subjects, liveNow()!.subject) : app.subjects[0]!))

        // --- handlers for the integrated lecture detail -----------------------------
        function openLectureById(id: string) {
                setView('lectures')
                setPlayerOpen(true)
                if (learning.catalogs['delta-local']) {
                        selectLecture('delta-local', id)
                        return
                }
                // Catalog may still be loading on first paint — wait for it, then select.
                void ensureCatalog('delta-local')
                let tries = 0
                const retry = () => {
                        if (learning.catalogs['delta-local']) {
                                selectLecture('delta-local', id)
                        } else if (tries++ < 80) {
                                setTimeout(retry, 50)
                        }
                }
                retry()
        }

        function openLocalLecture(v: Video) {
                setSubject(v.subjectId)
                setChapterId(v.chapterId)
                openLectureById(v.id)
        }

        function handleLectureNavigate(l: LearningLecture) {
                const v = app.videos.find((x) => x.id === l.id)
                if (v) {
                        setSubject(v.subjectId)
                        setChapterId(v.chapterId)
                }
                setView('lectures')
                setPlayerOpen(true)
                selectLecture('delta-local', l.id)
        }

        return (
                <>
                        
                        <Show
                                when={!catalogLoading()}
                                fallback={
                                        <>
                                                {/* S1 — pre-hydration skeleton: pulse placeholders in the three panes,
                                                    never the empty states (they would flash before the catalog hydrates). */}
                                                <div class="flex flex-col lg:flex-row lg:h-full gap-4" role="status" aria-busy="true">
                                                        <span class="sr-only">Loading library…</span>
                                                        <GlassCard class="lg:w-[200px] shrink-0 p-3 flex flex-col gap-2 max-lg:flex-row max-lg:items-center max-lg:overflow-x-auto max-lg:scroll-none">
                                                                <p class="px-2 pt-1 pb-2 text-[12.5px] font-medium text-muted-foreground shrink-0">Subjects</p>
                                                                <For each={skeletonRows}>
                                                                        {() => <div class="h-11 w-full max-lg:w-32 shrink-0 rounded-xl bg-white/5 animate-pulse"></div>}
                                                                </For>
                                                        </GlassCard>
                                                        <GlassCard class="lg:w-[280px] shrink-0 p-3 flex flex-col gap-2 max-lg:h-[220px]">
                                                                <p class="px-2 pt-1 pb-1 text-[12.5px] font-medium text-muted-foreground">Chapters</p>
                                                                <div class="flex flex-col gap-2 max-lg:flex-row max-lg:overflow-x-auto max-lg:scroll-none">
                                                                        <For each={skeletonRows}>
                                                                                {() => <div class="h-14 w-full max-lg:w-[230px] shrink-0 rounded-xl bg-white/5 animate-pulse"></div>}
                                                                        </For>
                                                                </div>
                                                        </GlassCard>
                                                        <GlassCard class="@container flex-1 min-w-0 p-3 sm:p-4">
                                                                <div class="h-9 w-full sm:w-56 rounded-xl bg-white/5 animate-pulse mb-4"></div>
                                                                <div class="grid grid-cols-2 @[560px]:grid-cols-3 @[900px]:grid-cols-4 @[1160px]:grid-cols-5 @[1420px]:grid-cols-6 gap-2.5 sm:gap-3">
                                                                        <For each={Array.from({ length: 8 }, (_, i) => i)}>
                                                                                {() => (
                                                                                        <div class="rounded-[8px] border border-border overflow-hidden">
                                                                                                <div class="aspect-video bg-white/5 animate-pulse"></div>
                                                                                                <div class="p-2 sm:p-2.5 space-y-1.5">
                                                                                                        <div class="h-3 w-3/4 rounded bg-white/5 animate-pulse"></div>
                                                                                                        <div class="h-2.5 w-1/3 rounded bg-white/5 animate-pulse"></div>
                                                                                                </div>
                                                                                        </div>
                                                                                )}
                                                                        </For>
                                                                </div>
                                                        </GlassCard>
                                                </div>
                                        </>
                                }
                        >
                                {/* Desktop: unified three-pane split workbench inside a single hairline frame.
                                    Small screens: panes stack with horizontal subject/chapter scrollers. */}
                                <div class="flex flex-col lg:flex-row lg:h-full overflow-hidden max-lg:overflow-visible bg-transparent">
                                        {/* Mobile compact selector bar — collapses stacked Subject + Chapter
                                            scrollers into a single trigger that opens a bottom sheet. */}
                                        <Show when={!doubtsView() && !live()}>
                                                <button
                                                        type="button"
                                                        onClick={() => {
                                                                hapticTap(6)
                                                                playActionTick(app.soundEnabled)
                                                                setMobilePickerOpen(true)
                                                        }}
                                                        aria-expanded={mobilePickerOpen() ? 'true' : 'false'}
                                                        aria-haspopup="dialog"
                                                        class={cn(
                                                                'lg:hidden w-full flex items-center gap-2.5 px-3.5 py-2.5 border-b border-white/[0.07] bg-transparent text-left active:bg-white/[0.04] transition-colors',
                                                                focusRing,
                                                        )}
                                                >
                                                        <span
                                                                class="size-2.5 rounded-full shrink-0"
                                                                style={`background: ${subjectColorMap().get(subject()) ?? 'var(--tint-signal)'}`}
                                                                aria-hidden="true"
                                                        />
                                                        <span class="min-w-0 flex-1 flex items-center gap-1.5 text-[12.5px] truncate">
                                                                <span class="font-semibold text-foreground shrink-0">
                                                                        {subjectById().get(subject())?.name ?? 'Subject'}
                                                                </span>
                                                                <span class="text-muted-foreground/50 shrink-0">/</span>
                                                                <span class="text-muted-foreground truncate">
                                                                        {chapterById().get(chapterId())
                                                                                ? `${String(chapterById().get(chapterId())!.number).padStart(2, '0')} · ${chapterById().get(chapterId())!.title}`
                                                                                : 'Select chapter'}
                                                                </span>
                                                        </span>
                                                        <span class="font-mono text-[10.5px] tabular text-muted-foreground shrink-0">
                                                                {Math.round((chapterProgressMap().get(chapterId()) ?? 0) * 100)}%
                                                        </span>
                                                        <ChevronDown class="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
                                                </button>
                                        </Show>

                                        {/* Column 1: Subjects (desktop rail — mobile uses bottom sheet above) */}
                                        <Show when={!doubtsView()}>
                                        <div class="hidden lg:flex lg:w-[200px] shrink-0 flex-col bg-transparent overflow-hidden">
                                                <div class="flex items-center justify-between px-3.5 py-2.5 shrink-0">
                                                        <p class="kicker">Subjects</p>
                                                        <span class="font-mono text-[10.5px] tabular text-muted-foreground/75">{app.subjects.length}</span>
                                                </div>
                                                <div class="flex flex-col gap-0.5 p-2 flex-1 min-h-0 overflow-y-auto scroll-area">
                                                        <For each={app.subjects}>
                                                                {(s) => {
                                                                        const Icon = untrack(() => ICONS[s.icon] ?? BookOpen)
                                                                        const active = createMemo(() => s.id === subject())
                                                                        const done = createMemo(() => subjectStats().get(s.id)?.done ?? 0)
                                                                        const subVidsLen = createMemo(() => subjectStats().get(s.id)?.total ?? 0)
                                                                        return (
                                                                                <button
                                                                                        onClick={() => {
                                                                                                setSubject(s.id)
                                                                                                const first = app.chapters.find((c) => c.subjectId === s.id)
                                                                                                if (first) setChapterId(first.id)
                                                                                        }}
                                                                                        class={cn(
                                                                                                'relative flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left transition-colors group shrink-0',
                                                                                                focusRing,
                                                                                                active()
                                                                                                        ? 'bg-white/[0.085] text-foreground'
                                                                                                        : 'text-foreground/80 hover:bg-white/[0.04] hover:text-foreground',
                                                                                        )}
                                                                                        aria-pressed={active() ? 'true' : 'false'}
                                                                                >
                                                                                        <span
                                                                                                class="grid place-items-center size-7 rounded-[6px] shrink-0 transition-colors"
                                                                                                style={`background: color-mix(in oklch, ${s.color} ${active() ? 22 : 13}%, transparent)`}
                                                                                        >
                                                                                                <Icon class="size-3.5" style={`color: ${s.color}`} />
                                                                                        </span>
                                                                                        <span class="min-w-0 flex-1">
                                                                                                <span class="block text-[13px] font-medium truncate leading-tight">{s.name}</span>
                                                                                                <span class={cn('block font-mono text-[10.5px] tabular mt-0.5', active() ? 'text-foreground/70' : 'text-muted-foreground/80')}>
                                                                                                        {done()}/{subVidsLen()} done
                                                                                                </span>
                                                                                        </span>
                                                                                </button>
                                                                        )
                                                                }}
                                                        </For>
                                                </div>
                                        </div>
                                        </Show>

                                        {/* Column 2: Chapters — swapped for Live Chat while live classroom is open. */}
                                        <Show when={!doubtsView()}>
                                        <Show
                                                when={live()}
                                                fallback={
                                                        <div class="hidden lg:flex lg:w-[272px] shrink-0 flex-col overflow-hidden bg-transparent">
                                                                <div class="flex items-center justify-between px-3.5 py-2.5 shrink-0">
                                                                        <p class="kicker">Chapters</p>
                                                                        <span class="font-mono text-[10.5px] tabular text-muted-foreground/75">{subjectChapters().length}</span>
                                                                </div>
                                                                <div class="flex flex-col gap-0.5 p-2 flex-1 min-h-0 overflow-y-auto scroll-area">
                                                                        <For each={subjectChapters()}>
                                                                                {(c) => {
                                                                                        const prog = createMemo(() => chapterProgressMap().get(c.id) ?? 0)
                                                                                        const active = createMemo(() => c.id === chapterId())
                                                                                        return (
                                                                                                <button
                                                                                                        onClick={() => {
                                                                                                                setChapterId(c.id)
                                                                                                        }}
                                                                                                        class={cn(
                                                                                                                'flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left transition-colors shrink-0 max-lg:w-[230px]',
                                                                                                                focusRing,
                                                                                                                active()
                                                                                                                        ? 'bg-white/[0.085] text-foreground'
                                                                                                                        : 'hover:bg-white/[0.04] text-foreground/85',
                                                                                                        )}
                                                                                                        aria-pressed={active() ? 'true' : 'false'}
                                                                                                >
                                                                                                        <ProgressRing value={prog()} size={32} stroke={3} strokeColor={prog() >= 1 ? 'var(--tint-signal)' : (subjectColorMap().get(subject()) ?? 'var(--tint-signal)')}>
                                                                                                                <Show
                                                                                                                        when={Math.round(prog() * 100) >= 100}
                                                                                                                        fallback={<span class="font-mono text-[9.5px] font-medium tabular text-muted-foreground">{Math.round(prog() * 100)}</span>}
                                                                                                                >
                                                                                                                        <Check class="size-3 text-foreground" aria-hidden="true" />
                                                                                                                </Show>
                                                                                                        </ProgressRing>
                                                                                                        <span class="min-w-0 flex-1">
                                                                                                                <span class="block text-[13px] font-medium truncate leading-tight">
                                                                                                                        <span class="font-mono text-[11px] text-muted-foreground/75 mr-1 tabular">{String(c.number).padStart(2, '0')}</span>
                                                                                                                        {c.title}
                                                                                                                </span>
                                                                                                                <span class="block font-mono text-[10.5px] text-muted-foreground/80 tabular mt-0.5">
                                                                                                                        {c.durationMin}m · {c.topicCount} topics
                                                                                                                </span>
                                                                                                        </span>
                                                                                                        <ChevronRight class={cn('size-3.5 shrink-0 transition-opacity', active() ? 'text-foreground/70 opacity-100' : 'text-muted-foreground/50 opacity-70')} aria-hidden="true" />
                                                                                                </button>
                                                                                        )
                                                                                }}
                                                                        </For>
                                                                </div>
                                                        </div>
                                                }
                                        >
                                                <div class="lg:w-[272px] shrink-0 flex flex-col overflow-hidden max-lg:border-b max-lg:border-white/[0.08]">
                                                        <div class="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.075] shrink-0">
                                                                <p class="kicker flex items-center gap-1.5">
                                                                        <MessageSquare class="size-3" aria-hidden="true" /> Live Chat
                                                                </p>
                                                                <span class="font-mono text-[10.5px] tabular text-muted-foreground flex items-center gap-1">
                                                                        <span class="size-1.5 rounded-full bg-white live-dot" aria-hidden="true"></span> {viewers().toLocaleString()}
                                                                </span>
                                                        </div>
                                                        <div
                                                                ref={setChatRef}
                                                                class="flex-1 min-h-0 overflow-y-auto scroll-area p-3 space-y-3 max-lg:h-[260px]"
                                                                role="log"
                                                                aria-live="polite"
                                                                aria-label="Live chat messages"
                                                        >
                                                                <For each={chat()}>
                                                                        {(c) => (
                                                                                <div class={cn('flex gap-2', c.mine && 'flex-row-reverse')}>
                                                                                        <Avatar name={c.user} size={26} />
                                                                                        <div class={cn('max-w-[78%]', c.mine && 'text-right')}>
                                                                                                <p class="text-[11px] text-muted-foreground">{c.user}</p>
                                                                                                <p class={cn('inline-block rounded-[10px] px-2.5 py-1.5 text-xs mt-0.5 leading-snug', c.mine ? 'bg-primary text-primary-foreground' : 'bg-white/[0.05] border border-white/[0.06]')}>
                                                                                                        {c.msg}
                                                                                                </p>
                                                                                        </div>
                                                                                </div>
                                                                        )}
                                                                </For>
                                                        </div>
                                                        <div class="p-2.5 border-t border-white/[0.075] flex items-center gap-2">
                                                                <input
                                                                        value={chatInput()}
                                                                        onInput={(e) => setChatInput(e.currentTarget.value)}
                                                                        onKeyDown={(e) => {
                                                                                if (e.isComposing || e.keyCode === 229) return
                                                                                if (e.key === 'Enter') send()
                                                                        }}
                                                                        placeholder="Type a message..."
                                                                        maxlength={CHAT_MAX}
                                                                        aria-label="Chat message"
                                                                        class="flex-1 min-w-0 rounded-[7px] bg-white/[0.03] border border-white/[0.09] px-2.5 py-1.5 text-xs outline-none focus:border-white/30 placeholder:text-muted-foreground"
                                                                />
                                                                <button
                                                                        onClick={send}
                                                                        class={cn('grid place-items-center size-8 rounded-[7px] btn-tint-solid shrink-0', focusRing)}
                                                                        aria-label="Send"
                                                                >
                                                                        <Send class="size-3.5" aria-hidden="true" />
                                                                </button>
                                                        </div>
                                                </div>
                                        </Show>
                                        </Show>

                                        {/* Column 3: Lectures / Video Player / Live / Notes / Doubts */}
                                        <div
                                                class={cn(
                                                        'flex-1 min-w-0 flex flex-col overflow-hidden max-lg:overflow-visible',
                                                        swipeAnim() === 'left' && 'animate-swipe-left',
                                                        swipeAnim() === 'right' && 'animate-swipe-right',
                                                )}
                                                onTouchStart={onPaneTouchStart}
                                                onTouchEnd={onPaneTouchEnd}
                                        >
                                                {/* Primary underline view tab bar (mobile always; desktop only for active player/live context) */}
                                                <div
                                                        class={cn(
                                                                'items-center gap-1 px-4 border-b border-white/[0.07] bg-transparent shrink-0 overflow-x-auto scroll-none',
                                                                showingPlayer() || live() ? 'flex' : 'flex lg:hidden',
                                                        )}
                                                >
                                                        <button
                                                                type="button"
                                                                onClick={() => {
                                                                        setView('lectures')
                                                                        setPlayerOpen(false)
                                                                }}
                                                                aria-pressed={!doubtsView() && !showingPlayer() ? 'true' : 'false'}
                                                                class={cn(
                                                                        'lg:hidden relative px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap shrink-0',
                                                                        focusRing,
                                                                        !doubtsView() && !showingPlayer()
                                                                                ? 'text-foreground font-semibold'
                                                                                : 'text-muted-foreground hover:text-foreground font-medium',
                                                                )}
                                                        >
                                                                Lectures
                                                                <Show when={!doubtsView() && !showingPlayer()}>
                                                                        <span class="absolute left-2 right-2 bottom-0 h-[1.5px] bg-[var(--tint-signal)]" aria-hidden="true" />
                                                                </Show>
                                                        </button>
                                                        <Show when={Boolean(activeLecture())}>
                                                                <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                                setView('lectures')
                                                                                setPlayerOpen(true)
                                                                        }}
                                                                        aria-pressed={showingPlayer() ? 'true' : 'false'}
                                                                        class={cn(
                                                                                'relative flex items-center gap-1.5 px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap shrink-0',
                                                                                focusRing,
                                                                                showingPlayer()
                                                                                        ? 'text-foreground font-semibold'
                                                                                        : 'text-muted-foreground hover:text-foreground font-medium',
                                                                        )}
                                                                >
                                                                        <Play class="size-3" aria-hidden="true" /> Video Player
                                                                        <Show when={showingPlayer()}>
                                                                                <span class="absolute left-2 right-2 bottom-0 h-[1.5px] bg-[var(--tint-signal)]" aria-hidden="true" />
                                                                        </Show>
                                                                </button>
                                                        </Show>
                                                        <button
                                                                type="button"
                                                                onClick={() => setView('doubts')}
                                                                aria-pressed={doubtsView() ? 'true' : 'false'}
                                                                class={cn(
                                                                        'lg:hidden relative px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap shrink-0',
                                                                        focusRing,
                                                                        doubtsView()
                                                                                ? 'text-foreground font-semibold'
                                                                                : 'text-muted-foreground hover:text-foreground font-medium',
                                                                )}
                                                        >
                                                                Doubts
                                                                <Show when={doubtsView()}>
                                                                        <span class="absolute left-2 right-2 bottom-0 h-[1.5px] bg-[var(--tint-signal)]" aria-hidden="true" />
                                                                </Show>
                                                        </button>
                                                        <Show when={showingPlayer() && detailCourse() && detailChapter()}>
                                                                <span class="ml-auto min-w-0 truncate font-mono text-[11px] text-muted-foreground pl-3">
                                                                        {detailCourse()?.title} · {detailChapter()?.title}
                                                                </span>
                                                        </Show>
                                                        <Show when={live()}>
                                                                <span class="w-px h-3.5 bg-white/[0.1] mx-2 shrink-0 lg:hidden" aria-hidden="true"></span>
                                                                <button
                                                                        type="button"
                                                                        onClick={() => setView('lectures')}
                                                                        class={cn('flex items-center gap-1.5 rounded-[7px] btn-surface-cta px-2.5 py-1 text-[12px] shrink-0', focusRing)}
                                                                >
                                                                        <ArrowLeft class="size-3" aria-hidden="true" /> Back to lectures
                                                                </button>
                                                                <Show when={liveNow()}>
                                                                        <span class="ml-auto font-mono text-[11px] tabular text-muted-foreground flex items-center gap-1.5 shrink-0 pl-3">
                                                                                <Users class="size-3" aria-hidden="true" /> {viewers().toLocaleString()} watching
                                                                        </span>
                                                                </Show>
                                                        </Show>
                                                </div>

                                                {/* Secondary filter toolbar for the lecture catalog */}
                                                <Show when={!live() && !doubtsView() && !showingPlayer()}>
                                                        <div class="flex items-center gap-2.5 flex-wrap px-4 py-2.5 border-b border-white/[0.07] bg-transparent shrink-0">
                                                                <div class="inline-flex items-center rounded-[8px] border border-white/[0.08] bg-white/[0.025] p-0.5 flex-wrap">
                                                                        <For each={FILTERS}>
                                                                                {([v, l]) => (
                                                                                        <button
                                                                                                type="button"
                                                                                                onClick={() => setFilter(v)}
                                                                                                aria-pressed={filter() === v ? 'true' : 'false'}
                                                                                                class={cn(
                                                                                                        'rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap',
                                                                                                        filter() === v
                                                                                                                ? 'bg-white/[0.11] text-foreground'
                                                                                                                : 'text-muted-foreground hover:text-foreground',
                                                                                                )}
                                                                                        >
                                                                                                {l}
                                                                                        </button>
                                                                                )}
                                                                        </For>
                                                                </div>
                                                                <SearchInput value={query()} onInput={setQuery} placeholder="Search all lectures…" class="ml-auto w-full sm:w-56" />
                                                        </div>
                                                </Show>

                                                <Show when={doubtsView()}>
                                                        <div class="flex-1 min-h-0 overflow-hidden">
                                                                <DoubtsPage embedded />
                                                        </div>
                                                </Show>
                                                <Show when={!doubtsView()}>
                                                <Show
                                                        when={showingPlayer() && activeLecture()}
                                                        fallback={
                                                <Show
                                                        when={live()}
                                                        fallback={
                                                                <div class="@container flex-1 min-h-0 lg:overflow-y-auto lg:scroll-area p-3 sm:p-4">
                                                                        <Show
                                                                                when={searching()}
                                                                                fallback={
                                                                                        <>
                                                                                                <div class="flex items-baseline justify-between gap-2 mb-2.5">
                                                                                                        <p class="kicker truncate">
                                                                                                                {chapterById().get(chapterId())
                                                                                                                        ? `Ch. ${String(chapterById().get(chapterId())!.number).padStart(2, '0')} · ${chapterById().get(chapterId())!.title}`
                                                                                                                        : 'Chapter lectures'}
                                                                                                        </p>
                                                                                                        <span class="font-mono text-[10.5px] tabular text-muted-foreground shrink-0">
                                                                                                                {totalGridCount()} {totalGridCount() === 1 ? 'lecture' : 'lectures'}
                                                                                                        </span>
                                                                                                </div>

                                                                                                <Show
                                                                                                        when={totalGridCount() === 0}
                                                                                                        fallback={
                                                                                                                <div class="grid grid-cols-2 @[560px]:grid-cols-3 @[900px]:grid-cols-4 @[1160px]:grid-cols-5 @[1420px]:grid-cols-6 gap-2.5 sm:gap-3" data-guide="featured-player">
                                                                                                                        <For each={visibleContinue()}>
                                                                                                                                {(v, i) => {
                                                                                                                                        const pct = createMemo(() => pctOf(v.id))
                                                                                                                                        const sub = createMemo(() => subjectById().get(v.subjectId))
                                                                                                                                        const ch = createMemo(() => chapterById().get(v.chapterId))
                                                                                                                                        return (
                                                                                                                                                <button
                                                                                                                                                        type="button"
                                                                                                                                                        onClick={() => openLocalLecture(v)}
                                                                                                                                                        class={cn('group text-left rounded-[8px] border border-white/[0.075] bg-transparent hover:bg-white/[0.035] hover:border-white/[0.16] transition-all overflow-hidden', focusRing, 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]')}
                                                                                                                                                        style={`animation-delay: ${Math.min(i() * 18, 160)}ms`}
                                                                                                                                                        aria-label={`Resume ${v.title} at ${pct()}%`}
                                                                                                                                                >
                                                                                                                                                        <div class="thumb-surface relative aspect-video grid place-items-center overflow-hidden" style={thumbStyle(v)}>
                                                                                                                                                                <span class="pointer-events-none absolute top-1.5 right-1.5 size-1.5 border-t border-r border-white/20" aria-hidden="true" />
                                                                                                                                                                <span class="pointer-events-none absolute bottom-1.5 left-1.5 size-1.5 border-b border-l border-white/20" aria-hidden="true" />
                                                                                                                                                                <Show when={ICONS[sub()?.icon ?? ''] ?? BookOpen} keyed>
                                                                                                                                                                        {(Ghost) => (
                                                                                                                                                                                <Ghost
                                                                                                                                                                                        class="pointer-events-none absolute -right-2 -top-2 size-14 sm:size-16 opacity-[0.08] -rotate-12 transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-6"
                                                                                                                                                                                        style={`color: ${sub()?.color ?? 'currentColor'}`}
                                                                                                                                                                                        aria-hidden="true"
                                                                                                                                                                                />
                                                                                                                                                                        )}
                                                                                                                                                                </Show>
                                                                                                                                                                <span class="absolute top-1.5 left-2 flex items-center gap-1 font-mono text-[8.5px] sm:text-[9px] uppercase tracking-[0.06em] text-white/85 truncate max-w-[82%] tabular">
                                                                                                                                                                        <History class="size-2.5 text-white/80 shrink-0" aria-hidden="true" />
                                                                                                                                                                        <span class="truncate">
                                                                                                                                                                                <span class="hidden @[560px]:inline">Continue · </span>
                                                                                                                                                                                {sub() ? sub()!.name : 'Continue'}{ch() ? ` / ${String(ch()!.number).padStart(2, '0')}` : ''}
                                                                                                                                                                        </span>
                                                                                                                                                                </span>
                                                                                                                                                                <span class="grid place-items-center size-8 sm:size-9 rounded-full bg-black/55 ring-1 ring-inset ring-white/25 text-white group-hover:scale-105 group-hover:bg-white group-hover:text-black transition-all duration-150">
                                                                                                                                                                        <Play class="size-3.5 ml-0.5 fill-current" aria-hidden="true" />
                                                                                                                                                                </span>
                                                                                                                                                                <span class="absolute bottom-1.5 right-1.5 font-mono text-[9px] sm:text-[9.5px] tabular bg-black/65 px-1 py-0.5 rounded-[3px] text-white/90 leading-none">
                                                                                                                                                                        {fmtDuration(v.durationSec)}
                                                                                                                                                                </span>
                                                                                                                                                                <span class="absolute bottom-0 inset-x-0 h-[2px] bg-white/10" aria-hidden="true">
                                                                                                                                                                        <span class="block h-full" style={`width: ${pct()}%; background: var(--thumb-color)`}></span>
                                                                                                                                                                </span>
                                                                                                                                                                <span
                                                                                                                                                                        class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 font-mono text-[9px] sm:text-[9.5px] uppercase tracking-[0.05em] text-white opacity-0 translate-y-1 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                                                                                                                                                                        aria-hidden="true"
                                                                                                                                                                >
                                                                                                                                                                        <Play class="size-2 fill-current" aria-hidden="true" />
                                                                                                                                                                        Resume · {pct()}%
                                                                                                                                                                </span>
                                                                                                                                                        </div>
                                                                                                                                                        <div class="p-2 sm:p-2.5">
                                                                                                                                                                <p class="font-heading text-[11.5px] sm:text-[12.5px] font-semibold tracking-tight line-clamp-2 leading-tight">{v.title}</p>
                                                                                                                                                                <p class="text-[10.5px] sm:text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
                                                                                                                                                                        <span class="truncate">{v.instructor}</span>
                                                                                                                                                                        <span class="ml-auto font-mono text-[9.5px] sm:text-[10px] text-foreground/85 font-medium tabular shrink-0">{pct()}%</span>
                                                                                                                                                                </p>
                                                                                                                                                        </div>
                                                                                                                                                </button>
                                                                                                                                        )
                                                                                                                                }}
                                                                                                                        </For>
                                                                                                                        <Show when={filter() === 'all' && liveNow()}>
                                                                                                                                {(session) => (
                                                                                                                                        <button
                                                                                                                                                type="button"
                                                                                                                                                onClick={() => {
                                                                                                                                                        if (!app.liveAttended) appStore.getState().setLiveAttended(true)
                                                                                                                                                        toast('Joined live stream', { description: `${session().topic} · ${session().instructor}` })
                                                                                                                                                }}
                                                                                                                                                class={cn('group text-left rounded-[8px] border border-white/[0.14] bg-transparent hover:bg-white/[0.035] hover:border-white/[0.24] transition-all overflow-hidden', focusRing, 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]')}
                                                                                                                                                aria-label={`Join live class ${session().topic}, ${viewers().toLocaleString()} watching`}
                                                                                                                                        >
                                                                                                                                                <div class="thumb-surface relative aspect-video grid place-items-center overflow-hidden" style={`--thumb-color: ${liveAccent().color}`}>
                                                                                                                                                        <span class="pointer-events-none absolute top-1.5 right-1.5 size-1.5 border-t border-r border-white/25" aria-hidden="true" />
                                                                                                                                                        <span class="pointer-events-none absolute bottom-1.5 left-1.5 size-1.5 border-b border-l border-white/25" aria-hidden="true" />
                                                                                                                                                        <Radio
                                                                                                                                                                class="pointer-events-none absolute -right-2 -top-2 size-14 sm:size-16 opacity-[0.09] -rotate-12 transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-6"
                                                                                                                                                                style={`color: ${liveAccent().color}`}
                                                                                                                                                                aria-hidden="true"
                                                                                                                                                        />
                                                                                                                                                        <span class="absolute top-1.5 left-2 flex items-center gap-1 font-mono text-[8.5px] sm:text-[9px] uppercase tracking-[0.06em] text-white/90 truncate max-w-[82%] tabular">
                                                                                                                                                                <span class="size-1.5 rounded-full bg-destructive text-destructive live-dot shrink-0" aria-hidden="true" />
                                                                                                                                                                <span class="truncate">Live · {session().subject}</span>
                                                                                                                                                        </span>
                                                                                                                                                        <span class="grid place-items-center size-8 sm:size-9 rounded-full bg-black/55 ring-1 ring-inset ring-white/30 text-white group-hover:scale-105 group-hover:bg-white group-hover:text-black transition-all duration-150">
                                                                                                                                                                <Radio class="size-3.5" aria-hidden="true" />
                                                                                                                                                        </span>
                                                                                                                                                        <span class="absolute bottom-1.5 right-1.5 font-mono text-[9px] sm:text-[9.5px] tabular bg-black/65 px-1 py-0.5 rounded-[3px] text-white/90 leading-none">
                                                                                                                                                                {viewers().toLocaleString()} watching
                                                                                                                                                        </span>
                                                                                                                                                        <span
                                                                                                                                                                class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 font-mono text-[9px] sm:text-[9.5px] uppercase tracking-[0.05em] text-white opacity-0 translate-y-1 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                                                                                                                                                                aria-hidden="true"
                                                                                                                                                        >
                                                                                                                                                                <Radio class="size-2.5" aria-hidden="true" />
                                                                                                                                                                Join live
                                                                                                                                                        </span>
                                                                                                                                                </div>
                                                                                                                                                <div class="p-2 sm:p-2.5">
                                                                                                                                                        <p class="font-heading text-[11.5px] sm:text-[12.5px] font-semibold tracking-tight line-clamp-2 leading-tight">{session().topic}</p>
                                                                                                                                                        <p class="text-[10.5px] sm:text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
                                                                                                                                                                <span class="truncate">{session().instructor}</span>
                                                                                                                                                                <span class="ml-auto font-mono text-[9.5px] sm:text-[10px] text-foreground/85 font-medium uppercase tracking-[0.04em] shrink-0">Live</span>
                                                                                                                                                        </p>
                                                                                                                                                </div>
                                                                                                                                        </button>
                                                                                                                                )}
                                                                                                                        </Show>
                                                                                                                        <Show when={filter() === 'all'}>
                                                                                                                                <For each={upcoming()}>
                                                                                                                                        {(s, idx) => {
                                                                                                                                                const accentColor = createMemo(() => upcomingAccent().get(s.id) ?? 'oklch(0.75 0 0)')
                                                                                                                                                const reminded = createMemo(() => !!reminders()[s.id])
                                                                                                                                                const startsLabel = () => (s.startsInHours < 24 ? `${s.startsInHours}h` : `${Math.round(s.startsInHours / 24)}d`)
                                                                                                                                                return (
                                                                                                                                                        <button
                                                                                                                                                                type="button"
                                                                                                                                                                onClick={() => toggleReminder(s.id, s.topic)}
                                                                                                                                                                class={cn('group text-left rounded-[8px] border border-white/[0.075] bg-transparent hover:bg-white/[0.035] hover:border-white/[0.16] transition-all overflow-hidden', focusRing, 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]')}
                                                                                                                                                                style={`animation-delay: ${Math.min((idx() + 1) * 18, 160)}ms`}
                                                                                                                                                                aria-label={reminded() ? `Remove reminder for ${s.topic}` : `Set reminder for upcoming class ${s.topic}`}
                                                                                                                                                                aria-pressed={reminded() ? 'true' : 'false'}
                                                                                                                                                        >
                                                                                                                                                                <div class="thumb-surface relative aspect-video grid place-items-center overflow-hidden" style={`--thumb-color: ${accentColor()}`}>
                                                                                                                                                                        <Show when={!reminded()}>
                                                                                                                                                                                <span class="pointer-events-none absolute top-1.5 right-1.5 size-1.5 border-t border-r border-white/20" aria-hidden="true" />
                                                                                                                                                                        </Show>
                                                                                                                                                                        <span class="pointer-events-none absolute bottom-1.5 left-1.5 size-1.5 border-b border-l border-white/20" aria-hidden="true" />
                                                                                                                                                                        <Radio
                                                                                                                                                                                class="pointer-events-none absolute -right-2 -top-2 size-14 sm:size-16 opacity-[0.08] -rotate-12 transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-6"
                                                                                                                                                                                style={`color: ${accentColor()}`}
                                                                                                                                                                                aria-hidden="true"
                                                                                                                                                                        />
                                                                                                                                                                        <span class="absolute top-1.5 left-2 font-mono text-[8.5px] sm:text-[9px] uppercase tracking-[0.06em] text-white/75 truncate max-w-[78%] tabular">
                                                                                                                                                                                Upcoming · {s.subject}
                                                                                                                                                                        </span>
                                                                                                                                                                        <Show when={reminded()}>
                                                                                                                                                                                <span class="absolute top-1.5 right-1.5 grid place-items-center size-4 rounded-[3px] bg-white text-black" title="Reminder set">
                                                                                                                                                                                        <BellRing class="size-2.5" aria-hidden="true" />
                                                                                                                                                                                </span>
                                                                                                                                                                        </Show>
                                                                                                                                                                        <span class="grid place-items-center size-8 sm:size-9 rounded-full bg-black/55 ring-1 ring-inset ring-white/25 text-white group-hover:scale-105 group-hover:bg-white group-hover:text-black transition-all duration-150">
                                                                                                                                                                                <Show when={reminded()} fallback={<Bell class="size-3.5" aria-hidden="true" />}>
                                                                                                                                                                                        <BellRing class="size-3.5" aria-hidden="true" />
                                                                                                                                                                                </Show>
                                                                                                                                                                        </span>
                                                                                                                                                                        <span class="absolute bottom-1.5 right-1.5 font-mono text-[9px] sm:text-[9.5px] tabular bg-black/65 px-1 py-0.5 rounded-[3px] text-white/90 leading-none">
                                                                                                                                                                                In {startsLabel()}
                                                                                                                                                                        </span>
                                                                                                                                                                        <span
                                                                                                                                                                                class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 font-mono text-[9px] sm:text-[9.5px] uppercase tracking-[0.05em] text-white opacity-0 translate-y-1 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                                                                                                                                                                                aria-hidden="true"
                                                                                                                                                                        >
                                                                                                                                                                                <Show when={reminded()} fallback={<Bell class="size-2.5" aria-hidden="true" />}>
                                                                                                                                                                                        <BellRing class="size-2.5" aria-hidden="true" />
                                                                                                                                                                                </Show>
                                                                                                                                                                                {reminded() ? 'Reminded' : 'Set reminder'}
                                                                                                                                                                        </span>
                                                                                                                                                                </div>
                                                                                                                                                                <div class="p-2 sm:p-2.5">
                                                                                                                                                                        <p class="font-heading text-[11.5px] sm:text-[12.5px] font-semibold tracking-tight line-clamp-2 leading-tight">{s.topic}</p>
                                                                                                                                                                        <p class="text-[10.5px] sm:text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
                                                                                                                                                                                <span class="truncate">{s.instructor}</span>
                                                                                                                                                                                <span class={cn('ml-auto font-mono text-[9.5px] sm:text-[10px] tabular shrink-0', reminded() ? 'text-foreground/85 font-medium' : 'text-muted-foreground')}>{reminded() ? 'Reminded' : 'Scheduled'}</span>
                                                                                                                                                                        </p>
                                                                                                                                                                </div>
                                                                                                                                                        </button>
                                                                                                                                                )
                                                                                                                                        }}
                                                                                                                                </For>
                                                                                                                        </Show>
                                                                                                                        <For each={remainingChapterVideos()}>
                                                                                                                                {(v, i) => {
                                                                                                                                        const info = createMemo(() => videoPctMap().get(v.id))
                                                                                                                                        const pct = createMemo(() => info()?.pct ?? 0)
                                                                                                                                        const completed = createMemo(() => info()?.completed ?? false)
                                                                                                                                        const sub = createMemo(() => subjectById().get(v.subjectId))
                                                                                                                                        const ch = createMemo(() => chapterById().get(v.chapterId))
                                                                                                                                        return (
                                                                                                                                                <button
                                                                                                                                                        onClick={() => openLocalLecture(v)}
                                                                                                                                                        class={cn('group text-left rounded-[8px] border border-white/[0.075] bg-transparent hover:bg-white/[0.035] hover:border-white/[0.16] transition-all overflow-hidden', focusRing, 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]')}
                                                                                                                                                        style={`animation-delay: ${Math.min(i() * 18, 220)}ms`}
                                                                                                                                                        aria-label={`Play ${v.title}, ${fmtDuration(v.durationSec)}${completed() ? ', completed' : pct() > 0 ? `, ${pct()}% watched` : ''}`}
                                                                                                                                                >
                                                                                                                                                        <div class="thumb-surface relative aspect-video grid place-items-center overflow-hidden" style={thumbStyle(v)}>
                                                                                                                                                                <Show when={!completed()}>
                                                                                                                                                                        <span class="pointer-events-none absolute top-1.5 right-1.5 size-1.5 border-t border-r border-white/20" aria-hidden="true" />
                                                                                                                                                                </Show>
                                                                                                                                                                <span class="pointer-events-none absolute bottom-1.5 left-1.5 size-1.5 border-b border-l border-white/20" aria-hidden="true" />
                                                                                                                                                                <Show when={ICONS[sub()?.icon ?? ''] ?? BookOpen} keyed>
                                                                                                                                                                        {(Ghost) => (
                                                                                                                                                                                <Ghost
                                                                                                                                                                                        class="pointer-events-none absolute -right-2 -top-2 size-14 sm:size-16 opacity-[0.08] -rotate-12 transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-6"
                                                                                                                                                                                        style={`color: ${sub()?.color ?? 'currentColor'}`}
                                                                                                                                                                                        aria-hidden="true"
                                                                                                                                                                                />
                                                                                                                                                                        )}
                                                                                                                                                                </Show>
                                                                                                                                                                <Show when={sub()}>
                                                                                                                                                                        <span class="absolute top-1.5 left-2 font-mono text-[8.5px] sm:text-[9px] uppercase tracking-[0.06em] text-white/75 truncate max-w-[78%] tabular">
                                                                                                                                                                                {String(i() + 1).padStart(2, '0')} · {sub()!.name}{ch() ? ` / ${String(ch()!.number).padStart(2, '0')}` : ''}
                                                                                                                                                                        </span>
                                                                                                                                                                </Show>
                                                                                                                                                                <Show when={completed()}>
                                                                                                                                                                        <span class="absolute top-1.5 right-1.5 grid place-items-center size-4 rounded-[3px] bg-white text-black" title="Completed">
                                                                                                                                                                                <Check class="size-2.5" aria-hidden="true" />
                                                                                                                                                                        </span>
                                                                                                                                                                </Show>
                                                                                                                                                                <span class="grid place-items-center size-8 sm:size-9 rounded-full bg-black/55 ring-1 ring-inset ring-white/25 text-white group-hover:scale-105 group-hover:bg-white group-hover:text-black transition-all duration-150">
                                                                                                                                                                        <Play class="size-3.5 ml-0.5 fill-current" aria-hidden="true" />
                                                                                                                                                                </span>
                                                                                                                                                                <span class="absolute bottom-1.5 right-1.5 font-mono text-[9px] sm:text-[9.5px] tabular bg-black/65 px-1 py-0.5 rounded-[3px] text-white/90 leading-none">
                                                                                                                                                                        {fmtDuration(v.durationSec)}
                                                                                                                                                                </span>
                                                                                                                                                                <Show when={pct() > 0 || completed()}>
                                                                                                                                                                        <span class="absolute bottom-0 inset-x-0 h-[2px] bg-white/10" aria-hidden="true">
                                                                                                                                                                                <span class="block h-full" style={`width: ${completed() ? 100 : pct()}%; background: ${completed() ? 'var(--tint-signal)' : 'var(--thumb-color)'}`}></span>
                                                                                                                                                                        </span>
                                                                                                                                                                </Show>
                                                                                                                                                                <span
                                                                                                                                                                        class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 font-mono text-[9px] sm:text-[9.5px] uppercase tracking-[0.05em] text-white opacity-0 translate-y-1 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                                                                                                                                                                        aria-hidden="true"
                                                                                                                                                                >
                                                                                                                                                                        <Play class="size-2 fill-current" aria-hidden="true" />
                                                                                                                                                                        {completed() ? 'Watch again' : pct() > 0 ? `Resume · ${pct()}%` : 'Play'}
                                                                                                                                                                </span>
                                                                                                                                                        </div>
                                                                                                                                                        <div class="p-2 sm:p-2.5">
                                                                                                                                                                <p class="font-heading text-[11.5px] sm:text-[12.5px] font-semibold tracking-tight line-clamp-2 leading-tight">{v.title}</p>
                                                                                                                                                                <p class="text-[10.5px] sm:text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
                                                                                                                                                                        <span class="truncate">{v.instructor}</span>
                                                                                                                                                                        {pct() > 0 && !completed() && <span class="ml-auto font-mono text-[9.5px] sm:text-[10px] text-foreground/80 font-medium tabular shrink-0">{pct()}%</span>}
                                                                                                                                                                </p>
                                                                                                                                                        </div>
                                                                                                                                                </button>
                                                                                                                                        )
                                                                                                                                }}
                                                                                                                        </For>
                                                                                                                </div>
                                                                                                        }
                                                                                                >
                                                                                                        <EmptyState title="No lectures match" hint="Try a different filter." icon={<GraduationCap class="size-6" aria-hidden="true" />} />
                                                                                                </Show>
                                                                                        </>
                                                                                }
                                                                        >
                                                                                {/* Global finder results */}
                                                                                <Show
                                                                                        when={searchResults().length === 0}
                                                                                        fallback={
                                                                                                <>
                                                                                                        <p class="kicker mb-2.5 tabular">
                                                                                                                {searchResults().length} result{searchResults().length === 1 ? '' : 's'} across all chapters
                                                                                                        </p>
                                                                                                        <div class="grid grid-cols-2 @[560px]:grid-cols-3 @[900px]:grid-cols-4 @[1160px]:grid-cols-5 @[1420px]:grid-cols-6 gap-2.5 sm:gap-3">
                                                                                                                <For each={searchResults()}>
                                                                                                                        {(v, i) => {
                                                                                                                                const info = createMemo(() => videoPctMap().get(v.id))
                                                                                                                                const pct = createMemo(() => info()?.pct ?? 0)
                                                                                                                                const completed = createMemo(() => info()?.completed ?? false)
                                                                                                                                const ch = createMemo(() => chapterById().get(v.chapterId))
                                                                                                                                const sub = createMemo(() => subjectById().get(v.subjectId))
                                                                                                                                return (
                                                                                                                                        <button
                                                                                                                                                onClick={() => openLocalLecture(v)}
                                                                                                                                                class={cn('group text-left rounded-[8px] border border-white/[0.075] bg-transparent hover:bg-white/[0.035] hover:border-white/[0.16] transition-all overflow-hidden', focusRing, 'animate-[fadeUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]')}
                                                                                                                                                style={`animation-delay: ${Math.min(i() * 18, 220)}ms`}
                                                                                                                                                aria-label={`Play ${v.title}, ${fmtDuration(v.durationSec)}${completed() ? ', completed' : pct() > 0 ? `, ${pct()}% watched` : ''}`}
                                                                                                                                        >
                                                                                                                                                <div class="thumb-surface relative aspect-video grid place-items-center overflow-hidden" style={thumbStyle(v)}>
                                                                                                                                                        <Show when={!completed()}>
                                                                                                                                                                <span class="pointer-events-none absolute top-1.5 right-1.5 size-1.5 border-t border-r border-white/20" aria-hidden="true" />
                                                                                                                                                        </Show>
                                                                                                                                                        <span class="pointer-events-none absolute bottom-1.5 left-1.5 size-1.5 border-b border-l border-white/20" aria-hidden="true" />
                                                                                                                                                        <Show when={ICONS[sub()?.icon ?? ''] ?? BookOpen} keyed>
                                                                                                                                                                {(Ghost) => (
                                                                                                                                                                        <Ghost
                                                                                                                                                                                class="pointer-events-none absolute -right-2 -top-2 size-14 sm:size-16 opacity-[0.08] -rotate-12 transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-6"
                                                                                                                                                                                style={`color: ${sub()?.color ?? 'currentColor'}`}
                                                                                                                                                                                aria-hidden="true"
                                                                                                                                                                        />
                                                                                                                                                                )}
                                                                                                                                                        </Show>
                                                                                                                                                        <Show when={sub()}>
                                                                                                                                                                <span class="absolute top-1.5 left-2 font-mono text-[8.5px] sm:text-[9px] uppercase tracking-[0.06em] text-white/75 truncate max-w-[78%] tabular">
                                                                                                                                                                        {sub()!.name}{ch() ? ` / ${String(ch()!.number).padStart(2, '0')}` : ''}
                                                                                                                                                                </span>
                                                                                                                                                        </Show>
                                                                                                                                                        <Show when={completed()}>
                                                                                                                                                                <span class="absolute top-1.5 right-1.5 grid place-items-center size-4 rounded-[3px] bg-white text-black" title="Completed">
                                                                                                                                                                        <Check class="size-2.5" aria-hidden="true" />
                                                                                                                                                                </span>
                                                                                                                                                        </Show>
                                                                                                                                                        <span class="grid place-items-center size-8 sm:size-9 rounded-full bg-black/55 ring-1 ring-inset ring-white/25 text-white group-hover:scale-105 group-hover:bg-white group-hover:text-black transition-all duration-150">
                                                                                                                                                                <Play class="size-3.5 ml-0.5 fill-current" aria-hidden="true" />
                                                                                                                                                        </span>
                                                                                                                                                        <span class="absolute bottom-1.5 right-1.5 font-mono text-[9px] sm:text-[9.5px] tabular bg-black/65 px-1 py-0.5 rounded-[3px] text-white/90 leading-none">
                                                                                                                                                                {fmtDuration(v.durationSec)}
                                                                                                                                                        </span>
                                                                                                                                                        <Show when={pct() > 0 || completed()}>
                                                                                                                                                                <span class="absolute bottom-0 inset-x-0 h-[2px] bg-white/10" aria-hidden="true">
                                                                                                                                                                        <span class="block h-full" style={`width: ${completed() ? 100 : pct()}%; background: ${completed() ? 'var(--tint-signal)' : 'var(--thumb-color)'}`}></span>
                                                                                                                                                                </span>
                                                                                                                                                        </Show>
                                                                                                                                                        <span
                                                                                                                                                                class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 font-mono text-[9px] sm:text-[9.5px] uppercase tracking-[0.05em] text-white opacity-0 translate-y-1 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                                                                                                                                                                aria-hidden="true"
                                                                                                                                                        >
                                                                                                                                                                <Play class="size-2 fill-current" aria-hidden="true" />
                                                                                                                                                                {completed() ? 'Watch again' : pct() > 0 ? `Resume · ${pct()}%` : 'Play'}
                                                                                                                                                        </span>
                                                                                                                                                </div>
                                                                                                                                                <div class="p-2 sm:p-2.5">
                                                                                                                                                        <p class="font-heading text-[11.5px] sm:text-[12.5px] font-semibold tracking-tight line-clamp-2 leading-tight">{v.title}</p>
                                                                                                                                                        <p class="font-mono text-[9.5px] sm:text-[10px] text-muted-foreground mt-1 flex items-center gap-1 min-w-0">
                                                                                                                                                                {sub() && (
                                                                                                                                                                        <span class="font-medium shrink-0" style={`color: ${sub()!.color}`}>{sub()!.name}</span>
                                                                                                                                                                )}
                                                                                                                                                                {sub() && ch() && <span aria-hidden="true" class="text-white/20">·</span>}
                                                                                                                                                                {ch() && <span class="truncate">Ch.{String(ch()!.number).padStart(2, '0')} · {ch()!.title}</span>}
                                                                                                                                                        </p>
                                                                                                                                                        <p class="text-[10.5px] sm:text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
                                                                                                                                                                <span class="truncate">{v.instructor}</span>
                                                                                                                                                                {pct() > 0 && !completed() && <span class="ml-auto font-mono text-[9.5px] sm:text-[10px] text-foreground/80 font-medium tabular shrink-0">{pct()}%</span>}
                                                                                                                                                        </p>
                                                                                                                                                </div>
                                                                                                                                        </button>
                                                                                                                                )
                                                                                                                        }}
                                                                                                                </For>
                                                                                                        </div>
                                                                                                </>
                                                                                        }
                                                                                >
                                                                                        <EmptyState
                                                                                                title="No lectures found"
                                                                                                hint={`Nothing matches “${query().trim()}” across ${app.videos.length} lectures — try an instructor, chapter or topic name.`}
                                                                                                icon={<GraduationCap class="size-6" aria-hidden="true" />}
                                                                                        />
                                                                                </Show>
                                                                        </Show>
                                                                </div>
                                                        }
                                                >
                                                        {/* LIVE — the stream stage, upcoming schedule and reminders, dressed
                                                            in the library's card language (rounded-xl border cards, subject
                                                            accent chips, pill rows). */}
                                                        <div class="flex-1 min-h-0 lg:overflow-y-auto lg:scroll-area p-4 sm:p-5 flex flex-col gap-3">
                                                                <Show
                                                                        when={liveNow()}
                                                                        fallback={
                                                                                <EmptyState title="No live class right now" hint="Check the upcoming sessions below — set a reminder so you don't miss the next one." icon={<Radio class="size-6" aria-hidden="true" />} />
                                                                        }
                                                                >
                                                                        <div class="rounded-xl border border-border bg-white/[0.03] overflow-hidden">
                                                                                <div class="relative aspect-video bg-gradient-to-br from-[oklch(0.24_0_0)] to-[oklch(0.1_0_0)] grid place-items-center">
                                                                                        <button
                                                                                                onClick={toggleStagePlay}
                                                                                                class={cn('grid place-items-center size-16 rounded-full bg-black/30 backdrop-blur border border-white/20 hover:scale-105 transition-transform', focusRing)}
                                                                                                aria-label={playing() ? 'Pause' : 'Play'}
                                                                                        >
                                                                                                <Show when={playing()} fallback={<Play class="size-6 fill-current translate-x-0.5" aria-hidden="true" />}>
                                                                                                        <Pause class="size-6 fill-current" aria-hidden="true" />
                                                                                                </Show>
                                                                                        </button>

                                                                                        <div class="absolute top-3 left-3 flex items-center gap-2">
                                                                                                <span class="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-black">
                                                                                                        <span class="size-1.5 rounded-full bg-black animate-pulse" aria-hidden="true"></span> LIVE
                                                                                                </span>
                                                                                                <span class="flex items-center gap-1.5 rounded-full bg-black/40 backdrop-blur px-2.5 py-1 text-[12px] text-white">
                                                                                                        <Users class="size-3" aria-hidden="true" /> {viewers().toLocaleString()}
                                                                                                </span>
                                                                                        </div>
                                                                                        <span class="absolute top-3 right-3 rounded-full bg-black/40 backdrop-blur px-2.5 py-1 text-[12px] tabular text-white">
                                                                                                {String(hh()).padStart(2, '0')}:{String(mm()).padStart(2, '0')}:{String(ss()).padStart(2, '0')}
                                                                                        </span>

                                                                                        {/* live progress shimmer bar */}
                                                                                        <span class="absolute bottom-0 inset-x-0 h-1 bg-white/10 overflow-hidden" aria-hidden="true">
                                                                                                <span class="block h-full w-1/3 bg-white/90 animate-[live_3s_linear_infinite]"></span>
                                                                                        </span>
                                                                                </div>

                                                                                <div class="p-3 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                                                                                        <div class="flex items-center gap-3 min-w-0">
                                                                                                <span
                                                                                                        class="grid place-items-center size-9 rounded-lg shrink-0"
                                                                                                        style={`background: color-mix(in oklch, ${liveAccent().color} 18%, transparent)`}
                                                                                                >
                                                                                                        <Radio class="size-4" style={`color: ${liveAccent().color}`} aria-hidden="true" />
                                                                                                </span>
                                                                                                <div class="min-w-0">
                                                                                                        <p class="text-sm font-medium truncate">{liveNow()!.topic}</p>
                                                                                                        <p class="text-[12px] text-muted-foreground flex items-center gap-2">
                                                                                                                <span>{liveNow()!.subject} · {liveNow()!.instructor}</span>
                                                                                                                <Show when={app.liveAttended}>
                                                                                                                        <span class="flex items-center gap-1 rounded-full bg-white/10 text-white/80 px-2 py-0.5">
                                                                                                                                <Check class="size-2.5" aria-hidden="true" /> Attended
                                                                                                                        </span>
                                                                                                                </Show>
                                                                                                        </p>
                                                                                                </div>
                                                                                        </div>
                                                                                        <button
                                                                                                onClick={() => {
                                                                                                        setLiked(!liked())
                                                                                                }}
                                                                                                class={cn(
                                                                                                        'grid place-items-center size-8 rounded-full bg-white/5 border border-border transition-colors',
                                                                                                        focusRing,
                                                                                                        liked() ? 'text-primary border-primary/40' : 'text-muted-foreground hover:text-foreground'
                                                                                                )}
                                                                                                aria-label="Like"
                                                                                                aria-pressed={liked() ? 'true' : 'false'}
                                                                                        >
                                                                                                <Heart class={cn('size-3.5', liked() && 'fill-current')} aria-hidden="true" />
                                                                                        </button>
                                                                                </div>
                                                                        </div>
                                                                </Show>

                                                                <p class="text-[12.5px] font-medium text-muted-foreground px-1">Upcoming sessions</p>
                                                                <Show when={upcoming().length === 0}>
                                                                        <p class="text-xs text-muted-foreground px-1 -mt-1.5">Nothing scheduled yet — check back soon.</p>
                                                                </Show>
                                                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                                        <For each={upcoming()}>
                                                                                {(s, i) => {
                                                                                        const accentColor = createMemo(() => upcomingAccent().get(s.id) ?? '')
                                                                                        // Per-row reactive state (see subjects note above).
                                                                                        const reminded = createMemo(() => !!reminders()[s.id])
                                                                                        return (
                                                                                                <div
                                                                                                        class="flex items-center gap-3 rounded-xl border border-border bg-white/[0.02] p-3 animate-[fadeUp_0.35s_ease_both]"
                                                                                                        style={`animation-delay: ${Math.min(i() * 45, 320)}ms`}
                                                                                                >
                                                                                                        <span
                                                                                                                class="grid place-items-center size-9 rounded-lg shrink-0"
                                                                                                                style={`background: color-mix(in oklch, ${accentColor()} 18%, transparent)`}
                                                                                                        >
                                                                                                                <Radio class="size-4" style={`color: ${accentColor()}`} aria-hidden="true" />
                                                                                                        </span>
                                                                                                        <div class="min-w-0 flex-1">
                                                                                                                <p class="text-sm font-medium truncate">{s.topic}</p>
                                                                                                                <p class="text-[12px] text-muted-foreground">{s.subject} · {s.instructor}</p>
                                                                                                        </div>
                                                                                                        <div class="text-center shrink-0 w-10">
                                                                                                                <p class="text-base font-light tabular leading-none">
                                                                                                                        {s.startsInHours < 24 ? `${s.startsInHours}h` : `${Math.round(s.startsInHours / 24)}d`}
                                                                                                                </p>
                                                                                                                <p class="text-[12px] text-muted-foreground">to go</p>
                                                                                                        </div>
                                                                                                        <button
                                                                                                                onClick={() => toggleReminder(s.id, s.topic)}
                                                                                                                class={cn(
                                                                                                                        'grid place-items-center size-9 rounded-lg border shrink-0 transition-colors',
                                                                                                                        focusRing,
                                                                                                                        reminded() ? 'btn-tint-soft border-transparent' : 'bg-white/[0.05] border-border text-muted-foreground hover:text-foreground hover:bg-white/[0.1]'
                                                                                                                )}
                                                                                                                aria-label={reminded() ? 'Remove reminder' : 'Set reminder'}
                                                                                                                aria-pressed={reminded() ? 'true' : 'false'}
                                                                                                        >
                                                                                                                <Show when={reminded()} fallback={<Bell class="size-4" aria-hidden="true" />}>
                                                                                                                        <BellRing class="size-4" aria-hidden="true" />
                                                                                                                </Show>
                                                                                                        </button>
                                                                                                </div>
                                                                                        )
                                                                                }}
                                                                        </For>
                                                                </div>
                                                        </div>
                                                </Show>
                                                        }
                                                >
                                                        {(lecture) => (
                                                                <div class="flex-1 min-h-0 lg:overflow-y-auto lg:scroll-area p-4 sm:p-5">
                                                                        <Key value={lecture().id}>
                                                                                {() => (
                                                                                        <LectureDetail
                                                                                                provider={lectureProvider!}
                                                                                                course={detailCourse()!}
                                                                                                chapter={detailChapter()!}
                                                                                                lecture={lecture()}
                                                                                                prev={prevLecture()}
                                                                                                next={nextLecture()}
                                                                                                onNavigate={handleLectureNavigate}
                                                                                                onBack={() => clearLecture()}
                                                                                        />
                                                                                )}
                                                                        </Key>
                                                                </div>
                                                        )}
                                                </Show>
                                                </Show>
                                        </div>
                                </div>
                        </Show>

                        {/* Mobile Subject & Chapter bottom sheet */}
                        <Show when={mobilePickerOpen()}>
                                <div
                                        class="lg:hidden fixed inset-0 z-[90] flex flex-col justify-end bg-black/60 backdrop-blur-sm"
                                        onClick={(e) => {
                                                if (e.target === e.currentTarget) setMobilePickerOpen(false)
                                        }}
                                        role="presentation"
                                >
                                        <div
                                                role="dialog"
                                                aria-modal="true"
                                                aria-label="Choose subject and chapter"
                                                class="animate-sheet-up rounded-t-[18px] border-t border-white/[0.12] bg-[oklch(0.145_0_0)] max-h-[78vh] flex flex-col pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                                        >
                                                {/* Drag handle */}
                                                <div class="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
                                                        <span class="h-1 w-9 rounded-full bg-white/[0.2]" />
                                                </div>

                                                <div class="flex items-center justify-between px-4 py-2 border-b border-white/[0.075] shrink-0">
                                                        <div>
                                                                <p class="kicker">Navigate</p>
                                                                <h2 class="font-heading text-[15px] font-semibold">Subject &amp; Chapter</h2>
                                                        </div>
                                                        <button
                                                                type="button"
                                                                onClick={() => setMobilePickerOpen(false)}
                                                                aria-label="Close picker"
                                                                class="grid place-items-center size-8 rounded-[7px] bg-white/[0.05] text-muted-foreground hover:text-foreground"
                                                        >
                                                                <X class="size-4" aria-hidden="true" />
                                                        </button>
                                                </div>

                                                {/* Subject selector row inside sheet */}
                                                <div class="px-4 py-2.5 border-b border-white/[0.075] shrink-0">
                                                        <p class="kicker mb-2">Subject</p>
                                                        <div class="flex items-center gap-1.5 overflow-x-auto scroll-none pb-0.5">
                                                                <For each={app.subjects}>
                                                                        {(s) => {
                                                                                const Icon = untrack(() => ICONS[s.icon] ?? BookOpen)
                                                                                const active = createMemo(() => s.id === subject())
                                                                                const done = createMemo(() => subjectStats().get(s.id)?.done ?? 0)
                                                                                const total = createMemo(() => subjectStats().get(s.id)?.total ?? 0)
                                                                                return (
                                                                                        <button
                                                                                                type="button"
                                                                                                onClick={() => {
                                                                                                        hapticTap(6)
                                                                                                        playActionTick(app.soundEnabled)
                                                                                                        setSubject(s.id)
                                                                                                        const first = app.chapters.find((c) => c.subjectId === s.id)
                                                                                                        if (first) setChapterId(first.id)
                                                                                                }}
                                                                                                aria-pressed={active() ? 'true' : 'false'}
                                                                                                class={cn(
                                                                                                        'flex items-center gap-2 shrink-0 rounded-[8px] border px-3 py-1.5 transition-colors active:scale-[0.97]',
                                                                                                        active()
                                                                                                                ? 'bg-white/[0.11] border-white/[0.26] text-foreground'
                                                                                                                : 'bg-white/[0.025] border-white/[0.08] text-muted-foreground',
                                                                                                )}
                                                                                        >
                                                                                                <Icon class="size-3.5 shrink-0" style={`color: ${s.color}`} aria-hidden="true" />
                                                                                                <span class="text-[12.5px] font-medium whitespace-nowrap">{s.name}</span>
                                                                                                <span class="font-mono text-[10px] tabular opacity-70">{done()}/{total()}</span>
                                                                                        </button>
                                                                                )
                                                                        }}
                                                                </For>
                                                        </div>
                                                </div>

                                                {/* Scrollable chapter list */}
                                                <div class="flex-1 min-h-0 overflow-y-auto scroll-thin p-2.5 space-y-1">
                                                        <p class="kicker px-2 pt-1 pb-1.5">
                                                                Chapters ({subjectChapters().length})
                                                        </p>
                                                        <For each={subjectChapters()}>
                                                                {(c) => {
                                                                        const prog = createMemo(() => chapterProgressMap().get(c.id) ?? 0)
                                                                        const active = createMemo(() => c.id === chapterId())
                                                                        return (
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                                hapticTap(7)
                                                                                                playActionTick(app.soundEnabled)
                                                                                                setChapterId(c.id)
                                                                                                setMobilePickerOpen(false)
                                                                                        }}
                                                                                        aria-pressed={active() ? 'true' : 'false'}
                                                                                        class={cn(
                                                                                                'w-full flex items-center gap-3 rounded-[9px] px-3 py-2.5 text-left transition-colors active:scale-[0.99]',
                                                                                                active()
                                                                                                        ? 'bg-white/[0.095] ring-1 ring-inset ring-white/[0.14] text-foreground'
                                                                                                        : 'text-foreground/85 hover:bg-white/[0.04]',
                                                                                        )}
                                                                                >
                                                                                        <ProgressRing value={prog()} size={32} stroke={3} strokeColor={prog() >= 1 ? 'var(--tint-signal)' : (subjectColorMap().get(subject()) ?? 'var(--tint-signal)')}>
                                                                                                <Show
                                                                                                        when={Math.round(prog() * 100) >= 100}
                                                                                                        fallback={<span class="font-mono text-[9.5px] font-medium tabular text-muted-foreground">{Math.round(prog() * 100)}</span>}
                                                                                                >
                                                                                                        <Check class="size-3 text-foreground" aria-hidden="true" />
                                                                                                </Show>
                                                                                        </ProgressRing>
                                                                                        <span class="min-w-0 flex-1">
                                                                                                <span class="block text-[13px] font-medium truncate">
                                                                                                        <span class="font-mono text-[11px] text-muted-foreground/75 mr-1.5 tabular">{String(c.number).padStart(2, '0')}</span>
                                                                                                        {c.title}
                                                                                                </span>
                                                                                                <span class="block font-mono text-[10.5px] text-muted-foreground tabular mt-0.5">
                                                                                                        {c.durationMin}m · {c.topicCount} topics
                                                                                                </span>
                                                                                        </span>
                                                                                        <Show when={active()}>
                                                                                                <Check class="size-4 text-foreground shrink-0" aria-hidden="true" />
                                                                                        </Show>
                                                                                </button>
                                                                        )
                                                                }}
                                                        </For>
                                                </div>
                                        </div>
                                </div>
                        </Show>

                        {/* PORT-NOTE: the Svelte source declared these keyframes in a scoped
                            <style> block as `-global-live` — the -global- prefix kept the bare
                            `live` name that Tailwind's animate-[live_3s_linear_infinite]
                            references (app.css owns no `live` keyframes). Solid has no scoped
                            styles, so the keyframes render as a plain global <style> element. */}
                        <style>{`@keyframes live {
        0% {
                transform: translateX(-100%);
        }
        100% {
                transform: translateX(400%);
        }
}`}</style>
                </>
        )
}
