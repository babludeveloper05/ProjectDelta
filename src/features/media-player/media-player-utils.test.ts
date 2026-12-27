import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildChaptersForDuration,
  buildMediaTimestampLabel,
  computeBufferedPercentForSegment,
  computeScrubPreviewLeft,
  formatLectureChapters,
  formatSkipDelta,
  resolveActiveChapterIndex,
} from './media-player-utils'

test('buildChaptersForDuration sorts, deduplicates, prepends 0, and bounds to duration', () => {
  const chapters = buildChaptersForDuration(100, [
    { start: 60, title: 'Second' },
    { start: 20, title: 'First' },
    { start: 20, title: 'Duplicate' },
    { start: 120, title: 'Beyond end' },
  ])

  assert.deepEqual(chapters, [
    { start: 0, end: 20, title: '' },
    { start: 20, end: 60, title: 'First' },
    { start: 60, end: 100, title: 'Second' },
  ])
})

test('computeBufferedPercentForSegment sums overlapping buffered ranges and clamps 0..100', () => {
  const ranges = [
    { start: 0, end: 30 },
    { start: 40, end: 55 },
  ]
  assert.equal(computeBufferedPercentForSegment(ranges, 0, 20), 100)
  assert.equal(computeBufferedPercentForSegment(ranges, 20, 60), 62.5)
  assert.equal(computeBufferedPercentForSegment(ranges, 70, 90), 0)
})

test('resolveActiveChapterIndex identifies current chapter accurately', () => {
  const chapters = [
    { start: 0, end: 15, title: 'Intro' },
    { start: 15, end: 45, title: 'Concept' },
    { start: 45, end: 90, title: 'Practice' },
  ]
  assert.equal(resolveActiveChapterIndex(chapters, 0), 0)
  assert.equal(resolveActiveChapterIndex(chapters, 14.9), 0)
  assert.equal(resolveActiveChapterIndex(chapters, 15), 1)
  assert.equal(resolveActiveChapterIndex(chapters, 89), 2)
  assert.equal(resolveActiveChapterIndex([], 10), -1)
})

test('formatSkipDelta uses typographic minus and signed labels', () => {
  assert.equal(formatSkipDelta(-10), '−10s')
  assert.equal(formatSkipDelta(10), '+10s')
  assert.equal(formatSkipDelta(0), '0s')
})

test('computeScrubPreviewLeft clamps preview card inside container bounds', () => {
  assert.equal(computeScrubPreviewLeft(10, 0, 800, 220), 110)
  assert.equal(computeScrubPreviewLeft(400, 0, 800, 220), 400)
  assert.equal(computeScrubPreviewLeft(795, 0, 800, 220), 690)
})

test('buildMediaTimestampLabel formats mm:ss and h:mm:ss cleanly', () => {
  assert.equal(buildMediaTimestampLabel(0), '0:00')
  assert.equal(buildMediaTimestampLabel(65), '1:05')
  assert.equal(buildMediaTimestampLabel(3661), '1:01:01')
  assert.equal(buildMediaTimestampLabel(NaN), '0:00')
})

test('formatLectureChapters builds ordered lecture-tailored chapters', () => {
  const ch = formatLectureChapters('Electrostatics: JEE Level Problems', 600)
  assert.equal(ch.length, 6)
  assert.equal(ch[0]!.start, 0)
  assert.equal(ch[1]!.title, 'Electrostatics fundamentals')
  assert.ok(ch[ch.length - 1]!.start < 600)
})
