## Zadanie
Design the complete visual identity, component library, and UX for the entire Project Delta application — a SolidJS 2 closed-source learning assistant with a community-customizable manifest-driven shell.

## Decyzje Architektoniczne
- Closed-source core (SolidJS shell) + open community layer (HTML/CSS/JS via manifest)
- Zero hardcoding: all routes, components, styles driven by `manifest.json`
- Near-native performance: fine-grained reactivity, no VDOM
- Community can override any component, page, or theme via registry

## Stack Technologiczny
- Frontend: SolidJS 2, @solidjs/router, TailwindCSS v4, hls.js
- Build: Vite 8, TypeScript
- Design: CSS variables + Tailwind tokens, dark-first monochrome aesthetic
- Media: HLS (M3U8), MP4, WebM, IPFS/P2P

## Known Risks
- Community components may break if registry API changes
- Performance with large community bundles unknown
- Accessibility (WCAG 2.1 AA) not yet audited
- Design must work across all community overrides

## Open Questions
- Should the design system be fully token-based or allow inline overrides?
- What is the primary accent color for the closed-source shell?
- How should the media player UI be split between core and community?

## RESEARCH COMPLETE (Phase 0) — GO

### Researcher UX Findings (a85d4e0ccf6774fe6)
- **Accent color:** `#5B8DEF` (ice blue) — verified 7.6:1 vs `#0A0A0B`, 6.9:1 vs `#18181B`
- **Palette:** bg `#0A0A0B`, elevated `#18181B`, hover `#27272A`, border `#3F3F46`, text `#F4F4F5`, muted `#A1A1AA`, subtle `#71717A`
- **Accent states:** hover `#7AA8F5`; success `#34D399` (8.9:1), warning `#FBBF24` (10.5:1), danger `#F87171` (6.4:1)
- **Typography:** Inter (UI/body) + Geist Mono (data/code), base 16px, scale 1.25
- **Spacing:** 8px grid, 4px micro half-step
- **Mood board:** Vercel, Linear, GitHub dark, Raycast, Arc, Stripe docs dark
- **Media player split:** Core = HLS/MP4/IPFS engine + transport controls + ARIA + keyboard + PiP/fullscreen/captions + buffering/error states. Community = skins/themes, control-bar layout, visualizations, chapter UI, playlist, branding overlays. Rule: community may restyle but cannot remove core a11y controls.
- **Journey:** launch → discover → preview → apply → override → rollback → contribute. Every override reversible/previewable; core never mutated.
- **WCAG 2.1 AA:** 4.5:1 normal text, 3:1 large text/non-text UI, 44×44 touch targets, prefers-reduced-motion removes motion (not just slows), forced-colors tested.
- **Flags:** `#5B8DEF` fails on white — use `#2563EB` for light mode. Community overrides can break a11y → require capability flags + automated contrast CI check.

### Researcher Docs Findings (aaab9030b49936c95)
- **Tailwind v4:** `@theme` tokens map to utilities AND `:root` custom props; use `@theme inline` for chained tokens; `@theme static` forces emission for JS-referenced tokens. Reset via `--color-*: initial;`.
- **SolidJS 2 reactivity:** components run once; only tracking scopes re-run. Body reads are one-time snapshots (dev warns) — CRITICAL for community-authored components. Use `createSignal`, updater form `setX(n => n+1)`, `createMemo` for equality boundaries, `createEffect` for side effects with cleanup. Module-scope state unsafe for SSR; use context.
- **hls.js:** use `ref` on `<video>`, `onMount` init (`Hls.isSupported()` → `loadSource`/`attachMedia`, `onCleanup` → `hls.destroy()`), `createEffect` to react to `props.src` via `hls.loadSource` (no remount). Safari native HLS fallback required. MSE-only in some browsers.
- **Manifest schema:** no native Solid standard — recommended hybrid: extend solid-ui registry entry shape (name, type, files, dependencies, tailwind/cssVars/css/envVars) with `overrides` map (component name → entry id/path), version-pinned URLs, and `component` field; validate with zod 4 (already in deps). `<Dynamic>` is the runtime substitution primitive.
- **Two-layer tokens:** palette (what it is) → semantic (role). Components consume only semantic tokens. Use OKLCH for perceptual uniformity. Set `color-scheme` on `:root`/`html`.
- **Version matrix:** solid-js 2.0.5, @solidjs/web 2.0.5, @solidjs/router 2.0.1, @solidjs/vite-plugin 3.0.1, tailwindcss 4.3.3, @tailwindcss/vite 4.3.3, vite 8.3.0, typescript 7.0.2, hls.js 1.7.5, zod 4.6.7, clsx 2.1.1, tailwind-merge 3.7.3.
- **Flags:** (a) define/version manifest schema before shipping community layer; (b) lint rule for body-level reactive reads in community components; (c) implement both MSE and native HLS paths; (d) WCAG contrast audit before release; (e) module-scope state forbidden — community must use context.

### Consensus
- **GO for Phase 1 (Design).** Dark-first monochrome + `#5B8DEF` accent + Inter/Geist Mono + 8px grid. Zero-hardcoding registry with versioned manifest schema.