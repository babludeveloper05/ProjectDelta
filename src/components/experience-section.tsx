// ExperienceSection — infinite XP progression overview, rolling milestone
// ladder, and repeatable XP earning channels (replaces finite achievement archive).
import { createMemo, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCheck,
  Flame,
  Milestone,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  Zap,
} from '@/components/icons'
import type { LucideIconProps } from '@/components/icons'
import type { Component } from 'solid-js'
import { GlassCard, ProgressRing } from '@/components/ui'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import {
  buildExperienceLadder,
  buildExperienceStreams,
  computePlayerLevel,
} from '@/domain/game-progression'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'

type IconComponent = Component<LucideIconProps>

const STREAM_ICONS: Record<string, IconComponent> = {
  'xp-focus': Timer,
  'xp-lessons': BookOpen,
  'xp-tests': ClipboardCheck,
  'xp-quests': Target,
}

export default function ExperienceSection(props?: { hideSummary?: boolean }): JSX.Element {
  const levelInfo = createMemo(() => computePlayerLevel(app.points, app.streak))
  const ladder = createMemo(() => buildExperienceLadder(app.points, 6))
  const streams = createMemo(() => buildExperienceStreams(levelInfo().streakMultiplier))

  return (
    <section
      id="experience"
      aria-label="Infinite Experience"
      class="flex flex-col gap-4"
    >
      {/* Header Summary (omitted inside ExperienceHub which renders the merged standing strip) */}
      <Show when={!props?.hideSummary}>
        <GlassCard class="p-5">
          <div class="flex items-center justify-between flex-wrap gap-4">
            <div class="min-w-0">
              <p class="kicker mb-1">Progression</p>
              <h3 class="font-heading text-[15px] font-semibold tracking-tight flex items-center gap-2 text-foreground">
                <Zap class="size-4 text-primary shrink-0" aria-hidden="true" />
                <span>Infinite Experience</span>
                <span class="font-normal text-muted-foreground">· Level {levelInfo().level} {levelInfo().rankTitle}</span>
              </h3>
              <p class="font-mono text-[11.5px] text-muted-foreground mt-1 tabular-nums">
                {levelInfo().totalXp.toLocaleString()} total XP
                <Show when={app.pointsToday > 0}>
                  <span> · +{app.pointsToday.toLocaleString()} XP today</span>
                </Show>
                <span> · {levelInfo().xpIntoLevel} / {levelInfo().xpForNextLevel} XP to Lv. {levelInfo().level + 1}</span>
              </p>
            </div>

            <div class="flex items-center gap-4 shrink-0">
              <div class="hidden sm:flex flex-col items-end font-mono text-[11px] tabular-nums">
                <span class="flex items-center gap-1 font-medium text-foreground">
                  <Flame class="size-3.5 text-primary shrink-0" aria-hidden="true" />
                  {levelInfo().streakMultiplier}x XP Multiplier
                </span>
                <span class="text-muted-foreground mt-0.5">
                  Next: {levelInfo().nextRankTitle} (Lv. {levelInfo().nextRankLevel})
                </span>
              </div>

              <ProgressRing
                value={levelInfo().progressPct / 100}
                size={52}
                stroke={4}
                valueClass="text-primary"
              >
                <span class="font-mono text-[11px] font-semibold tabular-nums">Lv.{levelInfo().level}</span>
              </ProgressRing>
            </div>
          </div>
        </GlassCard>
      </Show>

      {/* Rolling Infinite Ladder + Repeatable XP Channels */}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Rolling Infinite XP Ladder */}
        <GlassCard class="lg:col-span-5 p-5 flex flex-col justify-between gap-4">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <Milestone class="size-4 text-primary shrink-0" aria-hidden="true" />
              <h4 class="font-heading text-[14px] font-semibold tracking-tight text-foreground">Endless XP Ladder</h4>
            </div>
            <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
              {ladder().xpToNext.toLocaleString()} XP left
            </span>
          </div>

          <div class="flex flex-col gap-2">
            <div class="flex items-center justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
              <span>{ladder().prevMilestone.toLocaleString()} XP</span>
              <span class="font-medium text-foreground">{ladder().progressPct}%</span>
              <span>{ladder().nextMilestone.toLocaleString()} XP</span>
            </div>
            <div
              class="h-1.5 w-full rounded-[2px] bg-white/[0.07] overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ladder().progressPct}
              aria-label="Progress toward next XP milestone"
            >
              <div
                class="h-full rounded-[2px] transition-[width] duration-300"
                style={`width: ${ladder().progressPct}%; background: var(--tint-signal)`}
              ></div>
            </div>
          </div>

          <div class="rounded-[10px] border border-white/[0.075] overflow-hidden bg-white/[0.014]">
            <div class="grid grid-cols-3 -mb-px -mr-px [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.075]">
              <For each={ladder().rungs}>
                {(rung) => {
                  const cleared = () => app.points >= rung
                  const isNext = () => ladder().nextMilestone === rung
                  return (
                    <div
                      class={cn(
                        'relative px-3 py-2.5 transition-colors flex flex-col gap-1 tabular-nums',
                        cleared()
                          ? 'bg-white/[0.06] text-foreground'
                          : isNext()
                            ? 'bg-white/[0.03] text-foreground'
                            : 'text-muted-foreground',
                      )}
                    >
                      <Show when={isNext()}>
                        <span
                          class="absolute inset-x-0 top-0 h-[2px]"
                          style="background: var(--tint-signal)"
                          aria-hidden="true"
                        ></span>
                      </Show>
                      <div class="flex items-center justify-between gap-1 font-mono text-[10px] uppercase tracking-[0.06em]">
                        <span>{cleared() ? 'Cleared' : isNext() ? 'Next' : 'Ahead'}</span>
                        <Show when={cleared()}>
                          <Check class="size-3 text-primary shrink-0" aria-hidden="true" />
                        </Show>
                      </div>
                      <span class="font-mono text-[12.5px] font-semibold">
                        {rung.toLocaleString()} XP
                      </span>
                    </div>
                  )
                }}
              </For>
            </div>
          </div>

          <p class="text-[12px] text-muted-foreground leading-relaxed border-t border-white/[0.065] pt-3">
            No ceiling — every cleared rung shifts the horizon higher so every study minute counts.
          </p>
        </GlassCard>

        {/* Repeatable XP Earn Channels */}
        <GlassCard class="lg:col-span-7 p-5 pb-0 overflow-hidden flex flex-col">
          <div class="flex items-center justify-between gap-2 pb-4">
            <div class="flex items-center gap-2">
              <TrendingUp class="size-4 text-primary shrink-0" aria-hidden="true" />
              <h4 class="font-heading text-[14px] font-semibold tracking-tight text-foreground">Infinite XP Sources</h4>
            </div>
            <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
              {levelInfo().streakMultiplier}x streak boost active
            </span>
          </div>

          <div class="-mx-5 border-t border-white/[0.075] flex-1 overflow-hidden bg-white/[0.014]">
            <div class="grid grid-cols-1 sm:grid-cols-2 h-full -mb-px -mr-px [&>*]:border-b [&>*]:border-r [&>*]:border-white/[0.075]">
              <For each={streams()}>
                {(stream) => {
                  const Icon = STREAM_ICONS[stream.id] ?? Sparkles
                  return (
                    <div class="p-4 flex flex-col justify-between gap-3">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <span class="grid place-items-center size-8 rounded-[7px] border border-white/[0.08] bg-white/[0.04] text-primary shrink-0">
                          <Icon class="size-4" aria-hidden="true" />
                        </span>
                        <div class="min-w-0">
                          <p class="font-heading text-[13.5px] font-semibold tracking-tight text-foreground truncate">{stream.title}</p>
                          <p class="font-mono text-[11px] font-medium text-primary tabular-nums">{stream.rateLabel}</p>
                        </div>
                      </div>

                      <p class="text-[12px] text-muted-foreground leading-relaxed">
                        {stream.subtitle}
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          playActionTick(app.soundEnabled)
                          if (stream.route === 'home') {
                            appStore.getState().setDashboardView('quest')
                          }
                          appStore.getState().setTab(stream.route)
                        }}
                        class="btn-surface-cta self-start flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[12px] font-medium whitespace-nowrap"
                      >
                        <span>{stream.actionLabel}</span>
                        <ArrowRight class="size-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  )
                }}
              </For>
            </div>
          </div>
        </GlassCard>
      </div>
    </section>
  )
}
