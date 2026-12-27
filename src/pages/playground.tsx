// ============================================================================
// /playground — Modular Telemetry Board Editor + Package Studio Sandbox.
// ----------------------------------------------------------------------------
// Provides:
//   - One-click Layout Presets strip (Default, Exam Sprint, Minimal Focus,
//     Analytics Deep Dive) with schematic monochrome mini-wireframes.
//   - Bento Canvas view (live shared app.widgets array, Edit mode, Add/Remove,
//     confirmed Reset).
//   - Live Widget Package Studio & Preview Sandbox (enable/disable packages
//     live, inspect any compiled or HTML template widget across Tile / Wide /
//     Mobile viewport frames, and add to the board in one click).
// ============================================================================
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { toast } from '@/lib/toast'
import {
        LayoutGrid, RotateCcw, Plus, Eye, X, PencilRuler, Package, Check,
} from '@/components/icons'
import { app } from '@/state/store.solid'
import { WIDGET_REGISTRY } from '@/components/widgets/registry'
import WidgetContent from '@/components/widgets/WidgetContent'
import LayoutPresetStrip from '@/components/widgets/LayoutPresetStrip'
import BentoGrid, { BENTO_SPANS } from '@/components/bento'
import { GlassCard, EmptyState, Segmented, Toggle } from '@/components/ui'
import { pageScrolled } from '@/state/page-scrolled.solid'
import { cn } from '@/lib/utils'
import type { WidgetState } from '@/state/store'
import {
        packages,
        setEnabled,
        dependentsOf,
} from '@/services/packages.service.solid'
import {
        WIDGET_MANIFESTS,
        manifestsByPackage,
        manifestFor,
} from '@/platform/widgets/widget-engine'
import {
        playgroundMode,
        setPlaygroundMode,
        sandboxType,
        setSandboxType,
        type PlaygroundViewMode,
} from '@/state/playground-mode.solid'

type PreviewWidth = 'tile' | 'wide' | 'mobile'

const MODE_OPTIONS: { value: PlaygroundViewMode; label: string }[] = [
        { value: 'canvas', label: 'Canvas' },
        { value: 'studio', label: 'Package Studio' },
]

const PREVIEW_WIDTH_OPTIONS: { value: PreviewWidth; label: string }[] = [
        { value: 'tile', label: 'Tile' },
        { value: 'wide', label: 'Wide' },
        { value: 'mobile', label: 'Mobile' },
]

