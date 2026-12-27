import { For, Show, createMemo } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'

interface ProgressRingProps {
        value: number // 0..1
        size?: number
        stroke?: number
        ticks?: number
        class?: string
        trackClass?: string
        valueClass?: string
        strokeColor?: string
        glow?: boolean
        children?: JSX.Element
}

export default function ProgressRing(props: ProgressRingProps): JSX.Element {
        const size = () => props.size ?? 64
        const stroke = () => props.stroke ?? 6
        const half = () => size() / 2
        const clamped = createMemo(() => Math.max(0, Math.min(1, props.value)))
        const r = createMemo(() =>
                props.ticks ? Math.max(4, half() - Math.max(9, size() * 0.065) - stroke() / 2) : (size() - stroke()) / 2,
        )
        const c = createMemo(() => 2 * Math.PI * r())
        const offset = createMemo(() => c() * (1 - clamped()))

        const tickMarks = createMemo(() => {
                const count = props.ticks ?? 0
                if (count <= 0) return []
                const outer = half() - 1
                const scale = Math.max(0.85, Math.min(1.25, size() / 160))
                return Array.from({ length: count }, (_, i) => {
                        const angle = (i / count) * Math.PI * 2
                        const isQuarter = count % 4 === 0 && i % (count / 4) === 0
                        const isMajor = count % 12 === 0 ? i % (count / 12) === 0 : i % 5 === 0
                        const len = (isQuarter ? 5.8 : isMajor ? 4 : 2.1) * scale
                        const inner = outer - len
                        const cos = Math.cos(angle)
                        const sin = Math.sin(angle)
                        return {
                                x1: half() + inner * cos,
                                y1: half() + inner * sin,
                                x2: half() + outer * cos,
                                y2: half() + outer * sin,
                                opacity: isQuarter ? 0.55 : isMajor ? 0.32 : 0.14,
                                width: isQuarter ? 1.4 : isMajor ? 1.05 : 0.8,
                        }
                })
        })

        return (
                <div class={cn('relative grid place-items-center', props.class)} style={`width: ${size()}px; height: ${size()}px`}>
                        <svg
                                width={size()}
                                height={size()}
                                viewBox={`0 0 ${size()} ${size()}`}
                                class="-rotate-90 overflow-visible"
                                style={props.glow ? 'filter: drop-shadow(0 0 6px color-mix(in oklch, var(--tint-signal) 26%, transparent))' : undefined}
                        >
                                <Show when={tickMarks().length > 0}>
                                        <g aria-hidden="true">
                                                <For each={tickMarks()}>
                                                        {(t) => (
                                                                <line
                                                                        x1={t.x1}
                                                                        y1={t.y1}
                                                                        x2={t.x2}
                                                                        y2={t.y2}
                                                                        stroke="currentColor"
                                                                        stroke-width={t.width}
                                                                        stroke-opacity={t.opacity}
                                                                        stroke-linecap="round"
                                                                />
                                                        )}
                                                </For>
                                        </g>
                                </Show>
                                <circle
                                        cx={half()}
                                        cy={half()}
                                        r={r()}
                                        fill="none"
                                        stroke-width={stroke()}
                                        class={props.trackClass ?? 'text-white/10'}
                                        stroke="currentColor"
                                />
                                <circle
                                        cx={half()}
                                        cy={half()}
                                        r={r()}
                                        fill="none"
                                        stroke-width={stroke()}
                                        stroke-linecap="round"
                                        class={props.valueClass}
                                        stroke={props.strokeColor ?? (props.valueClass ? 'currentColor' : 'var(--tint-signal)')}
                                        stroke-opacity={clamped() <= 0.001 ? 0 : 1}
                                        stroke-dasharray={String(c())}
                                        stroke-dashoffset={offset()}
                                        style="transition: stroke-dashoffset 0.35s cubic-bezier(0.16,1,0.3,1), stroke-opacity 0.16s ease"
                                />
                        </svg>
                        <div class="absolute inset-0 grid place-items-center">{props.children}</div>
                </div>
        )
}
