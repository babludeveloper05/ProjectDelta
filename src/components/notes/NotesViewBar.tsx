// ============================================================================
// NotesViewBar — shared monochrome switcher for all 5 Notion + Obsidian views:
// Book (3D subject volumes) · Ledger (editor) · Table · Board · Graph.
// ============================================================================
import { For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { BookOpen, FileText } from '@/components/icons'
import type { NotesViewMode } from '@/state/workspace-links.solid'
import { cn } from '@/lib/utils'

interface ViewOption {
  id: NotesViewMode
  label: string
  title: string
}

const VIEW_OPTIONS: ViewOption[] = [
  { id: 'book', label: 'Book', title: '3D Subject Notebooks' },
  { id: 'ledger', label: 'Ledger', title: 'Block Editor & Backlinks' },
  { id: 'table', label: 'Table', title: 'Sortable Notes Database' },
  { id: 'board', label: 'Board', title: 'Kanban Board' },
  { id: 'graph', label: 'Graph', title: 'Knowledge Graph' },
]

function TableIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" class="size-3 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <line x1="2" y1="6.2" x2="14" y2="6.2" />
      <line x1="6.2" y1="6.2" x2="6.2" y2="13.5" />
    </svg>
  )
}

function BoardIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" class="size-3 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2" y="2.5" width="3.2" height="11" rx="0.8" />
      <rect x="6.4" y="2.5" width="3.2" height="7.5" rx="0.8" />
      <rect x="10.8" y="2.5" width="3.2" height="9.2" rx="0.8" />
    </svg>
  )
}

function GraphIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" class="size-3 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="3.5" cy="11.5" r="1.7" />
      <circle cx="12.5" cy="4.5" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <line x1="4.9" y1="10.4" x2="11" y2="5.6" />
      <line x1="5.2" y1="11.6" x2="10.3" y2="11.9" />
      <line x1="12.3" y1="6.2" x2="12.1" y2="10.3" />
    </svg>
  )
}

function renderIcon(id: NotesViewMode): JSX.Element {
  if (id === 'book') return <BookOpen class="size-3 shrink-0" aria-hidden="true" />
  if (id === 'ledger') return <FileText class="size-3 shrink-0" aria-hidden="true" />
  if (id === 'table') return <TableIcon />
  if (id === 'board') return <BoardIcon />
  return <GraphIcon />
}

export interface NotesViewBarProps {
  active: NotesViewMode
  onSelect: (mode: NotesViewMode) => void
  compact?: boolean
  class?: string
}

export default function NotesViewBar(props: NotesViewBarProps): JSX.Element {
  return (
    <div
      role="tablist"
      aria-label="Notes workspace view"
      class={cn(
        'inline-flex items-center rounded-[7px] border border-white/[0.1] bg-white/[0.03] p-0.5 shrink-0 max-w-full overflow-x-auto no-scrollbar',
        props.class,
      )}
    >
      <For each={VIEW_OPTIONS}>
        {(opt) => {
          const selected = () => props.active === opt.id
          return (
            <button
              type="button"
              role="tab"
              aria-selected={selected() ? 'true' : 'false'}
              title={opt.title}
              onClick={() => props.onSelect(opt.id)}
              class={cn(
                'inline-flex items-center gap-1.5 rounded-[5px] whitespace-nowrap transition-colors',
                props.compact ? 'px-1.5 py-1 text-[10.5px]' : 'px-2 py-1 text-[11px]',
                selected()
                  ? 'bg-white/[0.16] font-semibold text-foreground'
                  : 'font-medium text-muted-foreground hover:text-foreground hover:bg-white/[0.06]',
              )}
            >
              {renderIcon(opt.id)}
              <span class={cn(props.compact && 'hidden xl:inline', !props.compact && 'hidden sm:inline')}>
                {opt.label}
              </span>
            </button>
          )
        }}
      </For>
    </div>
  )
}
