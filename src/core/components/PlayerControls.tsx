import { createEffect, createSignal, onCleanup } from "solid-js";
import { JSX } from "@solidjs/web";

const App = (window as any).App;
const Player = App?.Player;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export interface PlayerControlsProps {
  /** The video element to control. Falls back to the first <video> in the document. */
  video?: HTMLVideoElement;
  /** Accessible label for the control group. */
  "aria-label"?: string;
  /** Extra Tailwind classes. */
  class?: string;
}

export default function PlayerControls(props: PlayerControlsProps) {
  const [state, setState] = createSignal<"idle" | "playing" | "paused" | "ended">("idle");
  const [currentTime, setCurrentTime] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [volume, setVolume] = createSignal(1);
  const [seeking, setSeeking] = createSignal(false);
  const [muted, setMuted] = createSignal(false);

  const label = props["aria-label"] ?? "Media player controls";

  const getVideo = (): HTMLVideoElement | null =>
    (props.video as HTMLVideoElement | undefined) ??
    (document.querySelector("video") as HTMLVideoElement | null);

  const pressed = (v: boolean | undefined) => (v ? "true" : "false");

  // Keep UI in sync with the core Player (which delegates to the active provider:
  // MSE/hls.js or native HLS — the UI never touches hls.js directly).
  const unsub = Player?.subscribe((snap: any) => {
    setState(snap.state);
    if (Number.isFinite(snap.duration)) setDuration(snap.duration);
  });
  onCleanup(() => unsub?.());

  const syncFromVideo = () => {
    const v = getVideo();
    if (!v) return;
    setCurrentTime(v.currentTime);
    if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration);
    setState(v.ended ? "ended" : v.paused ? "paused" : "playing");
    setVolume(v.volume);
    setMuted(v.muted);
  };

  const togglePlayPause = () => {
    if (!Player) return;
    if (state() === "playing") Player.pause();
    else Player.play();
  };

  const doSeek = (toSec: number) => {
    const v = getVideo();
    const clamped = Math.max(0, Math.min(duration() || 0, toSec));
    setSeeking(true);
    setCurrentTime(clamped);
    if (Player) {
      Player.seek(clamped); // delegates to active provider (MSE or native)
    } else if (v) {
      v.currentTime = clamped;
    }
    setSeeking(false);
  };

  const skip = (delta: number) => {
    doSeek(Math.max(0, Math.min(duration() || 0, currentTime() + delta)));
  };

  const setVolumeLevel = (level: number) => {
    const v = getVideo();
    const clamped = Math.max(0, Math.min(1, level));
    setVolume(clamped);
    if (v) v.volume = clamped;
    setMuted(clamped === 0);
  };

  const toggleMute = () => {
    const v = getVideo();
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  // --- seek drag state ---
  let trackEl: HTMLDivElement | null = null;
  let onMove: ((e: MouseEvent) => void) | null = null;
  let onUp: (() => void) | null = null;
  let teardown: (() => void) | null = null;

  const attachVideo = () => {
    const v = getVideo();
    if (!v || teardown) return;
    syncFromVideo();

    const onTime = () => { if (!seeking()) syncFromVideo(); };
    const onPlaying = () => setState("playing");
    const onPause = () => setState("paused");
    const onEnded = () => setState("ended");
    const onDurChange = syncFromVideo;

    v.addEventListener("timeupdate", onTime, { passive: true });
    v.addEventListener("playing", onPlaying);
    v.addEventListener("pause", onPause);
    v.addEventListener("ended", onEnded);
    v.addEventListener("durationchange", onDurChange);

    // Keyboard shortcuts (space, arrows, m)
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const isTextInput =
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          (active as HTMLElement).isContentEditable);
      if (isTextInput) return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          togglePlayPause();
          break;
        case "ArrowLeft":
          e.preventDefault();
          skip(-5);
          break;
        case "ArrowRight":
          e.preventDefault();
          skip(5);
          break;
        case "ArrowUp":
          e.preventDefault();
          setVolumeLevel(Math.min(1, volume() + 0.1));
          break;
        case "ArrowDown":
          e.preventDefault();
          setVolumeLevel(Math.max(0, volume() - 0.1));
          break;
        case "m":
        case "M":
          e.preventDefault();
          toggleMute();
          break;
      }
    };
    document.addEventListener("keydown", onKey);

    // Seek bar mousedown (click/drag)
    const startSeek = (clientX: number) => {
      if (!trackEl) return;
      const rect = trackEl.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      doSeek(pct * (duration() || 0));
    };

    const onTrackMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      setSeeking(true);
      startSeek(e.clientX);
      onMove = (ev: MouseEvent) => {
        setSeeking(true);
        startSeek(ev.clientX);
      };
      onUp = () => {
        document.removeEventListener("mousemove", onMove!);
        document.removeEventListener("mouseup", onUp!);
        onMove = null;
        onUp = null;
        setSeeking(false);
      };
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    };
    trackEl?.addEventListener("mousedown", onTrackMouseDown);

    teardown = () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("playing", onPlaying);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("ended", onEnded);
      v.removeEventListener("durationchange", onDurChange);
      document.removeEventListener("keydown", onKey);
      trackEl?.removeEventListener("mousedown", onTrackMouseDown);
      if (onMove) document.removeEventListener("mousemove", onMove);
      if (onUp) document.removeEventListener("mouseup", onUp);
    };
  };

  const setTrackRef = (el: HTMLDivElement | null) => {
    trackEl = el;
  };

  attachVideo();

  onCleanup(() => {
    teardown?.();
    unsub?.();
  });

  const isPlaying = state() === "playing";
  const dur = duration() || 0;
  const pct = dur > 0 ? (currentTime() / dur) * 100 : 0;

  return (
    <div
      role="group"
      aria-label={label}
      class={`media-player-controls flex flex-col gap-2 ${props.class ?? ""}`}
    >
      {/* Video surface slot — caller places <video> here or passes it via the `video` prop. */}
      <div class="video-surface relative w-full aspect-video bg-[#040406] rounded-lg overflow-hidden">
        <slot />
      </div>

      <div class="controls flex items-center justify-between gap-2 px-2 py-1.5">
        {/* Play / pause */}
        <button
          onClick={togglePlayPause}
          aria-label={isPlaying ? "Pause" : "Play"}
          aria-pressed={pressed(isPlaying)}
          class="w-11 h-11 rounded-md flex items-center justify-center text-white transition-colors hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isPlaying ? (
            <svg
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="6" y="4" width="8" height="14" />
              <rect x="16" y="4" width="8" height="14" />
            </svg>
          ) : (
            <svg
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polygon points="5 3 19 12 5 21" />
            </svg>
          )}
        </button>

        {/* Seek bar */}
        <div class="seek-wrapper flex-1 min-w-0 flex flex-col gap-1">
          <div
            ref={setTrackRef}
            role="slider"
            aria-label="Seek"
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            tabindex={0}
            class="seek-track relative w-full h-1.5 rounded-full bg-white/[0.2] cursor-pointer touch-manipulation select-none"
          >
            <div
              class="seek-fill absolute left-0 top-0 h-full rounded-full bg-[var(--color-accent)] transition-transform duration-300 ease-linear"
              style={{ transform: `scaleX(${pct / 100})`, "transform-origin": "left" }}
            />
            <div
              class="seek-thumb absolute left-1/2 top-1/2 w-3 h-3 rounded-full bg-white shadow translate-x-[-50%] translate-y-[-50%]"
              style={{ left: `${pct}%` }}
              aria-hidden="true"
            />
          </div>
          <div class="times flex justify-between text-xs text-[var(--color-text-muted)] font-mono tabular-nums">
            <span>{formatTime(currentTime())}</span>
            <span>{formatTime(dur)}</span>
          </div>
        </div>

        {/* Volume */}
        <div class="volume flex items-center gap-2">
          <button
            onClick={toggleMute}
            aria-label={muted() ? "Unmute" : "Mute"}
            aria-pressed={pressed(muted())}
            class="w-9 h-9 rounded-md flex items-center justify-center text-[var(--color-text)] hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              {!muted() ? (
                <>
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                </>
              ) : (
                <>
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="8" y1="11" x2="12" y2="15" />
                </>
              )}
            </svg>
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume()}
            onInput={(e) => setVolumeLevel(Number((e.target as HTMLInputElement).value))}
            class="w-24 h-1 accent-[var(--color-accent)] cursor-pointer"
            aria-label="Volume"
          />
        </div>

        {/* Fullscreen */}
        <button
          onClick={() => {
            const v = getVideo();
            if (v?.requestFullscreen) v.requestFullscreen();
          }}
          aria-label="Fullscreen"
          class="w-9 h-9 rounded-md flex items-center justify-center text-[var(--color-text)] hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 3H5a2 2 0 0 0-2 2v3" />
            <path d="M21 18h-3a2 2 0 0 1-2-2v-3" />
            <path d="M3 16h3a2 2 0 0 0 2-2v-3" />
            <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        </button>
      </div>

      {/* Live region announcing playback state changes. */}
      <span class="sr-only" aria-live="polite" aria-atomic="true">
        {`Playback ${state()}. ${formatTime(currentTime())} of ${formatTime(dur)}.`}
      </span>

      <style>
        {`
          .media-player-controls .seek-track:focus-visible {
            outline: 2px solid var(--color-accent);
            outline-offset: 2px;
          }
          .media-player-controls .seek-thumb { transition: transform 0.12s ease; }
          .media-player-controls .seeking .seek-thumb,
          .media-player-controls .seek-track:focus-within .seek-thumb {
            transform: translate(-50%, -50%) scale(1.4);
          }
          .video-surface { min-height: 180px; }
          @media (max-width: 640px) {
            .media-player-controls .controls { flex-direction: column; align-items: stretch; gap: 8px; }
            .media-player-controls .seek-wrapper { order: 3; }
            .media-player-controls .volume { order: 4; }
          }
          @media (prefers-reduced-motion: reduce) {
            .media-player-controls .seek-fill,
            .media-player-controls .seek-thumb { transition: none !important; animation: none !important; }
            .media-player-controls * { transition-property: color, background-color, border-color, opacity !important; transition-duration: 0.001ms !important; }
          }
        `}
      </style>
    </div>
  );
}