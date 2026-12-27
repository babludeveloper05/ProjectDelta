import { createMemo, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'
import { GOOD, BAD } from './shared'

// The reference's signature delta chip: tiny dot + arrow + value + tail.
// `unit` switches '%' for volume metrics to ' pts' for score deltas.
type DeltaChipProps = {
	pct: number | null
	unit?: string
	tail: string
	pill?: boolean
}

export default function DeltaChip(props: DeltaChipProps): JSX.Element {
	const color = createMemo(() => (props.pct !== null && props.pct >= 0 ? GOOD : BAD))

	return (
		<Show
			when={props.pct === null}
			fallback={
				<span
					class={cn(
						'inline-flex items-center gap-1 font-mono text-[11px] font-medium whitespace-nowrap tabular',
						props.pill && 'rounded-[5px] px-1.5 py-0.5 ring-1 ring-inset ring-white/[0.09]'
					)}
					style={`color: ${color()};${props.pill ? ' background: oklch(1 0 0 / 0.035);' : ''}`}
				>
					{props.pct! >= 0 ? '↑' : '↓'} {Math.abs(props.pct!)}{props.unit ?? '%'} {props.tail}
				</span>
			}
		>
			<span class="font-mono text-[11px] text-muted-foreground">no prior data</span>
		</Show>
	)
}
