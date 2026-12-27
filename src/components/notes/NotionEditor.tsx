// ============================================================================
// NotionEditor — monochrome Notion-style block editor for NotesBook & Ledger.
// ----------------------------------------------------------------------------
// Features:
//   - 14 block types (Text, H1-H3, To-do, Bullet, Numbered, Toggle, Callout,
//     Quote, Formula, Code, Table, Divider)
//   - Floating `/` slash command menu with live search & keyboard navigation
//   - Instant Markdown shortcuts (# , [] , - , 1. , > , ---, ```, $$, >> , ! )
//   - Hover block gutter with drag-and-drop reorder handle, + insert, dup, del
//   - Inline formatting toolbar (Bold, Italic, Strike, Code, Wiki-link) +
//     Ctrl/Cmd+B / I / E shortcuts
//   - Rich | Source toggle (raw Markdown stays the single source of truth)
//   - Safe JSX inline rendering for **bold**, *italic*, ~~strike~~, `code`,
//     and clickable [[Wiki Links]] (zero innerHTML)
// ============================================================================
import { createEffect, createMemo, createSignal, For, Show, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  Plus, Trash2, Copy, Check, ChevronRight, ChevronDown, ArrowUp, Sigma,
} from '@/components/icons'
import {
  countChecklist,
  createBlock,
  extractOutline,
  parseMarkdownBlocks,
  serializeBlocks,
  SLASH_COMMANDS,
  tokenizeInline,
  type BlockType,
  type NoteBlock,
  type OutlineEntry,
  type SlashCommandItem,
} from './notion-blocks'
import { playActionTick } from '@/lib/sound'
import { app } from '@/state/store.solid'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

export type EditorSurface = 'ivory' | 'slate' | 'dark'

export interface NotionEditorProps {
  value: string
  onChange: (markdown: string) => void
  surface?: EditorSurface
  /** Optional background pattern classes (e.g. ruled/dots inside NotesBook) */
  patternClass?: string
  /** Optional key identifying the active note so switching notes resets state */
  noteKey?: string | null
  placeholder?: string
  minHeightClass?: string
  onOutlineChange?: (entries: OutlineEntry[]) => void
  onWikiLinkClick?: (targetTitle: string) => void
  /** Optional callback to receive a programmatic focusBlock(id) handle */
  onReady?: (api: { focusBlock: (id: string) => void; focusFirst: () => void }) => void
}

function blockGlyph(type: BlockType): string {
  switch (type) {
    case 'paragraph': return 'T'
    case 'h1': return 'H1'
    case 'h2': return 'H2'
    case 'h3': return 'H3'
    case 'todo': return '☐'
    case 'bullet': return '•'
    case 'numbered': return '1.'
    case 'toggle': return '▸'
    case 'callout': return '!'
    case 'quote': return '“'
    case 'formula': return '∑'
    case 'code': return '</>'
    case 'table': return '⊞'
    case 'divider': return '—'
  }
}

function blockPlaceholder(type: BlockType, isFirst: boolean): string {
  switch (type) {
    case 'h1': return 'Heading 1'
    case 'h2': return 'Heading 2'
    case 'h3': return 'Heading 3'
    case 'todo': return 'To-do item…'
    case 'bullet': return 'List item…'
    case 'numbered': return 'List step…'
    case 'toggle': return 'Toggle title…'
    case 'callout': return 'Important note or key insight…'
    case 'quote': return 'Quote or theorem statement…'
    case 'formula': return 'τ = I · α'
    case 'code': return '// Write code or pseudocode…'
    default:
      return isFirst ? "Type '/' for commands, '#' for heading, '[]' for to-do…" : "Type '/' for commands…"
  }
}