export default function PlaygroundPage(): JSX.Element {
        const [picker, setPicker] = createSignal(false)
        const [confirmReset, setConfirmReset] = createSignal(false)
        const [previewWidth, setPreviewWidth] = createSignal<PreviewWidth>('tile')

        let widgetBtnRef: HTMLButtonElement | undefined
        let resetBtnRef: HTMLButtonElement | undefined
        let pickerBackdropRef: HTMLDivElement | undefined
        let confirmBackdropRef: HTMLDivElement | undefined
        let cancelRef: HTMLButtonElement | undefined

        const widgetsIn = createMemo(() => manifestsByPackage())
        const widgetPackages = createMemo(() =>
                packages.resolved.filter((p) => p.manifest.category === 'widgets'),
        )
        const activeManifest = createMemo(() => manifestFor(sandboxType()))
        const activePackage = createMemo(() => {
                const pkgId = activeManifest()?.package
                if (!pkgId) return null
                return packages.resolved.find((p) => p.manifest.id === pkgId) ?? null
        })

        const typeCounts = createMemo(() => {
                const counts: Record<string, number> = {}
                for (const w of app.widgets) counts[w.type] = (counts[w.type] ?? 0) + 1
                return counts
        })

        function spanLabel(type: string): string {
                const cls = BENTO_SPANS[type] ?? 'sm:col-span-2 sm:row-span-2'
                const col = /lg:col-span-(\d)/.exec(cls)?.[1] ?? /sm:col-span-(\d)/.exec(cls)?.[1] ?? '1'
                const row = /lg:row-span-(\d)/.exec(cls)?.[1] ?? /sm:row-span-(\d)/.exec(cls)?.[1] ?? '1'
                return `${col}×${row}`
        }

        function countLabel(type: string): string {
                const n = typeCounts()[type]
                return n !== undefined && n > 0 ? `${n} on canvas · click to add another` : 'Click to add'
        }

        function openPicker() {
                setPicker(true)
                queueMicrotask(() => pickerBackdropRef?.querySelector<HTMLElement>('[role="dialog"]')?.focus())
        }
        function closePicker() {
                setPicker(false)
                widgetBtnRef?.focus()
        }
        function addFromPicker(type: string) {
                app.addWidget(type)
                toast(WIDGET_REGISTRY[type]?.title ?? type, { description: 'Added to the end of your dashboard.' })
                closePicker()
        }

        function openConfirm() {
                setConfirmReset(true)
                queueMicrotask(() => cancelRef?.focus())
        }
        function closeConfirm() {
                setConfirmReset(false)
                resetBtnRef?.focus()
        }
        function doReset() {
                app.resetWidgets()
                setConfirmReset(false)
                toast('Layout reset', { description: 'The default dashboard layout is restored.' })
                resetBtnRef?.focus()
        }

        function togglePackage(pkgId: string, name: string, on: boolean) {
                const ok = setEnabled(pkgId, on)
                if (!ok) return
                if (on) {
                        toast(`${name} enabled`)
                } else {
                        const deps = dependentsOf(pkgId).filter((d) => d.enabled)
                        toast(`${name} disabled`, {
                                description:
                                        deps.length > 0
                                                ? `${deps.length} dependent package${deps.length === 1 ? '' : 's'} affected.`
                                                : 'Widgets switch to placeholders until re-enabled.',
                        })
                }
        }

        function trapTab(e: KeyboardEvent, container: HTMLElement | undefined) {
                if (!container) return
                const focusables = Array.from(
                        container.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
                ).filter((el) => !el.hasAttribute('disabled'))
                if (focusables.length === 0) return
                const first = focusables[0]!
                const last = focusables[focusables.length - 1]!
                if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) {
                        e.preventDefault()
                        last.focus()
                } else if (!e.shiftKey && document.activeElement === last) {
                        e.preventDefault()
                        first.focus()
                }
        }

        function onKeydown(e: KeyboardEvent) {
                if (picker()) {
                        if (e.key === 'Escape') {
                                e.preventDefault()
                                closePicker()
                        } else if (e.key === 'Tab') {
                                trapTab(e, pickerBackdropRef)
                        }
                        return
                }
                if (confirmReset()) {
                        if (e.key === 'Escape') {
                                e.preventDefault()
                                closeConfirm()
                        } else if (e.key === 'Tab') {
                                trapTab(e, confirmBackdropRef)
                        }
                }
        }

        onSettled(() => {
                window.addEventListener('keydown', onKeydown)
                return () => window.removeEventListener('keydown', onKeydown)
        })

        const toolbarBtn =
                'flex items-center gap-1.5 rounded-[7px] bg-white/[0.04] border border-white/[0.09] px-3 py-1.5 text-xs hover:bg-white/[0.09] transition-colors whitespace-nowrap'

        const previewFrameClass = createMemo(() => {
                const w = previewWidth()
                if (w === 'mobile') return 'w-[min(360px,100%)] min-h-[240px]'
                if (w === 'wide') return 'w-full min-h-[280px]'
                return 'w-[min(460px,100%)] min-h-[260px]'
        })

        return (
                <>
                        <h1 class="sr-only">Playground — dashboard layout editor and widget studio</h1>

                        <div class="relative w-full">
                                {/* Sticky toolbar */}
                                <div
                                        class={cn(
                                                'sticky top-0 z-30 flex flex-wrap items-center gap-x-2.5 gap-y-2 px-4 sm:px-5 py-3 transition-colors duration-300',
                                                pageScrolled.value
                                                        ? 'bg-background/80 backdrop-blur-xl border-b border-white/[0.08]'
                                                        : 'bg-transparent border-b border-white/[0.06]',
                                        )}
                                >
                                        <Segmented
                                                compact
                                                options={MODE_OPTIONS}
                                                value={playgroundMode()}
                                                onchange={setPlaygroundMode}
                                        />

                                        <Show when={playgroundMode() === 'canvas'}>
                                                <button ref={(e) => (resetBtnRef = e)} onClick={openConfirm} class={toolbarBtn}>
                                                        <RotateCcw class="size-3.5" aria-hidden="true" /> Reset
                                                </button>
                                                <button ref={(e) => (widgetBtnRef = e)} onClick={openPicker} class={toolbarBtn}>
                                                        <Plus class="size-3.5" aria-hidden="true" /> Widget
                                                </button>
                                                <button
                                                        onClick={() => { app.setGridMode(!app.gridMode) }}
                                                        aria-pressed={app.gridMode ? 'true' : 'false'}
                                                        class={cn(
                                                                toolbarBtn,
                                                                app.gridMode && 'bg-white/[0.14] text-foreground border-white/25 hover:bg-white/[0.16]',
                                                        )}
                                                >
                                                        <PencilRuler class="size-3.5" aria-hidden="true" /> Edit mode
                                                </button>
                                        </Show>

                                        <button
                                                onClick={() => app.setTab('home')}
                                                class="flex items-center gap-1.5 rounded-[7px] btn-tint-solid px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                                        >
                                                <Eye class="size-3.5" aria-hidden="true" /> View Dashboard
                                        </button>

                                        <p class="ml-auto hidden lg:flex items-center gap-2 font-mono text-[11px] tabular text-muted-foreground">
                                                <span class="size-1.5 rounded-full bg-white/70" aria-hidden="true"></span>
                                                {app.widgets.length} {app.widgets.length === 1 ? 'tile' : 'tiles'} · live sync with Home
                                        </p>
                                </div>

                                <div class="p-4 sm:p-5 flex flex-col gap-5">
                                        {/* One-click Layout Presets */}
                                        <section aria-label="Layout presets">
                                                <div class="flex items-baseline justify-between gap-2 mb-2 px-0.5">
                                                        <p class="kicker">Layout Presets</p>
                                                        <span class="text-[11.5px] text-muted-foreground">
                                                                Switch the entire board in one click
                                                        </span>
                                                </div>
                                                <LayoutPresetStrip variant="cards" />
                                        </section>

                                        {/* Mode 1: Bento Canvas */}
                                        <Show when={playgroundMode() === 'canvas'}>
                                                <Show
                                                        when={app.widgets.length === 0}
                                                        fallback={
                                                                <div class="relative w-full">
                                                                        <Show when={app.gridMode}>
                                                                                <div
                                                                                        aria-hidden="true"
                                                                                        class="pointer-events-none absolute -inset-4 rounded-2xl"
                                                                                        style="background-image: radial-gradient(rgba(255, 255, 255, 0.13) 1px, transparent 1.4px); background-size: 22px 22px;"
                                                                                ></div>
                                                                        </Show>
                                                                        <BentoGrid
                                                                                widgets={app.widgets}
                                                                                overlay={(w: WidgetState) => (
                                                                                        <>
                                                                                                <Show when={app.gridMode}>
                                                                                                        <div aria-hidden="true" class="pointer-events-none absolute inset-1.5 rounded-xl border border-dashed border-white/20"></div>
                                                                                                        <span class="pointer-events-none absolute bottom-2 left-2.5 z-[5] rounded-[5px] bg-black/60 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground backdrop-blur-sm">
                                                                                                                {w.type}
                                                                                                        </span>
                                                                                                </Show>
                                                                                                <button
                                                                                                        data-remove
                                                                                                        onClick={() => app.removeWidget(w.id)}
                                                                                                        aria-label={`Remove ${WIDGET_REGISTRY[w.type]?.title ?? w.type}`}
                                                                                                        class={cn(
                                                                                                                'absolute top-1.5 right-1.5 z-10 grid place-items-center size-6 rounded-md text-muted-foreground hover:bg-white/15 hover:text-foreground transition-opacity',
                                                                                                                app.gridMode
                                                                                                                        ? 'opacity-100'
                                                                                                                        : 'opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 pointer-coarse:size-8',
                                                                                                        )}
                                                                                                >
                                                                                                        <X class="size-3.5" aria-hidden="true" />
                                                                                                </button>
                                                                                        </>
                                                                                )}
                                                                        />
                                                                </div>
                                                        }
                                                >
                                                        <GlassCard class="grid w-full min-h-[420px] place-items-center p-6">
                                                                <EmptyState
                                                                        title="Your dashboard is empty"
                                                                        hint="Pick a layout preset above or add individual widgets — every change saves automatically."
                                                                        icon={<LayoutGrid class="size-6" aria-hidden="true" />}
                                                                        cta={
                                                                                <div class="flex items-center justify-center gap-2 mt-2 flex-wrap">
                                                                                        <button onClick={openPicker} class="flex items-center gap-1.5 rounded-[7px] btn-tint-solid px-4 py-2 text-xs font-medium">
                                                                                                <Plus class="size-3.5" aria-hidden="true" /> Add your first widget
                                                                                        </button>
                                                                                        <button onClick={openConfirm} class={toolbarBtn + ' px-4 py-2'}>
                                                                                                <RotateCcw class="size-3.5" aria-hidden="true" /> Restore defaults
                                                                                        </button>
                                                                                </div>
                                                                        }
                                                                />
                                                        </GlassCard>
                                                </Show>
                                        </Show>

                                        {/* Mode 2: Live Widget Package Studio & Preview Sandbox */}
                                        <Show when={playgroundMode() === 'studio'}>
                                                <div class="grid grid-cols-1 lg:grid-cols-[minmax(300px,360px)_1fr] gap-4 items-start">
                                                        {/* Left: Package gallery with live toggle switches */}
                                                        <GlassCard class="p-4 flex flex-col gap-3">
                                                                <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.075]">
                                                                        <p class="flex items-center gap-2 text-[13px] font-semibold">
                                                                                <Package class="size-3.5 text-primary" aria-hidden="true" />
                                                                                Widget Packages
                                                                        </p>
                                                                        <span class="font-mono text-[10.5px] tabular text-muted-foreground">
                                                                                {widgetPackages().filter((p) => p.enabled).length}/{widgetPackages().length} on
                                                                        </span>
                                                                </div>
                                                                <div class="flex flex-col gap-2 max-h-[62vh] overflow-y-auto scroll-thin pr-0.5">
                                                                        <For each={widgetPackages()}>
                                                                                {(pkg) => {
                                                                                        const list = () => widgetsIn()[pkg.manifest.id] ?? []
                                                                                        return (
                                                                                                <div
                                                                                                        class={cn(
                                                                                                                'rounded-[9px] border p-3 transition-colors',
                                                                                                                pkg.enabled
                                                                                                                        ? 'border-white/[0.09] bg-white/[0.02]'
                                                                                                                        : 'border-white/[0.05] bg-white/[0.008] opacity-75',
                                                                                                        )}
                                                                                                >
                                                                                                        <div class="flex items-start justify-between gap-2">
                                                                                                                <div class="min-w-0">
                                                                                                                        <p class="text-[12.5px] font-semibold truncate">{pkg.manifest.name}</p>
                                                                                                                        <p class="font-mono text-[10px] text-muted-foreground/80 mt-0.5">
                                                                                                                                v{pkg.version} · {list().length} widget{list().length === 1 ? '' : 's'}
                                                                                                                        </p>
                                                                                                                </div>
                                                                                                                <Toggle
                                                                                                                        checked={pkg.enabled}
                                                                                                                        onchange={(v) => togglePackage(pkg.manifest.id, pkg.manifest.name, v)}
                                                                                                                        label={`Enable ${pkg.manifest.name}`}
                                                                                                                />
                                                                                                        </div>
                                                                                                        <div class="flex flex-wrap gap-1 mt-2.5">
                                                                                                                <For each={list()}>
                                                                                                                        {(w) => {
                                                                                                                                const selected = () => sandboxType() === w.type
                                                                                                                                return (
                                                                                                                                        <button
                                                                                                                                                type="button"
                                                                                                                                                onClick={() => setSandboxType(w.type)}
                                                                                                                                                aria-pressed={selected() ? 'true' : 'false'}
                                                                                                                                                class={cn(
                                                                                                                                                        'rounded-[5px] border px-2 py-0.5 text-[11px] transition-colors',
                                                                                                                                                        selected()
                                                                                                                                                                ? 'bg-white/[0.14] border-white/30 text-foreground font-medium'
                                                                                                                                                                : 'bg-white/[0.02] border-white/[0.08] text-muted-foreground hover:text-foreground hover:bg-white/[0.06]',
                                                                                                                                                )}
                                                                                                                                        >
                                                                                                                                                {w.name.split(' — ')[0]}
                                                                                                                                        </button>
                                                                                                                                )
                                                                                                                        }}
                                                                                                                </For>
                                                                                                        </div>
                                                                                                </div>
                                                                                        )
                                                                                }}
                                                                        </For>
                                                                </div>
                                                        </GlassCard>

                                                        {/* Right: Compact Live Preview Sandbox */}
                                                        <GlassCard class="p-4 sm:p-5 flex flex-col gap-4">
                                                                <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.075]">
                                                                        <div class="min-w-0">
                                                                                <p class="kicker mb-0.5">Preview Sandbox</p>
                                                                                <h2 class="font-heading text-[15px] font-semibold truncate">
                                                                                        {activeManifest()?.name ?? WIDGET_REGISTRY[sandboxType()]?.title ?? sandboxType()}
                                                                                </h2>
                                                                        </div>
                                                                        <div class="flex items-center gap-2 flex-wrap">
                                                                                <Segmented
                                                                                        compact
                                                                                        options={PREVIEW_WIDTH_OPTIONS}
                                                                                        value={previewWidth()}
                                                                                        onchange={setPreviewWidth}
                                                                                />
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                                const t = sandboxType()
                                                                                                app.addWidget(t)
                                                                                                toast(WIDGET_REGISTRY[t]?.title ?? t, {
                                                                                                        description: 'Added to your Telemetry Board.',
                                                                                                })
                                                                                        }}
                                                                                        class="flex items-center gap-1.5 rounded-[7px] btn-tint-solid px-3 py-1.5 text-xs font-medium"
                                                                                >
                                                                                        <Plus class="size-3.5" aria-hidden="true" /> Add to Board
                                                                                </button>
                                                                        </div>
                                                                </div>

                                                                {/* Monochrome blueprint preview stage */}
                                                                <div class="relative rounded-[11px] border border-white/[0.08] bg-[oklch(0.105_0_0)] p-5 sm:p-6 min-h-[320px] flex items-center justify-center overflow-x-auto">
                                                                        <div aria-hidden="true" class="pointer-events-none absolute inset-0 dot-grid opacity-45" />
                                                                        <GlassCard class={cn('relative z-10 p-5 transition-all duration-200', previewFrameClass())}>
                                                                                <WidgetContent type={sandboxType()} />
                                                                        </GlassCard>
                                                                </div>

                                                                {/* Live manifest specs & quick package switch */}
                                                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                                        <div class="rounded-[8px] border border-white/[0.075] bg-white/[0.02] px-3 py-2">
                                                                                <p class="kicker mb-0.5">Default Span</p>
                                                                                <p class="font-mono text-[12px] tabular text-foreground">{spanLabel(sandboxType())}</p>
                                                                        </div>
                                                                        <div class="rounded-[8px] border border-white/[0.075] bg-white/[0.02] px-3 py-2">
                                                                                <p class="kicker mb-0.5">Mobile Floor</p>
                                                                                <p class="font-mono text-[12px] tabular text-foreground">{activeManifest()?.mobileMinH ?? 200}px</p>
                                                                        </div>
                                                                        <div class="rounded-[8px] border border-white/[0.075] bg-white/[0.02] px-3 py-2">
                                                                                <p class="kicker mb-0.5">On Board</p>
                                                                                <p class="font-mono text-[12px] tabular text-foreground">{typeCounts()[sandboxType()] ?? 0}×</p>
                                                                        </div>
                                                                        <div class="rounded-[8px] border border-white/[0.075] bg-white/[0.02] px-3 py-2">
                                                                                <p class="kicker mb-0.5">Package Status</p>
                                                                                <p class="flex items-center gap-1.5 font-mono text-[12px] text-foreground">
                                                                                        <Show
                                                                                                when={activePackage()?.enabled !== false}
                                                                                                fallback={<span class="text-muted-foreground">Disabled</span>}
                                                                                        >
                                                                                                <Check class="size-3" aria-hidden="true" /> Enabled
                                                                                        </Show>
                                                                                </p>
                                                                        </div>
                                                                </div>

                                                                <Show when={activeManifest()}>
                                                                        {(m) => (
                                                                                <p class="text-[12px] text-muted-foreground leading-relaxed">
                                                                                        {m().description} · <span class="font-mono text-[11px]">{m().package}</span> (v{m().version})
                                                                                        <Show when={Object.values(WIDGET_MANIFESTS).length > 0}>
                                                                                                {' · '}
                                                                                                <button
                                                                                                        type="button"
                                                                                                        onClick={() => setPlaygroundMode('canvas')}
                                                                                                        class="underline underline-offset-2 text-foreground/85 hover:text-foreground"
                                                                                                >
                                                                                                        Back to canvas
                                                                                                </button>
                                                                                        </Show>
                                                                                </p>
                                                                        )}
                                                                </Show>
                                                        </GlassCard>
                                                </div>
                                        </Show>
                                </div>
                        </div>

                        {/* Registry picker */}
                        <Show when={picker()}>
                                <div
                                        ref={(e) => (pickerBackdropRef = e)}
                                        class="fixed inset-0 z-[80] grid place-items-center bg-black/50 backdrop-blur-sm p-4"
                                        onClick={(e) => {
                                                if (e.target === e.currentTarget) closePicker()
                                        }}
                                        role="presentation"
                                >
                                        <GlassCard strong role="dialog" aria-modal="true" aria-label="Add a widget" tabindex={-1} class="w-[min(560px,92vw)] p-5">
                                                <div class="flex items-center justify-between mb-4">
                                                        <p class="text-sm font-medium">Add a widget</p>
                                                        <button onClick={closePicker} class="text-muted-foreground hover:text-foreground" aria-label="Close"><X class="size-4" aria-hidden="true" /></button>
                                                </div>
                                                <div class="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto scroll-thin">
                                                        <For each={Object.entries(WIDGET_REGISTRY)}>
                                                                {([type, def]) => (
                                                                        <button
                                                                                onClick={() => addFromPicker(type)}
                                                                                class="rounded-[9px] border border-white/[0.09] bg-white/[0.03] p-3 text-left hover:bg-white/[0.08] hover:border-white/[0.2] transition-colors"
                                                                        >
                                                                                <div class="flex items-center justify-between gap-2">
                                                                                        <p class="text-[13px] font-medium truncate">{def.title}</p>
                                                                                        <span class="shrink-0 rounded-[5px] border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10.5px] tabular text-muted-foreground" title="Tile size on the dashboard grid">
                                                                                                {spanLabel(type)}
                                                                                        </span>
                                                                                </div>
                                                                                <p class="text-[12px] text-muted-foreground mt-0.5">
                                                                                        {countLabel(type)}
                                                                                </p>
                                                                        </button>
                                                                )}
                                                        </For>
                                                </div>
                                        </GlassCard>
                                </div>
                        </Show>

                        {/* Reset confirm */}
                        <Show when={confirmReset()}>
                                <div
                                        ref={(e) => (confirmBackdropRef = e)}
                                        class="fixed inset-0 z-[100] grid place-items-center bg-black/60 backdrop-blur-sm p-4"
                                        onClick={(e) => {
                                                if (e.target === e.currentTarget) closeConfirm()
                                        }}
                                        role="presentation"
                                >
                                        <div role="dialog" aria-modal="true" aria-label="Reset layout confirmation" tabindex={-1} class="w-[min(400px,92vw)] glass-strong rounded-2xl elev-3 p-5">
                                                <div class="flex items-start gap-3">
                                                        <span class="grid place-items-center size-10 rounded-xl bg-white/5 border border-border text-muted-foreground shrink-0">
                                                                <RotateCcw class="size-4" aria-hidden="true" />
                                                        </span>
                                                        <div class="min-w-0">
                                                                <p class="text-sm font-medium">Reset layout to defaults?</p>
                                                                <p class="text-xs text-muted-foreground mt-1 leading-relaxed">
                                                                        This replaces your current dashboard with the standard tile layout. Your own arrangement is not recoverable — export a backup in Settings first if you want to keep it.
                                                                </p>
                                                        </div>
                                                </div>
                                                <div class="flex justify-end gap-2 mt-5">
                                                        <button
                                                                ref={(e) => (cancelRef = e)}
                                                                onClick={closeConfirm}
                                                                class="btn-surface-cta rounded-[7px] px-4 py-2 text-xs font-medium"
                                                        >
                                                                Cancel
                                                        </button>
                                                        <button
                                                                onClick={doReset}
                                                                class="rounded-[7px] px-4 py-2 text-xs font-medium btn-tint-solid"
                                                        >
                                                                Reset layout
                                                        </button>
                                                </div>
                                        </div>
                                </div>
                        </Show>
                </>
        )
}
