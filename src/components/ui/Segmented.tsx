import { For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'

interface SegmentedProps<T extends string> {
	options: { value: T; label: string }[]
	value: T
	onchange: (v: T) => void
	compact?: boolean
	blend?: boolean
	class?: string
}

export default function Segmented<T extends string>(props: SegmentedProps<T>): JSX.Element {
	return (
		<div
			class={cn(
				'inline-flex items-center',
				props.blend
					? 'gap-1 bg-transparent border-0 p-0'
					: cn(
							'rounded-[8px] bg-white/[0.035] ring-1 ring-inset ring-white/[0.08]',
							props.compact ? 'gap-0.5 p-0.5' : 'gap-0.5 p-[3px]',
						),
				props.class,
			)}
		>
			<For each={props.options}>
				{(o) => {
					const active = () => props.value === o.value
					return (
						<button
							type="button"
							aria-pressed={active() ? 'true' : 'false'}
							onClick={() => props.onchange(o.value)}
							class={cn(
								'relative transition-colors duration-150 whitespace-nowrap shrink-0',
								props.blend
									? cn(
											props.compact ? 'px-2.5 py-2 text-[12.5px]' : 'px-3 py-2 text-[13px]',
											active()
												? 'text-foreground font-semibold'
												: 'text-muted-foreground font-medium hover:text-foreground/90',
										)
									: cn(
											'rounded-[6px] font-medium',
											props.compact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]',
											active()
												? 'bg-white/[0.13] text-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.16)]'
												: 'text-muted-foreground hover:text-foreground hover:bg-white/[0.04]',
										),
							)}
						>
							{o.label}
							<Show when={props.blend && active()}>
								<span
									aria-hidden="true"
									class="absolute inset-x-2 bottom-0 h-[1.5px] rounded-full"
									style="background: var(--tint-signal)"
								/>
							</Show>
						</button>
					)
				}}
			</For>
		</div>
	)
}
