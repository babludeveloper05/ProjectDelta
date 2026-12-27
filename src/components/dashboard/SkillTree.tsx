// SkillTree — interactive branching mastery graph + live node inspector.
// Uses reactive store reads over subjects, chapters, videos, and videoProgress
// so completing a lesson immediately unlocks downstream nodes and lights up
// dependency paths.
import { createEffect, createMemo, createSignal, For, Show, untrack } from 'solid-js'
import type { Component } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app, derived } from '@/state/store.solid'
import { appStore } from '@/state/store'
import type { SubjectId } from '@/data/content/content-types'
import {
  buildChapterSkillGraph,
  SKILL_STAGE_LABELS,
  type ChapterSkillNode,
  type SkillNodeStatus,
} from '@/domain/game-progression'
import { ensureCatalog, selectCourse, selectLecture } from '@/services/learning/learning.service.solid'
import { GlassCard, SmooothySlider } from '@/components/ui'
import { playActionTick } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import {
  ArrowRight,
  Atom,
  BookOpen,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  Cpu,
  Dna,
  FlaskConical,
  ListChecks,
  Lock,
  Play,
  PlayCircle,
  Sigma,
  Zap,
} from '@/components/icons'
import type { LucideIconProps } from '@/components/icons'

type IconComponent = Component<LucideIconProps>
type TreeFilter = 'all' | 'ready' | 'mastered' | 'locked'

const TREE_FILTERS: { id: TreeFilter; label: string }[] = [
  { id: 'all', label: 'All Nodes' },
  { id: 'ready', label: 'Ready & Active' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'locked', label: 'Locked' },
]

const SUBJECT_ICONS: Record<SubjectId, IconComponent> = {
  physics: Atom,
  chemistry: FlaskConical,
  maths: Sigma,
  biology: Dna,
  cs: Cpu,
  english: BookOpen,
}

const STATUS_META: Record<
  SkillNodeStatus,
  { label: string; shortLabel: string; badgeClass: string; icon: IconComponent }
> = {
  mastered: {
    label: 'Mastered',
    shortLabel: 'Mastered',
    badgeClass: 'text-foreground',
    icon: CheckCircle2,
  },
  active: {
    label: 'In Progress',
    shortLabel: 'Active',
    badgeClass: 'text-foreground',
    icon: PlayCircle,
  },
  unlocked: {
    label: 'Unlocked',
    shortLabel: 'Ready',
    badgeClass: 'text-foreground/80',
    icon: CircleDot,
  },
  locked: {
    label: 'Locked',
    shortLabel: 'Locked',
    badgeClass: 'text-muted-foreground/75',
    icon: Lock,
  },
}

// Each grid column is strictly 250 units in viewBox (1000 / 4), each row is
// 130 units (390 / 3). Each cell wrapper uses px-[8%] (20 SVG units each side),
// so a card spans [col*250 + 20, col*250 + 230] horizontally with 40 SVG units
// of open curve runway between columns.
const COL_W = 250
const ROW_H = 130
const CELL_PAD_X = 20

