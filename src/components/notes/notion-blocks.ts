// ============================================================================
// notion-blocks.ts — pure Markdown ↔ Notion-style block model.
// ----------------------------------------------------------------------------
// All notes remain stored as plain Markdown strings in NoteItem.content so
// search, copy, export, and local persistence continue working seamlessly.
// ============================================================================

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'numbered'
  | 'quote'
  | 'callout'
  | 'toggle'
  | 'code'
  | 'formula'
  | 'divider'
  | 'table'

export interface NoteBlock {
  id: string
  type: BlockType
  text: string
  /** For todo blocks */
  checked?: boolean
  /** For toggle blocks (body content) */
  body?: string
  /** For toggle blocks (UI state, preserved during editing) */
  open?: boolean
  /** For code blocks */
  lang?: string
  /** For table blocks */
  rows?: string[][]
}

export interface SlashCommandItem {
  type: BlockType
  label: string
  hint: string
  shortcut: string
  keywords: string[]
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  { type: 'paragraph', label: 'Text', hint: 'Plain body paragraph', shortcut: '', keywords: ['text', 'paragraph', 'p', 'plain'] },
  { type: 'h1', label: 'Heading 1', hint: 'Large section title', shortcut: '#', keywords: ['h1', 'heading', 'title', 'big'] },
  { type: 'h2', label: 'Heading 2', hint: 'Medium section heading', shortcut: '##', keywords: ['h2', 'heading', 'subtitle', 'section'] },
  { type: 'h3', label: 'Heading 3', hint: 'Small subheading', shortcut: '###', keywords: ['h3', 'heading', 'sub'] },
  { type: 'todo', label: 'To-do list', hint: 'Checkable task item', shortcut: '[]', keywords: ['todo', 'task', 'check', 'checkbox', 'done'] },
  { type: 'bullet', label: 'Bulleted list', hint: 'Simple bullet point', shortcut: '-', keywords: ['bullet', 'list', 'ul', 'dot'] },
  { type: 'numbered', label: 'Numbered list', hint: 'Ordered step list', shortcut: '1.', keywords: ['number', 'ordered', 'ol', 'step'] },
  { type: 'toggle', label: 'Toggle list', hint: 'Collapsible detail block', shortcut: '>>', keywords: ['toggle', 'collapse', 'fold', 'expand', 'dropdown'] },
  { type: 'callout', label: 'Callout', hint: 'Highlighted note box', shortcut: '!', keywords: ['callout', 'note', 'box', 'info', 'important', 'tip'] },
  { type: 'quote', label: 'Quote', hint: 'Indented citation line', shortcut: '>', keywords: ['quote', 'blockquote', 'cite'] },
  { type: 'formula', label: 'Formula', hint: 'Centered equation block', shortcut: '$$', keywords: ['formula', 'math', 'equation', 'latex'] },
  { type: 'code', label: 'Code block', hint: 'Monospace snippet', shortcut: '```', keywords: ['code', 'snippet', 'pre', 'mono'] },
  { type: 'table', label: 'Table', hint: 'Structured row/col grid', shortcut: '|', keywords: ['table', 'grid', 'columns', 'rows'] },
  { type: 'divider', label: 'Divider', hint: 'Horizontal hairline rule', shortcut: '---', keywords: ['divider', 'line', 'hr', 'separator', 'rule'] },
]

export interface NoteTemplate {
  id: string
  label: string
  description: string
  markdown: string
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'lecture',
    label: 'Lecture Notes',
    description: 'Goals, notes, and action items',
    markdown: [
      '# Lecture Title',
      '> [!NOTE] Key question or topic objective for this session',
      '',
      '## Core Concepts',
      '- Main idea 1',
      '- Main idea 2',
      '',
      '## Key Formula',
      '$$',
      'τ = I · α',
      '$$',
      '',
      '## Summary',
      ':::toggle Quick recap',
      'Write a 2–3 sentence recap in your own words.',
      ':::',
      '',
      '## Follow-ups',
      '- [ ] Re-derive key formula from memory',
      '- [ ] Solve 3 practice problems',
    ].join('\n'),
  },
  {
    id: 'cornell',
    label: 'Cornell Sheet',
    description: 'Cues, detailed notes & recap',
    markdown: [
      '# Cornell Notes',
      '| Cue / Question | Notes |',
      '| --- | --- |',
      '| Core definition? | Write clear explanation here |',
      '| When does it apply? | Conditions & assumptions |',
      '| Common trap? | Edge cases to watch for |',
      '',
      '---',
      '## Summary',
      'Synthesize the entire page into 3 bullet points.',
      '- ',
    ].join('\n'),
  },
  {
    id: 'formulas',
    label: 'Formula Sheet',
    description: 'Equation table + examples',
    markdown: [
      '# Formula Sheet',
      '| Symbol | Meaning | Unit |',
      '| --- | --- | --- |',
      '| τ | Torque | N·m |',
      '| I | Moment of Inertia | kg·m² |',
      '| α | Angular Acceleration | rad/s² |',
      '',
      '## Primary Equations',
      '$$',
      'E = k · q / r²',
      '$$',
      '',
      ':::toggle Worked Example',
      'Given values, substitution, and final answer.',
      ':::',
    ].join('\n'),
  },
  {
    id: 'revision',
    label: 'Exam Checklist',
    description: 'Active recall & weak areas',
    markdown: [
      '# Exam Revision',
      '## Must-Master Checklist',
      '- [ ] Review highlighted theorems',
      '- [ ] Redo missed mock test problems',
      '- [ ] Practice timed 20-minute drill',
      '- [ ] Verify units & sign conventions',
      '',
      '## Weak Spots',
      '> [!NOTE] List the 2 topics that still feel shaky',
      '',
      '## Quick Code / Steps',
      '```text',
      '1. Read problem → list knowns & unknowns',
      '2. Pick governing relation',
      '3. Solve symbolically, then plug numbers',
      '```',
    ].join('\n'),
  },
]

