// Core reactive media player logic (UI-less)
// ------------------------------------------------------------
// App.Media.registerProvider(type, logic) — register a provider by type.
// App.Player   — expose play(), pause(), seek() and snapshot.
// Providers return { play(), pause(), seek(), subscribe(), dispose(), snapshot() }.

import { createSignal, createEffect } from 'solid-js'

/**
 * Registry of provider logics indexed by type string.
 * Each entry is a factory: (options) => { play, pause, seek, subscribe, dispose, snapshot }
 */
const providerRegistry = new Map()

/**
 * Active provider instance (the one currently in use).
 * Starts with no provider; UI or initialization sets it.
 */
let activeProvider = null

/**
 * Reactive player state — Solid.js signals so consumers can `on` or `watch`
 * without the player ever rendering UI itself.
 */
// State signals
let _state = 'idle' // idle | playing | paused | ended
let _currentTime = 0
let _duration = 0
let _rate = 1

// Expose as a reactive object (getters for Solid compatibility)
export const Player = {
  /** Current playback state */
  get state() { return _state },
  /** Current playback position in seconds */
  get currentTime() { return _currentTime },
  /** Total duration in seconds */
  get duration() { return _duration },
  /** Playback rate (1 = normal speed) */
  get rate() { return _rate },

  /** Subscribe to player events */
  subscribe(cb) {
    // Return unsubscribe function
    return createEffect(() => {
      cb({
        state: _state,
        currentTime: _currentTime,
        duration: _duration,
        rate: _rate,
      })
    })
  },

  /** Play */
  play() {
    if (!activeProvider) {
      console.warn('[Player] No provider registered — cannot play')
      return
    }
    activeProvider.play()
    _state = 'playing'
  },

  /** Pause */
  pause() {
    if (!activeProvider) {
      console.warn('[Player] No provider registered — cannot pause')
      return
    }
    activeProvider.pause()
    _state = 'paused'
  },

  /** Seek to a position in seconds */
  seek(toSec) {
    if (!activeProvider) {
      console.warn('[Player] No provider registered — cannot seek')
      return
    }
    activeProvider.seek(toSec)
    _currentTime = toSec
  },

  /** Get current snapshot */
  snapshot() {
    return { state: _state, currentTime: _currentTime, duration: _duration, rate: _rate }
  },

  /** Dispose active provider */
  dispose() {
    if (activeProvider && activeProvider.dispose) {
      activeProvider.dispose()
    }
    activeProvider = null
    _state = 'idle'
    _currentTime = 0
    _duration = 0
    _rate = 1
  },
}

/**
 * Register a provider by type name.
 * @param type — string identifier (e.g. 'hls', 'dash', 'mock')
 * @param logic — factory function: (options) => { play, pause, seek, subscribe, dispose, snapshot }
 */
export function registerProvider(type, logic) {
  providerRegistry.set(type, logic)
  // Also register with the App.Media subsystem if window.App is available
  if (window.App && window.App.Media) {
    window.App.Media.registerProvider(type, logic)
  }
  console.log(`[Player] Registered provider: ${type}`)
}

/**
 * Set the active provider by type name.
 * @param type — registered provider type
 * @param options — optional options passed to the provider logic factory
 */
export function setProvider(type, options) {
  const factory = providerRegistry.get(type)
  if (!factory) {
    console.error(`[Player] Unknown provider type: ${type}`)
    return
  }
  activeProvider = factory(options || {})
  // Also register with the App.Media subsystem if window.App is available
  if (window.App && window.App.Media) {
    window.App.Media.registerProvider(type, factory)
  }
  console.log(`[Player] Active provider set: ${type}`)
}

// ---------------------------------------------------------------------------
// Default HLS provider implementation (uses hls.js)
// ---------------------------------------------------------------------------

/**
 * Default HLS provider.
 * Creates an hls.js instance bound to a video element.
 * Returns the player API object { play, pause, seek, subscribe, dispose, snapshot }.
 *
 * Usage (in a UI component or app bootstrap):
 *   import { setProvider } from '/src/core/player.js'
 *   import hls from 'hls.js'
 *   const video = document.querySelector('video')
 *   if (hls.isSupportedType('video/mp4')) {
 *     setProvider('hls', { video })
 *   }
 */
export function createHlsProvider({ video }) {
  if (!window.Hls) {
    console.warn('[HLS] hls.js not loaded — cannot create HLS provider')
    return {
      play: () => { console.warn('[HLS] hls.js not available') },
      pause: () => { console.warn('[HLS] hls.js not available') },
      seek: () => { console.warn('[HLS] hls.js not available') },
      subscribe: () => { /* no-op */ },
      dispose: () => { /* no-op */ },
      snapshot: () => ({ state: 'idle', currentTime: 0, duration: 0, rate: 1 }),
    }
  }

  if (!video) {
    console.error('[HLS] No video element provided for HLS provider')
    return {
      play: () => { console.error('[HLS] No video element') },
      pause: () => { console.error('[HLS] No video element') },
      seek: () => { console.error('[HLS] No video element') },
      subscribe: () => { /* no-op */ },
      dispose: () => { /* no-op */ },
      snapshot: () => ({ state: 'idle', currentTime: 0, duration: 0, rate: 1 }),
    }
  }

  let hls = null
  let _currentHlsDuration = 0
  let _hasInitialized = false

  // Attach hls.js to the video element if not already attached
  if (window.Hls.isSupported()) {
    hls = new window.Hls()
    hls.loadSource(video.getAttribute('data-hls-src') || video.src)
    hls.attachMedia(video)

    hls.on('initialized', () => {
      _hasInitialized = true
      _currentHlsDuration = Math.round(hls.media.duration)
      Player.duration = _currentHlsDuration
    })

    hls.on('timeupdate', (event, data) => {
      _currentTime = Math.round(data.currentTime)
      Player.currentTime = _currentTime
    })

    hls.on('durationchange', () => {
      _currentHlsDuration = Math.round(hls.media.duration)
      Player.duration = _currentHlsDuration
    })

    hls.on('error', (event, data) => {
      console.error('[HLS] hls.js error:', data)
    })
  }

  return {
    play() {
      if (hls && _hasInitialized) {
        video.play().catch(() => { /* ignore play errors */ })
        _state = 'playing'
      }
    },
    pause() {
      if (hls) {
        video.pause()
        _state = 'paused'
      }
    },
    seek(toSec) {
      if (hls && _hasInitialized) {
        video.currentTime = toSec
        _currentTime = toSec
      }
    },
    subscribe(cb) {
      // Return unsubscribe
      return createEffect(() => {
        cb({
          state: _state,
          currentTime: _currentTime,
          duration: _duration,
          rate: _rate,
        })
      })
    },
    dispose() {
      if (hls) {
        hls.detachMedia()
        hls.destroy()
        hls = null
      }
      _hasInitialized = false
      _currentTime = 0
      _duration = 0
      _rate = 1
      _state = 'idle'
    },
    snapshot() {
      return { state: _state, currentTime: _currentTime, duration: _duration, rate: _rate }
    },
  }
}

// Export the HLS provider factory so it can be registered via registerProvider('hls', createHlsProvider)
// This also bridges into the window.App.Media subsystem
registerProvider('hls', createHlsProvider)

// Export the core player API
export default Player

// Export the registry integration helper for core shell coordination
export { providerRegistry, activeProvider }

// Export the Media subsystem bridge — makes registerProvider available as App.Media.registerProvider
export const Media = window.App?.Media || { registerProvider }
