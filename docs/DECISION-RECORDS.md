# Decision Records

## ADR 1 — Manifest-driven zero-hardcoding shell
**Context:** UI routes/components/styles were being hardcoded, blocking community customization.
**Decision:** All routes, components, and styles are driven by `manifest.json`; loader normalizes and imports.
**Consequences:** Community can add pages without touching core; core stays stable; manifest schema must be versioned.

## ADR 2 — Registry + `App` global
**Context:** Community JS needs a stable entry point to register components.
**Decision:** Expose `window.App` with `register/get/html` and a reactive registry in `src/core/shell.tsx` (and `src/core/registry.js` for compat).
**Consequences:** Stable contract; registry replacement semantics enable overrides; API changes break community components.

## ADR 3 — solid-js/html template literal community components
**Context:** Community authors need declarative markup without a build step.
**Decision:** Components use `window.App.html` tagged templates (solid-js/html style), registered as functions.
**Consequences:** No VDOM overhead; authors must avoid body-level reactive reads (SolidJS 2 components run once).

## ADR 4 — Media provider registry
**Context:** Media support must be extensible (HLS, MP4, IPFS) without core changes.
**Decision:** Fixed provider contract `{play,pause,seek,subscribe,dispose,snapshot}` registered via `App.Media.registerProvider`; core owns engine + a11y, community owns skins.
**Consequences:** Providers are interchangeable; unknown types are rejected; community cannot remove core a11y controls.

## ADR 5 — Fallback to hardcoded routes
**Context:** A bad manifest would otherwise crash the app.
**Decision:** `main.tsx` calls `window.App.bootstrap()` and, on failure, renders the hardcoded `src/App.tsx`.
**Consequences:** App always boots; manifest errors are non-fatal; two code paths to maintain.