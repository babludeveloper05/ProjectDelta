// Pure helpers for Project Delta's cinema-grade media-01 video player:
// chapter normalization, per-segment buffer progress, active chapter lookup,
// preview positioning, and seek HUD formatting.

export interface RawChapter {
  start: number
  title: string
}

export interface NormalizedChapter {
  start: number
  end: number
  title: string
}

export interface TimeRangeTuple {
  start: number
  end: number
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

export function buildChaptersForDuration(
  durationSec: number,
  rawChapters: readonly RawChapter[],
): NormalizedChapter[] {
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0

  const cleaned = rawChapters
    .filter((c) => Number.isFinite(c.start) && c.start >= 0)
    .map((c) => ({ start: c.start, title: (c.title || '').trim() }))
    .sort((a, b) => a.start - b.start)

  if (cleaned.length === 0 || cleaned[0]!.start > 0) {
    cleaned.unshift({ start: 0, title: '' })
  }

  const deduped = cleaned.filter((c, i, arr) => i === 0 || c.start !== arr[i - 1]!.start)
  const bounded = safeDuration > 0 ? deduped.filter((c) => c.start < safeDuration) : deduped

  if (bounded.length === 0) {
    return [{ start: 0, end: safeDuration || 1, title: '' }]
  }

  return bounded
    .map((c, i, arr) => ({
      start: c.start,
      end: arr[i + 1]?.start ?? safeDuration,
      title: c.title,
    }))
    .filter((c) => safeDuration === 0 || c.end > c.start)
}

/**
 * Returns how much (0..100%) of a chapter segment is covered by buffered ranges.
 * Uses the farthest buffered span that overlaps or covers from the segment start.
 */
export function computeBufferedPercentForSegment(
  bufferedRanges: readonly TimeRangeTuple[],
  segStart: number,
  segEnd: number,
): number {
  const segDuration = segEnd - segStart
  if (!Number.isFinite(segDuration) || segDuration <= 0) return 0

  let covered = 0
  for (const r of bufferedRanges) {
    if (!Number.isFinite(r.start) || !Number.isFinite(r.end) || r.end <= r.start) continue
    const overlapStart = Math.max(segStart, r.start)
    const overlapEnd = Math.min(segEnd, r.end)
    if (overlapEnd > overlapStart) {
      covered += overlapEnd - overlapStart
    }
  }
  return clampNumber((covered / segDuration) * 100, 0, 100)
}

export function resolveActiveChapterIndex(
  chapters: readonly NormalizedChapter[],
  currentTimeSec: number,
): number {
  if (chapters.length === 0) return -1
  const t = Number.isFinite(currentTimeSec) ? Math.max(0, currentTimeSec) : 0
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (t >= chapters[i]!.start) return i
  }
  return 0
}

export function formatSkipDelta(deltaSec: number): string {
  const rounded = Math.round(deltaSec)
  if (rounded > 0) return `+${rounded}s`
  if (rounded < 0) return `−${Math.abs(rounded)}s`
  return '0s'
}

export function computeScrubPreviewLeft(
  pointerClientX: number,
  wrapLeft: number,
  wrapWidth: number,
  previewWidth: number,
): number {
  if (!Number.isFinite(wrapWidth) || wrapWidth <= 0) return 0
  const half = Math.min(Math.max(previewWidth, 0) / 2, wrapWidth / 2)
  return clampNumber(pointerClientX - wrapLeft, half, wrapWidth - half)
}

export function buildMediaTimestampLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = String(total % 60).padStart(2, '0')
  return hrs > 0 ? `${hrs}:${String(mins).padStart(2, '0')}:${secs}` : `${mins}:${secs}`
}

export function formatLectureChapters(title: string, durationSec: number): RawChapter[] {
  const safe = Number.isFinite(durationSec) && durationSec >= 60 ? durationSec : 172
  const cleanTitle = title.split(':')[0]?.trim() || 'Core Topic'
  return [
    { start: 0, title: 'Overview & goals' },
    { start: Math.round(safe * 0.14), title: `${cleanTitle} fundamentals` },
    { start: Math.round(safe * 0.34), title: 'Visual derivation' },
    { start: Math.round(safe * 0.56), title: 'Worked examples' },
    { start: Math.round(safe * 0.76), title: 'Common pitfalls' },
    { start: Math.round(safe * 0.9), title: 'Recap & takeaways' },
  ]
}
