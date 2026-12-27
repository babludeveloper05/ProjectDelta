// ============================================================================
// KnowledgeGraph — interactive monochrome Obsidian-style force-directed graph.
// ----------------------------------------------------------------------------
// Features:
//   - Connects Notes, Subjects, and #tags via [[wiki links]], subject, and tag edges
//   - Smooth pointer drag on any node + background pan + zoom controls
//   - Hover any node to spotlight its immediate neighborhood
//   - Click any Note node to preview excerpt, backlinks, and jump straight in
//   - Filter toggles: Subjects, Tags, Labels, Orphans + search highlight
// ============================================================================
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  Search, Plus, Minus, RotateCcw, BookOpen, FileText, ArrowUpRight,
} from '@/components/icons'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import {
  buildKnowledgeGraph,
  findBacklinksAndMentions,
  type GraphNode,
  type NotesViewMode,
} from '@/state/workspace-links.solid'
import { extractWikiLinks } from './notion-blocks'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'

interface Pos {
  x: number
  y: number
  vx: number
  vy: number
}

export interface KnowledgeGraphProps {
  onOpenNote: (noteId: string, mode?: NotesViewMode) => void
  onCreateNote?: () => void
  viewBar?: JSX.Element
}

function seededAngle(id: string, idx: number, total: number): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  const jitter = ((Math.abs(h) % 100) / 100 - 0.5) * 0.25
  return (idx / Math.max(1, total)) * Math.PI * 2 + jitter
}

