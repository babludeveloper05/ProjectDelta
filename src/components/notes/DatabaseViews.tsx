// ============================================================================
// DatabaseViews — Notion-style Table & Kanban Board views for Notes.
// ----------------------------------------------------------------------------
// Shares app.notes directly (zero duplicate state):
//   - Table: sortable columns, inline title/subject/pin editing, checklist &
//     wiki-link counts, + New row
//   - Board: columns grouped by Subject or Status (Pinned / Linked / Draft),
//     real drag-and-drop card moves across columns, + Add card per column
// ============================================================================
import { createMemo, createSignal, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  Plus, Pin, PinOff, Trash2, Search, ArrowUpRight,
} from '@/components/icons'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import type { NoteItem } from '@/data/content/content-types'
import { countChecklist, extractWikiLinks, parseMarkdownBlocks } from './notion-blocks'
import type { NotesViewMode } from '@/state/workspace-links.solid'
import { playActionTick } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

type SortKey = 'updated' | 'title' | 'subject' | 'words' | 'links'

export interface DatabaseViewProps {
  mode: 'table' | 'board'
  onOpenNote: (noteId: string, mode?: NotesViewMode) => void
  onRequestDelete: (note: NoteItem) => void
  viewBar?: JSX.Element
}

function wordCount(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function DatabaseViews(props: DatabaseViewProps): JSX.Element {
  const [query, setQuery] = createSignal('')
  const [subjectFilter, setSubjectFilter] = createSignal('All')
  const [sortKey, setSortKey] = createSignal<SortKey>('updated')
  const [sortAsc, setSortAsc] = createSignal(false)
  const [boardGroup, setBoardGroup] = createSignal<'subject' | 'status'>('subject')
  const [dragNoteId, setDragNoteId] = createSignal<string | null>(null)
  const [dropColKey, setDropColKey] = createSignal<string | null>(null)

  const subjects = createMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const s of app.subjects) {
      if (s.name.trim() && !seen.has(s.name.trim())) {
        seen.add(s.name.trim())
        list.push(s.name.trim())
      }
    }
    for (const n of app.notes) {
      if (n.subject.trim() && !seen.has(n.subject.trim())) {
        seen.add(n.subject.trim())
        list.push(n.subject.trim())
      }
    }
    return list.length > 0 ? list : ['General']
  })

  const filteredNotes = createMemo(() => {
    const q = query().trim().toLowerCase()
    let list = app.notes
    if (subjectFilter() !== 'All') list = list.filter((n) => n.subject === subjectFilter())
    if (q) {
      list = list.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.subject.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)),
      )
    }
    const key = sortKey()
    const dir = sortAsc() ? 1 : -1
    return list.toSorted((a, b) => {
      if (key === 'title') return a.title.localeCompare(b.title) * dir
      if (key === 'subject') return a.subject.localeCompare(b.subject) * dir
      if (key === 'words') return (wordCount(a.content) - wordCount(b.content)) * dir
      if (key === 'links') {
        return (extractWikiLinks(a.content).length - extractWikiLinks(b.content).length) * dir
      }
      return (a.updatedAt - b.updatedAt) * dir
    })
  })

  function toggleSort(key: SortKey) {
    playActionTick(app.soundEnabled)
    if (sortKey() === key) setSortAsc((a) => !a)
    else {
      setSortKey(key)
      setSortAsc(key === 'title' || key === 'subject')
    }
  }

  function addNote(subject?: string, pinned = false) {
    const targetSubject = subject ?? (subjectFilter() !== 'All' ? subjectFilter() : subjects()[0] ?? 'General')
    appStore.getState().addNote({ title: 'Untitled note', subject: targetSubject, content: '', tags: [] })
    const created = appStore.getState().notes[0]
    if (created && pinned) appStore.getState().setNotePinned(created.id, true)
    playActionTick(app.soundEnabled)
    toast(`Added page in ${targetSubject}`)
    if (created && props.mode === 'board') {
      props.onOpenNote(created.id, 'ledger')
    }
  }

  const boardColumns = createMemo(() => {
    const notes = filteredNotes()
    if (boardGroup() === 'status') {
      return [
        { key: 'pinned', label: 'Pinned', notes: notes.filter((n) => n.pinned) },
        {
          key: 'linked',
          label: 'Linked',
          notes: notes.filter((n) => !n.pinned && extractWikiLinks(n.content).length > 0),
        },
        {
          key: 'active',
          label: 'Notes',
          notes: notes.filter((n) => !n.pinned && extractWikiLinks(n.content).length === 0),
        },
      ]
    }
    return subjects().map((subj) => ({
      key: subj,
      label: subj,
      notes: notes.filter((n) => n.subject === subj),
    }))
  })

  function handleBoardDrop(colKey: string) {
    const id = dragNoteId()
    setDragNoteId(null)
    setDropColKey(null)
    if (!id) return
    const note = appStore.getState().notes.find((n) => n.id === id)
    if (!note) return
    playActionTick(app.soundEnabled)
    if (boardGroup() === 'status') {
      if (colKey === 'pinned') {
        appStore.getState().setNotePinned(id, true)
        toast('Pinned note')
      } else {
        appStore.getState().setNotePinned(id, false)
        toast('Unpinned note')
      }
      return
    }
    if (note.subject !== colKey) {
      appStore.getState().updateNote(id, { subject: colKey })
      toast(`Moved to ${colKey}`)
    }
  }

  return (
    <div class="flex flex-col h-full min-h-0 w-full bg-[#090909] overflow-hidden">
      {/* Shared Database Toolbar */}
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-black/50 shrink-0">
        <div class="flex items-center gap-2.5 flex-wrap min-w-0">
          <Show when={props.viewBar}>{props.viewBar}</Show>
          <span class="font-mono text-[10.5px] tabular text-white/45">
            {filteredNotes().length} {filteredNotes().length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 border border-white/[0.1] bg-white/[0.03] rounded-[6px] px-2 py-1">
            <Search class="size-3 text-white/45" aria-hidden="true" />
            <input
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
              placeholder="Filter database…"
              aria-label="Filter database notes"
              class="w-32 sm:w-44 bg-transparent text-[11.5px] text-white placeholder:text-white/40 outline-none"
            />
          </div>

          <Show when={props.mode === 'table'}>
            <select
              value={subjectFilter()}
              onChange={(e) => setSubjectFilter(e.currentTarget.value)}
              aria-label="Filter by subject"
              class="rounded-[6px] border border-white/[0.1] bg-white/[0.04] px-2 py-1 font-mono text-[10.5px] text-white/80 outline-none"
            >
              <option value="All" class="bg-neutral-900">All subjects</option>
              <For each={subjects()}>
                {(s) => <option value={s} class="bg-neutral-900">{s}</option>}
              </For>
            </select>
          </Show>

          <Show when={props.mode === 'board'}>
            <div class="inline-flex items-center rounded-[6px] border border-white/[0.1] bg-white/[0.03] p-0.5">
              <For each={['subject', 'status'] as const}>
                {(g) => (
                  <button
                    type="button"
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      setBoardGroup(g)
                    }}
                    class={cn(
                      'px-2 py-0.5 rounded-[4px] font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors',
                      boardGroup() === g ? 'bg-white text-neutral-950 font-semibold' : 'text-white/55 hover:text-white',
                    )}
                  >
                    {g}
                  </button>
                )}
              </For>
            </div>
          </Show>

          <button
            type="button"
            onClick={() => addNote()}
            class="inline-flex items-center gap-1 rounded-[6px] btn-tint-solid px-2.5 py-1 text-[11.5px] font-medium"
          >
            <Plus class="size-3.5" aria-hidden="true" /> New
          </button>
        </div>
      </div>

      {/* TABLE VIEW */}
      <Show when={props.mode === 'table'}>
        <div class="flex-1 min-h-0 overflow-auto scroll-thin p-4">
          <div class="rounded-[10px] border border-white/[0.1] bg-white/[0.015] overflow-x-auto">
            <table class="w-full min-w-[740px] border-collapse text-left">
              <thead>
                <tr class="border-b border-white/[0.1] bg-white/[0.03] font-mono text-[10px] uppercase tracking-[0.1em] text-white/50">
                  <th class="w-10 px-3 py-2.5 text-center">Pin</th>
                  <th class="px-3 py-2.5">
                    <button type="button" onClick={() => toggleSort('title')} class="hover:text-white">
                      Page {sortKey() === 'title' ? (sortAsc() ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th class="px-3 py-2.5 w-40">
                    <button type="button" onClick={() => toggleSort('subject')} class="hover:text-white">
                      Subject {sortKey() === 'subject' ? (sortAsc() ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th class="px-3 py-2.5 w-44">Tags</th>
                  <th class="px-3 py-2.5 w-24 text-right">
                    <button type="button" onClick={() => toggleSort('words')} class="hover:text-white">
                      Words {sortKey() === 'words' ? (sortAsc() ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th class="px-3 py-2.5 w-20 text-right">
                    <button type="button" onClick={() => toggleSort('links')} class="hover:text-white">
                      Links {sortKey() === 'links' ? (sortAsc() ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th class="px-3 py-2.5 w-28 text-right">
                    <button type="button" onClick={() => toggleSort('updated')} class="hover:text-white">
                      Updated {sortKey() === 'updated' ? (sortAsc() ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th class="w-20 px-3 py-2.5 text-right">Open</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-white/[0.06] text-[13px]">
                <For each={filteredNotes()}>
                  {(n) => {
                    const links = () => extractWikiLinks(n.content).length
                    const checklist = () => countChecklist(parseMarkdownBlocks(n.content))
                    return (
                      <tr class="group hover:bg-white/[0.03] transition-colors">
                        <td class="px-3 py-2 text-center">
                          <button
                            type="button"
                            aria-label={n.pinned ? 'Unpin note' : 'Pin note'}
                            onClick={() => {
                              playActionTick(app.soundEnabled)
                              appStore.getState().setNotePinned(n.id, !n.pinned)
                            }}
                            class={cn(
                              'grid place-items-center mx-auto size-6 rounded-[4px] transition-colors',
                              n.pinned ? 'bg-white text-neutral-950' : 'text-white/35 hover:text-white hover:bg-white/10',
                            )}
                          >
                            <Show when={n.pinned} fallback={<PinOff class="size-3" aria-hidden="true" />}>
                              <Pin class="size-3 fill-current" aria-hidden="true" />
                            </Show>
                          </button>
                        </td>
                        <td class="px-3 py-2">
                          <div class="flex items-center gap-2">
                            <input
                              value={n.title}
                              onBlur={(e) => {
                                const next = e.currentTarget.value.trim() || 'Untitled note'
                                if (next !== n.title) appStore.getState().updateNote(n.id, { title: next })
                              }}
                              aria-label="Edit note title"
                              class="flex-1 min-w-0 bg-transparent font-medium text-white outline-none border-b border-transparent focus:border-white/35"
                            />
                            <Show when={checklist().total > 0}>
                              <span class="font-mono text-[9.5px] tabular text-white/45 border border-white/10 rounded-[4px] px-1 py-0.5 shrink-0">
                                ☑ {checklist().done}/{checklist().total}
                              </span>
                            </Show>
                          </div>
                        </td>
                        <td class="px-3 py-2">
                          <select
                            value={n.subject}
                            onChange={(e) => {
                              appStore.getState().updateNote(n.id, { subject: e.currentTarget.value })
                              toast(`Moved to ${e.currentTarget.value}`)
                            }}
                            aria-label="Change note subject"
                            class="w-full rounded-[5px] border border-white/[0.1] bg-white/[0.03] px-2 py-1 font-mono text-[10.5px] text-white/85 outline-none"
                          >
                            <For each={subjects().includes(n.subject) ? subjects() : [n.subject, ...subjects()]}>
                              {(s) => <option value={s} class="bg-neutral-900">{s}</option>}
                            </For>
                          </select>
                        </td>
                        <td class="px-3 py-2">
                          <div class="flex flex-wrap gap-1">
                            <For each={n.tags.slice(0, 3)}>
                              {(t) => (
                                <span class="rounded-[4px] border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] text-white/70">
                                  #{t}
                                </span>
                              )}
                            </For>
                          </div>
                        </td>
                        <td class="px-3 py-2 text-right font-mono text-[11px] tabular text-white/60">
                          {wordCount(n.content).toLocaleString()}
                        </td>
                        <td class="px-3 py-2 text-right font-mono text-[11px] tabular text-white/60">
                          {links()}
                        </td>
                        <td class="px-3 py-2 text-right font-mono text-[11px] tabular text-white/50">
                          {formatDate(n.updatedAt)}
                        </td>
                        <td class="px-3 py-2 text-right">
                          <div class="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => props.onOpenNote(n.id, 'ledger')}
                              aria-label="Open note"
                              class="grid place-items-center size-6 rounded-[4px] border border-white/10 bg-white/[0.04] hover:bg-white hover:text-neutral-950 transition-colors"
                            >
                              <ArrowUpRight class="size-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => props.onRequestDelete(n)}
                              aria-label="Delete note"
                              class="grid place-items-center size-6 rounded-[4px] border border-white/10 bg-white/[0.03] text-white/50 hover:text-white hover:bg-white/15 transition-colors"
                            >
                              <Trash2 class="size-3" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  }}
                </For>
              </tbody>
            </table>

            <button
              type="button"
              onClick={() => addNote()}
              class="w-full flex items-center gap-1.5 px-4 py-2.5 border-t border-white/[0.07] font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/45 hover:text-white hover:bg-white/[0.03] transition-colors"
            >
              <Plus class="size-3.5" aria-hidden="true" /> New row
            </button>
          </div>
        </div>
      </Show>

      {/* KANBAN BOARD VIEW */}
      <Show when={props.mode === 'board'}>
        <div class="flex-1 min-h-0 overflow-x-auto overflow-y-hidden scroll-thin p-4">
          <div class="flex items-start gap-4 h-full min-h-0">
            <For each={boardColumns()}>
              {(col) => (
                <div
                  onDragOver={(e) => {
                    if (!dragNoteId()) return
                    e.preventDefault()
                    setDropColKey(col.key)
                  }}
                  onDragLeave={() => {
                    if (dropColKey() === col.key) setDropColKey(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    handleBoardDrop(col.key)
                  }}
                  class={cn(
                    'w-[276px] shrink-0 max-h-full flex flex-col rounded-[10px] border bg-white/[0.02] p-2.5 transition-colors',
                    dropColKey() === col.key ? 'border-white/55 bg-white/[0.05]' : 'border-white/[0.09]',
                  )}
                >
                  <div class="flex items-center justify-between gap-2 px-1 pb-2.5 mb-1 border-b border-white/[0.07]">
                    <span class="font-heading text-[13px] font-semibold text-white truncate">
                      {col.label}
                    </span>
                    <span class="font-mono text-[10px] tabular text-white/45 border border-white/[0.1] rounded-[4px] px-1.5 py-0.5">
                      {col.notes.length}
                    </span>
                  </div>

                  <div class="flex-1 min-h-0 overflow-y-auto scroll-thin space-y-2 py-1 pr-0.5">
                    <For each={col.notes}>
                      {(n) => {
                        const checklist = () => countChecklist(parseMarkdownBlocks(n.content))
                        const links = () => extractWikiLinks(n.content).length
                        return (
                          <div
                            draggable="true"
                            onDragStart={() => setDragNoteId(n.id)}
                            onDragEnd={() => {
                              setDragNoteId(null)
                              setDropColKey(null)
                            }}
                            onClick={() => props.onOpenNote(n.id, 'ledger')}
                            class={cn(
                              'group rounded-[8px] border border-white/[0.09] bg-[#111111] hover:border-white/30 hover:bg-[#171717] p-3 cursor-pointer transition-colors',
                              dragNoteId() === n.id && 'opacity-40',
                            )}
                          >
                            <div class="flex items-start justify-between gap-2">
                              <p class="font-heading text-[13px] font-semibold text-white/95 leading-snug line-clamp-2">
                                {n.title || 'Untitled note'}
                              </p>
                              <Show when={n.pinned}>
                                <Pin class="size-3 shrink-0 fill-current text-white/80 mt-0.5" aria-hidden="true" />
                              </Show>
                            </div>
                            <p class="text-[11.5px] text-white/50 line-clamp-2 mt-1 leading-relaxed">
                              {n.content.trim() || 'Empty page — click to write'}
                            </p>
                            <div class="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-white/[0.06] font-mono text-[9.5px] tabular text-white/45">
                              <div class="flex items-center gap-2">
                                <span>{wordCount(n.content)}w</span>
                                <Show when={checklist().total > 0}>
                                  <span>☑ {checklist().done}/{checklist().total}</span>
                                </Show>
                                <Show when={links() > 0}>
                                  <span>↗ {links()}</span>
                                </Show>
                              </div>
                              <span>{formatDate(n.updatedAt)}</span>
                            </div>
                          </div>
                        )
                      }}
                    </For>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      boardGroup() === 'subject'
                        ? addNote(col.key)
                        : addNote(undefined, col.key === 'pinned')
                    }
                    class="mt-2 w-full inline-flex items-center justify-center gap-1 rounded-[6px] border border-dashed border-white/[0.12] hover:border-white/30 py-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-white/50 hover:text-white transition-colors"
                  >
                    <Plus class="size-3" aria-hidden="true" /> Add card
                  </button>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  )
}