export default function NotionEditor(props: NotionEditorProps): JSX.Element {
  const isIvory = createMemo(() => props.surface === 'ivory')
  const [mode, setMode] = createSignal<'rich' | 'source'>('rich')
  const [blocks, setBlocks] = createSignal<NoteBlock[]>(untrack(() => parseMarkdownBlocks(props.value)))
  const [focusedId, setFocusedId] = createSignal<string | null>(null)
  const [hoveredId, setHoveredId] = createSignal<string | null>(null)
  const [copiedId, setCopiedId] = createSignal<string | null>(null)

  // Drag & drop reorder state
  const [draggingId, setDraggingId] = createSignal<string | null>(null)
  const [dropTargetId, setDropTargetId] = createSignal<string | null>(null)

  // Floating slash menu state
  const [slash, setSlash] = createSignal<{ blockId: string; query: string; activeIdx: number } | null>(null)

  // Track last serialized value emitted by THIS editor so parent auto-save echoes don't clobber focus
  let lastEmitted = untrack(() => props.value)
  let lastNoteKey = untrack(() => props.noteKey ?? null)
  const fieldRefs = new Map<string, HTMLElement>()

  // Sync external note switches or template insertions
  createEffect(
    () => ({ key: props.noteKey ?? null, val: props.value }),
    ({ key, val }) => {
      if (key !== lastNoteKey) {
        lastNoteKey = key
        lastEmitted = val
        setBlocks(parseMarkdownBlocks(val))
        setFocusedId(null)
        setSlash(null)
        return
      }
      if (val !== lastEmitted) {
        lastEmitted = val
        setBlocks(parseMarkdownBlocks(val))
      }
    },
  )

  function emitBlocks(next: NoteBlock[]) {
    setBlocks(next)
    const md = serializeBlocks(next)
    lastEmitted = md
    props.onChange(md)
    props.onOutlineChange?.(extractOutline(next))
  }

  // Publish initial outline
  createEffect(
    () => blocks(),
    (list) => {
      props.onOutlineChange?.(extractOutline(list))
    },
  )

  const checklistStats = createMemo(() => countChecklist(blocks()))
  const wordCount = createMemo(() => {
    const text = serializeBlocks(blocks()).trim()
    return text ? text.split(/\s+/).length : 0
  })
  const readMinutes = createMemo(() => Math.max(1, Math.round(wordCount() / 190)))

  const filteredSlash = createMemo<SlashCommandItem[]>(() => {
    const s = slash()
    if (!s) return []
    const q = s.query.trim().toLowerCase()
    if (!q) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.includes(q)),
    )
  })

  function focusBlock(id: string, atEnd = true) {
    setFocusedId(id)
    queueMicrotask(() => {
      const el = fieldRefs.get(id)
      if (!el) return
      el.focus()
      if (atEnd && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
        const len = el.value.length
        try {
          el.setSelectionRange(len, len)
        } catch {
          /* ignore */
        }
      }
    })
  }

  function focusFirst() {
    const first = blocks()[0]
    if (first) focusBlock(first.id, true)
  }

  createEffect(
    () => props.onReady,
    (cb) => {
      cb?.({ focusBlock, focusFirst })
    },
  )

  function autoResize(el: HTMLTextAreaElement | null) {
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }

  function updateBlock(id: string, patch: Partial<NoteBlock>) {
    const next = blocks().map((b) => (b.id === id ? { ...b, ...patch } : b))
    emitBlocks(next)
  }

  function insertBlockAfter(afterId: string, type: BlockType = 'paragraph', text = ''): NoteBlock {
    const list = blocks()
    const idx = list.findIndex((b) => b.id === afterId)
    const created = createBlock(type, { text })
    const next = [...list]
    next.splice(idx >= 0 ? idx + 1 : next.length, 0, created)
    emitBlocks(next)
    return created
  }

  function duplicateBlock(id: string) {
    playActionTick(app.soundEnabled)
    const list = blocks()
    const idx = list.findIndex((b) => b.id === id)
    if (idx < 0) return
    const src = list[idx]!
    const copy = createBlock(src.type, {
      text: src.text,
      checked: src.checked,
      body: src.body,
      open: src.open,
      lang: src.lang,
      rows: src.rows ? src.rows.map((r) => [...r]) : undefined,
    })
    const next = [...list]
    next.splice(idx + 1, 0, copy)
    emitBlocks(next)
    focusBlock(copy.id)
  }

  function deleteBlock(id: string) {
    const list = blocks()
    if (list.length <= 1) {
      const reset = [createBlock('paragraph', { text: '' })]
      emitBlocks(reset)
      focusBlock(reset[0]!.id)
      return
    }
    const idx = list.findIndex((b) => b.id === id)
    const next = list.filter((b) => b.id !== id)
    emitBlocks(next)
    const fallback = next[Math.max(0, idx - 1)]
    if (fallback) focusBlock(fallback.id)
  }

  function moveBlock(id: string, delta: -1 | 1) {
    const list = blocks()
    const idx = list.findIndex((b) => b.id === id)
    const target = idx + delta
    if (idx < 0 || target < 0 || target >= list.length) return
    const next = [...list]
    const [item] = next.splice(idx, 1)
    next.splice(target, 0, item!)
    emitBlocks(next)
    playActionTick(app.soundEnabled)
  }

  function reorderBlock(fromId: string, toId: string) {
    if (fromId === toId) return
    const list = blocks()
    const fromIdx = list.findIndex((b) => b.id === fromId)
    const toIdx = list.findIndex((b) => b.id === toId)
    if (fromIdx < 0 || toIdx < 0) return
    const next = [...list]
    const [item] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, item!)
    emitBlocks(next)
    playActionTick(app.soundEnabled)
  }

  function applySlashCommand(type: BlockType) {
    const s = slash()
    if (!s) return
    const b = blocks().find((x) => x.id === s.blockId)
    if (!b) return
    playActionTick(app.soundEnabled)
    const cleanedText = b.text.replace(/\/[^\s]*$/, '').trimEnd()
    setSlash(null)
    if (type === 'divider') {
      updateBlock(b.id, { type: 'divider', text: '' })
      const after = insertBlockAfter(b.id, 'paragraph', '')
      focusBlock(after.id)
      return
    }
    if (type === 'table') {
      updateBlock(b.id, {
        type: 'table',
        text: '',
        rows: [
          ['Topic', 'Notes'],
          ['', ''],
        ],
      })
      return
    }
    if (type === 'toggle') {
      updateBlock(b.id, { type: 'toggle', text: cleanedText, body: b.body ?? '', open: true })
      focusBlock(b.id)
      return
    }
    if (type === 'code') {
      updateBlock(b.id, { type: 'code', text: cleanedText, lang: b.lang ?? 'text' })
      focusBlock(b.id)
      return
    }
    if (type === 'todo') {
      updateBlock(b.id, { type: 'todo', text: cleanedText, checked: false })
      focusBlock(b.id)
      return
    }
    updateBlock(b.id, { type, text: cleanedText })
    focusBlock(b.id)
  }

  // Handle typing + instant Markdown shortcuts + `/` slash menu detection
  function handleTextInput(block: NoteBlock, raw: string) {
    // Only run auto-conversion shortcuts on paragraphs (so code/formulas stay raw)
    if (block.type === 'paragraph') {
      if (raw === '---') {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'divider', text: '' })
        const after = insertBlockAfter(block.id, 'paragraph', '')
        focusBlock(after.id)
        return
      }
      if (raw === '```') {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'code', text: '', lang: 'text' })
        focusBlock(block.id)
        return
      }
      if (raw === '$$') {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'formula', text: '' })
        focusBlock(block.id)
        return
      }
      if (/^###\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'h3', text: raw.slice(4) })
        focusBlock(block.id)
        return
      }
      if (/^##\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'h2', text: raw.slice(3) })
        focusBlock(block.id)
        return
      }
      if (/^#\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'h1', text: raw.slice(2) })
        focusBlock(block.id)
        return
      }
      if (/^(\[\s?\]|[-*]\s\[\s?\])\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'todo', checked: false, text: raw.replace(/^(\[\s?\]|[-*]\s\[\s?\])\s/, '') })
        focusBlock(block.id)
        return
      }
      if (/^[-*]\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'bullet', text: raw.slice(2) })
        focusBlock(block.id)
        return
      }
      if (/^\d+\.\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'numbered', text: raw.replace(/^\d+\.\s/, '') })
        focusBlock(block.id)
        return
      }
      if (/^>>\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'toggle', text: raw.slice(3), body: '', open: true })
        focusBlock(block.id)
        return
      }
      if (/^!\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'callout', text: raw.slice(2) })
        focusBlock(block.id)
        return
      }
      if (/^>\s/.test(raw)) {
        playActionTick(app.soundEnabled)
        updateBlock(block.id, { type: 'quote', text: raw.slice(2) })
        focusBlock(block.id)
        return
      }
    }

    updateBlock(block.id, { text: raw })

    // Slash palette trigger (when line starts with '/' or has ' /query' at end)
    if (block.type !== 'code' && block.type !== 'formula') {
      const m = raw.match(/(?:^|\s)\/([^\s]*)$/)
      if (m) {
        setSlash({ blockId: block.id, query: m[1] ?? '', activeIdx: 0 })
      } else if (slash()?.blockId === block.id) {
        setSlash(null)
      }
    }
  }

  function wrapSelection(tokenLeft: string, tokenRight = tokenLeft) {
    const id = focusedId()
    if (!id) {
      toast('Click inside any text block first')
      return
    }
    const el = fieldRefs.get(id)
    if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) return
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? el.value.length
    const selected = el.value.slice(start, end) || 'text'
    const nextVal = `${el.value.slice(0, start)}${tokenLeft}${selected}${tokenRight}${el.value.slice(end)}`
    updateBlock(id, { text: nextVal })
    queueMicrotask(() => {
      el.focus()
      try {
        el.setSelectionRange(start + tokenLeft.length, start + tokenLeft.length + selected.length)
      } catch {
        /* ignore */
      }
    })
  }

  function handleBlockKeydown(e: KeyboardEvent, block: NoteBlock) {
    // Handle slash menu navigation first
    const s = slash()
    if (s && s.blockId === block.id) {
      const cmds = filteredSlash()
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSlash({ ...s, activeIdx: (s.activeIdx + 1) % Math.max(1, cmds.length) })
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSlash({ ...s, activeIdx: (s.activeIdx - 1 + Math.max(1, cmds.length)) % Math.max(1, cmds.length) })
        return
      }
      if (e.key === 'Enter' && cmds.length > 0) {
        e.preventDefault()
        const picked = cmds[Math.min(s.activeIdx, cmds.length - 1)]
        if (picked) applySlashCommand(picked.type)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSlash(null)
        return
      }
    }

    // Inline formatting shortcuts
    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k === 'b') {
        e.preventDefault()
        wrapSelection('**')
        return
      }
      if (k === 'i') {
        e.preventDefault()
        wrapSelection('*')
        return
      }
      if (k === 'e') {
        e.preventDefault()
        wrapSelection('`')
        return
      }
      if (k === 's' && e.shiftKey) {
        e.preventDefault()
        wrapSelection('~~')
        return
      }
    }

    const isMultiline = block.type === 'code' || block.type === 'formula'

    if (e.key === 'Enter' && !e.shiftKey && !isMultiline) {
      e.preventDefault()
      // Empty list/todo/quote drops back to a plain paragraph
      if (
        !block.text.trim() &&
        (block.type === 'bullet' || block.type === 'numbered' || block.type === 'todo' || block.type === 'quote')
      ) {
        updateBlock(block.id, { type: 'paragraph', text: '' })
        return
      }
      const nextType: BlockType =
        block.type === 'bullet' || block.type === 'numbered' || block.type === 'todo'
          ? block.type
          : 'paragraph'
      const created = insertBlockAfter(block.id, nextType, '')
      focusBlock(created.id)
      return
    }

    if (e.key === 'Backspace' && block.text === '') {
      if (block.type !== 'paragraph') {
        e.preventDefault()
        updateBlock(block.id, { type: 'paragraph', text: '' })
        return
      }
      if (blocks().length > 1) {
        e.preventDefault()
        deleteBlock(block.id)
        return
      }
    }

    const list = blocks()
    const idx = list.findIndex((b) => b.id === block.id)
    if (e.key === 'ArrowUp' && !isMultiline && idx > 0) {
      const el = e.currentTarget as HTMLInputElement | HTMLTextAreaElement
      if ((el.selectionStart ?? 0) === 0 && (el.selectionEnd ?? 0) === 0) {
        e.preventDefault()
        focusBlock(list[idx - 1]!.id, true)
      }
    } else if (e.key === 'ArrowDown' && !isMultiline && idx < list.length - 1) {
      const el = e.currentTarget as HTMLInputElement | HTMLTextAreaElement
      if ((el.selectionEnd ?? 0) === el.value.length) {
        e.preventDefault()
        focusBlock(list[idx + 1]!.id, true)
      }
    }
  }

  function renderInline(text: string): JSX.Element {
    const tokens = tokenizeInline(text)
    return (
      <For each={tokens}>
        {(tok) => {
          if (tok.kind === 'bold') return <strong class="font-bold">{tok.value}</strong>
          if (tok.kind === 'italic') return <em class="italic">{tok.value}</em>
          if (tok.kind === 'strike') return <s class="line-through opacity-60">{tok.value}</s>
          if (tok.kind === 'code') {
            return (
              <code
                class={cn(
                  'rounded-[4px] px-1 py-0.5 font-mono text-[0.88em]',
                  isIvory() ? 'bg-neutral-900/[0.09] text-neutral-900' : 'bg-white/[0.12] text-white',
                )}
              >
                {tok.value}
              </code>
            )
          }
          if (tok.kind === 'wikilink') {
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  props.onWikiLinkClick?.(tok.value)
                }}
                class={cn(
                  'inline-flex items-center rounded-[4px] px-1 py-0.2 font-medium underline underline-offset-2 decoration-dotted hover:opacity-75',
                  isIvory() ? 'bg-neutral-900/[0.06] text-neutral-900' : 'bg-white/[0.08] text-white',
                )}
              >
                ↗ {tok.value}
              </button>
            )
          }
          return <>{tok.value}</>
        }}
      </For>
    )
  }

  function numberIndexFor(blockId: string): number {
    let count = 0
    for (const b of blocks()) {
      if (b.type === 'numbered') count += 1
      else count = 0
      if (b.id === blockId) return count
    }
    return 1
  }

  // Palette helpers (strictly monochrome for ivory, slate, and dark modes)
  const textPrimary = () => (isIvory() ? 'text-neutral-900' : 'text-neutral-100')
  const textMuted = () => (isIvory() ? 'text-neutral-500' : 'text-neutral-400')
  const borderSubtle = () => (isIvory() ? 'border-neutral-900/14' : 'border-white/12')
  const chipCls = () =>
    isIvory()
      ? 'border-neutral-900/20 bg-neutral-900/[0.04] text-neutral-800 hover:bg-neutral-900/[0.1]'
      : 'border-white/14 bg-white/[0.04] text-neutral-200 hover:bg-white/[0.1]'
  const solidCls = () => (isIvory() ? 'bg-neutral-900 text-neutral-100' : 'bg-white text-neutral-950')
  const menuBg = () =>
    isIvory()
      ? 'bg-neutral-50 border-neutral-900/20 text-neutral-900 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.35)]'
      : 'bg-neutral-950 border-white/18 text-neutral-100 shadow-[0_18px_42px_-10px_rgba(0,0,0,0.85)]'

  return (
    <div class={cn('flex flex-col flex-1 min-h-0', textPrimary())}>
      {/* Compact Notion formatting & mode toolbar */}
      <div class={cn('flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2 border-b shrink-0', borderSubtle())}>
        <div class="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            title="Bold (Ctrl/Cmd+B)"
            onClick={() => wrapSelection('**')}
            class={cn('grid place-items-center size-6 rounded-[4px] border font-serif text-[11.5px] font-bold transition-colors', chipCls())}
          >
            B
          </button>
          <button
            type="button"
            title="Italic (Ctrl/Cmd+I)"
            onClick={() => wrapSelection('*')}
            class={cn('grid place-items-center size-6 rounded-[4px] border font-serif italic text-[11.5px] transition-colors', chipCls())}
          >
            I
          </button>
          <button
            type="button"
            title="Strikethrough (Ctrl/Cmd+Shift+S)"
            onClick={() => wrapSelection('~~')}
            class={cn('grid place-items-center size-6 rounded-[4px] border font-mono text-[10.5px] line-through transition-colors', chipCls())}
          >
            S
          </button>
          <button
            type="button"
            title="Inline code (Ctrl/Cmd+E)"
            onClick={() => wrapSelection('`')}
            class={cn('grid place-items-center h-6 px-1.5 rounded-[4px] border font-mono text-[9.5px] transition-colors', chipCls())}
          >
            {'</>'}
          </button>
          <button
            type="button"
            title="Insert [[page link]]"
            onClick={() => wrapSelection('[[', ']]')}
            class={cn('grid place-items-center h-6 px-1.5 rounded-[4px] border font-mono text-[9.5px] transition-colors', chipCls())}
          >
            [[ ]]
          </button>
          <button
            type="button"
            title="Add block (/ commands)"
            onClick={() => {
              const lastId = focusedId() ?? blocks()[blocks().length - 1]?.id
              if (!lastId) return
              const created = insertBlockAfter(lastId, 'paragraph', '/')
              focusBlock(created.id)
              setSlash({ blockId: created.id, query: '', activeIdx: 0 })
            }}
            class={cn('inline-flex items-center gap-1 h-6 px-2 rounded-[4px] border font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors', chipCls())}
          >
            <Plus class="size-2.5" aria-hidden="true" /> Block
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <Show when={checklistStats().total > 0}>
            <span class={cn('font-mono text-[9.5px] tabular px-1.5 py-0.5 rounded-[4px] border', borderSubtle(), textMuted())}>
              ☑ {checklistStats().done}/{checklistStats().total}
            </span>
          </Show>
          <span class={cn('hidden sm:inline font-mono text-[9.5px] tabular', textMuted())}>
            {readMinutes()}m read
          </span>
          <div class={cn('inline-flex items-center rounded-[5px] border p-0.5', borderSubtle())}>
            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                setMode('rich')
              }}
              class={cn(
                'px-1.5 py-0.5 rounded-[3px] font-mono text-[9px] uppercase tracking-[0.06em] transition-colors',
                mode() === 'rich' ? solidCls() : textMuted(),
              )}
            >
              Blocks
            </button>
            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                setSlash(null)
                setMode('source')
              }}
              class={cn(
                'px-1.5 py-0.5 rounded-[3px] font-mono text-[9px] uppercase tracking-[0.06em] transition-colors',
                mode() === 'source' ? solidCls() : textMuted(),
              )}
            >
              MD
            </button>
          </div>
        </div>
      </div>

      {/* SOURCE MODE — Raw Markdown */}
      <Show when={mode() === 'source'}>
        <textarea
          value={serializeBlocks(blocks())}
          onInput={(e) => {
            const raw = e.currentTarget.value
            lastEmitted = raw
            setBlocks(parseMarkdownBlocks(raw))
            props.onChange(raw)
          }}
          placeholder={props.placeholder ?? 'Write Markdown directly…'}
          aria-label="Raw Markdown source"
          class={cn(
            'flex-1 w-full resize-none bg-transparent font-mono text-[13px] leading-[1.7] outline-none scroll-thin pt-1',
            props.minHeightClass ?? 'min-h-[260px]',
            props.patternClass,
            isIvory() ? 'placeholder:text-neutral-400' : 'placeholder:text-neutral-500',
          )}
        />
      </Show>

      {/* RICH MODE — Live Notion-style blocks */}
      <Show when={mode() === 'rich'}>
        <div
          class={cn(
            'flex-1 overflow-y-auto scroll-thin pr-1 space-y-1.5',
            props.minHeightClass ?? 'min-h-[260px]',
            props.patternClass,
          )}
        >
          <For each={blocks()}>
            {(block, idx) => {
              const isFocused = () => focusedId() === block.id
              const isHovered = () => hoveredId() === block.id
              const isSlashOpen = () => slash()?.blockId === block.id
              const showGutter = () => isFocused() || isHovered() || isSlashOpen()
              const isDropTarget = () => dropTargetId() === block.id && draggingId() !== block.id

              return (
                <div
                  data-block-id={block.id}
                  onPointerEnter={() => setHoveredId(block.id)}
                  onPointerLeave={() => {
                    if (hoveredId() === block.id) setHoveredId(null)
                  }}
                  onDragOver={(e) => {
                    if (!draggingId()) return
                    e.preventDefault()
                    setDropTargetId(block.id)
                  }}
                  onDragLeave={() => {
                    if (dropTargetId() === block.id) setDropTargetId(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const from = draggingId()
                    setDraggingId(null)
                    setDropTargetId(null)
                    if (from) reorderBlock(from, block.id)
                  }}
                  class={cn(
                    'group/blk relative flex items-start gap-1 rounded-[6px] pl-10 pr-1.5 py-0.5 transition-colors',
                    draggingId() === block.id && 'opacity-40',
                    isDropTarget() && (isIvory() ? 'border-t-2 border-neutral-900' : 'border-t-2 border-white'),
                  )}
                >
                  {/* Left hover gutter: + insert & drag handle */}
                  <div
                    class={cn(
                      'absolute left-0 top-0.5 flex items-center gap-0.5 transition-opacity',
                      showGutter() ? 'opacity-100' : 'opacity-0 pointer-events-none',
                    )}
                  >
                    <button
                      type="button"
                      tabindex={-1}
                      aria-label="Insert block below"
                      title="Add block below"
                      onClick={() => {
                        const created = insertBlockAfter(block.id, 'paragraph', '/')
                        focusBlock(created.id)
                        setSlash({ blockId: created.id, query: '', activeIdx: 0 })
                      }}
                      class={cn(
                        'grid place-items-center size-4 rounded-[3px] text-[12px] transition-colors',
                        isIvory() ? 'text-neutral-500 hover:bg-neutral-900/10 hover:text-neutral-900' : 'text-neutral-500 hover:bg-white/12 hover:text-white',
                      )}
                    >
                      <Plus class="size-3" aria-hidden="true" />
                    </button>
                    <span
                      draggable="true"
                      onDragStart={() => setDraggingId(block.id)}
                      onDragEnd={() => {
                        setDraggingId(null)
                        setDropTargetId(null)
                      }}
                      title="Drag to reorder"
                      class={cn(
                        'grid place-items-center w-4 h-4 rounded-[3px] cursor-grab active:cursor-grabbing text-[10px] select-none',
                        isIvory() ? 'text-neutral-400 hover:bg-neutral-900/10 hover:text-neutral-900' : 'text-neutral-500 hover:bg-white/12 hover:text-white',
                      )}
                    >
                      ⋮⋮
                    </span>
                  </div>

                  {/* Block Content */}
                  <div class="flex-1 min-w-0">
                    {/* DIVIDER */}
                    <Show when={block.type === 'divider'}>
                      <div
                        role="button"
                        tabindex={0}
                        onClick={() => setFocusedId(block.id)}
                        class="py-2.5 flex items-center gap-2 cursor-pointer"
                      >
                        <span class={cn('flex-1 h-px', isIvory() ? 'bg-neutral-900/25' : 'bg-white/25')} />
                      </div>
                    </Show>

                    {/* TABLE */}
                    <Show when={block.type === 'table'}>
                      <div class={cn('rounded-[7px] border overflow-x-auto my-1', borderSubtle())}>
                        <table class="w-full border-collapse text-[12.5px]">
                          <tbody>
                            <For each={block.rows ?? [['Col 1', 'Col 2'], ['', '']]}>
                              {(row, rIdx) => (
                                <tr class={cn('border-b last:border-b-0', borderSubtle(), rIdx() === 0 && (isIvory() ? 'bg-neutral-900/[0.05] font-semibold' : 'bg-white/[0.06] font-semibold'))}>
                                  <For each={row}>
                                    {(cell, cIdx) => (
                                      <td class={cn('border-r last:border-r-0 p-0', borderSubtle())}>
                                        <input
                                          value={cell}
                                          onFocus={() => setFocusedId(block.id)}
                                          onInput={(e) => {
                                            const nextRows = (block.rows ?? []).map((r, ri) =>
                                              ri === rIdx()
                                                ? r.map((cv, ci) => (ci === cIdx() ? e.currentTarget.value : cv))
                                                : r,
                                            )
                                            updateBlock(block.id, { rows: nextRows })
                                          }}
                                          placeholder={rIdx() === 0 ? `Col ${cIdx() + 1}` : '—'}
                                          class="w-full min-w-[90px] bg-transparent px-2.5 py-1.5 outline-none text-[12.5px]"
                                        />
                                      </td>
                                    )}
                                  </For>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                        <div class={cn('flex items-center gap-1.5 px-2 py-1 border-t', borderSubtle())}>
                          <button
                            type="button"
                            onClick={() => {
                              const rows = block.rows ?? [['Col 1', 'Col 2']]
                              const cols = rows[0]?.length ?? 2
                              updateBlock(block.id, { rows: [...rows, Array.from({ length: cols }, () => '')] })
                            }}
                            class={cn('font-mono text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[3px] border', chipCls())}
                          >
                            + Row
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const rows = block.rows ?? [['Col 1', 'Col 2']]
                              updateBlock(block.id, {
                                rows: rows.map((r, ri) => [...r, ri === 0 ? `Col ${r.length + 1}` : '']),
                              })
                            }}
                            class={cn('font-mono text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[3px] border', chipCls())}
                          >
                            + Col
                          </button>
                        </div>
                      </div>
                    </Show>

                    {/* CODE BLOCK */}
                    <Show when={block.type === 'code'}>
                      <div class={cn('rounded-[7px] border my-1 overflow-hidden', borderSubtle(), isIvory() ? 'bg-neutral-900/[0.06]' : 'bg-black/45')}>
                        <div class={cn('flex items-center justify-between gap-2 px-2.5 py-1 border-b', borderSubtle())}>
                          <input
                            value={block.lang || 'text'}
                            onInput={(e) => updateBlock(block.id, { lang: e.currentTarget.value })}
                            aria-label="Code language"
                            class={cn('w-20 bg-transparent font-mono text-[9.5px] uppercase tracking-[0.08em] outline-none', textMuted())}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(block.text).catch(() => {})
                              setCopiedId(block.id)
                              setTimeout(() => setCopiedId(null), 1200)
                            }}
                            class={cn('inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[3px] border', chipCls())}
                          >
                            <Show when={copiedId() === block.id} fallback={<Copy class="size-2.5" aria-hidden="true" />}>
                              <Check class="size-2.5" aria-hidden="true" />
                            </Show>
                            {copiedId() === block.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <textarea
                          ref={(el) => {
                            fieldRefs.set(block.id, el)
                            queueMicrotask(() => autoResize(el))
                          }}
                          value={block.text}
                          rows={2}
                          spellcheck={false}
                          onFocus={() => setFocusedId(block.id)}
                          onInput={(e) => {
                            autoResize(e.currentTarget)
                            updateBlock(block.id, { text: e.currentTarget.value })
                          }}
                          onKeyDown={(e) => handleBlockKeydown(e, block)}
                          placeholder={blockPlaceholder('code', idx() === 0)}
                          class="w-full resize-none bg-transparent px-3 py-2 font-mono text-[12.5px] leading-[1.6] outline-none overflow-hidden"
                        />
                      </div>
                    </Show>

                    {/* FORMULA BLOCK */}
                    <Show when={block.type === 'formula'}>
                      <div class={cn('rounded-[7px] border my-1 px-3 py-2.5 text-center', borderSubtle(), isIvory() ? 'bg-neutral-900/[0.03]' : 'bg-white/[0.03]')}>
                        <div class="flex items-center justify-center gap-1 mb-1">
                          <Sigma class={cn('size-3 opacity-55', textMuted())} aria-hidden="true" />
                          <span class={cn('font-mono text-[8.5px] uppercase tracking-[0.14em]', textMuted())}>Formula</span>
                        </div>
                        <textarea
                          ref={(el) => {
                            fieldRefs.set(block.id, el)
                            queueMicrotask(() => autoResize(el))
                          }}
                          value={block.text}
                          rows={1}
                          onFocus={() => setFocusedId(block.id)}
                          onInput={(e) => {
                            autoResize(e.currentTarget)
                            updateBlock(block.id, { text: e.currentTarget.value })
                          }}
                          onKeyDown={(e) => handleBlockKeydown(e, block)}
                          placeholder={blockPlaceholder('formula', idx() === 0)}
                          class="w-full resize-none bg-transparent text-center font-serif italic text-[17px] tracking-wide leading-[1.5] outline-none overflow-hidden"
                        />
                      </div>
                    </Show>

                    {/* TOGGLE / COLLAPSIBLE BLOCK */}
                    <Show when={block.type === 'toggle'}>
                      <div class={cn('rounded-[7px] border my-0.5', borderSubtle(), isIvory() ? 'bg-neutral-900/[0.02]' : 'bg-white/[0.02]')}>
                        <div class="flex items-center gap-1.5 px-2 py-1.5">
                          <button
                            type="button"
                            aria-label={block.open ? 'Collapse toggle' : 'Expand toggle'}
                            onClick={() => {
                              playActionTick(app.soundEnabled)
                              updateBlock(block.id, { open: !(block.open ?? true) })
                            }}
                            class={cn('grid place-items-center size-5 rounded-[4px] shrink-0', isIvory() ? 'hover:bg-neutral-900/10' : 'hover:bg-white/10')}
                          >
                            <Show when={block.open ?? true} fallback={<ChevronRight class="size-3.5" aria-hidden="true" />}>
                              <ChevronDown class="size-3.5" aria-hidden="true" />
                            </Show>
                          </button>
                          <input
                            ref={(el) => fieldRefs.set(block.id, el)}
                            value={block.text}
                            onFocus={() => setFocusedId(block.id)}
                            onBlur={() => {
                              if (focusedId() === block.id) setFocusedId(null)
                            }}
                            onInput={(e) => handleTextInput(block, e.currentTarget.value)}
                            onKeyDown={(e) => handleBlockKeydown(e, block)}
                            placeholder={blockPlaceholder('toggle', idx() === 0)}
                            class="flex-1 min-w-0 bg-transparent text-[13.5px] font-semibold outline-none"
                          />
                        </div>
                        <Show when={block.open ?? true}>
                          <div class={cn('pl-8 pr-3 pb-2 border-t', borderSubtle())}>
                            <textarea
                              value={block.body ?? ''}
                              rows={2}
                              onFocus={() => setFocusedId(block.id)}
                              onInput={(e) => {
                                autoResize(e.currentTarget)
                                updateBlock(block.id, { body: e.currentTarget.value })
                              }}
                              placeholder="Details inside toggle…"
                              class={cn('w-full resize-none bg-transparent pt-1.5 text-[13px] leading-[1.6] outline-none overflow-hidden', textMuted())}
                            />
                          </div>
                        </Show>
                      </div>
                    </Show>

                    {/* CALLOUT BOX */}
                    <Show when={block.type === 'callout'}>
                      <div class={cn('flex items-start gap-2.5 rounded-[7px] border px-3 py-2 my-0.5', borderSubtle(), isIvory() ? 'bg-neutral-900/[0.045]' : 'bg-white/[0.05]')}>
                        <span class={cn('grid place-items-center size-4 rounded-full border text-[10px] font-bold mt-0.5 shrink-0', borderSubtle())}>
                          !
                        </span>
                        <Show
                          when={isFocused() || !block.text}
                          fallback={
                            <div
                              role="button"
                              tabindex={0}
                              onClick={() => focusBlock(block.id)}
                              class="flex-1 min-w-0 text-[13.5px] leading-[1.58] cursor-text whitespace-pre-wrap"
                            >
                              {renderInline(block.text)}
                            </div>
                          }
                        >
                          <textarea
                            ref={(el) => {
                              fieldRefs.set(block.id, el)
                              queueMicrotask(() => autoResize(el))
                            }}
                            value={block.text}
                            rows={1}
                            onFocus={() => setFocusedId(block.id)}
                            onBlur={() => {
                              if (focusedId() === block.id) setFocusedId(null)
                            }}
                            onInput={(e) => {
                              autoResize(e.currentTarget)
                              handleTextInput(block, e.currentTarget.value)
                            }}
                            onKeyDown={(e) => handleBlockKeydown(e, block)}
                            placeholder={blockPlaceholder('callout', idx() === 0)}
                            class="flex-1 min-w-0 resize-none bg-transparent text-[13.5px] leading-[1.58] outline-none overflow-hidden"
                          />
                        </Show>
                      </div>
                    </Show>

                    {/* STANDARD TEXT / HEADINGS / LISTS / TODO / QUOTE */}
                    <Show
                      when={
                        block.type === 'paragraph' ||
                        block.type === 'h1' ||
                        block.type === 'h2' ||
                        block.type === 'h3' ||
                        block.type === 'todo' ||
                        block.type === 'bullet' ||
                        block.type === 'numbered' ||
                        block.type === 'quote'
                      }
                    >
                      <div
                        class={cn(
                          'flex items-start gap-2',
                          block.type === 'quote' && cn('border-l-2 pl-3 py-0.5 italic', isIvory() ? 'border-neutral-900/60' : 'border-white/55'),
                          block.type === 'h1' && 'pt-2 pb-0.5',
                          block.type === 'h2' && 'pt-1.5',
                        )}
                      >
                        <Show when={block.type === 'todo'}>
                          <input
                            type="checkbox"
                            checked={Boolean(block.checked)}
                            onChange={(e) => {
                              playActionTick(app.soundEnabled)
                              updateBlock(block.id, { checked: e.currentTarget.checked })
                            }}
                            aria-label="Toggle task complete"
                            class={cn('mt-[5px] size-3.5 shrink-0 cursor-pointer', isIvory() ? 'accent-neutral-900' : 'accent-white')}
                          />
                        </Show>
                        <Show when={block.type === 'bullet'}>
                          <span aria-hidden="true" class={cn('mt-[2px] text-[15px] leading-none shrink-0 select-none', textMuted())}>
                            •
                          </span>
                        </Show>
                        <Show when={block.type === 'numbered'}>
                          <span aria-hidden="true" class={cn('mt-[2px] font-mono text-[11.5px] tabular shrink-0 select-none min-w-[16px]', textMuted())}>
                            {numberIndexFor(block.id)}.
                          </span>
                        </Show>

                        <Show
                          when={isFocused() || !block.text}
                          fallback={
                            <div
                              role="button"
                              tabindex={0}
                              onClick={() => focusBlock(block.id)}
                              class={cn(
                                'flex-1 min-w-0 cursor-text whitespace-pre-wrap break-words',
                                block.type === 'h1' && 'font-heading text-[22px] sm:text-[24px] font-bold tracking-[-0.025em] leading-[1.2]',
                                block.type === 'h2' && 'font-heading text-[17px] sm:text-[18px] font-bold tracking-[-0.02em] leading-[1.28]',
                                block.type === 'h3' && 'font-heading text-[14.5px] font-semibold tracking-[-0.01em] leading-[1.35]',
                                block.type !== 'h1' && block.type !== 'h2' && block.type !== 'h3' && 'text-[14px] leading-[1.6]',
                                block.type === 'todo' && block.checked && 'line-through opacity-50',
                              )}
                            >
                              {renderInline(block.text)}
                            </div>
                          }
                        >
                          <textarea
                            ref={(el) => {
                              fieldRefs.set(block.id, el)
                              queueMicrotask(() => autoResize(el))
                            }}
                            value={block.text}
                            rows={1}
                            onFocus={() => setFocusedId(block.id)}
                            onBlur={() => {
                              if (focusedId() === block.id) setFocusedId(null)
                            }}
                            onInput={(e) => {
                              autoResize(e.currentTarget)
                              handleTextInput(block, e.currentTarget.value)
                            }}
                            onKeyDown={(e) => handleBlockKeydown(e, block)}
                            placeholder={blockPlaceholder(block.type, idx() === 0)}
                            class={cn(
                              'flex-1 min-w-0 resize-none bg-transparent outline-none overflow-hidden',
                              isIvory() ? 'placeholder:text-neutral-400' : 'placeholder:text-neutral-500',
                              block.type === 'h1' && 'font-heading text-[22px] sm:text-[24px] font-bold tracking-[-0.025em] leading-[1.2]',
                              block.type === 'h2' && 'font-heading text-[17px] sm:text-[18px] font-bold tracking-[-0.02em] leading-[1.28]',
                              block.type === 'h3' && 'font-heading text-[14.5px] font-semibold tracking-[-0.01em] leading-[1.35]',
                              block.type !== 'h1' && block.type !== 'h2' && block.type !== 'h3' && 'text-[14px] leading-[1.6]',
                              block.type === 'todo' && block.checked && 'line-through opacity-50',
                            )}
                          />
                        </Show>
                      </div>
                    </Show>

                    {/* Floating Slash Command Menu */}
                    <Show when={isSlashOpen()}>
                      <div
                        role="listbox"
                        aria-label="Insert block command"
                        class={cn('absolute left-10 top-full mt-1 z-50 w-[260px] max-h-[260px] overflow-y-auto scroll-thin rounded-[9px] border p-1', menuBg())}
                      >
                        <div class={cn('px-2 py-1 font-mono text-[8.5px] uppercase tracking-[0.12em]', textMuted())}>
                          Basic Blocks · Esc to close
                        </div>
                        <Show
                          when={filteredSlash().length > 0}
                          fallback={<p class={cn('px-2 py-3 text-[12px] text-center', textMuted())}>No matching block</p>}
                        >
                          <For each={filteredSlash()}>
                            {(cmd, cIdx) => {
                              const active = () => (slash()?.activeIdx ?? 0) === cIdx()
                              return (
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={active() ? 'true' : 'false'}
                                  onMouseDown={(e) => {
                                    e.preventDefault()
                                    applySlashCommand(cmd.type)
                                  }}
                                  class={cn(
                                    'w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[6px] text-left transition-colors',
                                    active()
                                      ? isIvory() ? 'bg-neutral-900/10' : 'bg-white/12'
                                      : isIvory() ? 'hover:bg-neutral-900/[0.06]' : 'hover:bg-white/[0.07]',
                                  )}
                                >
                                  <span class={cn('grid place-items-center size-6 rounded-[4px] border font-mono text-[9.5px] font-bold shrink-0', borderSubtle())}>
                                    {blockGlyph(cmd.type)}
                                  </span>
                                  <span class="flex-1 min-w-0">
                                    <span class="block text-[12px] font-semibold leading-tight">{cmd.label}</span>
                                    <span class={cn('block text-[10px] leading-tight truncate', textMuted())}>{cmd.hint}</span>
                                  </span>
                                  <Show when={cmd.shortcut}>
                                    <kbd class={cn('font-mono text-[9px] px-1 py-0.5 rounded-[3px] border opacity-65 shrink-0', borderSubtle())}>
                                      {cmd.shortcut}
                                    </kbd>
                                  </Show>
                                </button>
                              )
                            }}
                          </For>
                        </Show>
                      </div>
                    </Show>
                  </div>

                  {/* Subtle right-side hover block actions */}
                  <div
                    class={cn(
                      'flex items-center gap-0.5 shrink-0 transition-opacity pt-0.5',
                      showGutter() ? 'opacity-100' : 'opacity-0 pointer-events-none',
                    )}
                  >
                    <button
                      type="button"
                      tabindex={-1}
                      aria-label="Move block up"
                      onClick={() => moveBlock(block.id, -1)}
                      disabled={idx() === 0}
                      class={cn('grid place-items-center size-5 rounded-[3px] disabled:opacity-25', isIvory() ? 'hover:bg-neutral-900/10' : 'hover:bg-white/12')}
                    >
                      <ArrowUp class="size-2.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      tabindex={-1}
                      aria-label="Duplicate block"
                      onClick={() => duplicateBlock(block.id)}
                      class={cn('grid place-items-center size-5 rounded-[3px]', isIvory() ? 'hover:bg-neutral-900/10' : 'hover:bg-white/12')}
                    >
                      <Copy class="size-2.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      tabindex={-1}
                      aria-label="Delete block"
                      onClick={() => deleteBlock(block.id)}
                      class={cn('grid place-items-center size-5 rounded-[3px]', isIvory() ? 'hover:bg-neutral-900/10' : 'hover:bg-white/12')}
                    >
                      <Trash2 class="size-2.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )
            }}
          </For>

          {/* Click empty area below blocks to append a new line */}
          <button
            type="button"
            onClick={() => {
              const last = blocks()[blocks().length - 1]
              if (last && last.type === 'paragraph' && last.text === '') {
                focusBlock(last.id)
              } else {
                const created = insertBlockAfter(last?.id ?? '', 'paragraph', '')
                focusBlock(created.id)
              }
            }}
            class="w-full h-16 cursor-text opacity-0"
            aria-label="Click to add paragraph"
          />
        </div>
      </Show>
    </div>
  )
}
