# Ticket T-003: Media Player Logic & Providers
**Objective:** Create the media engine without a UI.

**Requirements:**
1. Implement a reactive player state (playing, currentTime, duration, etc.) in `App.Player`.
2. Create a provider registration system: `App.Media.registerProvider(type, logic)`.
3. Implement a default HLS provider using `hls.js`.
4. Expose `play()`, `pause()`, and `seek()` methods to the `App.Player` API.

**Output:** `src/core/player.js`, `src/custom/providers/hls-provider.js`
