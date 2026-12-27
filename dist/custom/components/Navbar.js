window.App.register("NavBar", (props) => {
  return window.App.html`
    <nav class="border-b border-white/[0.08] backdrop-blur-sm bg-background/80 sticky top-0 z-20">
      <div class="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <span class="text-xl font-bold text-foreground">
            Project Delta
          </span>
        </div>

        <div class="hidden sm:flex items-center gap-6">
          <a href="/" class="text-sm text-foreground/60 hover:text-foreground transition-colors">
            Home
          </a>
          <a href="/learning" class="text-sm text-foreground/60 hover:text-foreground transition-colors">
            Learning
          </a>
          <a href="/profile" class="text-sm text-foreground/60 hover:text-foreground transition-colors">
            Profile
          </a>
        </div>
      </div>
    </nav>
  `
})