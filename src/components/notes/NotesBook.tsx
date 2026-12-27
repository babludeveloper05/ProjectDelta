// ============================================================================
// NotesBook — multi-volume interactive 3D monochrome subject notebooks.
// ----------------------------------------------------------------------------
// Features:
//   - Subject Bookshelf displaying a dedicated cloth hardcover volume per
//     subject with unique stippled dot-matrix emblems and page/word stats
//   - Full-screen 3D open spread with live pointer-driven page drag/scrub,
//     curled corner peels, and dynamic spine/leaf shadows
//   - Per-subject month ink stamps (localStorage persisted) & monogram thump
//   - Draggable Scholar ID tag resting on the cutting mat (flip to inspect stats)
//   - Ruled / Dot / Blank paper style toggle + Ivory / Slate monochrome themes
//   - Keyboard (← / →, PageUp / PageDown, Esc to shelf) & synthesized rustle
// ============================================================================
import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  ChevronLeft, ChevronRight, Plus, Pin, PinOff, Trash2, Copy, Download,
  Check, BookOpen, Tag, Search, RotateCcw, FileText, ArrowLeft, Library,
} from '@/components/icons'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import type { NoteItem } from '@/data/content/content-types'
import { playPageFlip, playActionTick } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import NotionEditor from './NotionEditor'
import NotesViewBar from './NotesViewBar'
import { extractWikiLinks, NOTE_TEMPLATES, type NoteTemplate, type OutlineEntry } from './notion-blocks'
import {
  findBacklinksAndMentions,
  linkMentionInText,
  pendingNoteId,
  setPendingNoteId,
  type NotesViewMode,
} from '@/state/workspace-links.solid'

type PaperTheme = 'ivory' | 'slate'
type PaperPattern = 'ruled' | 'dots' | 'blank'

type DragFlipState = {
  dir: 'next' | 'prev'
  /** 0 = flat at start side, 1 = completely turned across spine */
  progress: number
  dragging: boolean
  fromSpread: number
  toSpread: number
}

const STAMPS_KEY = 'delta.notebook.stamps.v1'
const STAMPS_BY_SUBJECT_KEY = 'delta.notebook.stamps.v2'
const BADGE_KEY = 'delta.notebook.badgePos.v1'

// Deterministic monochrome cloth tone tints (zero hue — pure luminance steps)
const COVER_SHADES = [
  '#191919',
  '#232323',
  '#141414',
  '#282828',
  '#1d1d1d',
  '#202020',
] as const

// 11×11 stippled dot-matrix emblems so every subject volume has a distinct seal.
const COVER_MATRICES: readonly (readonly string[])[] = [
  // Delta pyramid
  [
    '00000100000',
    '00001110000',
    '00001010000',
    '00011011000',
    '00010001000',
    '00110101100',
    '00100000100',
    '01100000110',
    '01000000010',
    '11111111111',
    '10101010101',
  ],
  // Faceted diamond
  [
    '00000100000',
    '00001110000',
    '00010101000',
    '00100100100',
    '01001110010',
    '11111011111',
    '01001110010',
    '00100100100',
    '00010101000',
    '00001110000',
    '00000100000',
  ],
  // Harmonic wave
  [
    '00000000000',
    '00111000000',
    '01000100000',
    '10000010000',
    '10000010000',
    '00000001001',
    '00000001001',
    '00000000110',
    '00000000000',
    '10101010101',
    '00000000000',
  ],
  // Isometric cube / lattice
  [
    '00011111000',
    '00100000100',
    '01011111010',
    '10010001001',
    '10010101001',
    '10011111001',
    '10010001001',
    '10010001001',
    '01000000010',
    '00100000100',
    '00011111000',
  ],
  // Orbital rings
  [
    '00011111000',
    '00100000100',
    '01001110010',
    '10010001001',
    '10100100101',
    '10101110101',
    '10100100101',
    '10010001001',
    '01001110010',
    '00100000100',
    '00011111000',
  ],
  // Ascending stepped spectrum
  [
    '00000000011',
    '00000000011',
    '00000001011',
    '00000001011',
    '00000101011',
    '00000101011',
    '00010101011',
    '00010101011',
    '01010101011',
    '01010101011',
    '11111111111',
  ],
]

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const

const STUDY_STAMPS: { label: string; snippet: string }[] = [
  { label: '+ Formula', snippet: '\n\nFormula:\n  τ = I · α\n' },
  { label: '+ Checklist', snippet: '\n\nChecklist:\n  [ ] Review derivation\n  [ ] Solve 3 practice problems\n' },
  { label: '+ Key Point', snippet: '\n\nKEY TAKEAWAY:\n  — ' },
  { label: '+ Definition', snippet: '\n\nDefinition:\n  Term — ' },
]

function loadSavedStampMap(): Record<string, number[]> {
  try {
    const raw = localStorage.getItem(STAMPS_BY_SUBJECT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const clean: Record<string, number[]> = {}
        for (const [k, v] of Object.entries(parsed)) {
          if (Array.isArray(v)) {
            clean[k] = v.filter((x): x is number => typeof x === 'number' && x >= 0 && x < 12)
          }
        }
        return clean
      }
    }
    const legacyRaw = localStorage.getItem(STAMPS_KEY)
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw)
      if (Array.isArray(parsed)) {
        return { __legacy__: parsed.filter((x): x is number => typeof x === 'number' && x >= 0 && x < 12) }
      }
    }
  } catch {
    /* ignore */
  }
  return {}
}

function loadBadgePos(): { x: number; y: number } {
  try {
    const raw = localStorage.getItem(BADGE_KEY)
    if (!raw) return { x: 0, y: 0 }
    const parsed = JSON.parse(raw)
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
      return { x: parsed.x, y: parsed.y }
    }
  } catch {
    /* ignore */
  }
  return { x: 0, y: 0 }
}

interface SubjectVolume {
  name: string
  volumeNo: number
  matrixIdx: number
  shade: string
  notes: NoteItem[]
  pageCount: number
  wordCount: number
  pinnedCount: number
  lastUpdated: number | null
}

function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

export interface NotesBookProps {
  embedded?: boolean
  onSwitchToLedger: () => void
  onSwitchView?: (mode: NotesViewMode) => void
  onRequestDelete: (note: NoteItem) => void
}