let uidCounter = 0
export function nextBlockId(): string {
  uidCounter += 1
  return `blk-${Date.now().toString(36)}-${uidCounter}`
}

export function createBlock(type: BlockType, overrides: Partial<NoteBlock> = {}): NoteBlock {
  const base: NoteBlock = {
    id: overrides.id ?? nextBlockId(),
    type,
    text: overrides.text ?? '',
  }
  if (type === 'todo') base.checked = overrides.checked ?? false
  if (type === 'toggle') {
    base.body = overrides.body ?? ''
    base.open = overrides.open ?? true
  }
  if (type === 'code') base.lang = overrides.lang ?? 'text'
  if (type === 'table') {
    base.rows = overrides.rows ?? [
      ['Column 1', 'Column 2'],
      ['', ''],
    ]
  }
  return base
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const t = line.trim()
  return t.includes('|') && /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(t)
}

export function parseMarkdownBlocks(raw: string): NoteBlock[] {
  if (!raw || !raw.trim()) {
    return [createBlock('paragraph', { text: '' })]
  }
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const blocks: NoteBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]!
    const trimmed = line.trim()

    // Skip single empty line between blocks
    if (trimmed === '') {
      i += 1
      continue
    }

    // Fenced code block ```lang
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim() || 'text'
      const bodyLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        bodyLines.push(lines[i]!)
        i += 1
      }
      if (i < lines.length) i += 1 // consume closing ```
      blocks.push(createBlock('code', { text: bodyLines.join('\n'), lang }))
      continue
    }

    // Formula block $$ ... $$
    if (trimmed.startsWith('$$')) {
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        blocks.push(createBlock('formula', { text: trimmed.slice(2, -2).trim() }))
        i += 1
        continue
      }
      const eqLines: string[] = []
      const rest = trimmed.slice(2).trim()
      if (rest) eqLines.push(rest)
      i += 1
      while (i < lines.length && !lines[i]!.trim().endsWith('$$')) {
        eqLines.push(lines[i]!)
        i += 1
      }
      if (i < lines.length) {
        const last = lines[i]!.trim().slice(0, -2).trim()
        if (last) eqLines.push(last)
        i += 1
      }
      blocks.push(createBlock('formula', { text: eqLines.join('\n') }))
      continue
    }

    // Toggle block :::toggle Title ... :::
    const toggleMatch = trimmed.match(/^:::toggle\s*(.*)$/i)
    if (toggleMatch) {
      const title = toggleMatch[1]?.trim() ?? ''
      const bodyLines: string[] = []
      i += 1
      while (i < lines.length && lines[i]!.trim() !== ':::') {
        bodyLines.push(lines[i]!)
        i += 1
      }
      if (i < lines.length) i += 1 // consume closing :::
      blocks.push(createBlock('toggle', { text: title, body: bodyLines.join('\n'), open: true }))
      continue
    }

    // Divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(createBlock('divider'))
      i += 1
      continue
    }

    // Table block (header + separator + rows)
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]!)) {
      const header = splitTableRow(line)
      i += 2 // skip header + separator
      const rows: string[][] = [header]
      while (i < lines.length && lines[i]!.trim().includes('|') && lines[i]!.trim() !== '') {
        const row = splitTableRow(lines[i]!)
        while (row.length < header.length) row.push('')
        rows.push(row.slice(0, header.length))
        i += 1
      }
      blocks.push(createBlock('table', { rows }))
      continue
    }

    // Callout > [!NOTE] text
    const calloutMatch = trimmed.match(/^>\s*\[!(?:NOTE|INFO|TIP|IMPORTANT|WARN)\]\s*(.*)$/i)
    if (calloutMatch) {
      blocks.push(createBlock('callout', { text: calloutMatch[1] ?? '' }))
      i += 1
      continue
    }

    // Headings
    if (/^###\s+/.test(line)) {
      blocks.push(createBlock('h3', { text: line.replace(/^###\s+/, '') }))
      i += 1
      continue
    }
    if (/^##\s+/.test(line)) {
      blocks.push(createBlock('h2', { text: line.replace(/^##\s+/, '') }))
      i += 1
      continue
    }
    if (/^#\s+/.test(line)) {
      blocks.push(createBlock('h1', { text: line.replace(/^#\s+/, '') }))
      i += 1
      continue
    }

    // To-do checkbox
    const todoMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/)
    if (todoMatch) {
      blocks.push(createBlock('todo', { checked: todoMatch[1]!.toLowerCase() === 'x', text: todoMatch[2] ?? '' }))
      i += 1
      continue
    }

    // Bullet list
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/)
    if (bulletMatch) {
      blocks.push(createBlock('bullet', { text: bulletMatch[1] ?? '' }))
      i += 1
      continue
    }

    // Numbered list
    const numMatch = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (numMatch) {
      blocks.push(createBlock('numbered', { text: numMatch[1] ?? '' }))
      i += 1
      continue
    }

    // Quote
    const quoteMatch = line.match(/^\s*>\s?(.*)$/)
    if (quoteMatch) {
      blocks.push(createBlock('quote', { text: quoteMatch[1] ?? '' }))
      i += 1
      continue
    }

    // Default paragraph
    blocks.push(createBlock('paragraph', { text: line }))
    i += 1
  }

  return blocks.length > 0 ? blocks : [createBlock('paragraph', { text: '' })]
}

export function serializeBlocks(blocks: NoteBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'h1':
          return `# ${b.text}`
        case 'h2':
          return `## ${b.text}`
        case 'h3':
          return `### ${b.text}`
        case 'todo':
          return `- [${b.checked ? 'x' : ' '}] ${b.text}`
        case 'bullet':
          return `- ${b.text}`
        case 'numbered':
          return `1. ${b.text}`
        case 'quote':
          return `> ${b.text}`
        case 'callout':
          return `> [!NOTE] ${b.text}`
        case 'toggle':
          return `:::toggle ${b.text}\n${b.body ?? ''}\n:::`
        case 'code':
          return `\`\`\`${b.lang || 'text'}\n${b.text}\n\`\`\``
        case 'formula':
          return `$$\n${b.text}\n$$`
        case 'divider':
          return '---'
        case 'table': {
          const rows = b.rows && b.rows.length > 0 ? b.rows : [['Col 1', 'Col 2'], ['', '']]
          const cols = Math.max(1, rows[0]?.length ?? 1)
          const pad = (r: string[]) => {
            const copy = [...r]
            while (copy.length < cols) copy.push('')
            return `| ${copy.slice(0, cols).map((c) => c.replace(/\|/g, '/')).join(' | ')} |`
          }
          const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`
          return [pad(rows[0]!), sep, ...rows.slice(1).map(pad)].join('\n')
        }
        default:
          return b.text
      }
    })
    .join('\n')
}

export interface InlineToken {
  kind: 'text' | 'bold' | 'italic' | 'code' | 'strike' | 'wikilink'
  value: string
}

// Safe inline tokenizer (never uses innerHTML).
export function tokenizeInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|~~[^~]+~~|`[^`\n]+`|\[\[[^\]\n]+\]\])/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      tokens.push({ kind: 'text', value: text.slice(last, m.index) })
    }
    const raw = m[0]!
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) })
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      tokens.push({ kind: 'strike', value: raw.slice(2, -2) })
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) })
    } else if (raw.startsWith('[[') && raw.endsWith(']]')) {
      tokens.push({ kind: 'wikilink', value: raw.slice(2, -2) })
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ kind: 'italic', value: raw.slice(1, -1) })
    } else {
      tokens.push({ kind: 'text', value: raw })
    }
    last = re.lastIndex
  }
  if (last < text.length) {
    tokens.push({ kind: 'text', value: text.slice(last) })
  }
  return tokens
}

export interface OutlineEntry {
  blockId: string
  level: 1 | 2 | 3
  text: string
}

export function extractOutline(blocks: NoteBlock[]): OutlineEntry[] {
  return blocks
    .filter((b) => (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') && b.text.trim().length > 0)
    .map((b) => ({
      blockId: b.id,
      level: b.type === 'h1' ? 1 : b.type === 'h2' ? 2 : 3,
      text: b.text.trim(),
    }))
}

export function extractWikiLinks(text: string): string[] {
  const found: string[] = []
  const re = /\[\[([^\]\n]+)\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const label = m[1]?.trim()
    if (label && !found.includes(label)) found.push(label)
  }
  return found
}

export function countChecklist(blocks: NoteBlock[]): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const b of blocks) {
    if (b.type === 'todo') {
      total += 1
      if (b.checked) done += 1
    }
  }
  return { done, total }
}
