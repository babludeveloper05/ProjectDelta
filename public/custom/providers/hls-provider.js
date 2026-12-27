// HLS Provider — Customizable media provider logic
// ------------------------------------------------------------
// This module implements the HLS provider using hls.js.
// It follows the provider contract: { play, pause, seek, subscribe, dispose, snapshot }.
// It can be registered via App.Media.registerProvider('hls', logic) or
// imported directly and passed to App.Player.setProvider('hls', options).
//
// The provider is UI-less — it only controls the video element and emits
// reactive events. UI rendering is the responsibility of the app layer.

import { createSignal, createEffect } from 'solid-js'

/**
 * Create an HLS provider logic object.
 * @param options - object with at least { video } — the HTMLVideoElement to bind to
 * @returns { object } player API { play, pause, seek, subscribe, dispose, snapshot }
 */
export function createHlsProvider(options = {}) {
  const { video } = options

  if (!video || !(video instanceof HTMLVideoElement)) {
    console.error('[HLS Provider] No valid video element provided')
    return {
      play: () => { console.error('[HLS Provider] No video element') },
      pause: () => { console.error('[HLS Provider] No video element') },
      seek: () => { console.error('[HLS Provider] No video element') },
      subscribe: () => { /* no-op */ },
      dispose: () => { /* no-op */ },
      snapshot: () => ({ state: 'idle', currentTime: 0, duration: 0, rate: 1 }),
    }
  }

  // hls.js availability check
  const Hls = window.Hls
  if (!Hls) {
    console.warn('[HLS Provider] hls.js not loaded — provider will be a no-op stub')
    return {
      play: () => { console.warn('[HLS Provider] hls.js not available') },
      pause: () => { console.warn('[HLS Provider] hls.js not available') },
      seek: () => { console.warn('[HLS Provider] hls.js not available') },
      subscribe: () => { /* no-op */ },
      dispose: () => { /* no-op */ },
      snapshot: () => ({ state: 'idle', currentTime: 0, duration: 0, rate: 1 }),
    }
  }

  // Reactive state signals (Solid.js — UI-less, signals for consumers)
  let _state = 'idle' // idle | playing | paused | ended
  let _currentTime = createSignal(0)
  let _duration = createSignal(0)
  let _rate = createSignal(1)

  // hls.js instance
  let hls = null
  let _isInitialized = createSignal(false)

  // Attach hls.js to the video element
  if (Hls.isSupported()) {
    hls = new Hls()

    // Support both src attribute and data-hls-src for manifest URL
    const manifestSrc = video.getAttribute('data-hls-src') || video.src
    if (manifestSrc) {
      hls.loadSource(manifestSrc)
    }
    hls.attachMedia(video)

    // Reactive listeners
    hls.on('initialized', () => {
      _isInitialized.value = true
      const dur = Math.round(hls.media.duration)
      _duration.value = dur
    })

    hls.on('timeupdate', (event, data) => {
      _currentTime.value = Math.round(data.currentTime)
      _state = data.currentTime > 0 && !video.paused ? 'playing' : 'paused'
    })

    hls.on('durationchange', () => {
      const dur = Math.round(hls.media.duration)
      _duration.value = dur
    })

    hls.on('error', (event, data) => {
      console.error('[HLS Provider] hls.js error:', data)
      _state = 'error'
    })
  }

  // -----------------------------------------------------
  // Provider API — UI-less methods
  // -----------------------------------------------------

  const play = () => {
    if (_isInitialized.value && video) {
      video.play().then(() => {
        _state = 'playing'
      }).catch((e) => {
        console.warn('[HLS Provider] play() failed:', e)
      })
    }
  }

  const pause = () => {
    if (video) {
      video.pause()
      _state = 'paused'
    }
  }

  const seek = (toSec) => {
    if (_isInitialized.value && video) {
      video.currentTime = toSec
      _currentTime.value = toSec
    }
  }

  const subscribe = (cb) => {
    // Create a Solid effect that subscribes to the latest state
    const cleanup = createEffect(() => {
      cb({
        state: _state,
        currentTime: _currentTime.value,
        duration: _duration.value,
        rate: _rate.value,
      })
    })
    // Return an unsubscribe function
    return () => {
      cleanup.destroy()
    }
  }

  const dispose = () => {
    if (hls) {
      hls.detachMedia()
      hls.destroy()
      hls = null
    }
    _isInitialized.value = false
    _currentTime.value = 0
    _duration.value = 0
    _rate.value = 1
    _state = 'idle'
  }

  const snapshot = () => ({
    state: _state,
    currentTime: _currentTime.value,
    duration: _duration.value,
    rate: _rate.value,
  })

  // -----------------------------------------------------
  // Expose the provider object
  // -----------------------------------------------------

  return {
    play,
    pause,
    seek,
    subscribe,
    dispose,
    snapshot,
  }
}

// -----------------------------------------------------
// Auto-registration for the App.Media / App.Player system
// -----------------------------------------------------

/**
 * Register this HLS provider with the global player / media system.
 * This makes it available as App.Media.registerProvider('hls', createHlsProvider)
 * or via App.Player.setProvider('hls', options).
 *
 * Typical bootstrap (e.g. in src/core/shell.js or an app entry point):
 *   import { createHlsProvider } from '/src/custom/providers/hls-provider.js'
 *   const video = document.querySelector('video')
 *   if (window.Hls) {
 *     // Register with the player core
 *     import('/src/core/player.js').then(mod => {
 *       mod.setProvider('hls', { video })
 *     })
 *   }
 */
export const registerHlsProvider = () => {
  // This module auto-registers itself via the export in player.js
  // but we also expose it here for explicit use.
  console.log('[HLS Provider] registerHlsProvider called — provider logic ready')
}

// Export the factory so it can be passed to registerProvider
export default createHlsProvider
