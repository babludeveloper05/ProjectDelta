# Ticket T-002: Manifest & Bootstrap Loader
**Objective:** Build the loader that reads the community config.

**Requirements:**
1. Fetch `./custom/manifest.json` on startup.
2. Dynamically import all JS files listed in the `files` array.
3. Support dynamic routing based on the `routes` array in the manifest.
4. Inject the `theme` CSS file into the document head.
5. Handle loading states gracefully.

**Output:** `src/core/loader.js`
