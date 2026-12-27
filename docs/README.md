# Project Delta

## What it is

Project Delta is a closed-source learning assistant built on a SolidJS shell, with an open community-customizable layer driven by a `manifest.json`. The core (routing, registry, media engine) ships as compiled code; the UI, pages, components, theme, and media providers are authored by the community as plain JS/CSS/HTML loaded at runtime.

## Why closed-source core + community-customizable layer

- Core stays small, tested, and performance-stable (SolidJS fine-grained reactivity, no VDOM).
- UI/branding/content can be changed without rebuilding the core.
- Community overrides are reversible: the core is never mutated; a bad override is just removed from the manifest.
- Trust boundary is explicit: core code runs first, community code runs only after bootstrap.

## Architecture (text)

```
index.html
  -> src/main.tsx
      -> imports src/core/registry.js   (creates window.App)
      -> imports src/core/shell.tsx    (bootstrap, dynamic router)
      -> imports src/core/player.js    (media engine + HLS provider)
      -> imports src/App.tsx           (fallback hardcoded routes)
      -> window.App.bootstrap()
           -> src/core/loader.js bootstrap()
                -> fetch /custom/manifest.json
                -> inject theme CSS
                -> normalize routes (routes[] or legacy route/page)
                -> dynamic import manifest.files[]
           -> shell.tsx sets routes signal
           -> render Shell (DynamicPage per route)
```

## How to run

- Dev: `npm run dev` (Vite on port 3000).
- Build: `npm run build`.
- Type check: `npm run lint` (`tsc --noEmit`).

## How the community layer works

1. Author JS files that call `window.App.register(name, componentFn)`. Components use `window.App.html` tagged template literals (solid-js/html style).
2. List those files in `manifest.files` so the loader imports them.
3. Map routes to registered component names in `manifest.routes`.
4. Set `manifest.theme` to a CSS file with design tokens.
5. Optionally add `overrides` to replace core components/pages.

## Security / trust model

- Core boots first and exposes a minimal `window.App` API. Community code cannot redefine core internals; it can only register components/providers.
- Manifest is fetched from a fixed path (`/custom/manifest.json`); changing the source requires rebuilding.
- Community components are UI-only functions returning nodes; they do not get direct access to core modules.
- If manifest loading fails, the shell falls back to hardcoded routes (`src/App.tsx`) — the app never hard-crashes on a bad manifest.
- Provider contract is fixed (`{ play, pause, seek, subscribe, dispose, snapshot }`); unknown providers are ignored with a console error.