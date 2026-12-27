import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  countChecklist,
  extractOutline,
  extractWikiLinks,
  parseMarkdownBlocks,
  serializeBlocks,
  tokenizeInline,
} from './notion-blocks.ts'

describe('notion-blocks Markdown round-trip', () => {
  it('parses and serializes all rich block types accurately', () => {
    const sample = [
      '# Rotational Motion',
      '## Key Equations',
      '> [!NOTE] Always check the axis of rotation',
      '- [x] Derive parallel axis theorem',
      '- [ ] Solve 5 problems',
      '- Angular momentum conserved',
      '1. Pick pivot',
      '> Torque equals rate of change of L',
      ':::toggle Worked Example',
      'I = (1/2)MR^2',
      ':::',
      '```ts',
      'const tau = I * alpha',
      '```',
      '$$',
      'τ = I · α',
      '$$',
      '---',
      '| Quantity | Unit |',
      '| --- | --- |',
      '| Torque | N·m |',
    ].join('\n')

    const blocks = parseMarkdownBlocks(sample)
    assert.equal(blocks[0]?.type, 'h1')
    assert.equal(blocks[1]?.type, 'h2')
    assert.equal(blocks[2]?.type, 'callout')
    assert.equal(blocks[3]?.type, 'todo')
    assert.equal(blocks[3]?.checked, true)
    assert.equal(blocks[4]?.checked, false)
    assert.equal(blocks[5]?.type, 'bullet')
    assert.equal(blocks[6]?.type, 'numbered')
    assert.equal(blocks[7]?.type, 'quote')
    assert.equal(blocks[8]?.type, 'toggle')
    assert.equal(blocks[8]?.body, 'I = (1/2)MR^2')
    assert.equal(blocks[9]?.type, 'code')
    assert.equal(blocks[9]?.lang, 'ts')
    assert.equal(blocks[10]?.type, 'formula')
    assert.equal(blocks[11]?.type, 'divider')
    assert.equal(blocks[12]?.type, 'table')
    assert.equal(blocks[12]?.rows?.[1]?.[0], 'Torque')

    const roundTrip = serializeBlocks(blocks)
    assert.equal(parseMarkdownBlocks(roundTrip).length, blocks.length)

    assert.deepEqual(countChecklist(blocks), { done: 1, total: 2 })
    assert.deepEqual(
      extractOutline(blocks).map((e) => ({ level: e.level, text: e.text })),
      [
        { level: 1, text: 'Rotational Motion' },
        { level: 2, text: 'Key Equations' },
      ],
    )
  })

  it('tokenizes inline formatting and extracts wiki-links safely', () => {
    const tokens = tokenizeInline('Read **bold**, *italic*, ~~old~~, `code`, and [[Moment of Inertia]].')
    assert.deepEqual(
      tokens.filter((t) => t.kind !== 'text'),
      [
        { kind: 'bold', value: 'bold' },
        { kind: 'italic', value: 'italic' },
        { kind: 'strike', value: 'old' },
        { kind: 'code', value: 'code' },
        { kind: 'wikilink', value: 'Moment of Inertia' },
      ],
    )
    assert.deepEqual(extractWikiLinks('See [[Vectors]] and [[Kinematics]] plus [[Vectors]].'), [
      'Vectors',
      'Kinematics',
    ])
  })
})
