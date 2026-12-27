# Media Provider Guide

## Core vs community ownership split

- Core owns: HLS/MP4/IPFS engine, transport controls, ARIA, keyboard, PiP/fullscreen/captions, buffering/error states, reactive player state (`App.Player`).
- Community owns: skins/themes, control-bar layout, visualizations, chapter UI, playlist, branding overlays.
- Rule: community may restyle but cannot remove core a11y controls.

## Provider contract

Every provider factory returns an object with:
- `play()` — start playback
- `pause()` — pause
- `seek(toSec)` — seek to seconds
- `subscribe(cb)` — subscribe to state changes; cb receives `{state, currentTime, duration, rate}`; returns unsubscribe
- `dispose()` — teardown
- `snapshot()` — returns `{state, currentTime, duration, rate}`

## How to register a provider

Via core Player:
```js
import { registerProvider, setProvider } from "/src/core/player.js"
registerProvider("mp4", createMp4Provider)
setProvider("mp4", { video })
```

Via App.Media (community-facing):
```js
window.App.Media.registerProvider("mp4", createMp4Provider)
```

HLS is built-in: `registerProvider('hls', createHlsProvider)` runs in `src/core/player.js`, and `src/custom/providers/hls-provider.js` exports `createHlsProvider`.

## MP4 example

```js
function createMp4Provider({ video }) {
  let _state = "idle"
  return {
    play() { video.play(); _state = "playing" },
    pause() { video.pause(); _state = "paused" },
    seek(toSec) { video.currentTime = toSec },
    subscribe(cb) { /* wire video events */ },
    dispose() { /* remove listeners */ },
    snapshot() { return { state: _state, currentTime: video.currentTime, duration: video.duration, rate: 1 } }
  }
}
```

## Custom provider example

Any object matching the contract works — e.g. a mock or IPFS/P2P provider. Register with a unique type string.

## Capability / limits

- Providers are UI-less: they control a media element and emit state; they never render UI.
- Unknown types passed to `setProvider` log an error and do nothing.
- `App.Player` reflects only the active provider; switching providers requires `dispose()` of the previous.
- Community cannot bypass the contract; core calls only the six methods.