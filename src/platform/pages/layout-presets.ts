// ============================================================================
// LAYOUT PRESETS — curated monochrome Telemetry Board compositions.
// ----------------------------------------------------------------------------
// Self-contained catalog (no store imports) so store.ts, Home, and Playground
// share the exact same widget lists, metadata, and schematic preview blocks.
// ============================================================================

export type LayoutPresetId = 'default' | 'examSprint' | 'minimalFocus' | 'analyticsDeepDive'
export type ActiveLayoutPreset = LayoutPresetId | 'custom'

export interface PresetWidgetEntry {
  id: string
  type: string
  span?: string
}

export interface SchematicBlock {
  col: string // Tailwind grid-column class inside a 4-col micro grid
  row: string // Tailwind grid-row class
  accent?: boolean
}

export interface LayoutPresetDef {
  id: LayoutPresetId
  label: string
  shortLabel: string
  description: string
  widgets: PresetWidgetEntry[]
  /** Micro 4-col schematic layout shown inside preset switcher buttons. */
  schematic: SchematicBlock[]
}

export const LAYOUT_PRESETS: readonly LayoutPresetDef[] = [
  {
    id: 'default',
    label: 'Default',
    shortLabel: 'Default',
    description: 'Balanced workspace across progress, insight, planning, and consistency.',
    widgets: [
      { id: 'w-greeting', type: 'greeting' },
      { id: 'w-live', type: 'liveStatus' },
      { id: 'w-kpis', type: 'kpiRow' },
      { id: 'w-hero', type: 'heroChart' },
      { id: 'w-gauge', type: 'radialGauge' },
      { id: 'w-insight', type: 'aiInsight' },
      { id: 'w-usage', type: 'usageBars' },
      { id: 'w-active', type: 'activeDays' },
      { id: 'w-nextclass', type: 'nextClass' },
      { id: 'w-exam', type: 'examDetails' },
      { id: 'w-streak', type: 'streak' },
      { id: 'w-rings', type: 'subjectRings' },
      { id: 'w-goal', type: 'dailyGoal' },
      { id: 'w-tests', type: 'testDue' },
      { id: 'w-personal-best', type: 'personalBest' },
      { id: 'w-notes', type: 'quickNotes' },
      { id: 'w-activity', type: 'recentActivity' },
      { id: 'w-focus', type: 'focusTimer' },
      { id: 'w-heatmap', type: 'heatmap' },
    ],
    schematic: [
      { col: 'col-span-2', row: 'row-span-1' },
      { col: 'col-span-2', row: 'row-span-1' },
      { col: 'col-span-4', row: 'row-span-1', accent: true },
      { col: 'col-span-3', row: 'row-span-2', accent: true },
      { col: 'col-span-1', row: 'row-span-2' },
    ],
  },
  {
    id: 'examSprint',
    label: 'Exam Sprint',
    shortLabel: 'Exam Sprint',
    description: 'Deadlines, countdowns, tests due, daily goal, and focus timer upfront.',
    widgets: [
      { id: 'w-exam-s', type: 'examDetails', span: 'half-2r' },
      { id: 'w-countdown-s', type: 'customCountdown', span: 'half-2r' },
      { id: 'w-kpis-s', type: 'kpiRow' },
      { id: 'w-tests-s', type: 'testDue', span: 'half-2r' },
      { id: 'w-focus-s', type: 'focusTimer', span: 'half-2r' },
      { id: 'w-goal-s', type: 'dailyGoal', span: 'third-2r' },
      { id: 'w-streak-s', type: 'streak', span: 'third-2r' },
      { id: 'w-rings-s', type: 'subjectRings', span: 'half-2r' },
      { id: 'w-accuracy-s', type: 'accuracyTrend', span: 'half-2r' },
      { id: 'w-notes-s', type: 'quickNotes', span: 'half-2r' },
    ],
    schematic: [
      { col: 'col-span-2', row: 'row-span-1', accent: true },
      { col: 'col-span-2', row: 'row-span-1', accent: true },
      { col: 'col-span-4', row: 'row-span-1' },
      { col: 'col-span-2', row: 'row-span-2' },
      { col: 'col-span-2', row: 'row-span-2', accent: true },
    ],
  },
  {
    id: 'minimalFocus',
    label: 'Minimal Focus',
    shortLabel: 'Minimal',
    description: 'Quiet desk stripped down to timer, daily goal, streak, and notes.',
    widgets: [
      { id: 'w-greeting-m', type: 'greeting', span: 'half' },
      { id: 'w-streak-m', type: 'streak', span: 'half' },
      { id: 'w-focus-m', type: 'focusTimer', span: 'hero' },
      { id: 'w-goal-m', type: 'dailyGoal', span: 'half-2r' },
      { id: 'w-notes-m', type: 'quickNotes', span: 'half-2r' },
      { id: 'w-quote-m', type: 'quoteCard', span: 'full' },
    ],
    schematic: [
      { col: 'col-span-2', row: 'row-span-1' },
      { col: 'col-span-2', row: 'row-span-1' },
      { col: 'col-span-3', row: 'row-span-3', accent: true },
      { col: 'col-span-1', row: 'row-span-1' },
      { col: 'col-span-1', row: 'row-span-2' },
    ],
  },
  {
    id: 'analyticsDeepDive',
    label: 'Analytics Deep Dive',
    shortLabel: 'Analytics',
    description: 'Full telemetry readout with charts, trends, momentum, and consistency.',
    widgets: [
      { id: 'w-kpis-a', type: 'kpiRow' },
      { id: 'w-hero-a', type: 'heroChart' },
      { id: 'w-gauge-a', type: 'radialGauge' },
      { id: 'w-accuracy-a', type: 'accuracyTrend', span: 'half-2r' },
      { id: 'w-momentum-a', type: 'momentum', span: 'half-2r' },
      { id: 'w-usage-a', type: 'usageBars', span: 'third-2r' },
      { id: 'w-active-a', type: 'activeDays', span: 'third-2r' },
      { id: 'w-heatmap-a', type: 'heatmap', span: 'half-2r' },
      { id: 'w-personal-a', type: 'personalBest', span: 'half-2r' },
      { id: 'w-rings-a', type: 'subjectRings', span: 'half-2r' },
    ],
    schematic: [
      { col: 'col-span-4', row: 'row-span-1', accent: true },
      { col: 'col-span-3', row: 'row-span-1' },
      { col: 'col-span-1', row: 'row-span-1' },
      { col: 'col-span-2', row: 'row-span-2', accent: true },
      { col: 'col-span-2', row: 'row-span-2' },
    ],
  },
] as const

export function getLayoutPreset(id: LayoutPresetId): LayoutPresetDef {
  return LAYOUT_PRESETS.find((p) => p.id === id) ?? LAYOUT_PRESETS[0]!
}

/**
 * Determine whether the current widget list exactly matches a curated preset
 * (order, type, and optional span override). Otherwise returns 'custom'.
 */
export function matchLayoutPreset(
  widgets: ReadonlyArray<{ type: string; span?: string }>,
): ActiveLayoutPreset {
  for (const preset of LAYOUT_PRESETS) {
    if (widgets.length !== preset.widgets.length) continue
    const same = preset.widgets.every(
      (pw, i) => widgets[i]?.type === pw.type && (widgets[i]?.span ?? undefined) === (pw.span ?? undefined),
    )
    if (same) return preset.id
  }
  return 'custom'
}
