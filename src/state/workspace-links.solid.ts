// ============================================================================
// workspace-links.solid.ts — shared Notion + Obsidian workspace state &
// pure graph/backlink/daily-note utilities.
// ============================================================================
import { createSignal } from 'solid-js'
import { appStore } from '@/state/store'
import type { NoteItem } from '@/data/content/content-types'
import { goto, resolve } from '@/lib/navigation'
import { toast } from '@/lib/toast'
import { extractWikiLinks } from '@/components/notes/notion-blocks'

export type NotesViewMode = 'book' | 'ledger' | 'table' | 'board' | 'graph'

const [notesViewMode, setNotesViewMode] = createSignal<NotesViewMode>('book')
const [pendingNoteId, setPendingNoteId] = createSignal<string | null>(null)

export { notesViewMode, setNotesViewMode, pendingNoteId, setPendingNoteId }

export function formatDailyNoteTitle(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `Daily · ${y}-${m}-${d}`
}

export function buildDailyNoteTemplate(date = new Date()): string {
  const nice = date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
  return [
    `# ${nice}`,
    '> [!NOTE] Focus intention for today — write one clear outcome.',
    '',
    '## Top 3 Priorities',
    '- [ ] Priority 1',
    '- [ ] Priority 2',
    '- [ ] Priority 3',
    '',
    '## Study Capture',
    '- Jot ideas, formulas, or link existing notes with [[Note Title]]',
    '',
    ':::toggle End-of-Day Reflection',
    'What clicked today? What needs revision tomorrow?',
    ':::',
  ].join('\n')
}

export function openNotesView(mode: NotesViewMode, noteId?: string | null) {
  setNotesViewMode(mode)
  if (noteId) setPendingNoteId(noteId)
  const s = appStore.getState()
  if (s.activeTab !== 'notes') {
    s.syncActiveTab('notes')
  }
  goto(resolve('/notes'))
}

export function openNoteById(noteId: string, preferredMode: NotesViewMode = 'ledger') {
  openNotesView(preferredMode, noteId)
}

export function openOrCreateDailyNote(preferredMode: NotesViewMode = 'ledger'): NoteItem {
  const todayTitle = formatDailyNoteTitle()
  const s = appStore.getState()
  const existing = s.notes.find((n) => n.title.trim().toLowerCase() === todayTitle.toLowerCase())
  if (existing) {
    openNotesView(preferredMode, existing.id)
    toast(`Opened ${todayTitle}`)
    return existing
  }
  const subject = s.subjects[0]?.name ?? 'General'
  s.addNote({
    title: todayTitle,
    subject,
    content: buildDailyNoteTemplate(),
    tags: ['daily', 'journal'],
  })
  const created = appStore.getState().notes[0]!
  openNotesView(preferredMode, created.id)
  toast(`Created ${todayTitle}`)
  return created
}

export function openKnowledgeGraph() {
  openNotesView('graph')
}

// --- Backlinks & Unlinked Mentions (Obsidian-style) -------------------------

export interface BacklinkResult {
  backlinks: NoteItem[]
  unlinkedMentions: NoteItem[]
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function findBacklinksAndMentions(target: NoteItem | null, allNotes: NoteItem[]): BacklinkResult {
  if (!target) return { backlinks: [], unlinkedMentions: [] }
  const title = target.title.trim()
  if (!title || title.toLowerCase() === 'untitled note') {
    return { backlinks: [], unlinkedMentions: [] }
  }
  const lowerTitle = title.toLowerCase()
  const backlinks: NoteItem[] = []
  const unlinkedMentions: NoteItem[] = []
  const wordRe = title.length >= 3 ? new RegExp(`\\b${escapeRegex(title)}\\b`, 'i') : null

  for (const n of allNotes) {
    if (n.id === target.id) continue
    const links = extractWikiLinks(n.content).map((l) => l.toLowerCase())
    if (links.includes(lowerTitle)) {
      backlinks.push(n)
    } else if (wordRe && wordRe.test(n.content)) {
      unlinkedMentions.push(n)
    }
  }
  return { backlinks, unlinkedMentions }
}

/** Wraps the first unlinked occurrence of targetTitle in sourceContent with [[...]]. */
export function linkMentionInText(sourceContent: string, targetTitle: string): string {
  const re = new RegExp(`\\b(${escapeRegex(targetTitle.trim())})\\b`, 'i')
  return sourceContent.replace(re, '[[$1]]')
}

// --- Knowledge Graph Builder (Obsidian-style) -------------------------------

export type GraphNodeKind = 'note' | 'subject' | 'tag'

export interface GraphNode {
  id: string
  kind: GraphNodeKind
  label: string
  refId?: string
  subject?: string
  wordCount?: number
  degree: number
}

export interface GraphEdge {
  source: string
  target: string
  kind: 'wikilink' | 'subject' | 'tag'
}

export interface KnowledgeGraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export function buildKnowledgeGraph(
  notes: NoteItem[],
  options: { includeSubjects?: boolean; includeTags?: boolean } = {},
): KnowledgeGraphData {
  const includeSubjects = options.includeSubjects ?? true
  const includeTags = options.includeTags ?? true

  const nodeMap = new Map<string, GraphNode>()
  const edgeKeys = new Set<string>()
  const edges: GraphEdge[] = []
  const titleToNoteId = new Map<string, string>()

  const addNode = (node: Omit<GraphNode, 'degree'>) => {
    if (!nodeMap.has(node.id)) {
      nodeMap.set(node.id, { ...node, degree: 0 })
    }
  }

  const addEdge = (source: string, target: string, kind: GraphEdge['kind']) => {
    if (source === target) return
    const key = [source, target].sort().join('::') + `::${kind}`
    if (edgeKeys.has(key)) return
    edgeKeys.add(key)
    edges.push({ source, target, kind })
    const a = nodeMap.get(source)
    const b = nodeMap.get(target)
    if (a) a.degree += 1
    if (b) b.degree += 1
  }

  for (const n of notes) {
    const nid = `note:${n.id}`
    const trimmed = n.content.trim()
    addNode({
      id: nid,
      kind: 'note',
      label: n.title || 'Untitled note',
      refId: n.id,
      subject: n.subject,
      wordCount: trimmed ? trimmed.split(/\s+/).length : 0,
    })
    if (n.title.trim()) {
      titleToNoteId.set(n.title.trim().toLowerCase(), nid)
    }
  }

  for (const n of notes) {
    const nid = `note:${n.id}`
    if (includeSubjects && n.subject.trim()) {
      const sid = `subject:${n.subject.trim().toLowerCase()}`
      addNode({ id: sid, kind: 'subject', label: n.subject.trim() })
      addEdge(nid, sid, 'subject')
    }
    if (includeTags) {
      for (const rawTag of n.tags) {
        const tag = rawTag.trim().toLowerCase()
        if (!tag) continue
        const tid = `tag:${tag}`
        addNode({ id: tid, kind: 'tag', label: `#${tag}` })
        addEdge(nid, tid, 'tag')
      }
    }
    for (const link of extractWikiLinks(n.content)) {
      const targetId = titleToNoteId.get(link.toLowerCase())
      if (targetId) {
        addEdge(nid, targetId, 'wikilink')
      }
    }
  }

  return { nodes: Array.from(nodeMap.values()), edges }
}
