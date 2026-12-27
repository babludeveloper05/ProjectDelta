# Ticket T-001: Core Registry & Shell
**Objective:** Build the secret SolidJS core that manages the registry.

**Requirements:**
1. Use `solid-js` and `solid-js/html`.
2. Create a global `window.App` object.
3. Implement `App.register(name, component)`.
4. Implement `App.get(name)` which returns a reactive component from the registry.
5. Create the main `shell.js` that initializes the SolidJS root but stays empty of UI.

**Output:** `src/core/shell.js`, `src/core/registry.js`
