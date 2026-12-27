import { onSettled, Show } from 'solid-js'
import { Portal, type JSX } from '@solidjs/web'
import { media01 } from './media01'

export const DEFAULT_MEDIA_01_SRC =
  'https://inspo-sec-9072.b-cdn.net/private/vidfinal-ios-optimized.mp4'

export interface Media01Chapter {
  start: number
  title: string
}

export const DEFAULT_MEDIA_01_CHAPTERS: Media01Chapter[] = [
  { start: 0, title: 'Intro' },
  { start: 9, title: 'Why Details' },
  { start: 45, title: 'Filtering' },
  { start: 72, title: 'Combining filters' },
  { start: 102, title: 'Saving inspo' },
  { start: 117, title: 'The vault' },
  { start: 161, title: 'Outro' },
]

export interface Media01PlayerProps {
  playerId?: string
  src?: string
  iosSrc?: string
  title?: string
  subtitle?: string
  initialTime?: number
  defaultSpeed?: number
  triggerLabel?: string
  ariaLabel?: string
  chapters?: Media01Chapter[]
  /** Render the full video player directly inline inside its parent container (no popup modal or backdrop). */
  inline?: boolean
  hideTrigger?: boolean
  autoOpen?: boolean
  onClose?: () => void
  onPlay?: () => void
  onPause?: () => void
  onRateChange?: (rate: number) => void
  onTimeUpdate?: (currentTime: number, duration: number) => void
  onEnded?: () => void
}