export default function NotesBook(props: NotesBookProps): JSX.Element {
  // Ordered union of configured curriculum subjects + any subject appearing on existing notes.
  const subjectNames = createMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const s of app.subjects) {
      const name = s.name.trim()
      if (name && !seen.has(name)) {
        seen.add(name)
        list.push(name)
      }
    }
    for (const n of app.notes) {
      const name = n.subject.trim()
      if (name && !seen.has(name)) {
        seen.add(name)
        list.push(name)
      }
    }
    return list.length > 0 ? list : ['General']
  })

  // One cloth-bound book volume per subject.
  const subjectVolumes = createMemo<SubjectVolume[]>(() =>
    subjectNames().map((name, idx) => {
      const notes = app.notes
        .filter((n) => n.subject === name)
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
      const wordCount = notes.reduce((sum, n) => sum + countWords(n.content), 0)
      const pinnedCount = notes.filter((n) => n.pinned).length
      const lastUpdated = notes.length > 0 ? Math.max(...notes.map((n) => n.updatedAt)) : null
      return {
        name,
        volumeNo: idx + 1,
        matrixIdx: idx % COVER_MATRICES.length,
        shade: COVER_SHADES[idx % COVER_SHADES.length]!,
        notes,
        pageCount: notes.length,
        wordCount,
        pinnedCount,
        lastUpdated,
      }
    }),
  )

  // null = Subject Bookshelf; string = currently open subject notebook.
  const [activeSubject, setActiveSubject] = createSignal<string | null>(null)
  const [shelfQuery, setShelfQuery] = createSignal('')

  const activeVolume = createMemo<SubjectVolume | null>(() => {
    const name = activeSubject()
    if (!name) return null
    return subjectVolumes().find((v) => v.name === name) ?? null
  })

  const filteredVolumes = createMemo(() => {
    const q = shelfQuery().trim().toLowerCase()
    if (!q) return subjectVolumes()
    return subjectVolumes().filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.notes.some((n) => n.title.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q))),
    )
  })

  const allNotesCount = createMemo(() => app.notes.length)
  const allWordsCount = createMemo(() => app.notes.reduce((sum, n) => sum + countWords(n.content), 0))

  // Notes inside the currently open subject volume.
  const orderedNotes = createMemo<NoteItem[]>(() => activeVolume()?.notes ?? [])

  // Spread numbering inside the open volume:
  //   0 = Front Cover (closed)
  //   1 = Index / Passport spread
  //   2 .. N+1 = Note spreads (note index = spread - 2)
  //   N+2 = Back Cover (closed)
  const totalSpreads = createMemo(() => orderedNotes().length + 3)
  const backSpreadIdx = createMemo(() => orderedNotes().length + 2)

  const [spread, setSpread] = createSignal(0)
  const [paper, setPaper] = createSignal<PaperTheme>('ivory')
  const [pattern, setPattern] = createSignal<PaperPattern>('ruled')
  const [tocQuery, setTocQuery] = createSignal('')
  const [savedFlash, setSavedFlash] = createSignal(false)
  const [draft, setDraft] = createSignal({ title: '', subject: '', content: '', tags: '' })

  // Live 3D drag/peel state
  const [dragFlip, setDragFlip] = createSignal<DragFlipState | null>(null)
  const [coverTilt, setCoverTilt] = createSignal({ rx: 0, ry: 0 })
  const [stampThump, setStampThump] = createSignal(false)
  const [stampMap, setStampMap] = createSignal<Record<string, number[]>>(loadSavedStampMap())
  const [badgePos, setBadgePos] = createSignal<{ x: number; y: number }>(loadBadgePos())
  const [badgeFlipped, setBadgeFlipped] = createSignal(false)
  const [badgeDragging, setBadgeDragging] = createSignal(false)
  const [sealPressed, setSealPressed] = createSignal(false)
  const [pageOutline, setPageOutline] = createSignal<OutlineEntry[]>([])

  let spreadEl: HTMLDivElement | undefined
  let editorApi: { focusBlock: (id: string) => void; focusFirst: () => void } | null = null
  let snapRaf: number | null = null
  let dragMeta: {
    pointerId: number
    startX: number
    startY: number
    startT: number
    width: number
    dir: 'next' | 'prev'
    moved: boolean
    fromSpread: number
    toSpread: number
  } | null = null
  let badgeDragMeta: {
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
  } | null = null

  const isIvory = createMemo(() => paper() === 'ivory')
  const ownerName = createMemo(() => (app.profile.name?.trim() || 'Scholar').toUpperCase())
  const ownerInitials = createMemo(() => {
    const parts = (app.profile.name?.trim() || 'Scholar').split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase()
    return (parts[0] ?? 'SC').slice(0, 2).toUpperCase()
  })

  const currentNote = createMemo<NoteItem | null>(() => {
    const s = spread()
    if (s < 2 || s > orderedNotes().length + 1) return null
    return orderedNotes()[s - 2] ?? null
  })

  const totalWords = createMemo(() => activeVolume()?.wordCount ?? 0)
  const pinnedCount = createMemo(() => activeVolume()?.pinnedCount ?? 0)
  const volumeTagCount = createMemo(() => {
    const set = new Set<string>()
    for (const n of orderedNotes()) {
      for (const t of n.tags) set.add(t.toLowerCase())
    }
    return set.size
  })

  const currentMonthIdx = new Date().getMonth()
  const activeMonths = createMemo(() => {
    const subj = activeSubject() ?? '__legacy__'
    const map = stampMap()
    const saved = map[subj] ?? map.__legacy__ ?? []
    const set = new Set<number>(saved)
    set.add(currentMonthIdx)
    for (const n of orderedNotes()) set.add(new Date(n.updatedAt).getMonth())
    return set
  })

  const filteredToc = createMemo(() => {
    const q = tocQuery().trim().toLowerCase()
    const list = orderedNotes().map((note, idx) => ({ note, idx, spreadIdx: idx + 2 }))
    if (!q) return list
    return list.filter(
      ({ note }) =>
        note.title.toLowerCase().includes(q) ||
        note.subject.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        note.tags.some((t) => t.toLowerCase().includes(q)),
    )
  })

  function toggleMonthStamp(idx: number) {
    playActionTick(app.soundEnabled)
    const subj = activeSubject() ?? '__legacy__'
    setStampMap((prev) => {
      const current = prev[subj] ?? prev.__legacy__ ?? []
      const nextList = current.includes(idx) ? current.filter((x) => x !== idx) : [...current, idx]
      const nextMap = { ...prev, [subj]: nextList }
      try {
        localStorage.setItem(STAMPS_BY_SUBJECT_KEY, JSON.stringify(nextMap))
      } catch {
        /* ignore */
      }
      return nextMap
    })
  }

  function triggerStampThump() {
    playActionTick(app.soundEnabled)
    setStampThump(false)
    queueMicrotask(() => {
      setStampThump(true)
      setTimeout(() => setStampThump(false), 380)
    })
    const vol = activeVolume()
    toast(`Stamped · ${vol ? vol.name : ownerName()}`, {
      description: `${orderedNotes().length} pages · ${totalWords().toLocaleString()} words archived.`,
    })
  }

  // Clamp spread safely if a note is deleted.
  createEffect(
    () => totalSpreads(),
    (count) => {
      if (untrack(() => spread()) >= count) {
        setSpread(Math.max(1, count - 2))
      }
    },
  )

  // Load draft whenever active spread's note changes.
  createEffect(
    () => currentNote()?.id ?? null,
    (id) => {
      if (!id) return
      const n = appStore.getState().notes.find((x) => x.id === id)
      if (n) {
        setDraft({
          title: n.title,
          subject: n.subject,
          content: n.content,
          tags: n.tags.join(', '),
        })
      }
    },
  )

  // Deep-link directly to a note's subject volume & spread when navigating from
  // Graph, Table, Board, Daily Note, or Command Palette.
  createEffect(
    () => pendingNoteId(),
    (id) => {
      if (!id) return
      const target = appStore.getState().notes.find((n) => n.id === id)
      setPendingNoteId(null)
      if (!target) return
      const sorted = appStore
        .getState()
        .notes.filter((n) => n.subject === target.subject)
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
      const idx = sorted.findIndex((n) => n.id === target.id)
      openVolume(target.subject, idx >= 0 ? idx + 2 : 1)
    },
  )

  // Debounced auto-save.
  createEffect(
    () => [draft().title, draft().subject, draft().content, draft().tags] as const,
    ([title, subject, content, tags]) => {
      const id = untrack(() => currentNote()?.id ?? null)
      if (!id) return
      const t = setTimeout(() => {
        const active = appStore.getState().notes.find((n) => n.id === id)
        if (!active) return
        const nextTags = tags.split(',').map((x) => x.trim()).filter(Boolean)
        if (
          active.title === (title || 'Untitled note') &&
          active.subject === subject &&
          active.content === content &&
          active.tags.join(',') === nextTags.join(',')
        ) {
          return
        }
        appStore.getState().updateNote(id, {
          title: title || 'Untitled note',
          subject,
          content,
          tags: nextTags,
        })
        setSavedFlash(true)
        setTimeout(() => setSavedFlash(false), 1100)
      }, 500)
      return () => clearTimeout(t)
    },
  )

  function flushCurrentDraft() {
    const note = currentNote()
    if (!note) return
    const d = draft()
    const nextTags = d.tags.split(',').map((x) => x.trim()).filter(Boolean)
    appStore.getState().updateNote(note.id, {
      title: d.title || 'Untitled note',
      subject: d.subject || activeSubject() || subjectNames()[0] || 'General',
      content: d.content,
      tags: nextTags,
    })
  }

  function openVolume(subject: string, startSpread = 0) {
    flushCurrentDraft()
    cancelSnap()
    setDragFlip(null)
    setTocQuery('')
    setCoverTilt({ rx: 0, ry: 0 })
    setActiveSubject(subject)
    const volNotes = appStore.getState().notes.filter((n) => n.subject === subject)
    const maxSpread = volNotes.length + 2
    setSpread(Math.max(0, Math.min(maxSpread, startSpread)))
    playPageFlip(app.soundEnabled)
  }

  function returnToShelf() {
    flushCurrentDraft()
    cancelSnap()
    setDragFlip(null)
    setCoverTilt({ rx: 0, ry: 0 })
    setActiveSubject(null)
    setSpread(0)
    playPageFlip(app.soundEnabled)
  }

  function cancelSnap() {
    if (snapRaf !== null) {
      cancelAnimationFrame(snapRaf)
      snapRaf = null
    }
  }

  // Smooth spring animation for completing or canceling a 3D page turn.
  function animateFlip(
    dir: 'next' | 'prev',
    fromSpread: number,
    toSpread: number,
    startProgress: number,
    complete: boolean,
  ) {
    cancelSnap()
    if (app.reduceMotion) {
      setDragFlip(null)
      if (complete) setSpread(toSpread)
      return
    }
    const target = complete ? 1 : 0
    const duration = Math.max(160, Math.abs(target - startProgress) * 420)
    const t0 = performance.now()
    const step = (now: number) => {
      const raw = Math.min(1, (now - t0) / duration)
      // Smooth ease-out cubic
      const eased = 1 - Math.pow(1 - raw, 3)
      const p = startProgress + (target - startProgress) * eased
      setDragFlip({ dir, progress: p, dragging: false, fromSpread, toSpread })
      if (raw < 1) {
        snapRaf = requestAnimationFrame(step)
      } else {
        snapRaf = null
        if (complete) setSpread(toSpread)
        setDragFlip(null)
      }
    }
    snapRaf = requestAnimationFrame(step)
  }

  function goToSpread(target: number) {
    const max = totalSpreads() - 1
    const next = Math.max(0, Math.min(max, target))
    const prev = spread()
    if (next === prev) return
    flushCurrentDraft()
    const dir: 'next' | 'prev' = next > prev ? 'next' : 'prev'
    playPageFlip(app.soundEnabled)
    // Open/close cover transitions cleanly; open spreads use live 3D leaf flip!
    if (prev === 0 || next === 0 || prev === backSpreadIdx() || next === backSpreadIdx()) {
      setSpread(next)
      setCoverTilt({ rx: 0, ry: 0 })
      return
    }
    setDragFlip({ dir, progress: 0, dragging: false, fromSpread: prev, toSpread: next })
    animateFlip(dir, prev, next, 0, true)
  }

  function startEdgeDrag(e: PointerEvent, dir: 'next' | 'prev') {
    const targetSpread = dir === 'next' ? spread() + 1 : spread() - 1
    if (targetSpread < 0 || targetSpread >= totalSpreads()) return
    // Don't hijack clicks on interactive form controls or buttons
    if ((e.target as HTMLElement | null)?.closest('input, textarea, select, option')) return
    e.stopPropagation()
    const rect = spreadEl?.getBoundingClientRect()
    const width = rect ? rect.width * 0.5 : 320
    dragMeta = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startT: performance.now(),
      width: Math.max(180, width),
      dir,
      moved: false,
      fromSpread: spread(),
      toSpread: targetSpread,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  function moveEdgeDrag(e: PointerEvent) {
    if (!dragMeta || dragMeta.pointerId !== e.pointerId) return
    const dx = e.clientX - dragMeta.startX
    const dy = e.clientY - dragMeta.startY
    if (!dragMeta.moved && Math.abs(dx) < 5 && Math.abs(dy) < 5) return
    dragMeta.moved = true
    const raw = dragMeta.dir === 'next' ? -dx / dragMeta.width : dx / dragMeta.width
    const progress = Math.max(0, Math.min(1, raw))
    setDragFlip({
      dir: dragMeta.dir,
      progress,
      dragging: true,
      fromSpread: dragMeta.fromSpread,
      toSpread: dragMeta.toSpread,
    })
  }

  function endEdgeDrag(e: PointerEvent) {
    if (!dragMeta || dragMeta.pointerId !== e.pointerId) return
    const meta = dragMeta
    dragMeta = null
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
    const dx = e.clientX - meta.startX
    const dt = Math.max(1, performance.now() - meta.startT)
    const velocity = (meta.dir === 'next' ? -dx : dx) / dt // px/ms

    if (!meta.moved) {
      // Quick tap on corner/edge flips immediately
      goToSpread(meta.toSpread)
      return
    }
    const p = dragFlip()?.progress ?? 0
    const shouldComplete = p > 0.28 || velocity > 0.35
    if (shouldComplete) {
      flushCurrentDraft()
      playPageFlip(app.soundEnabled)
    }
    animateFlip(meta.dir, meta.fromSpread, meta.toSpread, p, shouldComplete)
  }

  // Draggable Scholar ID badge on the cutting mat
  function startBadgeDrag(e: PointerEvent) {
    e.stopPropagation()
    const pos = badgePos()
    badgeDragMeta = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    }
    setBadgeDragging(true)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  function moveBadgeDrag(e: PointerEvent) {
    if (!badgeDragMeta || badgeDragMeta.pointerId !== e.pointerId) return
    const dx = e.clientX - badgeDragMeta.startX
    const dy = e.clientY - badgeDragMeta.startY
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) badgeDragMeta.moved = true
    const next = {
      x: Math.max(-420, Math.min(80, badgeDragMeta.originX + dx)),
      y: Math.max(-320, Math.min(60, badgeDragMeta.originY + dy)),
    }
    setBadgePos(next)
  }

  function endBadgeDrag(e: PointerEvent) {
    if (!badgeDragMeta || badgeDragMeta.pointerId !== e.pointerId) return
    const moved = badgeDragMeta.moved
    badgeDragMeta = null
    setBadgeDragging(false)
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
    if (!moved) {
      playActionTick(app.soundEnabled)
      setBadgeFlipped((f) => !f)
    } else {
      try {
        localStorage.setItem(BADGE_KEY, JSON.stringify(badgePos()))
      } catch {
        /* ignore */
      }
    }
  }

  // Subtle physical 3D tilt when hovering over the closed hardcover book
  function onCoverPointerMove(e: PointerEvent) {
    if (app.reduceMotion) return
    const el = e.currentTarget as HTMLElement
    const rect = el.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width - 0.5
    const ny = (e.clientY - rect.top) / rect.height - 0.5
    setCoverTilt({ rx: -ny * 7, ry: nx * 9 })
  }

  function createPageInSubject(targetSubject: string) {
    flushCurrentDraft()
    cancelSnap()
    setDragFlip(null)
    appStore.getState().addNote({ title: '', subject: targetSubject, content: '', tags: [] })
    playPageFlip(app.soundEnabled)
    toast(`New page added to ${targetSubject}`)
    const newestId = appStore.getState().notes[0]?.id
    setActiveSubject(targetSubject)
    if (newestId) {
      const sorted = appStore
        .getState()
        .notes.filter((n) => n.subject === targetSubject)
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
      const idx = sorted.findIndex((n) => n.id === newestId)
      queueMicrotask(() => {
        setSpread(idx >= 0 ? idx + 2 : 2)
        setTimeout(() => editorApi?.focusFirst(), 200)
      })
    }
  }

  function createNewPage() {
    const subject = activeSubject() ?? currentNote()?.subject ?? subjectNames()[0] ?? 'General'
    createPageInSubject(subject)
  }

  function applyTemplate(tpl: NoteTemplate) {
    playActionTick(app.soundEnabled)
    const cur = draft().content.trim()
    const nextContent = cur ? `${draft().content}\n\n---\n${tpl.markdown}` : tpl.markdown
    setDraft((d) => ({ ...d, content: nextContent }))
    toast(`Inserted ${tpl.label} template`)
  }

  function openOrCreateWikiLink(targetTitle: string) {
    const q = targetTitle.trim().toLowerCase()
    if (!q) return
    const existing = appStore.getState().notes.find((n) => n.title.trim().toLowerCase() === q)
    if (existing) {
      const sorted = appStore
        .getState()
        .notes.filter((n) => n.subject === existing.subject)
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
      const idx = sorted.findIndex((n) => n.id === existing.id)
      openVolume(existing.subject, idx >= 0 ? idx + 2 : 1)
      toast(`Opened [[${existing.title}]]`)
      return
    }
    const subj = activeSubject() ?? subjectNames()[0] ?? 'General'
    flushCurrentDraft()
    appStore.getState().addNote({ title: targetTitle.trim(), subject: subj, content: '', tags: [] })
    const newest = appStore.getState().notes[0]
    if (newest) {
      const sorted = appStore
        .getState()
        .notes.filter((n) => n.subject === subj)
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
      const idx = sorted.findIndex((n) => n.id === newest.id)
      openVolume(subj, idx >= 0 ? idx + 2 : 2)
      toast(`Created linked page [[${targetTitle.trim()}]]`)
    }
  }

  const pageLinks = createMemo(() => extractWikiLinks(draft().content))
  const backlinkInfo = createMemo(() => findBacklinksAndMentions(currentNote(), app.notes))

  function jumpToNoteInBook(noteId: string) {
    const target = appStore.getState().notes.find((n) => n.id === noteId)
    if (!target) return
    const sorted = appStore
      .getState()
      .notes.filter((n) => n.subject === target.subject)
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
    const idx = sorted.findIndex((n) => n.id === target.id)
    openVolume(target.subject, idx >= 0 ? idx + 2 : 1)
  }

  function linkUnlinkedMention(sourceNote: NoteItem) {
    const title = (draft().title || currentNote()?.title || '').trim()
    if (!title) return
    const nextContent = linkMentionInText(sourceNote.content, title)
    if (nextContent === sourceNote.content) return
    appStore.getState().updateNote(sourceNote.id, { content: nextContent })
    playActionTick(app.soundEnabled)
    toast(`Linked [[${title}]] from ${sourceNote.title || 'Untitled note'}`)
  }

  function insertStamp(snippet: string) {
    playActionTick(app.soundEnabled)
    setDraft((d) => ({ ...d, content: d.content + snippet }))
  }

  function copyNote() {
    const d = draft()
    navigator.clipboard
      ?.writeText(`${d.title || 'Untitled note'}\n\n${d.content}`)
      .then(() => toast('Note copied to clipboard'))
      .catch(() => toast('Clipboard unavailable'))
  }

  function exportNote() {
    const d = draft()
    const blob = new Blob([`${d.title || 'Untitled note'}\n\n${d.content}\n\nTags: ${d.tags}\n`], {
      type: 'text/plain',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(d.title || 'note').replace(/[^\w-]+/g, '-').toLowerCase()}.txt`
    a.click()
    URL.revokeObjectURL(url)
    toast('Exported as .txt')
  }

  // Right-edge die-cut tabs jump directly to other subject books.
  const volumeTabs = createMemo(() =>
    subjectVolumes()
      .slice(0, 6)
      .map((v) => ({
        label: v.name.replace(/\s+/g, '').slice(0, 4).toUpperCase(),
        full: v.name,
        volumeNo: v.volumeNo,
        pageCount: v.pageCount,
      })),
  )

  function formatDate(ts: number): string {
    return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  function spreadLabelFor(idx: number): string {
    if (idx === 0) return 'COVER'
    if (idx === 1) return 'INDEX'
    if (idx === backSpreadIdx()) return 'BACK'
    return `${String(idx - 1).padStart(2, '0')} / ${String(orderedNotes().length).padStart(2, '0')}`
  }

  function summaryForSpread(idx: number): { kicker: string; heading: string; sub: string } {
    const vol = activeVolume()
    const volTag = vol ? `VOL ${String(vol.volumeNo).padStart(2, '0')}` : 'VOL 01'
    if (idx <= 0) return { kicker: `Δ · ${volTag}`, heading: vol?.name ?? 'Study Notebook', sub: ownerName() }
    if (idx === 1) return { kicker: '01 · INDEX', heading: 'Table of Contents', sub: `${orderedNotes().length} Pages` }
    if (idx >= backSpreadIdx()) return { kicker: 'END', heading: 'Back Cover', sub: `${totalWords().toLocaleString()} Words` }
    const n = orderedNotes()[idx - 2]
    return {
      kicker: `P.${String(idx - 1).padStart(2, '0')} · ${(n?.subject ?? vol?.name ?? 'GENERAL').toUpperCase()}`,
      heading: n?.title || 'Untitled note',
      sub: `${countWords(n?.content ?? '')} words`,
    }
  }

  function onKeydown(e: KeyboardEvent) {
    const el = document.activeElement
    const typing =
      el &&
      (el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        (el as HTMLElement).isContentEditable)
    if (typing) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (!activeSubject()) return
    if (e.key === 'Escape') {
      e.preventDefault()
      returnToShelf()
      return
    }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault()
      goToSpread(spread() + 1)
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault()
      goToSpread(spread() - 1)
    }
  }

  onSettled(() => {
    window.addEventListener('keydown', onKeydown)
    return () => {
      window.removeEventListener('keydown', onKeydown)
      cancelSnap()
    }
  })

  function StippledDelta(p: { size?: 'lg' | 'md' | 'sm'; invert?: boolean; matrixIdx?: number }): JSX.Element {
    const gap = p.size === 'sm' ? 'gap-[3px]' : p.size === 'md' ? 'gap-[4px]' : 'gap-[6px]'
    const dot =
      p.size === 'sm'
        ? 'size-[5px]'
        : p.size === 'md'
          ? 'size-[5px] sm:size-[6px]'
          : 'size-[clamp(7px,1.25vh,12px)]'
    const matrix = () => COVER_MATRICES[(p.matrixIdx ?? 0) % COVER_MATRICES.length]!
    return (
      <div class={cn('grid grid-cols-11', gap)} aria-hidden="true">
        <For each={matrix()}>
          {(row) => (
            <For each={row.split('')}>
              {(cell) => (
                <span
                  class={cn(
                    'rounded-[1px]',
                    dot,
                    cell === '1'
                      ? p.invert
                        ? 'bg-neutral-900'
                        : 'bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.18)]'
                      : p.invert
                        ? 'bg-neutral-900/[0.06]'
                        : 'bg-white/[0.06]',
                  )}
                />
              )}
            </For>
          )}
        </For>
      </div>
    )
  }

  const paperSurface = () => (isIvory() ? 'book-paper-ivory' : 'book-paper-slate')
  const inkMuted = () => (isIvory() ? 'text-neutral-600' : 'text-neutral-400')
  const inkSubtle = () => (isIvory() ? 'text-neutral-500' : 'text-neutral-500')
  const hairline = () => (isIvory() ? 'border-neutral-900/12' : 'border-white/10')
  const stampBox = () =>
    isIvory()
      ? 'border-neutral-900/25 bg-neutral-900/[0.04] text-neutral-800'
      : 'border-white/20 bg-white/[0.05] text-neutral-200'
  const stampSolid = () =>
    isIvory() ? 'bg-neutral-900 text-neutral-100' : 'bg-white text-neutral-950'

  const writingPatternClass = createMemo(() => {
    const pat = pattern()
    if (pat === 'blank') return ''
    if (pat === 'dots') {
      return isIvory()
        ? 'bg-[radial-gradient(oklch(0.14_0_0/0.22)_1px,transparent_1px)] [background-size:18px_18px]'
        : 'bg-[radial-gradient(oklch(1_0_0/0.14)_1px,transparent_1px)] [background-size:18px_18px]'
    }
    return isIvory() ? 'book-ruled-ivory' : 'book-ruled-slate'
  })

  // Dynamic rotation style for the live dragged turning sheet
  const leafStyle = createMemo(() => {
    const f = dragFlip()
    if (!f) return ''
    const deg = f.dir === 'next' ? -180 * f.progress : 180 * f.progress
    return `transform-origin: ${f.dir === 'next' ? 'left center' : 'right center'}; transform: rotateY(${deg.toFixed(2)}deg);`
  })

  const leafShadowOpacity = createMemo(() => {
    const f = dragFlip()
    if (!f) return 0
    return Math.sin(f.progress * Math.PI) * 0.38
  })

  return (
    <div
      class={cn(
        'book-mat relative flex flex-col w-full h-full min-h-0 overflow-hidden',
      )}
    >
      {/* Top minimal instrument bar */}
      <div class="relative z-30 flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 border-b border-white/[0.07] bg-black/40 backdrop-blur-sm shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <NotesViewBar
            active="book"
            onSelect={(mode) => {
              if (mode === 'book') return
              flushCurrentDraft()
              if (props.onSwitchView) props.onSwitchView(mode)
              else if (mode === 'ledger') props.onSwitchToLedger()
            }}
          />

          <Show
            when={activeVolume()}
            fallback={
              <span class="font-mono text-[11px] tabular text-white/70 px-2 py-1 rounded-[5px] border border-white/[0.09] bg-white/[0.03] shrink-0">
                {subjectVolumes().length} {subjectVolumes().length === 1 ? 'VOLUME' : 'VOLUMES'} · {allNotesCount()} PP
              </span>
            }
          >
            {(vol) => (
              <>
                <button
                  type="button"
                  onClick={returnToShelf}
                  class="inline-flex items-center gap-1 rounded-[6px] border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-white/85 transition-colors shrink-0"
                >
                  <ArrowLeft class="size-3" aria-hidden="true" /> Shelf
                </button>
                <span class="hidden sm:inline font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/80 truncate max-w-[180px]">
                  VOL {String(vol().volumeNo).padStart(2, '0')} · {vol().name}
                </span>
                <span class="font-mono text-[11px] tabular text-white/70 px-2 py-1 rounded-[5px] border border-white/[0.09] bg-white/[0.03] shrink-0">
                  {spreadLabelFor(spread())}
                </span>
              </>
            )}
          </Show>

          <Show when={activeSubject()}>
            <span class="hidden xl:inline font-mono text-[10px] uppercase tracking-[0.08em] text-white/35 ml-1">
              Drag page corners or edges to flip
            </span>
          </Show>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playActionTick(app.soundEnabled)
              setPaper((p) => (p === 'ivory' ? 'slate' : 'ivory'))
            }}
            class="rounded-[7px] border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-white/80 transition-colors"
          >
            {isIvory() ? 'Ivory' : 'Slate'}
          </button>

          <Show
            when={activeSubject()}
            fallback={
              <span class="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.08em] text-white/45 px-2">
                {allWordsCount().toLocaleString()} words total
              </span>
            }
          >
            <button
              type="button"
              onClick={createNewPage}
              class="inline-flex items-center gap-1.5 rounded-[7px] btn-tint-solid px-2.5 py-1 text-[11.5px] font-medium"
            >
              <Plus class="size-3.5" aria-hidden="true" /> New page
            </button>

            <div class="inline-flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => goToSpread(spread() - 1)}
                disabled={spread() <= 0}
                aria-label="Previous page"
                class="grid place-items-center size-7 rounded-[6px] border border-white/[0.1] bg-white/[0.04] text-white/80 hover:bg-white/[0.12] disabled:opacity-30 disabled:pointer-events-none transition-colors"
              >
                <ChevronLeft class="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => goToSpread(spread() + 1)}
                disabled={spread() >= totalSpreads() - 1}
                aria-label="Next page"
                class="grid place-items-center size-7 rounded-[6px] border border-white/[0.1] bg-white/[0.04] text-white/80 hover:bg-white/[0.12] disabled:opacity-30 disabled:pointer-events-none transition-colors"
              >
                <ChevronRight class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </Show>
        </div>
      </div>

      {/* Main drafting-mat stage */}
      <div
        class={cn(
          'book-stage relative flex-1 min-h-0 flex justify-center',
          !activeSubject()
            ? 'items-start overflow-y-auto scroll-thin p-5 sm:p-8 lg:p-10'
            : spread() >= 1 && spread() < backSpreadIdx()
              ? 'items-stretch overflow-hidden p-2 pt-7 sm:px-4 sm:pt-7 sm:pb-3 md:pr-12'
              : 'items-center overflow-hidden p-3 sm:p-5',
        )}
      >
        {/* Draggable, flippable Scholar ID tag resting on the cutting mat (shelf & closed covers, desktop) */}
        <Show when={!activeSubject() || spread() === 0 || spread() === backSpreadIdx()}>
          <div
            onPointerDown={startBadgeDrag}
            onPointerMove={moveBadgeDrag}
            onPointerUp={endBadgeDrag}
            onPointerCancel={endBadgeDrag}
            role="button"
            tabindex={0}
            aria-label="Draggable Scholar ID badge — click to flip"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setBadgeFlipped((f) => !f)
              }
            }}
            class={cn(
              'hidden lg:block absolute bottom-6 right-7 z-20 w-[138px] select-none touch-none rounded-[8px] border shadow-[0_14px_30px_-8px_rgba(0,0,0,0.8)] transition-shadow',
              badgeDragging() ? 'cursor-grabbing scale-[1.04] shadow-[0_22px_38px_-10px_rgba(0,0,0,0.92)]' : 'cursor-grab hover:shadow-[0_18px_34px_-8px_rgba(0,0,0,0.88)]',
              'bg-neutral-100 text-neutral-950 border-white/40',
            )}
          style={`transform: translate(${badgePos().x}px, ${badgePos().y}px) rotate(${badgeFlipped() ? 3 : -4}deg);`}
        >
          <Show
            when={!badgeFlipped()}
            fallback={
              <div class="p-2.5 text-center font-mono">
                <p class="text-[8.5px] uppercase tracking-[0.14em] text-neutral-500">Live Stats</p>
                <p class="text-[13px] font-bold tabular mt-1">{app.streak}d Streak</p>
                <p class="text-[10px] tabular text-neutral-600">{app.points.toLocaleString()} XP</p>
                <p class="text-[8px] uppercase tracking-[0.1em] text-neutral-400 mt-1">Click to flip</p>
              </div>
            }
          >
            <div class="bg-neutral-950 text-white text-center py-1 rounded-t-[7px]">
              <p class="font-mono text-[8.5px] uppercase tracking-[0.18em]">Scholar</p>
            </div>
            <div class="px-2.5 py-2.5 text-center">
              <p class="font-heading text-[15px] font-bold tracking-tight truncate">
                {ownerName().split(' ')[0]}
              </p>
              <p class="font-mono text-[8px] uppercase tracking-[0.1em] text-neutral-400 mt-0.5">
                Drag · Click
              </p>
            </div>
          </Show>
          </div>
        </Show>

        {/* ------------------------------------------------------------------ */}
        {/* SUBJECT BOOKSHELF: ONE CLOTH-BOUND VOLUME PER SUBJECT              */}
        {/* ------------------------------------------------------------------ */}
        <Show when={!activeSubject()}>
          <div class="w-full max-w-[1440px] flex flex-col gap-6 pb-10">
            <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.1] pb-4">
              <div>
                <p class="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
                  Study Library · Cloth Edition
                </p>
                <h2 class="font-heading text-[clamp(24px,3vw,34px)] font-bold tracking-[-0.025em] text-white/95 mt-1">
                  Subject Notebooks
                </h2>
                <p class="text-[13px] text-white/55 mt-1">
                  Each subject keeps its own interactive hardcover book, table of contents, and ink stamps.
                </p>
              </div>

              <div class="flex items-center gap-2 border border-white/[0.12] bg-black/40 rounded-[8px] px-3 py-1.5 w-full sm:w-[260px]">
                <Search class="size-3.5 text-white/45 shrink-0" aria-hidden="true" />
                <input
                  value={shelfQuery()}
                  onInput={(e) => setShelfQuery(e.currentTarget.value)}
                  placeholder="Filter volumes or notes…"
                  aria-label="Filter subject notebooks"
                  class="flex-1 min-w-0 bg-transparent text-[12.5px] text-white placeholder:text-white/40 outline-none"
                />
              </div>
            </div>

            <Show
              when={filteredVolumes().length > 0}
              fallback={
                <div class="py-16 text-center border border-dashed border-white/[0.15] rounded-[12px]">
                  <Library class="size-7 mx-auto text-white/35 mb-2" aria-hidden="true" />
                  <p class="text-[13.5px] text-white/65">No subject notebooks match "{shelfQuery()}".</p>
                </div>
              }
            >
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-7 gap-y-10">
                <For each={filteredVolumes()}>
                  {(vol) => (
                    <div class="group relative flex flex-col">
                      <div class="relative flex-1">
                        {/* Stacked cream paper edges peeking on the right side */}
                        <div
                          aria-hidden="true"
                          class="absolute top-2 bottom-2 -right-[7px] w-[9px] rounded-r-[8px] border-y border-r border-black/50 transition-transform duration-300 group-hover:-translate-y-2"
                          style="background: repeating-linear-gradient(to right, #dcdcdc, #dcdcdc 1px, #b2b2b2 1px, #b2b2b2 2px);"
                        />

                        {/* Volume Hardcover Card */}
                        <button
                          type="button"
                          onClick={() => openVolume(vol.name, 0)}
                          aria-label={`Open ${vol.name} notebook (${vol.pageCount} pages)`}
                          class="book-cloth relative z-10 w-full aspect-[3/4] flex flex-col justify-between text-left rounded-l-[5px] rounded-r-[14px] border border-white/[0.15] p-6 shadow-[0_22px_44px_-14px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.14)] transition-all duration-300 ease-out group-hover:-translate-y-2 group-hover:shadow-[0_34px_62px_-16px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.2)] active:scale-[0.985]"
                          style={`background-color: ${vol.shade};`}
                        >
                          {/* Spine crease + edge shadow */}
                          <span
                            aria-hidden="true"
                            class="pointer-events-none absolute inset-y-0 left-4 w-px bg-black/55 shadow-[1px_0_0_rgba(255,255,255,0.06)]"
                          />
                          <span
                            aria-hidden="true"
                            class="pointer-events-none absolute inset-y-0 left-0 w-4 rounded-l-[5px] bg-gradient-to-r from-black/50 to-transparent"
                          />

                          <div class="relative pl-2 flex items-center justify-between gap-2">
                            <span class="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50">
                              VOL {String(vol.volumeNo).padStart(2, '0')}
                            </span>
                            <span class="font-mono text-[9.5px] tabular text-white/55">
                              {vol.pageCount} {vol.pageCount === 1 ? 'PG' : 'PP'}
                            </span>
                          </div>

                          <div class="relative pl-2 flex flex-col items-center text-center gap-5 my-auto">
                            <h3 class="font-heading text-[20px] sm:text-[22px] font-bold tracking-[0.04em] leading-[1.08] uppercase text-white/95 line-clamp-2">
                              {vol.name}
                            </h3>
                            <div class="transition-transform duration-300 group-hover:scale-105">
                              <StippledDelta size="md" matrixIdx={vol.matrixIdx} />
                            </div>
                          </div>

                          <div class="relative pl-2 flex flex-col gap-1.5">
                            <div class="flex items-center justify-between gap-2 font-mono text-[9.5px] tabular text-white/50">
                              <span>{vol.wordCount.toLocaleString()} words</span>
                              <Show when={vol.pinnedCount > 0} fallback={<span>{vol.lastUpdated ? formatDate(vol.lastUpdated) : 'Empty'}</span>}>
                                <span class="inline-flex items-center gap-1 text-white/75">
                                  <Pin class="size-2.5 fill-current" aria-hidden="true" /> {vol.pinnedCount}
                                </span>
                              </Show>
                            </div>
                            <span class="inline-flex items-center justify-between pt-2 border-t border-white/[0.1] font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/55 group-hover:text-white transition-colors">
                              Open volume <ChevronRight class="size-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                            </span>
                          </div>
                        </button>
                      </div>

                      {/* Subtle shelf shadow ledge + quick action row */}
                      <div class="mt-3 pt-2 border-t border-white/[0.12] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openVolume(vol.name, 1)}
                          class="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/50 hover:text-white transition-colors"
                        >
                          Index →
                        </button>
                        <button
                          type="button"
                          onClick={() => createPageInSubject(vol.name)}
                          class="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/65 hover:text-white transition-colors"
                        >
                          <Plus class="size-3" aria-hidden="true" /> Add page
                        </button>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        {/* ------------------------------------------------------------------ */}
        {/* SPREAD 0: CLOSED HARDCOVER FRONT COVER (3D tilt on hover!)         */}
        {/* ------------------------------------------------------------------ */}
        <Show when={activeVolume() && spread() === 0}>
          <div class="relative h-full max-h-[96%] flex items-center animate-book-settle select-none">
            <button
              type="button"
              onClick={() => goToSpread(1)}
              class="absolute -top-5 left-12 z-0 rounded-t-[6px] border border-b-0 border-white/15 bg-neutral-200 text-neutral-950 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.08em] uppercase shadow-md hover:-translate-y-1 transition-transform"
            >
              Index →
            </button>

            <div
              aria-hidden="true"
              class="absolute top-2 bottom-2 -right-[9px] w-[12px] rounded-r-[10px] border-y border-r border-black/40"
              style="background: repeating-linear-gradient(to right, #dadada, #dadada 1px, #b6b6b6 1px, #b6b6b6 2px);"
            />

            <button
              type="button"
              onClick={() => goToSpread(1)}
              onPointerMove={onCoverPointerMove}
              onPointerLeave={() => setCoverTilt({ rx: 0, ry: 0 })}
              aria-label={`Open ${activeVolume()?.name ?? 'study'} notebook`}
              class="group book-cloth relative z-10 flex flex-col justify-between text-left h-full aspect-[5/7] max-w-[calc(100vw-48px)] rounded-l-[6px] rounded-r-[18px] border border-white/[0.14] p-8 sm:p-10 shadow-[0_36px_78px_-14px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.14)] transition-transform duration-200 ease-out active:scale-[0.985]"
              style={`background-color: ${activeVolume()?.shade ?? '#191919'}; transform: perspective(1200px) rotateX(${coverTilt().rx.toFixed(2)}deg) rotateY(${coverTilt().ry.toFixed(2)}deg);`}
            >
              <span
                aria-hidden="true"
                class="pointer-events-none absolute inset-y-0 left-5 w-px bg-black/50 shadow-[1px_0_0_rgba(255,255,255,0.06)]"
              />
              <span
                aria-hidden="true"
                class="pointer-events-none absolute inset-y-0 left-0 w-5 rounded-l-[6px] bg-gradient-to-r from-black/45 to-transparent"
              />

              {/* Subtle sheen moving with cover tilt */}
              <span
                aria-hidden="true"
                class="pointer-events-none absolute inset-0 rounded-l-[6px] rounded-r-[16px] opacity-30"
                style={`background: radial-gradient(circle at ${50 + coverTilt().ry * 3}% ${45 - coverTilt().rx * 3}%, rgba(255,255,255,0.22), transparent 58%);`}
              />

              <div class="relative pl-3 flex items-baseline justify-between gap-2">
                <span class="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                  Δ · VOL {String(activeVolume()?.volumeNo ?? 1).padStart(2, '0')}
                </span>
                <span class="font-mono text-[9.5px] tabular text-white/45">
                  {orderedNotes().length} PP
                </span>
              </div>

              <div class="relative pl-3 text-center my-auto flex flex-col items-center gap-[clamp(24px,4vh,48px)]">
                <div>
                  <h2 class="font-heading text-[clamp(28px,4.8vh,50px)] font-bold tracking-[0.05em] leading-[1.04] text-white/95 uppercase break-words max-w-[14ch]">
                    {activeVolume()?.name ?? 'Study Notebook'}
                  </h2>
                  <p class="mt-3 font-mono text-[clamp(10px,1.25vh,12px)] uppercase tracking-[0.18em] text-white/45">
                    Subject Field Notes
                  </p>
                </div>

                <div class="transition-transform duration-300 group-hover:scale-[1.05]">
                  <StippledDelta size="lg" matrixIdx={activeVolume()?.matrixIdx ?? 0} />
                </div>
              </div>

              <div class="relative pl-3 flex flex-col items-center gap-2">
                <span class="font-mono text-[10.5px] tracking-[0.18em] text-white/55 uppercase">
                  {ownerName()}
                </span>
                <span class="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/45 group-hover:text-white transition-colors">
                  Tap to open cover <ChevronRight class="size-3" aria-hidden="true" />
                </span>
              </div>
            </button>
          </div>
        </Show>

        {/* ------------------------------------------------------------------ */}
        {/* SPREAD N+2: CLOSED BACK COVER                                      */}
        {/* ------------------------------------------------------------------ */}
        <Show when={activeVolume() && spread() === backSpreadIdx()}>
          <div class="relative h-full max-h-[96%] flex items-center animate-book-settle select-none">
            <div
              aria-hidden="true"
              class="absolute top-2 bottom-2 -left-[9px] w-[12px] rounded-l-[10px] border-y border-l border-black/40"
              style="background: repeating-linear-gradient(to left, #dadada, #dadada 1px, #b6b6b6 1px, #b6b6b6 2px);"
            />
            <div
              class="book-cloth relative z-10 flex flex-col justify-between items-center text-center h-full aspect-[5/7] max-w-[calc(100vw-48px)] rounded-r-[6px] rounded-l-[18px] border border-white/[0.12] p-8 sm:p-10 shadow-[0_32px_70px_-14px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.1)]"
              style={`background-color: ${activeVolume()?.shade ?? '#191919'};`}
            >
              <span
                aria-hidden="true"
                class="pointer-events-none absolute inset-y-0 right-5 w-px bg-black/50 shadow-[-1px_0_0_rgba(255,255,255,0.06)]"
              />
              <span class="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/40">
                End of Volume {String(activeVolume()?.volumeNo ?? 1).padStart(2, '0')}
              </span>

              <div class="flex flex-col items-center gap-5">
                <button
                  type="button"
                  onClick={() => {
                    playActionTick(app.soundEnabled)
                    setSealPressed(true)
                    setTimeout(() => setSealPressed(false), 260)
                  }}
                  aria-label="Press embossed seal"
                  class={cn('transition-transform duration-150', sealPressed() ? 'scale-90' : 'hover:scale-105')}
                >
                  <StippledDelta size="sm" matrixIdx={activeVolume()?.matrixIdx ?? 0} />
                </button>
                <div class="rounded-[8px] border border-white/15 bg-black/25 px-5 py-3.5">
                  <p class="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50 mb-1">
                    {activeVolume()?.name}
                  </p>
                  <p class="font-heading text-[22px] font-bold tabular text-white/95">
                    {orderedNotes().length} {orderedNotes().length === 1 ? 'Page' : 'Pages'}
                  </p>
                  <p class="font-mono text-[10.5px] tabular text-white/50 mt-0.5">
                    {totalWords().toLocaleString()} words · {volumeTagCount()} tags
                  </p>
                </div>
                <div class="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => goToSpread(1)}
                    class="inline-flex items-center gap-1.5 rounded-[7px] border border-white/20 bg-white/[0.06] hover:bg-white/[0.14] px-3.5 py-2 text-[12px] font-medium text-white transition-colors"
                  >
                    <RotateCcw class="size-3.5" aria-hidden="true" /> Open Index
                  </button>
                  <button
                    type="button"
                    onClick={createNewPage}
                    class="inline-flex items-center gap-1.5 rounded-[7px] bg-white text-neutral-950 hover:bg-white/90 px-3.5 py-2 text-[12px] font-semibold transition-colors"
                  >
                    <Plus class="size-3.5" aria-hidden="true" /> Add page
                  </button>
                </div>
              </div>

              <div class="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => goToSpread(0)}
                  class="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45 hover:text-white transition-colors"
                >
                  ← Front cover
                </button>
                <span aria-hidden="true" class="text-white/20">·</span>
                <button
                  type="button"
                  onClick={returnToShelf}
                  class="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45 hover:text-white transition-colors"
                >
                  All books
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* ------------------------------------------------------------------ */}
        {/* OPEN TWO-PAGE SPREAD (LIVE POINTER-DRIVEN 3D PAGE TURNS)           */}
        {/* ------------------------------------------------------------------ */}
        <Show when={activeVolume() && spread() >= 1 && spread() < backSpreadIdx()}>
          <div class="relative w-full h-full flex flex-col min-h-0">
            {/* Peeking top tabs */}
            <div class="hidden sm:flex items-center gap-1.5 absolute -top-5 left-1/2 -translate-x-1/2 z-0">
              <button
                type="button"
                onClick={() => goToSpread(0)}
                class="rounded-t-[5px] border border-b-0 border-white/15 bg-neutral-800 text-white/75 hover:text-white px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-transform hover:-translate-y-0.5"
              >
                Cover
              </button>
              <button
                type="button"
                onClick={() => goToSpread(1)}
                class={cn(
                  'rounded-t-[5px] border border-b-0 px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-transform hover:-translate-y-0.5',
                  spread() === 1
                    ? 'border-white/30 bg-neutral-200 text-neutral-900 font-semibold'
                    : 'border-white/15 bg-neutral-700 text-white/85',
                )}
              >
                Index
              </button>
            </div>

            {/* Die-cut right-edge tabs jump directly between subject books */}
            <div class="hidden md:flex flex-col gap-1.5 absolute top-8 -right-[38px] z-0">
              <For each={volumeTabs()}>
                {(tab) => {
                  const active = () => activeSubject() === tab.full
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (!active()) openVolume(tab.full, 1)
                      }}
                      title={`${tab.full} (${tab.pageCount} pages)`}
                      class={cn(
                        'w-[44px] py-2 rounded-r-[6px] border border-l-0 font-mono text-[9px] font-semibold tracking-[0.06em] transition-transform duration-150 hover:translate-x-1.5',
                        active()
                          ? 'bg-neutral-100 text-neutral-950 border-white/40 shadow-md translate-x-1'
                          : 'bg-neutral-800/95 text-white/70 border-white/15 hover:text-white',
                      )}
                    >
                      {tab.label}
                    </button>
                  )
                }}
              </For>
              <button
                type="button"
                onClick={() => goToSpread(backSpreadIdx())}
                title="Close back cover"
                class="w-[44px] py-2 rounded-r-[6px] border border-l-0 border-white/15 bg-neutral-900 text-white/55 hover:text-white font-mono text-[9px] tracking-[0.06em] transition-transform duration-150 hover:translate-x-1.5"
              >
                END
              </button>
            </div>

            {/* Cloth hardcover shell wrapping the spread */}
            <div class="relative flex-1 min-h-0 flex flex-col book-cloth p-[5px] sm:p-[7px] rounded-[16px] shadow-[0_32px_70px_-16px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.12)] border border-white/[0.12]">
              <div
                ref={(el) => (spreadEl = el)}
                class={cn(
                  'relative flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 rounded-[11px] overflow-y-auto md:overflow-hidden scroll-thin',
                  paperSurface(),
                )}
              >
                {/* Center binding spine crease */}
                <div
                  aria-hidden="true"
                  class="pointer-events-none hidden md:block absolute inset-y-0 left-1/2 -translate-x-1/2 w-10 z-20"
                  style={
                    isIvory()
                      ? 'background: linear-gradient(to right, transparent, rgba(0,0,0,0.08) 38%, rgba(0,0,0,0.24) 50%, rgba(0,0,0,0.08) 62%, transparent);'
                      : 'background: linear-gradient(to right, transparent, rgba(0,0,0,0.28) 38%, rgba(0,0,0,0.6) 50%, rgba(0,0,0,0.28) 62%, transparent);'
                  }
                />

                {/* Left drag-to-turn edge zone */}
                <button
                  type="button"
                  aria-label="Drag or click to turn back"
                  onPointerDown={(e) => startEdgeDrag(e, 'prev')}
                  onPointerMove={moveEdgeDrag}
                  onPointerUp={endEdgeDrag}
                  onPointerCancel={endEdgeDrag}
                  class="hidden md:block absolute inset-y-0 left-0 w-7 z-20 cursor-grab active:cursor-grabbing bg-transparent hover:bg-black/[0.04] transition-colors touch-none"
                />

                {/* Right drag-to-turn edge zone */}
                <button
                  type="button"
                  aria-label="Drag or click to turn forward"
                  onPointerDown={(e) => startEdgeDrag(e, 'next')}
                  onPointerMove={moveEdgeDrag}
                  onPointerUp={endEdgeDrag}
                  onPointerCancel={endEdgeDrag}
                  class="hidden md:block absolute inset-y-0 right-0 w-7 z-20 cursor-grab active:cursor-grabbing bg-transparent hover:bg-black/[0.04] transition-colors touch-none"
                />

                {/* Interactive curled bottom-left corner peel */}
                <button
                  type="button"
                  aria-label="Peel corner to go back"
                  title="Drag or click corner to flip back"
                  onPointerDown={(e) => startEdgeDrag(e, 'prev')}
                  onPointerMove={moveEdgeDrag}
                  onPointerUp={endEdgeDrag}
                  onPointerCancel={endEdgeDrag}
                  class="hidden md:block group/peelL absolute bottom-0 left-0 size-11 z-25 cursor-grab active:cursor-grabbing touch-none overflow-hidden"
                >
                  <span
                    class={cn(
                      'absolute bottom-0 left-0 size-6 origin-bottom-left transition-all duration-200 group-hover/peelL:size-10',
                      isIvory()
                        ? 'bg-gradient-to-tr from-neutral-400/80 via-neutral-200 to-white shadow-[2px_-2px_8px_rgba(0,0,0,0.2)]'
                        : 'bg-gradient-to-tr from-black/80 via-neutral-700 to-neutral-500 shadow-[2px_-2px_8px_rgba(0,0,0,0.6)]',
                    )}
                    style="clip-path: polygon(0 0, 100% 100%, 0 100%);"
                  />
                </button>

                {/* Interactive curled bottom-right corner peel */}
                <button
                  type="button"
                  aria-label="Peel corner to turn page"
                  title="Drag or click corner to flip forward"
                  onPointerDown={(e) => startEdgeDrag(e, 'next')}
                  onPointerMove={moveEdgeDrag}
                  onPointerUp={endEdgeDrag}
                  onPointerCancel={endEdgeDrag}
                  class="hidden md:block group/peelR absolute bottom-0 right-0 size-11 z-25 cursor-grab active:cursor-grabbing touch-none overflow-hidden"
                >
                  <span
                    class={cn(
                      'absolute bottom-0 right-0 size-6 origin-bottom-right transition-all duration-200 group-hover/peelR:size-10',
                      isIvory()
                        ? 'bg-gradient-to-tl from-neutral-400/80 via-neutral-200 to-white shadow-[-2px_-2px_8px_rgba(0,0,0,0.2)]'
                        : 'bg-gradient-to-tl from-black/80 via-neutral-700 to-neutral-500 shadow-[-2px_-2px_8px_rgba(0,0,0,0.6)]',
                    )}
                    style="clip-path: polygon(100% 0, 100% 100%, 0 100%);"
                  />
                </button>

                {/* LIVE 3D DRAGGABLE / ANIMATED TURNING LEAF */}
                <Show when={dragFlip()}>
                  {(f) => {
                    const frontInfo = () => summaryForSpread(f().fromSpread)
                    const backInfo = () => summaryForSpread(f().toSpread)
                    return (
                      <div
                        aria-hidden="true"
                        class={cn(
                          'pointer-events-none hidden md:block absolute inset-y-0 w-1/2 z-30 book-leaf',
                          f().dir === 'next' ? 'left-1/2' : 'left-0',
                        )}
                        style={leafStyle()}
                      >
                        {/* Front face (departing page preview) */}
                        <div
                          class={cn(
                            'book-face absolute inset-0 border p-7 flex flex-col justify-between overflow-hidden',
                            paperSurface(),
                            isIvory() ? 'border-neutral-900/15' : 'border-white/12',
                            f().dir === 'next' ? 'rounded-r-[11px]' : 'rounded-l-[11px]',
                          )}
                        >
                          <span class={cn('font-mono text-[10px] uppercase tracking-[0.12em]', inkMuted())}>
                            {frontInfo().kicker}
                          </span>
                          <div>
                            <p class="font-heading text-[26px] font-bold tracking-tight leading-tight opacity-65">
                              {frontInfo().heading}
                            </p>
                            <p class={cn('font-mono text-[10.5px] mt-1 opacity-55', inkSubtle())}>
                              {frontInfo().sub}
                            </p>
                          </div>
                          <span class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] opacity-40', inkSubtle())}>
                            Turning sheet…
                          </span>
                          <div
                            class="absolute inset-0 bg-black pointer-events-none"
                            style={`opacity: ${leafShadowOpacity().toFixed(3)};`}
                          />
                        </div>

                        {/* Back face (arriving page preview) */}
                        <div
                          class={cn(
                            'book-face absolute inset-0 border p-7 flex flex-col justify-between overflow-hidden',
                            paperSurface(),
                            isIvory() ? 'border-neutral-900/15' : 'border-white/12',
                            f().dir === 'next' ? 'rounded-l-[11px]' : 'rounded-r-[11px]',
                          )}
                          style="transform: rotateY(180deg);"
                        >
                          <span class={cn('font-mono text-[10px] uppercase tracking-[0.12em]', inkMuted())}>
                            {backInfo().kicker}
                          </span>
                          <div>
                            <p class="font-heading text-[26px] font-bold tracking-tight leading-tight opacity-85">
                              {backInfo().heading}
                            </p>
                            <p class={cn('font-mono text-[10.5px] mt-1 opacity-65', inkSubtle())}>
                              {backInfo().sub}
                            </p>
                          </div>
                          <span class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] opacity-45', inkSubtle())}>
                            Δ · Notebook
                          </span>
                          <div
                            class="absolute inset-0 bg-black pointer-events-none"
                            style={`opacity: ${(leafShadowOpacity() * 0.85).toFixed(3)};`}
                          />
                        </div>
                      </div>
                    )
                  }}
                </Show>

                {/* ========================================================== */}
                {/* SPREAD 1: INDEX / PASSPORT SPREAD                          */}
                {/* ========================================================== */}
                <Show when={spread() === 1}>
                  {/* LEFT PAGE — Scholar Passport & Clickable Month Stamps */}
                  <div class={cn('relative flex flex-col justify-between md:h-full md:min-h-0 md:overflow-y-auto scroll-thin p-7 sm:p-8 lg:p-10 md:pl-12 border-b md:border-b-0 md:border-r', hairline())}>
                    <div class="flex items-center justify-between">
                      <span class={cn('font-mono text-[10px] uppercase tracking-[0.12em]', inkMuted())}>
                        01 · Passport
                      </span>
                      <span class={cn('font-mono text-[10px] tabular', inkSubtle())}>
                        {new Date().getFullYear()}
                      </span>
                    </div>

                    <div class="flex items-center gap-5 my-5">
                      <button
                        type="button"
                        onClick={triggerStampThump}
                        title="Press monogram ink stamp"
                        class={cn(
                          'relative grid place-items-center size-24 rounded-full border-2 border-dashed shrink-0 transition-transform duration-150 active:scale-90',
                          stampThump() && 'scale-95',
                          isIvory() ? 'border-neutral-900/40 hover:border-neutral-900/75' : 'border-white/35 hover:border-white/70',
                        )}
                      >
                        <div
                          class={cn(
                            'grid place-items-center size-[72px] rounded-full border font-heading text-[24px] font-bold tracking-tight',
                            isIvory() ? 'border-neutral-900/60 bg-neutral-900 text-neutral-100' : 'border-white/60 bg-white text-neutral-950',
                          )}
                        >
                          {ownerInitials()}
                        </div>
                      </button>

                      <div class="grid grid-cols-2 gap-x-5 gap-y-3 min-w-0 flex-1">
                        <div>
                          <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em]', inkSubtle())}>Pages</p>
                          <p class="font-heading text-[22px] font-bold leading-tight tabular">{orderedNotes().length}</p>
                        </div>
                        <div>
                          <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em]', inkSubtle())}>Words</p>
                          <p class="font-heading text-[22px] font-bold leading-tight tabular">{totalWords().toLocaleString()}</p>
                        </div>
                        <div>
                          <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em]', inkSubtle())}>Pinned</p>
                          <p class="font-heading text-[18px] font-bold leading-tight tabular">{pinnedCount()}</p>
                        </div>
                        <div>
                          <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em]', inkSubtle())}>Tags</p>
                          <p class="font-heading text-[18px] font-bold leading-tight tabular">{volumeTagCount()}</p>
                        </div>
                      </div>
                    </div>

                    {/* Interactive 12-Month Stamp Ledger (tap any month to stamp!) */}
                    <div class={cn('rounded-[9px] border p-3.5', hairline(), isIvory() ? 'bg-neutral-900/[0.025]' : 'bg-white/[0.02]')}>
                      <div class="flex items-center justify-between mb-2.5">
                        <span class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em]', inkMuted())}>
                          Your Year, Stamped
                        </span>
                        <span class={cn('font-mono text-[9px] uppercase tracking-[0.06em]', inkSubtle())}>
                          Tap month · {activeMonths().size}/12
                        </span>
                      </div>
                      <div class="grid grid-cols-4 gap-1.5">
                        <For each={MONTHS}>
                          {(m, idx) => {
                            const stamped = () => activeMonths().has(idx())
                            const isNow = () => idx() === currentMonthIdx
                            return (
                              <button
                                type="button"
                                onClick={() => toggleMonthStamp(idx())}
                                aria-pressed={stamped() ? 'true' : 'false'}
                                class={cn(
                                  'grid place-items-center h-8 rounded-full border font-mono text-[9.5px] tracking-[0.06em] transition-all duration-150 active:scale-90',
                                  isNow()
                                    ? cn('border-transparent font-bold', stampSolid())
                                    : stamped()
                                      ? cn('border-dashed font-semibold hover:opacity-80', isIvory() ? 'border-neutral-900/50 bg-neutral-900/[0.08] text-neutral-900' : 'border-white/45 bg-white/[0.1] text-white')
                                      : cn('border-transparent opacity-35 hover:opacity-75', inkSubtle()),
                                )}
                              >
                                {m}
                              </button>
                            )
                          }}
                        </For>
                      </div>
                    </div>

                    <div class={cn('mt-5 pt-3 border-t flex items-center justify-between gap-2', hairline())}>
                      <p class="font-heading text-[18px] font-bold tracking-[-0.02em] truncate">
                        {ownerName()}
                      </p>
                      <button
                        type="button"
                        onClick={() => goToSpread(0)}
                        class={cn('font-mono text-[10px] uppercase tracking-[0.08em] hover:underline', inkMuted())}
                      >
                        ← Close cover
                      </button>
                    </div>
                  </div>

                  {/* RIGHT PAGE — Interactive Table of Contents */}
                  <div class="relative flex flex-col md:h-full md:min-h-0 p-7 sm:p-8 lg:p-10 md:pr-12">
                    <div class="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <p class={cn('font-mono text-[10px] uppercase tracking-[0.12em]', inkMuted())}>
                          02 · Contents
                        </p>
                        <h2 class="font-heading text-[22px] font-bold tracking-[-0.025em] leading-tight mt-0.5">
                          Table of Contents
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={createNewPage}
                        class={cn(
                          'inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-85',
                          stampSolid(),
                        )}
                      >
                        <Plus class="size-3" aria-hidden="true" /> New
                      </button>
                    </div>

                    <div class={cn('flex items-center gap-2 border-b pb-2 mb-2', hairline())}>
                      <Search class={cn('size-3.5 shrink-0', inkSubtle())} aria-hidden="true" />
                      <input
                        value={tocQuery()}
                        onInput={(e) => setTocQuery(e.currentTarget.value)}
                        placeholder="Filter pages, subjects, tags…"
                        aria-label="Filter table of contents"
                        class={cn(
                          'flex-1 min-w-0 bg-transparent text-[12.5px] outline-none',
                          isIvory() ? 'placeholder:text-neutral-400 text-neutral-900' : 'placeholder:text-neutral-500 text-neutral-100',
                        )}
                      />
                    </div>

                    <div class="flex-1 min-h-[200px] overflow-y-auto scroll-thin pr-1">
                      <Show
                        when={filteredToc().length > 0}
                        fallback={
                          <div class="h-full flex flex-col items-center justify-center text-center py-10 gap-3">
                            <FileText class={cn('size-6 opacity-40', inkMuted())} aria-hidden="true" />
                            <p class={cn('text-[12.5px]', inkMuted())}>
                              {tocQuery().trim()
                                ? 'No pages match your filter.'
                                : `This ${activeVolume()?.name ?? ''} notebook is empty.`}
                            </p>
                            <Show when={!tocQuery().trim()}>
                              <button
                                type="button"
                                onClick={createNewPage}
                                class={cn('inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-85', stampSolid())}
                              >
                                <Plus class="size-3" aria-hidden="true" /> Create first page
                              </button>
                            </Show>
                          </div>
                        }
                      >
                        <div class={cn('divide-y', isIvory() ? 'divide-neutral-900/10' : 'divide-white/8')}>
                          <For each={filteredToc()}>
                            {({ note, idx, spreadIdx }) => (
                              <button
                                type="button"
                                onClick={() => goToSpread(spreadIdx)}
                                class={cn(
                                  'group w-full flex items-center gap-2.5 py-2.5 px-1.5 text-left transition-colors rounded-[5px]',
                                  isIvory() ? 'hover:bg-neutral-900/[0.06]' : 'hover:bg-white/[0.06]',
                                )}
                              >
                                <span class={cn('font-mono text-[10.5px] tabular w-6 shrink-0', inkSubtle())}>
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span class="flex-1 min-w-0">
                                  <span class="flex items-center gap-1.5 text-[13px] font-semibold truncate">
                                    <Show when={note.pinned}>
                                      <Pin class="size-2.5 shrink-0 fill-current" aria-hidden="true" />
                                    </Show>
                                    <span class="truncate">{note.title || 'Untitled note'}</span>
                                  </span>
                                  <span class={cn('block font-mono text-[9.5px] uppercase tracking-[0.06em] mt-0.5 truncate', inkSubtle())}>
                                    {note.subject} · {formatDate(note.updatedAt)}
                                  </span>
                                </span>
                                <ChevronRight class={cn('size-3.5 shrink-0 opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all', inkMuted())} aria-hidden="true" />
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class={cn('mt-3 pt-2.5 border-t flex items-center justify-between', hairline())}>
                      <span class={cn('font-mono text-[9.5px] uppercase tracking-[0.08em]', inkSubtle())}>
                        Drag corners or press →
                      </span>
                      <Show when={orderedNotes().length > 0}>
                        <button
                          type="button"
                          onClick={() => goToSpread(2)}
                          class="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] hover:underline"
                        >
                          Open P.01 <ChevronRight class="size-3" aria-hidden="true" />
                        </button>
                      </Show>
                    </div>
                  </div>
                </Show>

                {/* ========================================================== */}
                {/* SPREAD 2..N+1: INTERACTIVE NOTE SPREAD                     */}
                {/* ========================================================== */}
                <Show when={currentNote()}>
                  {(note) => (
                    <>
                      {/* LEFT PAGE — Title, Metadata & Study Stamps */}
                      <div class={cn('relative flex flex-col justify-between md:h-full md:min-h-0 md:overflow-y-auto scroll-thin p-7 sm:p-8 lg:p-10 md:pl-12 border-b md:border-b-0 md:border-r', hairline())}>
                        <div>
                          <div class="flex items-center justify-between gap-2 mb-4">
                            <span class={cn('font-mono text-[10px] uppercase tracking-[0.12em]', inkMuted())}>
                              P.{String(spread() - 1).padStart(2, '0')} · {draft().subject || 'General'}
                            </span>
                            <div class="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  playActionTick(app.soundEnabled)
                                  appStore.getState().setNotePinned(note().id, !note().pinned)
                                }}
                                aria-label={note().pinned ? 'Unpin page' : 'Pin page'}
                                class={cn('grid place-items-center size-7 rounded-[6px] border transition-colors', note().pinned ? stampSolid() : stampBox())}
                              >
                                <Show when={note().pinned} fallback={<PinOff class="size-3" aria-hidden="true" />}>
                                  <Pin class="size-3 fill-current" aria-hidden="true" />
                                </Show>
                              </button>
                              <button
                                type="button"
                                onClick={copyNote}
                                aria-label="Copy note"
                                class={cn('grid place-items-center size-7 rounded-[6px] border transition-opacity hover:opacity-80', stampBox())}
                              >
                                <Copy class="size-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={exportNote}
                                aria-label="Export note"
                                class={cn('grid place-items-center size-7 rounded-[6px] border transition-opacity hover:opacity-80', stampBox())}
                              >
                                <Download class="size-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  flushCurrentDraft()
                                  props.onRequestDelete(note())
                                }}
                                aria-label="Delete page"
                                class={cn('grid place-items-center size-7 rounded-[6px] border transition-opacity hover:opacity-80', stampBox())}
                              >
                                <Trash2 class="size-3" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <p
                            aria-hidden="true"
                            class={cn(
                              'font-heading text-[80px] sm:text-[98px] lg:text-[112px] font-bold leading-[0.86] tracking-[-0.05em] tabular select-none mb-3',
                              isIvory() ? 'text-neutral-900/90' : 'text-white/90',
                            )}
                          >
                            {String(spread() - 1).padStart(2, '0')}
                          </p>

                          <input
                            value={draft().title}
                            onInput={(e) => setDraft((d) => ({ ...d, title: e.currentTarget.value }))}
                            placeholder="Untitled page…"
                            aria-label="Note title"
                            class={cn(
                              'w-full bg-transparent font-heading text-[21px] sm:text-[23px] font-bold tracking-[-0.025em] leading-snug outline-none border-b pb-1.5',
                              hairline(),
                              isIvory() ? 'placeholder:text-neutral-400 text-neutral-900 focus:border-neutral-900/50' : 'placeholder:text-neutral-500 text-white focus:border-white/50',
                            )}
                          />

                          <div class="mt-4 space-y-2.5">
                            <div class="flex items-center gap-2">
                              <span class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] w-14 shrink-0', inkSubtle())}>
                                Subject
                              </span>
                              <select
                                value={draft().subject}
                                onChange={(e) => {
                                  const nextSubject = e.currentTarget.value
                                  const n = currentNote()
                                  setDraft((d) => ({ ...d, subject: nextSubject }))
                                  if (n && nextSubject !== activeSubject()) {
                                    appStore.getState().updateNote(n.id, {
                                      title: draft().title || 'Untitled note',
                                      subject: nextSubject,
                                      content: draft().content,
                                      tags: draft().tags.split(',').map((x) => x.trim()).filter(Boolean),
                                    })
                                    const targetSorted = appStore
                                      .getState()
                                      .notes.filter((x) => x.subject === nextSubject)
                                      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt)
                                    const targetIdx = targetSorted.findIndex((x) => x.id === n.id)
                                    setActiveSubject(nextSubject)
                                    setSpread(targetIdx >= 0 ? targetIdx + 2 : 1)
                                    playPageFlip(app.soundEnabled)
                                    toast(`Moved to ${nextSubject} volume`)
                                  }
                                }}
                                aria-label="Note subject"
                                class={cn('rounded-[5px] border px-2 py-1 font-mono text-[11px] outline-none', stampBox())}
                              >
                                <For each={subjectNames().includes(draft().subject) ? subjectNames() : [draft().subject, ...subjectNames()]}>
                                  {(s) => (
                                    <option value={s} class="bg-neutral-900 text-white">
                                      {s}
                                    </option>
                                  )}
                                </For>
                              </select>
                            </div>
                            <div class="flex items-center gap-2">
                              <span class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] w-14 shrink-0 inline-flex items-center gap-1', inkSubtle())}>
                                <Tag class="size-2.5" aria-hidden="true" /> Tags
                              </span>
                              <input
                                value={draft().tags}
                                onInput={(e) => setDraft((d) => ({ ...d, tags: e.currentTarget.value }))}
                                placeholder="formula, chapter-1"
                                aria-label="Note tags"
                                class={cn(
                                  'flex-1 min-w-0 bg-transparent font-mono text-[11px] outline-none border-b pb-0.5',
                                  hairline(),
                                  isIvory() ? 'placeholder:text-neutral-400' : 'placeholder:text-neutral-500',
                                )}
                              />
                            </div>
                          </div>
                        </div>

                        <div class="mt-6 space-y-4">
                          {/* Live Page Outline (from H1/H2/H3 blocks) */}
                          <Show when={pageOutline().length > 0}>
                            <div>
                              <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] mb-1.5', inkSubtle())}>
                                Outline
                              </p>
                              <div class={cn('space-y-0.5 rounded-[7px] border p-2 max-h-[150px] overflow-y-auto scroll-thin', hairline(), isIvory() ? 'bg-neutral-900/[0.02]' : 'bg-white/[0.02]')}>
                                <For each={pageOutline()}>
                                  {(entry) => (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playActionTick(app.soundEnabled)
                                        editorApi?.focusBlock(entry.blockId)
                                      }}
                                      class={cn(
                                        'w-full text-left text-[11.5px] truncate rounded-[4px] px-1.5 py-0.5 transition-colors',
                                        entry.level === 2 && 'pl-3.5 opacity-85',
                                        entry.level === 3 && 'pl-6 opacity-70 text-[11px]',
                                        entry.level === 1 && 'font-semibold',
                                        isIvory() ? 'hover:bg-neutral-900/[0.08]' : 'hover:bg-white/[0.08]',
                                      )}
                                    >
                                      {entry.text}
                                    </button>
                                  )}
                                </For>
                              </div>
                            </div>
                          </Show>

                          {/* Linked [[Wiki Pages]] */}
                          <Show when={pageLinks().length > 0}>
                            <div>
                              <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] mb-1.5', inkSubtle())}>
                                Linked Pages
                              </p>
                              <div class="flex flex-wrap gap-1.5">
                                <For each={pageLinks()}>
                                  {(linkTitle) => (
                                    <button
                                      type="button"
                                      onClick={() => openOrCreateWikiLink(linkTitle)}
                                      class={cn('rounded-[5px] border px-2 py-0.5 font-mono text-[10px] hover:opacity-75 transition-opacity', stampBox())}
                                    >
                                      ↗ {linkTitle}
                                    </button>
                                  )}
                                </For>
                              </div>
                            </div>
                          </Show>

                          {/* Backlinks (incoming [[links]]) */}
                          <Show when={backlinkInfo().backlinks.length > 0}>
                            <div>
                              <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] mb-1.5', inkSubtle())}>
                                Backlinks · {backlinkInfo().backlinks.length}
                              </p>
                              <div class="flex flex-wrap gap-1.5">
                                <For each={backlinkInfo().backlinks}>
                                  {(src) => (
                                    <button
                                      type="button"
                                      onClick={() => jumpToNoteInBook(src.id)}
                                      class={cn('rounded-[5px] border px-2 py-0.5 font-mono text-[10px] hover:opacity-75 transition-opacity truncate max-w-full', stampBox())}
                                    >
                                      ↙ {src.title || 'Untitled note'}
                                    </button>
                                  )}
                                </For>
                              </div>
                            </div>
                          </Show>

                          {/* Unlinked Mentions with one-click + Link */}
                          <Show when={backlinkInfo().unlinkedMentions.length > 0}>
                            <div>
                              <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] mb-1.5', inkSubtle())}>
                                Unlinked Mentions · {backlinkInfo().unlinkedMentions.length}
                              </p>
                              <div class={cn('space-y-1 rounded-[7px] border p-2', hairline(), isIvory() ? 'bg-neutral-900/[0.02]' : 'bg-white/[0.02]')}>
                                <For each={backlinkInfo().unlinkedMentions}>
                                  {(src) => (
                                    <div class="flex items-center justify-between gap-2 text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() => jumpToNoteInBook(src.id)}
                                        class="truncate text-left hover:underline"
                                      >
                                        {src.title || 'Untitled note'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => linkUnlinkedMention(src)}
                                        class={cn('shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] hover:opacity-75 transition-opacity', stampBox())}
                                      >
                                        + Link
                                      </button>
                                    </div>
                                  )}
                                </For>
                              </div>
                            </div>
                          </Show>

                          {/* One-Click Notion Page Templates */}
                          <div>
                            <p class={cn('font-mono text-[9.5px] uppercase tracking-[0.1em] mb-2', inkSubtle())}>
                              Page Templates
                            </p>
                            <div class="flex flex-wrap gap-1.5">
                              <For each={NOTE_TEMPLATES}>
                                {(tpl) => (
                                  <button
                                    type="button"
                                    title={tpl.description}
                                    onClick={() => applyTemplate(tpl)}
                                    class={cn('rounded-[5px] border px-2 py-1 font-mono text-[10px] font-medium transition-opacity hover:opacity-75 active:scale-95', stampBox())}
                                  >
                                    + {tpl.label}
                                  </button>
                                )}
                              </For>
                            </div>
                          </div>

                          <div class={cn('pt-2.5 border-t flex items-center justify-between gap-2', hairline())}>
                            <button
                              type="button"
                              onClick={() => goToSpread(spread() - 1)}
                              class="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] font-semibold hover:underline"
                            >
                              <ChevronLeft class="size-3" aria-hidden="true" /> Turn back
                            </button>
                            <span class={cn('font-mono text-[9.5px] tabular', inkSubtle())}>
                              Updated {formatDate(note().updatedAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* RIGHT PAGE — Interactive Ruled / Dot / Blank Writing Sheet */}
                      <div class="relative flex flex-col md:h-full md:min-h-0 p-7 sm:p-8 lg:p-10 md:pr-12">
                        <div class="flex items-center justify-between gap-2 mb-3">
                          <div class="flex items-center gap-1.5">
                            <For each={['ruled', 'dots', 'blank'] as PaperPattern[]}>
                              {(p) => (
                                <button
                                  type="button"
                                  onClick={() => {
                                    playActionTick(app.soundEnabled)
                                    setPattern(p)
                                  }}
                                  aria-pressed={pattern() === p ? 'true' : 'false'}
                                  class={cn(
                                    'rounded-[4px] border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] transition-colors',
                                    pattern() === p ? stampSolid() : stampBox(),
                                  )}
                                >
                                  {p}
                                </button>
                              )}
                            </For>
                          </div>
                          <span
                            class={cn(
                              'inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] px-2 py-0.5 rounded-[4px] border transition-opacity',
                              savedFlash() ? stampSolid() : stampBox(),
                            )}
                          >
                            <Show when={savedFlash()}>
                              <Check class="size-2.5" aria-hidden="true" />
                            </Show>
                            {savedFlash() ? 'Saved' : 'Auto-save'}
                          </span>
                        </div>

                        <NotionEditor
                          value={draft().content}
                          noteKey={note().id}
                          surface={isIvory() ? 'ivory' : 'slate'}
                          patternClass={writingPatternClass()}
                          minHeightClass="min-h-[260px]"
                          onChange={(md) => setDraft((d) => ({ ...d, content: md }))}
                          onOutlineChange={setPageOutline}
                          onWikiLinkClick={openOrCreateWikiLink}
                          onReady={(api) => (editorApi = api)}
                        />

                        <div class={cn('mt-3 pt-2.5 border-t flex items-center justify-between gap-2', hairline())}>
                          <span class={cn('font-mono text-[9.5px] tabular', inkSubtle())}>
                            {draft().content.trim() ? draft().content.trim().split(/\s+/).length : 0} words · {draft().content.length} chars
                          </span>
                          <button
                            type="button"
                            onClick={() => goToSpread(spread() + 1)}
                            class="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] font-semibold hover:underline"
                          >
                            {spread() === orderedNotes().length + 1 ? 'Close cover' : 'Turn page'}{' '}
                            <ChevronRight class="size-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </Show>
              </div>
            </div>
          </div>
        </Show>
      </div>

      {/* Bottom drafting-mat thumb scrubber ruler (visible inside a subject volume) */}
      <Show when={activeSubject()}>
        <div class="relative z-20 flex items-center gap-3 px-4 sm:px-6 py-2 border-t border-white/[0.07] bg-black/35 backdrop-blur-sm shrink-0">
          <span class="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/45 shrink-0">
            Thumb Flip
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, totalSpreads() - 1)}
            step={1}
            value={spread()}
            onInput={(e) => {
              const target = Number(e.currentTarget.value)
              if (target !== spread()) goToSpread(target)
            }}
            aria-label="Scrub notebook pages"
            class="flex-1 min-w-0 h-1 accent-white cursor-pointer"
          />
          <span class="font-mono text-[10px] tabular text-white/60 shrink-0 w-16 text-right">
            {spread() + 1} / {totalSpreads()}
          </span>
        </div>
      </Show>
    </div>
  )
}
