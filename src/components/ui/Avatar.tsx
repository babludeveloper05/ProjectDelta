import { Show, createMemo } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { UserRound } from '@/components/icons'
import { cn } from '@/lib/utils'

interface AvatarProps {
	name: string
	size?: number
	class?: string
}

export default function Avatar(props: AvatarProps): JSX.Element {
	const size = () => props.size ?? 36
	const initials = createMemo(() => {
		const trimmed = props.name.trim()
		if (!trimmed) return ''
		return trimmed
			.split(/\s+/)
			.map((p) => p[0]?.toUpperCase() ?? '')
			.slice(0, 2)
			.join('')
	})

	return (
		<div
			class={cn(
				'grid place-items-center rounded-full border border-white/[0.12] text-foreground/90 font-heading font-semibold tracking-tight select-none',
				props.class,
			)}
			style={`width: ${size()}px; height: ${size()}px; font-size: ${Math.round(size() * 0.36)}px; background: radial-gradient(100% 100% at 30% 15%, color-mix(in oklch, var(--tint-signal) 18%, oklch(0.26 0 0)), oklch(0.155 0 0))`}
			aria-hidden="true"
		>
			<Show
				when={initials()}
				fallback={
					<UserRound
						style={`width: ${Math.round(size() * 0.48)}px; height: ${Math.round(size() * 0.48)}px`}
						class="text-foreground/75"
					/>
				}
			>
				{(text) => text()}
			</Show>
		</div>
	)
}
