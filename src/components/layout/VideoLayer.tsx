import { createEffect, createMemo, createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { toast } from '@/lib/toast'
import { Play, Pause, X } from '@/components/icons'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { getVideo } from '@/data/content/video-data'
import { openLectureInline } from '@/services/learning/open-lecture'
import { cn } from '@/lib/utils'

const SUBJECT_POSTER: Record<string, string> = {
  physics: 'from-[oklch(0.3_0_0)] to-[oklch(0.17_0_0)]',
  chemistry: 'from-[oklch(0.28_0_0)] to-[oklch(0.16_0_0)]',
  maths: 'from-[oklch(0.26_0_0)] to-[oklch(0.15_0_0)]',
  biology: 'from-[oklch(0.24_0_0)] to-[oklch(0.14_0_0)]',
  cs: 'from-[oklch(0.22_0_0)] to-[oklch(0.13_0_0)]',
  english: 'from-[oklch(0.2_0_0)] to-[oklch(0.12_0_0)]',
}

export default function VideoLayer(): JSX.Element {
  function createPlayback(getVideoId: () => string | null) {
    const [playing, setPlaying] = createSignal(true)
    const [speed, setSpeed] = createSignal(1)

    createEffect(
      () => getVideoId(),
      () => {
        setPlaying(true)
      },
    )

    createEffect(
      () => ({ videoId: getVideoId(), playing: playing() }),
      ({ videoId, playing: isPlaying }) => {
        if (!isPlaying || !videoId) return
        const video = getVideo(videoId)
        if (!video) return
        const iv = setInterval(() => {
          const cur = appStore.getState().videoProgress[videoId]?.fraction ?? 0
          const from = cur >= 1 ? 0 : cur
          const next = Math.min(1, from + (speed() * 1) / video.durationSec)
          appStore.getState().setVideoProgress(videoId, next)
          if (next >= 1) {
            setPlaying(false)
            const s = appStore.getState()
            const firstTime = !s.videoProgress[videoId]?.completed
            if (firstTime) {
              s.markVideoComplete(videoId)
              s.addStudyHours(video.durationSec / 3600)
            }
            toast('Video completed', {
              description: firstTime ? `${video.title} · XP & study time logged` : video.title,
            })
          }
        }, 250)
        return () => clearInterval(iv)
      },
    )

    return {
      get playing() {
        return playing()
      },
      set playing(v: boolean) {
        setPlaying(v)
      },
      get speed() {
        return speed()
      },
      set speed(v: number) {
        setSpeed(v)
      },
    }
  }

  const pip = createPlayback(() => app.pipVideoId)

  // Redirect any legacy openTheater calls directly to the inline player inside Learning.
  createEffect(
    () => app.theaterVideoId,
    (id) => {
      if (!id) return
      openLectureInline(id)
    },
  )

  const pipVideo = createMemo(() => {
    const id = app.pipVideoId
    if (!id) return null
    return app.videos.find((v) => v.id === id) ?? null
  })

  const pipFraction = createMemo(() =>
    app.pipVideoId ? (app.videoProgress[app.pipVideoId]?.fraction ?? 0) : 0,
  )

  return (
    <Show when={app.pipVideoId && pipVideo()}>
      <div class="fixed bottom-5 right-5 z-[95] w-[22rem] max-w-[calc(100vw-2.5rem)] rounded-xl overflow-hidden glass-strong elev-3">
        <div
          class={cn(
            'relative h-52 bg-gradient-to-br grid place-items-center cursor-pointer',
            SUBJECT_POSTER[pipVideo()!.subjectId],
          )}
          role="button"
          tabindex="0"
          onClick={() => {
            const id = app.pipVideoId
            app.closePip()
            if (id) openLectureInline(id)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              const id = app.pipVideoId
              app.closePip()
              if (id) openLectureInline(id)
            }
          }}
        >
          <button
            onClick={(e) => {
              e.stopPropagation()
              pip.playing = !pip.playing
            }}
            class="grid place-items-center size-12 rounded-full bg-black/30 border border-white/20"
          >
            {pip.playing ? <Pause class="size-5" /> : <Play class="size-5 translate-x-0.5" />}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              app.closePip()
            }}
            class="absolute top-2 right-2 grid place-items-center size-7 rounded-full bg-black/40 hover:bg-black/60"
            aria-label="Close PiP"
          >
            <X class="size-3.5" />
          </button>
          <span class="absolute bottom-0 inset-x-0 h-1 bg-white/15">
            <span class="block h-full bg-primary" style={`width: ${pipFraction() * 100}%`} />
          </span>
        </div>
        <div class="p-2.5">
          <p class="text-xs font-medium truncate">{pipVideo()!.title}</p>
          <p class="text-[12px] text-muted-foreground">{pipVideo()!.instructor}</p>
        </div>
      </div>
    </Show>
  )
}
