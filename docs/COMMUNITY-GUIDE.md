# Community Guide

## Add a page

1. Create `src/custom/pages/AboutPage.js`:
```js
window.App.register("AboutPage", (props) => {
  return window.App.html`
    <div class="min-h-screen bg-background text-foreground p-8">
      <h1 class="text-3xl font-bold">About</h1>
      <p class="text-muted-foreground">Community-authored page.</p>
    </div>
  `
})
```
2. Add the file to `manifest.files` and a route to `manifest.routes`:
```json
{ "path": "/about", "component": "AboutPage" }
```

## Add a component

```js
window.App.register("NavBar", (props) => {
  return window.App.html`
    <nav class="border-b border-white/[0.08] backdrop-blur-sm bg-background/80 sticky top-0 z-20">
      <a href="/">Home</a>
    </nav>
  `
})
```

## Override an existing component

Register a component with the same name as a core/community component; the registry's `set` semantics replace it. List the overriding file later in `manifest.files` so it wins.

## Change theme

Set `manifest.theme` to a CSS file path. The loader injects a `<link rel="stylesheet">` into `<head>`. Edit CSS variables in that file (see `src/custom/style.css`).

## Add a video provider

```js
window.App.Media.registerProvider("mp4", (options) => {
  const { video } = options
  return {
    play() { video.play() },
    pause() { video.pause() },
    seek(toSec) { video.currentTime = toSec },
    subscribe(cb) { /* emit state */ },
    dispose() { /* cleanup */ },
    snapshot() { return { state: "idle", currentTime: 0, duration: 0, rate: 1 } }
  }
})
```

## Manifest schema

```json
{
  "$schema": "delta.manifest/1",
  "routes": [
    { "path": "/", "component": "HomePage" }
  ],
  "theme": "/custom/style.css",
  "files": [
    "/custom/components/Navbar.js",
    "/custom/pages/HomePage.js"
  ],
  "overrides": {}
}
```

### Field table

| Field | Type | Required | Description |
|---|---|---|---|
| `$schema` | string | no | Schema identifier (e.g. `delta.manifest/1`). |
| `routes` | array of `{path, component}` | yes (or legacy `route`+`page`) | Dynamic routes. `path` is a URL path; `component` is a registered component name. |
| `routes[].path` | string | yes | URL path. |
| `routes[].component` | string | yes | Registered component name. |
| `theme` | string | no | Path to a CSS file injected into `<head>`. |
| `files` | string[] | no | JS files dynamically imported in parallel. Must call `window.App.register`. |
| `overrides` | object | no | Map of component name → entry id/path for overriding core components. |
| `route` (legacy) | string | no | Single route path; normalized to `routes`. |
| `page` (legacy) | string | no | Single component name; normalized to `routes`. |