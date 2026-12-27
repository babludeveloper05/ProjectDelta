import { omit } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'

// PORT-NOTE: the Svelte source typed the `...rest` bucket as
// `Record<string, unknown>`; it maps to Solid's button attribute types so the
// spread stays strictly typed (same call-site surface). The rest is a
// reactive `omit()` view — Solid 2.0's replacement for splitProps.
type PillProps = {
	active?: boolean
	onclick?: () => void
	class?: string
	children?: JSX.Element
} & JSX.ButtonHTMLAttributes<HTMLButtonElement>

export default function Pill(props: PillProps): JSX.Element {
	const rest = omit(props, 'active', 'onclick', 'class', 'children')

	return (
		<button
			onClick={() => props.onclick?.()}
			class={cn(
				'rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-150 whitespace-nowrap',
				props.active
					? 'btn-tint-soft font-semibold'
					: 'bg-white/[0.03] text-muted-foreground hover:bg-white/[0.07] hover:text-foreground ring-1 ring-inset ring-white/[0.075]',
				props.class,
			)}
			{...rest}
		>
			{props.children}
		</button>
	)
}
