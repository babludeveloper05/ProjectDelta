// Lightweight Web Audio feedback for game-like interactions (quest claims,
// focus start, tab switches). Fails silently when AudioContext is unavailable
// or muted.

let ctx: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) {
    try {
      ctx = new Ctor()
    } catch {
      return null
    }
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {})
  }
  return ctx
}

function playTone(freq: number, startOffsetSec: number, durationSec: number, gainPeak = 0.045): void {
  const audio = getContext()
  if (!audio) return
  try {
    const now = audio.currentTime + startOffsetSec
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.start(now)
    osc.stop(now + durationSec + 0.02)
  } catch {
    // Audio playback may be blocked prior to user gesture; ignore safely.
  }
}

export function playQuestClaimChime(enabled: boolean): void {
  if (!enabled) return
  playTone(523.25, 0, 0.14, 0.05) // C5
  playTone(659.25, 0.07, 0.16, 0.05) // E5
  playTone(783.99, 0.14, 0.24, 0.055) // G5
}

export function playXpPop(enabled: boolean): void {
  if (!enabled) return
  playTone(587.33, 0, 0.09, 0.035) // D5
  playTone(880, 0.055, 0.14, 0.04) // A5
}

export function playLevelUpFanfare(enabled: boolean): void {
  if (!enabled) return
  playTone(523.25, 0, 0.14, 0.05) // C5
  playTone(659.25, 0.08, 0.14, 0.05) // E5
  playTone(783.99, 0.16, 0.16, 0.055) // G5
  playTone(1046.5, 0.24, 0.3, 0.06) // C6
}

export function playActionTick(enabled: boolean): void {
  if (!enabled) return
  playTone(440, 0, 0.06, 0.025)
}

export function playBreakChime(enabled: boolean): void {
  if (!enabled) return
  playTone(659.25, 0, 0.14, 0.04) // E5
  playTone(523.25, 0.09, 0.2, 0.04) // C5
}

export function playPageFlip(enabled: boolean): void {
  if (!enabled) return
  const audio = getContext()
  if (!audio) return
  try {
    const duration = 0.14
    const sampleCount = Math.floor(audio.sampleRate * duration)
    const buffer = audio.createBuffer(1, sampleCount, audio.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i++) {
      // Softly shaped white noise burst for crisp tactile paper rustle
      const t = i / sampleCount
      const env = Math.sin(t * Math.PI) * Math.pow(1 - t, 0.7)
      data[i] = (Math.random() * 2 - 1) * env
    }
    const source = audio.createBufferSource()
    source.buffer = buffer
    const filter = audio.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1400, audio.currentTime)
    filter.frequency.exponentialRampToValueAtTime(620, audio.currentTime + duration)
    filter.Q.value = 0.85
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0.055, audio.currentTime)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(audio.destination)
    source.start()
  } catch {
    // Ignore audio errors safely prior to user gesture.
  }
}
