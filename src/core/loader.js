/**
 * Core Loader
 * Responsible for fetching the manifest and dynamically loading resources.
 * Supports both legacy (single route) and new (routes array) manifest formats.
 */

export async function bootstrap() {
  console.log("Bootstrap loader initialized.");

  try {
    // 1. Fetch the manifest
    const response = await fetch('/custom/manifest.json');
    if (!response.ok) {
      throw new Error(`Failed to load manifest: ${response.statusText}`);
    }
    const manifest = await response.json();

    // 2. Inject CSS theme
    if (manifest.theme) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = manifest.theme;
      document.head.appendChild(link);
    }

    // 3. Normalize routes: support both `routes` array and legacy `route`/`page` fields
    if (!manifest.routes && manifest.route && manifest.page) {
      manifest.routes = [{ path: manifest.route, component: manifest.page }];
    }
    if (!manifest.routes) {
      manifest.routes = [];
    }

    // 4. Dynamically import JS files (parallel)
    if (manifest.files && Array.isArray(manifest.files)) {
      await Promise.all(
        manifest.files.map(async (file) => {
          try {
            // Vite refuses to dynamically import files under /public, so fetch
            // the source and import it via a blob URL instead.
            const res = await fetch(file);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const code = await res.text();
            const blob = new Blob([code], { type: "text/javascript" });
            const url = URL.createObjectURL(blob);
            try {
              await import(/* @vite-ignore */ url);
              console.log(`Successfully loaded: ${file}`);
            } finally {
              URL.revokeObjectURL(url);
            }
          } catch (err) {
            console.error(`Failed to load file: ${file}`, err);
          }
        })
      );
    }

    // 5. Return normalized manifest
    return manifest;
  } catch (err) {
    console.error("Bootstrap process failed:", err);
    throw err;
  }
}