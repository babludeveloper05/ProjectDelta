import { createMemo } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { Flame } from '@/components/icons'

function greeting() {
        const h = new Date().getHours()
        if (h < 12) return 'Good morning'
        if (h < 17) return 'Good afternoon'
        return 'Good evening'
}

export default function WidgetGreeting(): JSX.Element {
        const firstName = createMemo(() => app.profile.name.trim().split(/\s+/)[0] || 'there')
        const dateLine = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

        return (
                <div class="flex items-center justify-between h-full px-1">
                        <div class="min-w-0">
                                <p class="font-heading text-2xl font-semibold tracking-tight text-balance truncate">
                                        {greeting()}, {firstName()}
                                </p>
                                <p class="text-sm text-muted-foreground mt-1">
                                        {dateLine} · <span class="text-foreground/70">Let's make today count.</span>
                                </p>
                        </div>
                        <div class="hidden lg:flex shrink-0 items-center gap-2 rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.08] px-3.5 py-2">
                                <Flame class="size-4 text-foreground/85" aria-hidden="true" />
                                <span class="text-sm font-medium text-foreground tabular">{app.streak} day streak</span>
                        </div>
                </div>
        )
}