function edgePath(fromCol: number, fromRow: number, toCol: number, toRow: number): string {
  if (fromCol === toCol) {
    const x = fromCol * COL_W + COL_W / 2
    const y1 = fromRow * ROW_H + (toRow > fromRow ? ROW_H - 12 : 12)
    const y2 = toRow * ROW_H + (toRow > fromRow ? 12 : ROW_H - 12)
    return `M ${x} ${y1} L ${x} ${y2}`
  }
  const forward = toCol > fromCol
  const x1 = fromCol * COL_W + (forward ? COL_W - CELL_PAD_X : CELL_PAD_X)
  const y1 = fromRow * ROW_H + ROW_H / 2
  const x2 = toCol * COL_W + (forward ? CELL_PAD_X : COL_W - CELL_PAD_X)
  const y2 = toRow * ROW_H + ROW_H / 2
  const dx = (x2 - x1) * 0.55
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

export default function SkillTree(props?: { horizontal?: boolean }): JSX.Element {
  const [selectedSubject, setSelectedSubject] = createSignal<SubjectId>(
    untrack(() => app.subjects[0]?.id ?? 'physics'),
  )
  const [selectedChapterId, setSelectedChapterId] = createSignal<string | null>(null)
  const [hoveredChapterId, setHoveredChapterId] = createSignal<string | null>(null)
  const [statusFilter, setStatusFilter] = createSignal<TreeFilter>('all')
  const [focusedStage, setFocusedStage] = createSignal<number | null>(null)

  const subjects = createMemo(() => app.subjects)
  const activeSubjectColor = createMemo(
    () => subjects().find((s) => s.id === selectedSubject())?.color ?? 'var(--tint-signal)',
  )

  createEffect(
    () => app.subjects,
    (list) => {
      const current = untrack(() => selectedSubject())
      if (list.length > 0 && !list.some((s) => s.id === current)) {
        setSelectedSubject(list[0]!.id)
        setSelectedChapterId(null)
      }
    },
  )

  const graph = createMemo(() => {
    const vp = app.videoProgress
    const subId = selectedSubject()
    const chs = app.chapters
    const vids = app.videos
    return buildChapterSkillGraph(subId, chs, vids, vp)
  })

  const incomingIds = createMemo(() => new Set(graph().edges.map((e) => e.toId)))
  const outgoingIds = createMemo(() => new Set(graph().edges.map((e) => e.fromId)))

  // Auto-select the active (or first unlocked) node when switching subjects or on load
  createEffect(
    () => ({ sub: selectedSubject(), nodes: graph().nodes }),
    ({ nodes }) => {
      if (!nodes.length) return
      const current = untrack(() => selectedChapterId())
      if (current && nodes.some((n) => n.chapterId === current)) return
      const preferred =
        nodes.find((n) => n.status === 'active') ??
        nodes.find((n) => n.status === 'unlocked') ??
        nodes[0]
      if (preferred) setSelectedChapterId(preferred.chapterId)
    },
  )

  const selectedNode = createMemo<ChapterSkillNode | null>(() => {
    const nodes = graph().nodes
    return nodes.find((n) => n.chapterId === selectedChapterId()) ?? nodes[0] ?? null
  })

  const spotlightId = createMemo(
    () => hoveredChapterId() ?? selectedNode()?.chapterId ?? null,
  )

  const connectedNodeIds = createMemo(() => {
    const targetId = spotlightId()
    const ids = new Set<string>()
    if (!targetId) return ids
    ids.add(targetId)
    for (const edge of graph().edges) {
      if (edge.fromId === targetId) ids.add(edge.toId)
      if (edge.toId === targetId) ids.add(edge.fromId)
    }
    return ids
  })

  const hasActiveFilter = createMemo(
    () => statusFilter() !== 'all' || focusedStage() !== null,
  )

  function nodeMatchesFilter(node: ChapterSkillNode): boolean {
    const stage = focusedStage()
    if (stage !== null && node.stageIndex !== stage) return false
    const filter = statusFilter()
    if (filter === 'ready') return node.status === 'active' || node.status === 'unlocked'
    if (filter === 'mastered') return node.status === 'mastered'
    if (filter === 'locked') return node.status === 'locked'
    return true
  }

  const masteredCount = createMemo(
    () => graph().nodes.filter((n) => n.status === 'mastered').length,
  )
  const readyCount = createMemo(
    () => graph().nodes.filter((n) => n.status === 'active' || n.status === 'unlocked').length,
  )

  const subjectCompletionPct = createMemo(() => {
    const pct = derived.subjectProgress[selectedSubject()] ?? 0
    return Math.round(pct * 100)
  })

  function pickSubject(id: SubjectId): void {
    if (id === selectedSubject()) return
    playActionTick(app.soundEnabled)
    setSelectedSubject(id)
    setSelectedChapterId(null)
    setHoveredChapterId(null)
  }

  function pickNode(node: ChapterSkillNode): void {
    playActionTick(app.soundEnabled)
    setSelectedChapterId(node.chapterId)
  }

  function jumpToChapter(chapterId: string): void {
    playActionTick(app.soundEnabled)
    setStatusFilter('all')
    setFocusedStage(null)
    setSelectedChapterId(chapterId)
  }

  function toggleStageFocus(idx: number): void {
    playActionTick(app.soundEnabled)
    setFocusedStage((prev) => (prev === idx ? null : idx))
  }

  function clearFilters(): void {
    playActionTick(app.soundEnabled)
    setStatusFilter('all')
    setFocusedStage(null)
  }

  async function openInLearning(videoId?: string | null): Promise<void> {
    playActionTick(app.soundEnabled)
    await ensureCatalog('delta-local')
    const targetVideo = videoId ?? selectedNode()?.nextVideoId
    if (targetVideo) {
      selectLecture('delta-local', targetVideo)
    } else {
      selectCourse('delta-local', selectedSubject())
    }
    app.setTab('learning')
  }

  function watchInTheater(videoId: string): void {
    void openInLearning(videoId)
  }

  function completeLessonQuick(videoId: string, title: string, alreadyCompleted: boolean): void {
    if (alreadyCompleted) {
      watchInTheater(videoId)
      return
    }
    appStore.getState().markVideoComplete(videoId)
    toast('Skill node advanced', {
      description: `Completed "${title}"`,
    })
  }

  return (
    <GlassCard class={cn('flex flex-col overflow-hidden', props?.horizontal ? 'h-full max-h-full' : '')}>
      {/* Header + Underline Subject Track Tabs */}
      <div class="flex flex-col">
        <div class="flex flex-wrap items-end justify-between gap-3 px-5 sm:px-6 pt-5 pb-3.5">
          <div>
            <p class="kicker mb-1">Mastery Map</p>
            <h3 class="font-heading text-[17px] font-semibold tracking-tight text-foreground leading-tight">
              Interactive Skill Tree
            </h3>
            <p class="text-[12.5px] text-muted-foreground mt-1 tabular-nums">
              <span class="text-foreground/90 font-medium">{masteredCount()}/{graph().nodes.length}</span> mastered ·{' '}
              {readyCount()} ready · <span class="font-mono text-[11.5px]">{subjectCompletionPct()}%</span> track completion
            </p>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            {/* Node Status Spotlight Filter */}
            <div
              class="inline-flex items-center gap-0.5 rounded-[8px] bg-white/[0.03] ring-1 ring-inset ring-white/[0.08] p-0.5"
              role="group"
              aria-label="Filter skill nodes"
            >
              <For each={TREE_FILTERS}>
                {(item) => {
                  const active = () => statusFilter() === item.id
                  return (
                    <button
                      type="button"
                      aria-pressed={active() ? 'true' : 'false'}
                      onClick={() => {
                        playActionTick(app.soundEnabled)
                        setStatusFilter(item.id)
                      }}
                      class={cn(
                        'rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0',
                        active()
                          ? 'bg-white/[0.13] text-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.14)]'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {item.label}
                    </button>
                  )
                }}
              </For>
            </div>

            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                app.setTab('syllabus')
              }}
              class="flex items-center gap-1.5 rounded-[7px] btn-surface-cta px-3 py-1.5 text-[12px] font-medium whitespace-nowrap shrink-0"
            >
              <ListChecks class="size-3.5" aria-hidden="true" />
              <span>Full Syllabus</span>
            </button>
          </div>
        </div>

        {/* Architectural Underline Subject Track Tabs (Smooothy damped rail) */}
        <SmooothySlider
          ariaLabel="Subject skill tracks"
          showControls={false}
          showProgress={false}
          velocitySkew={false}
          itemGapClass="[&>*]:pr-1 [&>*:last-child]:pr-0"
          class="rounded-none border-y border-white/[0.075] bg-white/[0.012]"
          trackClass="px-5 sm:px-6 items-center"
        >
          <div class="flex items-center shrink-0" role="tablist" aria-label="Subject skill tracks">
            <For each={subjects()}>
              {(sub) => {
                const Icon = untrack(() => SUBJECT_ICONS[sub.id] ?? BookOpen)
                const active = () => selectedSubject() === sub.id
                const pct = () => Math.round((derived.subjectProgress[sub.id] ?? 0) * 100)
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active() ? 'true' : 'false'}
                    onClick={() => pickSubject(sub.id)}
                    class={cn(
                      'relative flex items-center gap-2 px-3 py-2.5 text-[12.5px] transition-colors duration-150 whitespace-nowrap shrink-0',
                      active()
                        ? 'text-foreground font-semibold'
                        : 'text-muted-foreground font-medium hover:text-foreground/90',
                    )}
                  >
                    <Icon
                      class="size-3.5 shrink-0"
                      style={`color: ${sub.color}; opacity: ${active() ? 0.95 : 0.55}`}
                      aria-hidden="true"
                    />
                    <span>{sub.name}</span>
                    <span
                      class={cn(
                        'font-mono tabular-nums text-[11px]',
                        active() ? 'text-foreground/80' : 'text-muted-foreground/65',
                      )}
                    >
                      {pct()}%
                    </span>
                    <Show when={active()}>
                      <span
                        aria-hidden="true"
                        class="absolute inset-x-2 bottom-0 h-[1.5px] rounded-t-[1px]"
                        style="background: var(--tint-signal)"
                      />
                    </Show>
                  </button>
                )
              }}
            </For>
          </div>
        </SmooothySlider>
      </div>

      {/* Two-Zone Skill Graph + Integrated Hairline-Divided Node Inspector */}
      <div
        class={cn(
          'grid grid-cols-1 items-stretch',
          props?.horizontal ? 'lg:grid-cols-12 flex-1 min-h-0' : 'xl:grid-cols-12',
        )}
      >
        {/* Left/Main Zone: 4-Stage Branching Blueprint Canvas */}
        <div
          class={cn(
            'flex flex-col gap-3 p-4 sm:p-5 dot-grid bg-[oklch(0.12_0_0/0.65)]',
            props?.horizontal ? 'lg:col-span-8 min-h-0 overflow-y-auto md:overflow-hidden scroll-thin' : 'xl:col-span-8',
          )}
        >
          {/* Stage Headers (Desktop 4-col — aligned directly over node edges) */}
          <div class="hidden md:flex items-center justify-between gap-2">
            <div class="grid grid-cols-4 flex-1">
              <For each={SKILL_STAGE_LABELS}>
                {(stage, idx) => {
                  const activeStage = () => focusedStage() === idx()
                  return (
                    <div class="px-[8%]">
                      <button
                        type="button"
                        onClick={() => toggleStageFocus(idx())}
                        aria-pressed={activeStage() ? 'true' : 'false'}
                        title={activeStage() ? 'Click to show all stages' : `Focus ${stage}`}
                        class={cn(
                          'w-full flex items-center gap-1.5 pb-1.5 border-b text-left transition-colors duration-150 whitespace-nowrap',
                          activeStage()
                            ? 'border-white/75 text-foreground'
                            : focusedStage() !== null
                              ? 'border-white/[0.06] text-muted-foreground/45 hover:text-foreground'
                              : 'border-white/[0.09] text-muted-foreground hover:text-foreground hover:border-white/25',
                        )}
                      >
                        <span class="font-mono text-[10px] opacity-65 tabular-nums">0{idx() + 1}</span>
                        <span class="font-mono text-[10.5px] uppercase tracking-[0.08em] truncate">{stage}</span>
                      </button>
                    </div>
                  )
                }}
              </For>
            </div>
            <Show when={hasActiveFilter()}>
              <button
                type="button"
                onClick={clearFilters}
                class="font-mono text-[10.5px] uppercase tracking-[0.06em] text-foreground underline underline-offset-4 whitespace-nowrap shrink-0 pr-1"
              >
                Reset
              </button>
            </Show>
          </div>

          {/* Desktop Branching Graph (4 columns x 3 rows with exact edge-to-edge SVG connectors) */}
          <div class="hidden md:block relative">
            <svg
              viewBox="0 0 1000 390"
              preserveAspectRatio="none"
              aria-hidden="true"
              class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <For each={graph().edges}>
                {(edge) => {
                  const isConnected = () => {
                    const spot = spotlightId()
                    return spot !== null && (edge.fromId === spot || edge.toId === spot)
                  }
                  const isFlowing = () => edge.unlocked && !edge.mastered
                  return (
                    <path
                      d={edgePath(edge.fromCol, edge.fromRow, edge.toCol, edge.toRow)}
                      fill="none"
                      vector-effect="non-scaling-stroke"
                      stroke-width={isConnected() ? 2 : edge.mastered ? 1.5 : edge.unlocked ? 1.25 : 1}
                      stroke-dasharray={
                        isFlowing() ? '4 4' : edge.unlocked ? undefined : '2.5 3.5'
                      }
                      class={cn(
                        'transition-[opacity,stroke-width] duration-150',
                        isFlowing() && 'skill-edge-flow',
                      )}
                      style={
                        isConnected()
                          ? edge.unlocked
                            ? `stroke: ${activeSubjectColor()}; opacity: 0.95;`
                            : 'stroke: oklch(1 0 0 / 0.5);'
                          : edge.mastered
                            ? `stroke: ${activeSubjectColor()}; opacity: 0.52;`
                            : edge.unlocked
                              ? `stroke: ${activeSubjectColor()}; opacity: 0.28;`
                              : 'stroke: oklch(1 0 0 / 0.14);'
                      }
                    />
                  )
                }}
              </For>
            </svg>

            <div class="relative z-10 grid grid-cols-4 grid-rows-3">
              <For each={graph().nodes} keyed={(n) => n.chapterId}>
                {(node) => {
                  const isSelected = () => selectedNode()?.chapterId === node().chapterId
                  const isHovered = () => hoveredChapterId() === node().chapterId
                  const isNeighbor = () => !isSelected() && connectedNodeIds().has(node().chapterId)
                  const matches = () => nodeMatchesFilter(node())
                  const meta = () => STATUS_META[node().status]
                  const sc = () => activeSubjectColor()
                  const hasIn = () => incomingIds().has(node().chapterId)
                  const hasOut = () => outgoingIds().has(node().chapterId)
                  const portLit = () => isSelected() || isHovered() || isNeighbor() || node().status === 'mastered'
                  return (
                    <div
                      class="px-[8%] py-2 flex items-stretch"
                      style={`grid-column: ${node().stageIndex + 1}; grid-row: ${node().laneIndex + 1};`}
                    >
                      <button
                        type="button"
                        onClick={() => pickNode(node())}
                        onMouseEnter={() => setHoveredChapterId(node().chapterId)}
                        onMouseLeave={() => setHoveredChapterId((prev) => (prev === node().chapterId ? null : prev))}
                        aria-pressed={isSelected() ? 'true' : 'false'}
                        class={cn(
                          'relative w-full min-h-[108px] rounded-[9px] p-2.5 sm:p-3 text-left flex flex-col justify-between gap-2 transition-all duration-150 active:scale-[0.985]',
                          isSelected()
                            ? 'text-foreground'
                            : isHovered() || isNeighbor()
                              ? 'bg-[oklch(0.19_0_0)] ring-1 ring-white/28'
                              : node().status === 'locked'
                                ? 'bg-[oklch(0.132_0_0)] ring-1 ring-white/[0.07] opacity-65 hover:opacity-95'
                                : node().status === 'mastered'
                                  ? 'bg-[oklch(0.168_0_0)] ring-1 ring-white/[0.15] hover:bg-[oklch(0.19_0_0)]'
                                  : 'bg-[oklch(0.158_0_0)] ring-1 ring-white/[0.095] hover:bg-[oklch(0.185_0_0)]',
                          !matches() && !isSelected() && 'opacity-25 hover:opacity-80',
                        )}
                        style={
                          isSelected()
                            ? 'background: oklch(0.205 0 0); box-shadow: inset 0 1px 0 oklch(1 0 0 / 0.22), 0 0 0 1.5px var(--tint-signal)'
                            : undefined
                        }
                      >
                        {/* Precision circular port anchors locked to exact SVG line endpoints */}
                        <Show when={hasIn()}>
                          <span
                            aria-hidden="true"
                            class={cn(
                              'pointer-events-none absolute -left-[3.5px] top-1/2 -translate-y-1/2 size-[6px] rounded-full border border-[oklch(0.12_0_0)]',
                              isSelected() ? 'bg-white scale-110' : portLit() ? 'bg-white/75' : 'bg-white/22',
                            )}
                          />
                        </Show>
                        <Show when={hasOut()}>
                          <span
                            aria-hidden="true"
                            class={cn(
                              'pointer-events-none absolute -right-[3.5px] top-1/2 -translate-y-1/2 size-[6px] rounded-full border border-[oklch(0.12_0_0)]',
                              isSelected() ? 'bg-white scale-110' : portLit() ? 'bg-white/75' : 'bg-white/22',
                            )}
                          />
                        </Show>

                        <div class="flex items-center justify-between gap-1 text-[10.5px]">
                          <span class="font-mono text-muted-foreground/80 tabular-nums">
                            {String(node().number).padStart(2, '0')}
                          </span>
                          <span class={cn('flex items-center gap-1 font-mono uppercase tracking-[0.04em] whitespace-nowrap', meta().badgeClass)}>
                            <Show when={meta().icon} keyed>
                              {(CurrentStatusIcon) => (
                                <CurrentStatusIcon
                                  class="size-3 shrink-0"
                                  style={node().status === 'active' ? `color: ${sc()}` : undefined}
                                  aria-hidden="true"
                                />
                              )}
                            </Show>
                            <span>{meta().shortLabel}</span>
                          </span>
                        </div>

                        <p class="text-[12.5px] font-semibold text-foreground leading-[1.28] line-clamp-2">
                          {node().title}
                        </p>

                        <div class="flex flex-col gap-1 pt-0.5">
                          <div class="h-[3px] w-full rounded-[1px] bg-white/[0.08] overflow-hidden">
                            <div
                              class="h-full rounded-[1px] transition-[width] duration-300"
                              style={`width: ${node().completionPct}%; background: ${node().status === 'mastered' ? 'var(--success)' : sc()}`}
                            ></div>
                          </div>
                          <div class="flex items-center justify-between font-mono text-[10px] text-muted-foreground/85 tabular-nums">
                            <span>
                              {node().completedVideos}/{node().totalVideos}
                            </span>
                            <span>+{node().xpReward} XP</span>
                          </div>
                        </div>
                      </button>
                    </div>
                  )
                }}
              </For>
            </div>
          </div>

          {/* Mobile / Tablet Responsive Stage List (< md) */}
          <div class="md:hidden flex flex-col gap-3">
            <For each={SKILL_STAGE_LABELS}>
              {(stage, idx) => {
                const stageNodes = () =>
                  graph().nodes.filter(
                    (n) => n.stageIndex === idx() && nodeMatchesFilter(n),
                  )
                return (
                  <Show when={stageNodes().length > 0}>
                    <div class="flex flex-col gap-2">
                      <p class="kicker">
                        0{idx() + 1} · {stage}
                      </p>
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <For each={stageNodes()} keyed={(n) => n.chapterId}>
                          {(node) => {
                            const isSelected = () => selectedNode()?.chapterId === node().chapterId
                            const meta = () => STATUS_META[node().status]
                            return (
                              <button
                                type="button"
                                onClick={() => pickNode(node())}
                                aria-pressed={isSelected() ? 'true' : 'false'}
                                class={cn(
                                  'rounded-[9px] p-3 text-left flex flex-col gap-2 transition-colors',
                                  isSelected()
                                    ? 'bg-[oklch(0.2_0_0)]'
                                    : node().status === 'locked'
                                      ? 'bg-[oklch(0.135_0_0)] ring-1 ring-white/[0.06] opacity-70'
                                      : 'bg-[oklch(0.162_0_0)] ring-1 ring-white/[0.09]',
                                )}
                                style={
                                  isSelected()
                                    ? 'box-shadow: 0 0 0 1.5px var(--tint-signal)'
                                    : undefined
                                }
                              >
                                <div class="flex items-center justify-between gap-2 text-[11px]">
                                  <span class="font-mono text-muted-foreground tabular-nums">
                                    {String(node().number).padStart(2, '0')}
                                  </span>
                                  <span class={cn('flex items-center gap-1 font-mono uppercase tracking-[0.04em]', meta().badgeClass)}>
                                    <Show when={meta().icon} keyed>
                                      {(CurrentStatusIcon) => (
                                        <CurrentStatusIcon class="size-3 shrink-0" aria-hidden="true" />
                                      )}
                                    </Show>
                                    <span>{meta().shortLabel}</span>
                                  </span>
                                </div>
                                <p class="text-[13px] font-semibold text-foreground">{node().title}</p>
                                <div class="flex items-center justify-between font-mono text-[10.5px] text-muted-foreground tabular-nums">
                                  <span>
                                    {node().completedVideos}/{node().totalVideos} lessons
                                  </span>
                                  <span>{node().completionPct}%</span>
                                </div>
                              </button>
                            )
                          }}
                        </For>
                      </div>
                    </div>
                  </Show>
                )
              }}
            </For>
            <Show when={hasActiveFilter() && graph().nodes.every((n) => !nodeMatchesFilter(n))}>
              <div class="rounded-[9px] p-4 text-center flex flex-col items-center gap-2">
                <p class="text-[13px] text-muted-foreground">No chapters match this filter yet.</p>
                <button
                  type="button"
                  onClick={clearFilters}
                  class="rounded-[7px] btn-surface-cta px-3 py-1.5 text-[12px] font-medium"
                >
                  Show all chapters
                </button>
              </div>
            </Show>
          </div>
        </div>

        {/* Right Zone: Integrated Hairline-Divided Node Inspector (no nested elevated box) */}
        <div
          class={cn(
            'p-5 flex flex-col justify-between gap-4 border-t border-white/[0.075] bg-[oklch(0.15_0_0/0.6)]',
            props?.horizontal
              ? 'lg:col-span-4 lg:border-t-0 lg:border-l min-h-0 overflow-hidden'
              : 'xl:col-span-4 xl:border-t-0 xl:border-l',
          )}
        >
          <Show when={selectedNode()} keyed>
            {(node) => {
              const meta = () => STATUS_META[node.status]
              return (
                <>
                  <div class={cn('flex flex-col gap-3', props?.horizontal && 'min-h-0 flex-1 overflow-hidden')}>
                    <div class="flex items-center justify-between gap-2">
                      <span class="kicker">
                        {node.stageLabel} · {String(node.number).padStart(2, '0')}
                      </span>
                      <span class={cn('flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.05em]', meta().badgeClass)}>
                        <Show when={meta().icon} keyed>
                          {(CurrentStatusIcon) => (
                            <CurrentStatusIcon
                              class="size-3 shrink-0"
                              style={node.status === 'active' ? `color: ${activeSubjectColor()}` : undefined}
                              aria-hidden="true"
                            />
                          )}
                        </Show>
                        <span>{meta().label}</span>
                      </span>
                    </div>

                    <div>
                      <h4 class="font-heading text-[19px] font-semibold tracking-tight leading-snug text-foreground">
                        {node.title}
                      </h4>
                      <div class="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground mt-1.5 tabular-nums">
                        <span class="flex items-center gap-1">
                          <Clock class="size-3" aria-hidden="true" />
                          {node.durationMin}m
                        </span>
                        <span aria-hidden="true" class="text-white/20">·</span>
                        <span class="flex items-center gap-1">
                          <Zap class="size-3" style={`color: ${activeSubjectColor()}`} aria-hidden="true" />
                          +{node.xpReward} XP
                        </span>
                        <span aria-hidden="true" class="text-white/20">·</span>
                        <span>{node.completionPct}%</span>
                      </div>

                      <div class="h-1 w-full rounded-[2px] bg-white/[0.08] overflow-hidden mt-3">
                        <div
                          class="h-full rounded-[2px] transition-[width] duration-300"
                          style={`width: ${node.completionPct}%; background: ${node.status === 'mastered' ? 'var(--success)' : activeSubjectColor()}`}
                        ></div>
                      </div>
                    </div>

                    <Show when={node.prerequisiteTitles.length > 0}>
                      <div class="flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                        <p class="truncate">
                          From: <span class="text-foreground/85">{node.prerequisiteTitles.join(' / ')}</span>
                        </p>
                        <Show when={node.status === 'locked' && node.prerequisiteIds[0]}>
                          {(prereqId) => (
                            <button
                              type="button"
                              onClick={() => jumpToChapter(prereqId())}
                              class="text-primary underline underline-offset-4 font-medium whitespace-nowrap shrink-0"
                            >
                              Trace prereq
                            </button>
                          )}
                        </Show>
                      </div>
                    </Show>

                    {/* Lesson Checklist inside Selected Skill Node */}
                    <div
                      class={cn(
                        'flex flex-col gap-1 pt-3 border-t border-white/[0.075]',
                        props?.horizontal && 'min-h-0 flex-1 overflow-y-auto scroll-thin pr-0.5',
                      )}
                    >
                      <div class="flex items-center justify-between mb-1 shrink-0">
                        <p class="kicker">Node Lessons</p>
                        <span class="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                          {node.completedVideos}/{node.totalVideos}
                        </span>
                      </div>
                      <div class="divide-y divide-white/[0.06]">
                        <For each={node.videos}>
                          {(v) => (
                            <div class="flex items-center gap-2.5 py-2 first:pt-1 last:pb-0.5 hover:bg-white/[0.035] rounded-[6px] px-2 -mx-2 transition-colors duration-150">
                              <button
                                type="button"
                                onClick={() => completeLessonQuick(v.id, v.title, v.completed)}
                                aria-label={
                                  v.completed
                                    ? `Watch ${v.title}`
                                    : `Mark ${v.title} complete`
                                }
                                title={v.completed ? 'Completed — click to watch' : 'Mark lesson complete (+XP)'}
                                class={cn(
                                  'grid place-items-center size-5 rounded-[5px] shrink-0 transition-all active:scale-90',
                                  v.completed
                                    ? 'bg-white text-black'
                                    : 'bg-white/[0.04] ring-1 ring-inset ring-white/[0.14] text-muted-foreground/70 hover:text-foreground hover:bg-white/[0.12]',
                                )}
                              >
                                <Check class="size-3" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                onClick={() => watchInTheater(v.id)}
                                class="min-w-0 flex-1 text-left group"
                              >
                                <span
                                  class={cn(
                                    'block text-[12.5px] font-medium truncate transition-colors group-hover:text-foreground',
                                    v.completed ? 'text-muted-foreground line-through decoration-white/30' : 'text-foreground/92',
                                  )}
                                >
                                  {v.title}
                                </span>
                                <span class="block text-[11px] text-muted-foreground/80 truncate">
                                  {v.instructor}
                                </span>
                              </button>

                              <span class="font-mono text-[10.5px] text-muted-foreground/75 tabular-nums shrink-0">
                                {Math.round(v.durationSec / 60)}m
                              </span>

                              <button
                                type="button"
                                onClick={() => watchInTheater(v.id)}
                                aria-label={`Play ${v.title}`}
                                class="grid place-items-center size-6 rounded-[5px] text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors shrink-0"
                              >
                                <Play class="size-3 fill-current" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  </div>

                  <Show
                    when={node.status === 'locked' && node.prerequisiteIds[0]}
                    fallback={
                      <button
                        type="button"
                        onClick={() => void openInLearning(node.nextVideoId)}
                        class="w-full flex items-center justify-center gap-2 rounded-[8px] px-4 py-2.5 text-[13px] font-semibold btn-tint-solid whitespace-nowrap"
                      >
                        <span>
                          {node.status === 'mastered'
                            ? 'Review in Learning'
                            : node.status === 'active'
                              ? 'Continue Lesson'
                              : 'Start Chapter Node'}
                        </span>
                        <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
                      </button>
                    }
                  >
                    {(prereqId) => (
                      <button
                        type="button"
                        onClick={() => jumpToChapter(prereqId())}
                        class="w-full flex items-center justify-center gap-2 rounded-[8px] btn-instrument px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap"
                      >
                        <span>Unlock via {node.prerequisiteTitles[0] ?? 'Prerequisite'}</span>
                        <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </Show>
                </>
              )
            }}
          </Show>
        </div>
      </div>
    </GlassCard>
  )
}
