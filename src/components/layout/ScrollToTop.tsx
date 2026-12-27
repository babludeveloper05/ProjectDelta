// ScrollToTop — the round glass affordance docked bottom-left. Chrome
// rebuild, Phase A. The root layout owns the single scroll hub (capture
// listener on the frame's <main> scroller) and passes this button its two
// inputs: when to show, and where to scroll.
import type { JSX } from '@solidjs/web'
import { ArrowUp } from '@/components/icons'

interface ScrollToTopProps {
        show: boolean
        onclick: () => void
}

export default function ScrollToTop(props: ScrollToTopProps): JSX.Element {
        return (
                <button
                        onClick={props.onclick}
                        aria-label="Scroll to top"
                        class={
                                'fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-[80] grid place-items-center size-9 rounded-[8px] glass-strong elev-2 border border-white/[0.14] text-muted-foreground hover:text-foreground hover:bg-white/[0.1] transition-all duration-150 ' +
                                (props.show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none')
                        }
                >
                        <ArrowUp class="size-4" />
                </button>
        )
}
