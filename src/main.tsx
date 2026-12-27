/* @refresh reload */
import { render } from '@solidjs/web'
import './core/registry.js'      // ① Core Registry (exposes window.App) — kept for compatibility
import './core/shell.tsx'        // ② Shell (exports bootstrap, renders dynamic Router)
import './core/player.js'        // ③ Media Player Logic

import App from './App'            // ④ Fallback App (hardcoded routes as backup)
import './styles/app.css'

const root = document.getElementById('root')
if (root === null) {
  throw new Error('Root element #root not found in index.html')
}

// Bootstrap runs the dynamic manifest loader, then renders the Shell (dynamic Router).
// If manifest loading fails, fall back to the hardcoded App.tsx routes.
window.App.bootstrap()
  .then(() => {
    // Shell.tsx already rendered itself; nothing to do here.
    console.log('[Core] Bootstrap complete — dynamic routes active.')
  })
  .catch((err) => {
    console.error("Bootstrap failed, falling back to hardcoded routes:", err)
    render(() => <App />, root)
  })