export default function Media01Player(props: Media01PlayerProps): JSX.Element {
  let rootRef: HTMLDivElement | undefined
  let triggerRef: HTMLButtonElement | undefined
  let videoRef: HTMLVideoElement | undefined

  const playerId = () => props.playerId ?? 'demo-player'
  const src = () => props.src ?? DEFAULT_MEDIA_01_SRC
  const defaultSpeed = () => props.defaultSpeed ?? 1.5
  const triggerLabel = () => props.triggerLabel ?? 'Open video player'
  const title = () => props.title ?? 'Project Delta Walkthrough'
  const subtitle = () => props.subtitle ?? 'HD 1080p · Chaptered player'
  const ariaLabel = () => props.ariaLabel ?? title()
  const chapters = () => props.chapters ?? DEFAULT_MEDIA_01_CHAPTERS
  const isInline = () => Boolean(props.inline)

  onSettled(() => {
    const root = rootRef
    const trigger = triggerRef
    const video = videoRef
    if (!root) return

    media01(root)

    let observer: MutationObserver | undefined
    if (!isInline()) {
      let wasOpen = !root.hidden
      observer = new MutationObserver(() => {
        const isNowHidden = root.hidden
        if (wasOpen && isNowHidden) {
          props.onClose?.()
        }
        wasOpen = !isNowHidden
      })
      observer.observe(root, { attributes: true, attributeFilter: ['hidden'] })
    }

    let listenersActive = false
    queueMicrotask(() => {
      listenersActive = true
    })

    const onVideoPlay = () => {
      if (listenersActive) props.onPlay?.()
    }
    const onVideoPause = () => {
      if (listenersActive) props.onPause?.()
    }
    const onVideoRate = () => {
      if (listenersActive && video && Number.isFinite(video.playbackRate)) {
        props.onRateChange?.(video.playbackRate)
      }
    }
    const onVideoTimeUpdate = () => {
      if (!listenersActive || !video || !Number.isFinite(video.duration) || video.duration <= 0) return
      props.onTimeUpdate?.(video.currentTime, video.duration)
    }
    const onVideoEnded = () => {
      if (listenersActive) props.onEnded?.()
    }

    video?.addEventListener('play', onVideoPlay)
    video?.addEventListener('pause', onVideoPause)
    video?.addEventListener('ratechange', onVideoRate)
    video?.addEventListener('timeupdate', onVideoTimeUpdate)
    video?.addEventListener('ended', onVideoEnded)

    let openRaf = 0
    if (!isInline() && props.autoOpen && trigger) {
      openRaf = requestAnimationFrame(() => {
        trigger.click()
      })
    }

    return () => {
      cancelAnimationFrame(openRaf)
      observer?.disconnect()
      video?.removeEventListener('play', onVideoPlay)
      video?.removeEventListener('pause', onVideoPause)
      video?.removeEventListener('ratechange', onVideoRate)
      video?.removeEventListener('timeupdate', onVideoTimeUpdate)
      video?.removeEventListener('ended', onVideoEnded)
      media01.cleanups?.get(root)?.()
    }
  })

  const playerMarkup = (inlineMode: boolean) => (
    <div
      ref={(el) => {
        rootRef = el
      }}
      class={
        inlineMode
          ? 'media-01 media-01--inline is-player-open is-chrome-visible'
          : 'media-01'
      }
      data-media-01-player={playerId()}
      data-media-modal
      data-media-inline={inlineMode ? 'true' : undefined}
      role={inlineMode ? 'region' : 'dialog'}
      aria-modal={inlineMode ? undefined : 'true'}
      aria-label={ariaLabel()}
      hidden={inlineMode ? undefined : true}
    >
      <Show when={!inlineMode}>
        <div class="backdrop" data-media-close aria-hidden="true" />
      </Show>

      <div class="frame">
        <Show when={!inlineMode}>
          <button
            class="close"
            type="button"
            data-media-close
            aria-label="Close video player"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </Show>

        <section class="shell" data-media-shell>
          <div class="stage" data-media-stage>
            <video
              ref={(el) => {
                videoRef = el
              }}
              class="video"
              data-media-video
              data-default-speed={String(defaultSpeed())}
              data-initial-time={
                typeof props.initialTime === 'number' && props.initialTime > 0
                  ? String(props.initialTime)
                  : undefined
              }
              data-src={src()}
              data-ios-src={props.iosSrc}
              preload={inlineMode ? 'metadata' : 'none'}
              playsinline
            />

            {/* Subtle ambient edge vignette */}
            <div class="vignette" aria-hidden="true" />

            <div class="loader" aria-hidden="true">
              <svg viewBox="0 0 19 19">
                <path
                  d="M9.5 2.938v2.625 m0 7.875v2.624 M2.938 9.5h2.625 m7.875 0h2.624 M4.86 4.86l1.856 1.856 m5.569 5.568 1.856 1.856 m-9.28 0 1.855-1.856 m5.569-5.568L14.14 4.86"
                  stroke-linecap="round"
                  stroke-width="1.875"
                />
              </svg>
            </div>

            {/* Top gradient scrim & lecture header */}
            <div class="top-shade" aria-hidden="true" />
            <header class="player-header" data-media-header>
              <div class="header-meta">
                <p class="header-title">{title()}</p>
                <p class="header-sub">
                  <span>{subtitle()}</span>
                  <span class="header-dot" aria-hidden="true">·</span>
                  <span data-media-active-chapter>Intro</span>
                </p>
              </div>

              <Show when={chapters().length > 0}>
                <div class="chapters-wrap" data-media-chapters-wrap>
                  <button
                    class="chapters-btn"
                    type="button"
                    data-media-chapters-toggle
                    aria-expanded="false"
                    aria-label="Toggle chapters"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                    </svg>
                    <span>Chapters</span>
                  </button>

                  <div class="chapters-menu" data-media-chapters-menu hidden>
                    <div class="chapters-menu-head">
                      <span>Chapters</span>
                      <span data-media-chapter-count>{chapters().length}</span>
                    </div>
                    <div class="chapters-menu-list" data-media-chapters-list />
                  </div>
                </div>
              </Show>
            </header>

            <div class="shade" aria-hidden="true" />

            {/* Transient OSD feedback pill for skip/mute/speed/loop */}
            <div class="hud-pill" data-media-hud aria-live="polite" aria-atomic="true" />

            <div class="pulse" data-media-pulse aria-hidden="true">
              <svg class="pulse-play" viewBox="0 0 36 36">
                <path d="M11.45 8.68C9.7 7.78 7.7 9 7.7 10.96V25.04C7.7 27 9.7 28.22 11.45 27.32L23.95 20.86C25.96 19.82 27.9 19.12 27.9 18C27.9 16.88 25.96 16.18 23.95 15.14L11.45 8.68Z" />
              </svg>
              <svg class="pulse-pause" viewBox="0 0 36 36">
                <rect x="10" y="8" width="6.5" height="20" rx="1.75" />
                <rect x="19.5" y="8" width="6.5" height="20" rx="1.75" />
              </svg>
            </div>

            <button
              class="center-toggle"
              type="button"
              data-media-center-toggle
              aria-label="Play video"
            >
              <svg class="center-play" viewBox="0 0 36 36" aria-hidden="true">
                <path d="M11.45 8.68C9.7 7.78 7.7 9 7.7 10.96V25.04C7.7 27 9.7 28.22 11.45 27.32L23.95 20.86C25.96 19.82 27.9 19.12 27.9 18C27.9 16.88 25.96 16.18 23.95 15.14L11.45 8.68Z" />
              </svg>
              <svg class="center-pause" viewBox="0 0 36 36" aria-hidden="true">
                <rect x="10" y="8" width="6.5" height="20" rx="1.75" />
                <rect x="19.5" y="8" width="6.5" height="20" rx="1.75" />
              </svg>
              <svg class="center-replay" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>

            <div class="seek">
              <div class="preview" data-media-preview-card aria-hidden="true">
                <video
                  class="thumb"
                  data-media-preview-video
                  data-src={src()}
                  data-ios-src={props.iosSrc}
                  preload={inlineMode ? 'metadata' : 'none'}
                  playsinline
                  muted
                />
                <div class="meta">
                  <span data-media-preview-time>0:00</span>
                  <span data-media-preview-title>Opening</span>
                </div>
              </div>

              <div
                class="timeline"
                data-media-timeline
                role="slider"
                tabindex={0}
                aria-label="Seek video"
                aria-valuemin="0"
                aria-valuemax="0"
                aria-valuenow="0"
                aria-valuetext="0:00"
              >
                <div class="track" data-media-chapter-track />
                <div class="scrubber" data-media-scrubber />
              </div>
            </div>

            <div class="controls">
              <button
                class="control play"
                type="button"
                data-media-play
                aria-label="Play video"
                title="Play / Pause (Space)"
              >
                <svg class="morph" viewBox="0 0 36 36" aria-hidden="true">
                  <defs>
                    <filter
                      id="media-01-round-icon"
                      data-media-round-filter
                      x="-18%"
                      y="-18%"
                      width="136%"
                      height="136%"
                      color-interpolation-filters="sRGB"
                    >
                      <feGaussianBlur
                        in="SourceGraphic"
                        stdDeviation="0.7"
                        result="blur"
                      />
                      <feColorMatrix
                        in="blur"
                        type="matrix"
                        values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
                      />
                    </filter>
                  </defs>
                  <path
                    data-media-play-path
                    filter="url(#media-01-round-icon)"
                    d="M 11 10 L 18 13.74 L 18 22.28 L 11 26 Z M 18 13.74 L 26 18 L 26 18 L 18 22.28 Z"
                  />
                </svg>
              </button>

              <button
                class="control skip"
                type="button"
                data-media-rewind
                aria-label="Rewind 10 seconds"
                title="Rewind 10s (J / ←)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                  <text x="12" y="15.2" text-anchor="middle" class="skip-num">10</text>
                </svg>
              </button>

              <button
                class="control skip"
                type="button"
                data-media-forward
                aria-label="Forward 10 seconds"
                title="Forward 10s (L / →)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                  <text x="12" y="15.2" text-anchor="middle" class="skip-num">10</text>
                </svg>
              </button>

              <div class="volume">
                <button
                  class="control mute"
                  type="button"
                  data-media-mute
                  aria-label="Mute video"
                  title="Mute (M)"
                >
                  <svg
                    class="volume-icon volume-low"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
                  </svg>
                  <svg
                    class="volume-icon volume-mid"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
                    <path d="M16 9a5 5 0 0 1 0 6" />
                  </svg>
                  <svg
                    class="volume-icon volume-high"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
                    <path d="M16 9a5 5 0 0 1 0 6" />
                    <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
                  </svg>
                  <svg
                    class="volume-icon muted"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
                    <line x1="22" x2="16" y1="9" y2="15" />
                    <line x1="16" x2="22" y1="9" y2="15" />
                  </svg>
                </button>
                <input
                  class="range"
                  data-media-volume
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value="1"
                  aria-label="Volume"
                />
              </div>

              <div class="time" aria-live="off">
                <span data-media-current>0:00</span>
                <span aria-hidden="true" class="time-sep">/</span>
                <span data-media-duration>0:00</span>
              </div>

              <div class="speed" data-media-speed>
                <button
                  class="control speed-toggle"
                  type="button"
                  data-media-speed-toggle
                  aria-label="Playback settings"
                  aria-expanded="false"
                  title="Speed & loop"
                >
                  <span data-media-speed-label>{defaultSpeed()}x</span>
                </button>
                <div class="speed-menu" data-media-speed-menu hidden>
                  <button type="button" data-media-speed-option data-speed="0.75">
                    0.75x
                  </button>
                  <button type="button" data-media-speed-option data-speed="1">
                    1x
                  </button>
                  <button type="button" data-media-speed-option data-speed="1.25">
                    1.25x
                  </button>
                  <button type="button" data-media-speed-option data-speed="1.5">
                    1.5x
                  </button>
                  <button type="button" data-media-speed-option data-speed="1.75">
                    1.75x
                  </button>
                  <button type="button" data-media-speed-option data-speed="2">
                    2x
                  </button>
                  <span class="speed-divider" aria-hidden="true" />
                  <button
                    type="button"
                    data-media-loop-toggle
                    aria-pressed="false"
                    title="Toggle loop"
                  >
                    Loop
                  </button>
                </div>
              </div>

              <button
                class="control pip"
                type="button"
                data-media-pip
                aria-label="Enter picture in picture"
                title="Picture in Picture"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4" />
                  <rect width="10" height="7" x="12" y="13" rx="2" />
                </svg>
              </button>

              <button
                class="control full"
                type="button"
                data-media-fullscreen
                aria-label="Enter fullscreen"
                title="Fullscreen (F)"
              >
                <svg class="enter" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                  <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                  <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                  <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                </svg>
                <svg class="exit" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />
                </svg>
              </button>
            </div>
          </div>

          <ul class="chapters" hidden>
            {chapters().map((chapter) => (
              <li
                data-media-chapter
                data-start={String(chapter.start)}
                data-title={chapter.title}
              />
            ))}
          </ul>
        </section>
      </div>
    </div>
  )

  return (
    <Show
      when={!isInline()}
      fallback={playerMarkup(true)}
    >
      <button
        ref={(el) => {
          triggerRef = el
        }}
        type="button"
        data-media-01-open={playerId()}
        aria-haspopup="dialog"
        aria-expanded="false"
        class={props.hideTrigger ? 'sr-only' : undefined}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="lucide lucide-video-icon lucide-video"
        >
          <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
          <rect x="2" y="6" width="14" height="12" rx="2" />
        </svg>
        {triggerLabel()}
      </button>

      <Portal mount={document.body}>
        {playerMarkup(false)}
      </Portal>
    </Show>
  )
}
