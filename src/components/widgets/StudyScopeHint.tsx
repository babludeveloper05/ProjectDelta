// StudyScopeHint — quiet inline timeframe tag + accessible hover/focus breakdown
// popover that reconciles the app's three real study-hour calculations:
//   · Watched videos (all-time videoProgress sum)
//   · Logged 15w     (105-day studyHeatmap sum)
//   · Logged 30d/7d  (rolling window over studyHeatmap)
import { createMemo } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app, useTotalHours } from '@/state/store.solid'
import { cn } from '@/lib/utils'
import { CircleHelp } from '@/components/icons'

export type StudyScopeId = 'watched' | '15w' | '30d' | '7d'

interface StudyScopeHintProps {
  scope: StudyScopeId
  label?: string
  align?: 'left' | 'right' | 'center'
  side?: 'top' | 'bottom'
  class?: string
}

const DEFAULT_LABELS: Record<StudyScopeId, string> = {
  watched: 'ALL TIME',
  '15w': '15W',
  '30d': '30D',
  '7d': '7D',
}

function sumTailHours(days: number): number {
  const hm = app.studyHeatmap
  const slice = hm.slice(Math.max(0, hm.length - days))
  const mins = slice.reduce((acc, c) => acc + Math.max(0, c.minutes), 0)
  return Math.round((mins / 60) * 10) / 10
}

export default function StudyScopeHint(props: StudyScopeHintProps): JSX.Element {
  const watchedHours = createMemo(() => useTotalHours())
  const logged15w = createMemo(() => {
    const mins = app.studyHeatmap.reduce((acc, c) => acc + Math.max(0, c.minutes), 0)
    return Math.round((mins / 60) * 10) / 10
  })
  const logged30d = createMemo(() => sumTailHours(30))
  const logged7d = createMemo(() => sumTailHours(7))

  const posCls = () =>
    props.align === 'right'
      ? 'right-0'
      : props.align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0'

  const sideCls = () => (props.side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2')

  const activeExplanation = () => {
    switch (props.scope) {
      case 'watched':
        return 'Completed & in-progress lecture duration'
      case '15w':
        return `Sum of daily logs across ${app.studyHeatmap.length || 105} days`
      case '30d':
        return 'Rolling daily log sum over last 30 days'
      case '7d':
        return 'Rolling daily log sum over last 7 days'
    }
  }

  return (
    <span class={cn('group relative inline-flex items-center gap-1 align-middle shrink-0', props.class)}>
      <span
        tabindex={0}
        aria-label={`Timeframe ${props.label ?? DEFAULT_LABELS[props.scope]}: ${activeExplanation()}. Focus or hover to compare study totals.`}
        class="inline-flex items-center gap-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground/85 hover:text-foreground focus-visible:text-foreground focus-visible:outline-none cursor-help whitespace-nowrap transition-colors"
      >
        <span>{props.label ?? DEFAULT_LABELS[props.scope]}</span>
        <CircleHelp class="size-2.5 opacity-65 group-hover:opacity-100 shrink-0" aria-hidden="true" />
      </span>

      <span
        role="tooltip"
        class={cn(
          'pointer-events-none opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-opacity duration-150',
          'absolute z-50 w-56 rounded-[8px] border border-white/[0.14] bg-[oklch(0.13_0_0)] p-2.5 text-left elev-2 normal-case tracking-normal font-sans',
          sideCls(),
          posCls(),
        )}
      >
        <span class="block text-[11px] font-medium text-foreground leading-snug">
          {activeExplanation()}
        </span>
        <span class="mt-2 pt-2 border-t border-white/[0.08] flex flex-col gap-1 font-mono text-[10.5px] tabular-nums">
          <span class={cn('flex items-center justify-between gap-2', props.scope === 'watched' ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
            <span>Watched videos</span>
            <span>{watchedHours()}h</span>
          </span>
          <span class={cn('flex items-center justify-between gap-2', props.scope === '15w' ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
            <span>Logged · 15w</span>
            <span>{logged15w()}h</span>
          </span>
          <span class={cn('flex items-center justify-between gap-2', props.scope === '30d' ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
            <span>Logged · 30d</span>
            <span>{logged30d()}h</span>
          </span>
          <span class={cn('flex items-center justify-between gap-2', props.scope === '7d' ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
            <span>Logged · 7d</span>
            <span>{logged7d()}h</span>
          </span>
        </span>
      </span>
    </span>
  )
}
