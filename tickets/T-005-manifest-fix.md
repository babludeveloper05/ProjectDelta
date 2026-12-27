# Ticket T-005: Align Manifest Format Between Loader and Shell
**Objective:** Fix the mismatch between the manifest.json format produced by the community (T-004) and the format expected by the core shell (T-001).

**Problem:**
- Agent_UI (T-004) created `manifest.json` with:
  ```json
  { "route": "/", "page": "HomePage", "theme": "/custom/style.css", "files": [...] }
  ```
- Agent_Shell (T-001) expects:
  ```json
  { "routes": [{ "path": "/", "component": "HomePage" }], "theme": "/custom/style.css", "files": [...] }
  ```

**Requirements:**
1. Update `src/custom/manifest.json` to use the `routes` array format.
2. Update `src/core/loader.js` to handle both formats gracefully (backward compat).
3. Update `src/core/shell.tsx` to map `manifest.routes` to the routes signal.
4. Ensure `HomePage.js` registers itself as `HomePage` via `window.App.register("HomePage", ...)`.

**Output:** Updated `manifest.json`, `loader.js`, `shell.tsx`