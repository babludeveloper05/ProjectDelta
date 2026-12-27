// Lightweight shared UI state for Playground's Canvas ↔ Studio Sandbox switch,
// allowing Settings → Packages to jump straight into a widget's live preview.
import { createSignal } from 'solid-js'

export type PlaygroundViewMode = 'canvas' | 'studio'

const [playgroundMode, setPlaygroundMode] = createSignal<PlaygroundViewMode>('canvas')
const [sandboxType, setSandboxType] = createSignal<string>('focusTimer')

export { playgroundMode, setPlaygroundMode, sandboxType, setSandboxType }
