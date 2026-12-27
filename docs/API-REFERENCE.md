# API Reference

## `window.App`

### `register(name, component)`
Registers a community component under `name`. Component is a function returning a node (typically via `App.html`).

### `get(name)`
Returns the registered component for `name` from the reactive registry.

### `html`
Tagged template literal (solid-js/html style) for declarative markup in community components.

### `bootstrap()`
Async. Fetches manifest, injects theme, normalizes routes, imports files, sets routes signal, renders Shell. Exposed on `window.App.bootstrap` by `src/core/shell.tsx`. Returns the manifest.

### `Media`
- `Media.registry` — `Map` of provider type → logic factory.
- `Media.registerProvider(type, logic)` — register a provider factory.
- `Media.getProvider(type)` — return factory for `type`.

### `Player` (via `src/core/player.js`, exposed as `App.Player`)
- `state`, `currentTime`, `duration`, `rate` — getters.
- `subscribe(cb)` — returns unsubscribe.
- `play()`, `pause()`, `seek(toSec)`, `snapshot()`, `dispose()`.

## Loader

`src/core/loader.js` exports `bootstrap()` (async). Fetches `/custom/manifest.json`, injects theme CSS, normalizes routes (supports legacy `route`/`page`), imports `manifest.files` in parallel, returns normalized manifest.

## Manifest schema

See COMMUNITY-GUIDE.md. Types: `routes: {path: string, component: string}[]`, `theme?: string`, `files?: string[]`, `overrides?: Record<string,string>`, legacy `route?: string`, `page?: string`.<|end|><|start|>Write to=assistant<|channel|>analysis <|constrain|>xml<|message|><rfl:parameter name="file_path">
/home/samu/Downloads/ProjectDelta/docs/DECISION-RECORDS.md