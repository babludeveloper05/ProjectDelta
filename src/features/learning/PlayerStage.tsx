// ============================================================================
// LEARNING / PlayerStage — embeds the full realistic media-01 video player
// directly inline inside the lecture page (no pop-out modal or backdrop).
// ============================================================================
import { Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import type { PlayerTransportState, ProviderCapabilities } from '@/api/contracts/entities'
import Media01Player, {
  DEFAULT_MEDIA_01_SRC,
  type Media01Chapter,
} from '@/features/media-player/Media01Player'
import { clampNumber } from '@/features/media-player/media-player-utils'

interface PlayerStageProps {
  playerId?: string
  caps: ProviderCapabilities
  positionSec: number
  state: PlayerTransportState
  rate: number
  durationSec: number
  initialTime?: number
  chapters?: Media01Chapter[]
  onPlay: () => void
  onPause: () => void
  onSeek: (sec: number) => void
  onRate: (r: number) => void
  onEnded?: () => void
  src?: string
  title?: string
  subtitle?: string
}

export default function PlayerStage(props: PlayerStageProps): JSX.Element {
  const totalSec = () => (props.durationSec > 0 ? props.durationSec : 172)
  const pct = () => clampNumber((props.positionSec / totalSec()) * 100, 0, 100)

  return (
    <div class="flex flex-col gap-3 min-w-0">
      <Media01Player
        inline
        playerId={props.playerId ?? 'lecture-inline'}
        src={props.src ?? DEFAULT_MEDIA_01_SRC}
        title={props.title}
        subtitle={props.subtitle}
        chapters={props.chapters}
        initialTime={props.initialTime}
        defaultSpeed={props.rate > 0 ? props.rate : 1}
        ariaLabel={props.title ?? 'Lecture video player'}
        onPlay={() => props.onPlay()}
        onPause={() => props.onPause()}
        onRateChange={(r) => props.onRate(r)}
        onTimeUpdate={(currentTime, duration) =>
          props.onSeek(duration > 0 ? (currentTime / duration) * totalSec() : currentTime)
        }
        onEnded={() => props.onEnded?.()}
      />

      <Show when={!props.caps.playbackControl}>
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-white/[0.03] ring-1 ring-white/[0.06] px-3.5 py-2.5">
          <p class="text-[12px] leading-relaxed text-muted-foreground">
            View-only — this provider doesn't support transport control.
          </p>
          <div class="flex items-center gap-2" aria-hidden="true">
            <div class="h-1 w-24 overflow-hidden rounded-full bg-white/10">
              <div
                class="h-full rounded-full bg-white/70 transition-[width] duration-500"
                style={`width: ${Math.round(pct())}%`}
              />
            </div>
            <span class="text-[12px] tabular text-muted-foreground">{Math.round(pct())}%</span>
          </div>
        </div>
      </Show>
    </div>
  )
}
