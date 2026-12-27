window.App.register("HomePage", (props) => {
  return window.App.html`
    <div class="min-h-screen bg-background text-foreground">
      <div id="navbar-slot"></div>

      <main class="p-8">
        <h1 class="text-3xl font-bold mb-4">Welcome to Project Delta</h1>
        <p class="text-lg text-muted-foreground">
          This is your customizable home page. Edit the HTML, CSS, and JavaScript
          to make it your own — 100% creative freedom while keeping the solid
          foundation for near-native performance.
        </p>

        <div class="mt-8 glass rounded-2xl p-6 max-w-2xl mx-auto">
          <h2 class="text-xl font-medium mb-3">Customize Freely</h2>
          <p class="text-base text-muted-foreground">
            Because this is built on SolidJS, you get reactivity without the
            overhead. Replace any component, change the layout, or add new pages —
            everything is driven by declarative JSON manifests, not hardcoded code.
          </p>
        </div>
      </main>
    </div>
  `
})