export default function KnowledgeGraph(props: KnowledgeGraphProps): JSX.Element {
  const [showSubjects, setShowSubjects] = createSignal(true)
  const [showTags, setShowTags] = createSignal(true)
  const [showOrphans, setShowOrphans] = createSignal(true)
  const [showLabels, setShowLabels] = createSignal(true)
  const [search, setSearch] = createSignal('')
  const [hoveredId, setHoveredId] = createSignal<string | null>(null)
  const [selectedId, setSelectedId] = createSignal<string | null>(null)

  // Pan & zoom state (SVG viewBox centered around 0,0)
  const [pan, setPan] = createSignal({ x: 0, y: 0 })
  const [zoom, setZoom] = createSignal(1)
  const [tick, setTick] = createSignal(0)

  const positions = new Map<string, Pos>()
  let dragNodeId: string | null = null
  let isPanning = false
  let lastPtr = { x: 0, y: 0 }
  let svgEl: SVGSVGElement | undefined
  let rafId: number | null = null
  let simStepsLeft = 0

  const graph = createMemo(() => {
    const raw = buildKnowledgeGraph(app.notes, {
      includeSubjects: showSubjects(),
      includeTags: showTags(),
    })
    if (showOrphans()) return raw
    const keep = new Set(raw.nodes.filter((n) => n.degree > 0).map((n) => n.id))
    return {
      nodes: raw.nodes.filter((n) => keep.has(n.id)),
      edges: raw.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
    }
  })

  function ensurePositions(nodes: GraphNode[]) {
    const subjectNodes = nodes.filter((n) => n.kind === 'subject')
    const noteNodes = nodes.filter((n) => n.kind === 'note')
    const tagNodes = nodes.filter((n) => n.kind === 'tag')

    subjectNodes.forEach((n, i) => {
      if (!positions.has(n.id)) {
        const a = seededAngle(n.id, i, subjectNodes.length)
        positions.set(n.id, { x: Math.cos(a) * 140, y: Math.sin(a) * 120, vx: 0, vy: 0 })
      }
    })
    noteNodes.forEach((n, i) => {
      if (!positions.has(n.id)) {
        const a = seededAngle(n.id, i, noteNodes.length)
        const r = 210 + (i % 3) * 58
        positions.set(n.id, { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0 })
      }
    })
    tagNodes.forEach((n, i) => {
      if (!positions.has(n.id)) {
        const a = seededAngle(n.id, i, tagNodes.length)
        positions.set(n.id, { x: Math.cos(a) * 320, y: Math.sin(a) * 240, vx: 0, vy: 0 })
      }
    })
  }

  function stepSimulation() {
    const g = graph()
    const nodes = g.nodes
    const edges = g.edges
    ensurePositions(nodes)

    // Repulsion between nodes
    const repulsion = 3400
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]!
      const pa = positions.get(a.id)!
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]!
        const pb = positions.get(b.id)!
        let dx = pb.x - pa.x
        let dy = pb.y - pa.y
        const distSq = dx * dx + dy * dy + 120
        const dist = Math.sqrt(distSq)
        const force = repulsion / distSq
        dx /= dist
        dy /= dist
        if (dragNodeId !== a.id) {
          pa.vx -= dx * force
          pa.vy -= dy * force
        }
        if (dragNodeId !== b.id) {
          pb.vx += dx * force
          pb.vy += dy * force
        }
      }
    }

    // Spring attraction along edges
    for (const e of edges) {
      const pa = positions.get(e.source)
      const pb = positions.get(e.target)
      if (!pa || !pb) continue
      const targetLen = e.kind === 'wikilink' ? 115 : e.kind === 'subject' ? 135 : 155
      const k = e.kind === 'wikilink' ? 0.045 : 0.028
      const dx = pb.x - pa.x
      const dy = pb.y - pa.y
      const dist = Math.sqrt(dx * dx + dy * dy) || 1
      const force = (dist - targetLen) * k
      const fx = (dx / dist) * force
      const fy = (dy / dist) * force
      if (dragNodeId !== e.source) {
        pa.vx += fx
        pa.vy += fy
      }
      if (dragNodeId !== e.target) {
        pb.vx -= fx
        pb.vy -= fy
      }
    }

    // Gentle gravity towards origin + damping
    for (const n of nodes) {
      const p = positions.get(n.id)!
      if (dragNodeId === n.id) {
        p.vx = 0
        p.vy = 0
        continue
      }
      p.vx -= p.x * 0.0085
      p.vy -= p.y * 0.0085
      p.vx *= 0.78
      p.vy *= 0.78
      p.x += Math.max(-18, Math.min(18, p.vx))
      p.y += Math.max(-18, Math.min(18, p.vy))
    }
  }

  function kickSimulation(steps = 90) {
    simStepsLeft = Math.max(simStepsLeft, steps)
    if (rafId !== null) return
    const run = () => {
      if (simStepsLeft <= 0 && !dragNodeId) {
        rafId = null
        return
      }
      stepSimulation()
      setTick((t) => t + 1)
      simStepsLeft = Math.max(0, simStepsLeft - 1)
      rafId = requestAnimationFrame(run)
    }
    rafId = requestAnimationFrame(run)
  }

  createEffect(
    () => [graph().nodes.length, graph().edges.length] as const,
    () => {
      ensurePositions(graph().nodes)
      kickSimulation(110)
    },
  )

  onSettled(() => {
    ensurePositions(graph().nodes)
    kickSimulation(110)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
    }
  })

  const focusNodeId = createMemo(() => hoveredId() ?? selectedId())

  const neighborSet = createMemo(() => {
    const id = focusNodeId()
    if (!id) return null
    const set = new Set<string>([id])
    for (const e of graph().edges) {
      if (e.source === id) set.add(e.target)
      if (e.target === id) set.add(e.source)
    }
    return set
  })

  const queryLower = createMemo(() => search().trim().toLowerCase())

  function nodeRadius(n: GraphNode): number {
    if (n.kind === 'subject') return 14 + Math.min(8, n.degree * 1.4)
    if (n.kind === 'tag') return 7 + Math.min(5, n.degree * 1.0)
    return 9 + Math.min(9, n.degree * 1.6)
  }

  function isNodeDimmed(n: GraphNode): boolean {
    const q = queryLower()
    if (q && !n.label.toLowerCase().includes(q) && !(n.subject?.toLowerCase().includes(q))) {
      return true
    }
    const nbrs = neighborSet()
    if (nbrs && !nbrs.has(n.id)) return true
    return false
  }

  function screenToGraphDelta(dxPx: number, dyPx: number): { dx: number; dy: number } {
    const rect = svgEl?.getBoundingClientRect()
    const scale = rect ? 900 / Math.max(200, Math.min(rect.width, rect.height)) : 1
    return { dx: (dxPx * scale) / zoom(), dy: (dyPx * scale) / zoom() }
  }

  function onSvgPointerDown(e: PointerEvent) {
    if ((e.target as Element).closest('[data-graph-node]')) return
    isPanning = true
    lastPtr = { x: e.clientX, y: e.clientY }
    setSelectedId(null)
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  }

  function onSvgPointerMove(e: PointerEvent) {
    const dxPx = e.clientX - lastPtr.x
    const dyPx = e.clientY - lastPtr.y
    lastPtr = { x: e.clientX, y: e.clientY }
    if (dragNodeId) {
      const p = positions.get(dragNodeId)
      if (p) {
        const d = screenToGraphDelta(dxPx, dyPx)
        p.x += d.dx
        p.y += d.dy
        kickSimulation(18)
      }
      return
    }
    if (isPanning) {
      const d = screenToGraphDelta(dxPx, dyPx)
      setPan((prev) => ({ x: prev.x + d.dx, y: prev.y + d.dy }))
    }
  }

  function onSvgPointerUp(e: PointerEvent) {
    dragNodeId = null
    isPanning = false
    ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault()
    const factor = e.deltaY > 0 ? 0.9 : 1.12
    setZoom((z) => Math.max(0.35, Math.min(2.8, z * factor)))
  }

  const selectedNote = createMemo(() => {
    const id = selectedId()
    if (!id || !id.startsWith('note:')) return null
    const refId = id.slice(5)
    return app.notes.find((n) => n.id === refId) ?? null
  })

  const selectedBacklinks = createMemo(() =>
    findBacklinksAndMentions(selectedNote(), app.notes).backlinks,
  )

  const selectedOutgoing = createMemo(() => {
    const n = selectedNote()
    if (!n) return []
    return extractWikiLinks(n.content)
  })

  const wikiLinkCount = createMemo(() => graph().edges.filter((e) => e.kind === 'wikilink').length)

  return (
    <div class="relative flex flex-col h-full min-h-0 w-full bg-[#090909] overflow-hidden">
      {/* Top toolbar */}
      <div class="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-black/60 backdrop-blur-sm shrink-0">
        <div class="flex items-center gap-2.5 flex-wrap min-w-0">
          <Show when={props.viewBar}>{props.viewBar}</Show>
          <span class="hidden md:inline font-mono text-[10.5px] tabular text-white/50">
            {graph().nodes.length} nodes · {graph().edges.length} links ({wikiLinkCount()} [[wiki]])
          </span>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <div class="flex items-center gap-1.5 border border-white/[0.1] bg-white/[0.03] rounded-[6px] px-2 py-1">
            <Search class="size-3 text-white/45" aria-hidden="true" />
            <input
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
              placeholder="Highlight node…"
              aria-label="Highlight graph node"
              class="w-28 sm:w-36 bg-transparent text-[11.5px] text-white placeholder:text-white/40 outline-none"
            />
          </div>

          <For
            each={[
              { label: 'Subjects', active: showSubjects, toggle: () => setShowSubjects((v) => !v) },
              { label: 'Tags', active: showTags, toggle: () => setShowTags((v) => !v) },
              { label: 'Orphans', active: showOrphans, toggle: () => setShowOrphans((v) => !v) },
              { label: 'Labels', active: showLabels, toggle: () => setShowLabels((v) => !v) },
            ]}
          >
            {(f) => (
              <button
                type="button"
                onClick={() => {
                  playActionTick(app.soundEnabled)
                  f.toggle()
                }}
                aria-pressed={f.active() ? 'true' : 'false'}
                class={cn(
                  'rounded-[5px] border px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors',
                  f.active()
                    ? 'bg-white text-neutral-950 border-white font-semibold'
                    : 'bg-white/[0.03] text-white/55 border-white/[0.1] hover:text-white',
                )}
              >
                {f.label}
              </button>
            )}
          </For>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div class="relative flex-1 min-h-0 flex">
        <div
          class="relative flex-1 min-w-0 min-h-0 overflow-hidden select-none"
          style="background-image: radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px); background-size: 26px 26px;"
        >
          <svg
            ref={(el) => (svgEl = el)}
            viewBox="-450 -320 900 640"
            class="w-full h-full cursor-grab active:cursor-grabbing touch-none"
            onPointerDown={onSvgPointerDown}
            onPointerMove={onSvgPointerMove}
            onPointerUp={onSvgPointerUp}
            onPointerCancel={onSvgPointerUp}
            onWheel={onWheel}
          >
            <g transform={`translate(${pan().x * zoom()} ${pan().y * zoom()}) scale(${zoom()})`}>
              {/* Edges */}
              <For each={graph().edges}>
                {(e) => {
                  const p1 = () => {
                    tick()
                    return positions.get(e.source) ?? { x: 0, y: 0 }
                  }
                  const p2 = () => {
                    tick()
                    return positions.get(e.target) ?? { x: 0, y: 0 }
                  }
                  const highlighted = () => {
                    const id = focusNodeId()
                    return id !== null && (e.source === id || e.target === id)
                  }
                  const dimmed = () => {
                    const id = focusNodeId()
                    return id !== null && !highlighted()
                  }
                  return (
                    <line
                      x1={p1().x}
                      y1={p1().y}
                      x2={p2().x}
                      y2={p2().y}
                      stroke={e.kind === 'wikilink' ? '#ffffff' : e.kind === 'subject' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.28)'}
                      stroke-width={highlighted() ? (e.kind === 'wikilink' ? 2.2 : 1.5) : e.kind === 'wikilink' ? 1.4 : 0.9}
                      stroke-dasharray={e.kind === 'tag' ? '3 3' : undefined}
                      opacity={dimmed() ? 0.08 : highlighted() ? 0.95 : e.kind === 'wikilink' ? 0.72 : 0.35}
                    />
                  )
                }}
              </For>

              {/* Nodes */}
              <For each={graph().nodes}>
                {(n) => {
                  const p = () => {
                    tick()
                    return positions.get(n.id) ?? { x: 0, y: 0 }
                  }
                  const r = () => nodeRadius(n)
                  const isSel = () => selectedId() === n.id
                  const dim = () => isNodeDimmed(n)

                  return (
                    <g
                      data-graph-node={n.id}
                      transform={`translate(${p().x} ${p().y})`}
                      opacity={dim() ? 0.16 : 1}
                      class="cursor-pointer"
                      onPointerEnter={() => setHoveredId(n.id)}
                      onPointerLeave={() => {
                        if (hoveredId() === n.id) setHoveredId(null)
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        dragNodeId = n.id
                        lastPtr = { x: e.clientX, y: e.clientY }
                        setSelectedId(n.id)
                        playActionTick(app.soundEnabled)
                        svgEl?.setPointerCapture?.(e.pointerId)
                      }}
                      onDblClick={() => {
                        if (n.kind === 'note' && n.refId) {
                          props.onOpenNote(n.refId, 'ledger')
                        }
                      }}
                    >
                      <Show when={isSel()}>
                        <circle
                          r={r() + 6}
                          fill="none"
                          stroke="#ffffff"
                          stroke-width="1"
                          stroke-dasharray="3 2"
                          opacity="0.7"
                        />
                      </Show>
                      <circle
                        r={r()}
                        fill={
                          n.kind === 'subject'
                            ? '#ffffff'
                            : n.kind === 'tag'
                              ? '#1a1a1a'
                              : '#d8d8d8'
                        }
                        stroke={
                          n.kind === 'subject'
                            ? '#000000'
                            : n.kind === 'tag'
                              ? 'rgba(255,255,255,0.65)'
                              : '#090909'
                        }
                        stroke-width={n.kind === 'tag' ? 1.2 : 1.5}
                      />
                      <Show when={showLabels() || isSel() || hoveredId() === n.id}>
                        <text
                          y={r() + 13}
                          text-anchor="middle"
                          fill={n.kind === 'subject' ? '#ffffff' : n.kind === 'tag' ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.88)'}
                          font-size={n.kind === 'subject' ? '11' : n.kind === 'tag' ? '9.5' : '10'}
                          font-weight={n.kind === 'subject' ? 700 : 500}
                          class="pointer-events-none"
                        >
                          {n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}
                        </text>
                      </Show>
                    </g>
                  )
                }}
              </For>
            </g>
          </svg>

          {/* Bottom-left zoom & legend controls */}
          <div class="absolute bottom-4 left-4 flex items-center gap-1.5 bg-black/75 border border-white/[0.12] rounded-[8px] px-2 py-1.5 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.35, z * 0.85))}
              aria-label="Zoom out"
              class="grid place-items-center size-6 rounded-[4px] hover:bg-white/10 text-white/80"
            >
              <Minus class="size-3" aria-hidden="true" />
            </button>
            <span class="font-mono text-[10px] tabular text-white/65 w-10 text-center">
              {Math.round(zoom() * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.8, z * 1.18))}
              aria-label="Zoom in"
              class="grid place-items-center size-6 rounded-[4px] hover:bg-white/10 text-white/80"
            >
              <Plus class="size-3" aria-hidden="true" />
            </button>
            <span aria-hidden="true" class="w-px h-3.5 bg-white/15 mx-1" />
            <button
              type="button"
              onClick={() => {
                setPan({ x: 0, y: 0 })
                setZoom(1)
                kickSimulation(70)
              }}
              aria-label="Reset graph view"
              title="Reset view & re-center"
              class="grid place-items-center size-6 rounded-[4px] hover:bg-white/10 text-white/80"
            >
              <RotateCcw class="size-3" aria-hidden="true" />
            </button>
            <span aria-hidden="true" class="hidden sm:inline-block w-px h-3.5 bg-white/15 mx-1" />
            <span class="hidden sm:inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.06em] text-white/50 pr-1">
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-full bg-white" />Subject</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-full bg-neutral-300" />Note</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-full border border-white/70" />Tag</span>
            </span>
          </div>
        </div>

        {/* Right Node Inspector Panel (shows when a note node is selected) */}
        <Show when={selectedNote()}>
          {(note) => (
            <aside class="hidden sm:flex w-[280px] shrink-0 flex-col justify-between border-l border-white/[0.1] bg-black/70 backdrop-blur-sm p-4 overflow-y-auto scroll-thin">
              <div class="space-y-4">
                <div>
                  <span class="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">
                    {note().subject}
                  </span>
                  <h3 class="font-heading text-[17px] font-bold tracking-tight text-white mt-0.5 leading-snug">
                    {note().title || 'Untitled note'}
                  </h3>
                  <p class="font-mono text-[10px] tabular text-white/50 mt-1">
                    {note().content.trim() ? note().content.trim().split(/\s+/).length : 0} words · {note().tags.length} tags
                  </p>
                </div>

                <p class="text-[12.5px] text-white/65 leading-relaxed line-clamp-5 border-y border-white/[0.08] py-3">
                  {note().content.trim() || 'Empty note — open to start writing.'}
                </p>

                <Show when={selectedOutgoing().length > 0}>
                  <div>
                    <p class="font-mono text-[9px] uppercase tracking-[0.12em] text-white/45 mb-1.5">
                      Outgoing Links ({selectedOutgoing().length})
                    </p>
                    <div class="flex flex-wrap gap-1">
                      <For each={selectedOutgoing()}>
                        {(link) => (
                          <button
                            type="button"
                            onClick={() => {
                              const target = appStore.getState().notes.find(
                                (x) => x.title.trim().toLowerCase() === link.toLowerCase(),
                              )
                              if (target) props.onOpenNote(target.id, 'ledger')
                            }}
                            class="rounded-[4px] border border-white/15 bg-white/[0.04] hover:bg-white/12 px-1.5 py-0.5 font-mono text-[9.5px] text-white/80"
                          >
                            ↗ {link}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>

                <Show when={selectedBacklinks().length > 0}>
                  <div>
                    <p class="font-mono text-[9px] uppercase tracking-[0.12em] text-white/45 mb-1.5">
                      Backlinks ({selectedBacklinks().length})
                    </p>
                    <div class="space-y-1">
                      <For each={selectedBacklinks()}>
                        {(bl) => (
                          <button
                            type="button"
                            onClick={() => props.onOpenNote(bl.id, 'ledger')}
                            class="w-full flex items-center justify-between gap-2 text-left rounded-[5px] border border-white/10 bg-white/[0.03] hover:bg-white/10 px-2 py-1.5 text-[11.5px] text-white/85"
                          >
                            <span class="truncate flex items-center gap-1.5">
                              <FileText class="size-3 shrink-0 opacity-60" aria-hidden="true" />
                              {bl.title}
                            </span>
                            <ArrowUpRight class="size-3 shrink-0 opacity-50" aria-hidden="true" />
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>
              </div>

              <div class="pt-4 mt-4 border-t border-white/[0.08] flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => props.onOpenNote(note().id, 'ledger')}
                  class="w-full inline-flex items-center justify-center gap-1.5 rounded-[7px] bg-white text-neutral-950 hover:bg-white/90 px-3 py-2 text-[12px] font-semibold"
                >
                  Open in Editor <ArrowUpRight class="size-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => props.onOpenNote(note().id, 'book')}
                  class="w-full inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-white/15 bg-white/[0.04] hover:bg-white/10 px-3 py-2 text-[12px] font-medium text-white/85"
                >
                  <BookOpen class="size-3.5" aria-hidden="true" /> Open in Book
                </button>
              </div>
            </aside>
          )}
        </Show>
      </div>
    </div>
  )
}
