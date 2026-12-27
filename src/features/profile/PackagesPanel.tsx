// ============================================================================
// PackagesPanel — Live Widget Package Studio gallery (Settings → Packages).
// ----------------------------------------------------------------------------
// Backed by services/packages.service.solid.ts (reactive install graph over
// definitions/packages.json). Renders a clean monochrome card gallery with
// live widget preview bays, category filtering, enable/disable switches,
// update/rollback actions, and one-click jump into Playground's sandbox.
// ============================================================================
import { For, Show, createMemo, createSignal, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
        Package, Cpu, Palette, Boxes, LayoutGrid, AlertTriangle,
        RefreshCw, History, RotateCcw, Check, Eye, ArrowRight,
} from '@/components/icons'
import { GlassCard, Toggle, Segmented } from '@/components/ui'
import WidgetContent from '@/components/widgets/WidgetContent'
import { cn } from '@/lib/utils'
import type { IconComponent } from '@/lib/icon-type'
import {
        packages,
        setEnabled,
        applyUpdate,
        rollback,
        resetInstallState,
        dependentsOf,
} from '@/services/packages.service.solid'
import { catalogStats } from '@/platform/packages/package-manager'
import { manifestsByPackage } from '@/platform/widgets/widget-engine'
import type { ResolvedPackage } from '@/platform/packages/package-manager'
import { appStore } from '@/state/store'
import { setPlaygroundMode, setSandboxType } from '@/state/playground-mode.solid'
import { toast } from '@/lib/toast'

type GalleryFilter = 'all' | 'widgets' | 'sections' | 'runtime'

const FILTER_OPTIONS: { value: GalleryFilter; label: string }[] = [
        { value: 'all', label: 'All' },
        { value: 'widgets', label: 'Widgets' },
        { value: 'sections', label: 'Sections' },
        { value: 'runtime', label: 'System' },
]

export default function PackagesPanel(): JSX.Element {
        const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'

        const CATEGORY_ICONS: Record<ResolvedPackage['manifest']['category'], IconComponent> = {
                runtime: Cpu,
                themes: Palette,
                sections: Boxes,
                widgets: LayoutGrid,
        }

        const stats = createMemo(() => catalogStats(packages.resolved))
        const widgetsIn = createMemo(() => manifestsByPackage())

        const [filter, setFilter] = createSignal<GalleryFilter>('all')
        const [busyId, setBusyId] = createSignal<string | null>(null)
        // Tracks which widget chip is currently previewed inside each package card.
        const [selectedPreview, setSelectedPreview] = createSignal<Record<string, string>>({})

        const filteredPackages = createMemo(() => {
                const f = filter()
                return packages.resolved.filter((pkg) => {
                        if (f === 'all') return true
                        if (f === 'runtime') return pkg.manifest.category === 'runtime' || pkg.manifest.category === 'themes'
                        return pkg.manifest.category === f
                })
        })

        function activeWidgetType(pkgId: string): string | null {
                const list = widgetsIn()[pkgId]
                if (!list || list.length === 0) return null
                const picked = selectedPreview()[pkgId]
                if (picked && list.some((w) => w.type === picked)) return picked
                return list[0]!.type
        }

        function onSelectPreview(pkgId: string, type: string) {
                setSelectedPreview((prev) => ({ ...prev, [pkgId]: type }))
        }

        function openInStudio(type?: string | null) {
                if (type) setSandboxType(type)
                setPlaygroundMode('studio')
                appStore.getState().setTab('playground')
        }

        function onToggle(pkg: ResolvedPackage, on: boolean): void {
                const ok = setEnabled(pkg.manifest.id, on)
                if (!ok) return
                if (on) {
                        toast(`${pkg.manifest.name} enabled`)
                } else {
                        const dependents = dependentsOf(pkg.manifest.id).filter((d) => d.enabled)
                        toast(`${pkg.manifest.name} disabled`, {
                                description:
                                        dependents.length > 0
                                                ? `${dependents.length} package${dependents.length === 1 ? '' : 's'} depend on it — their widgets degrade until you re-enable.`
                                                : 'Its widgets and sections switch to placeholders until re-enabled.',
                        })
                }
        }

        async function onUpdate(pkg: ResolvedPackage): Promise<void> {
                setBusyId(pkg.manifest.id)
                try {
                        const ok = await applyUpdate(pkg.manifest.id)
                        if (ok) {
                                toast(`${pkg.manifest.name} updated`, {
                                        description: `v${pkg.version} → v${pkg.manifest.latest} · your layout and settings were preserved.`,
                                })
                        }
                } finally {
                        setBusyId(null)
                }
        }

        function onRollback(pkg: ResolvedPackage): void {
                if (rollback(pkg.manifest.id)) {
                        toast(`${pkg.manifest.name} rolled back`, { description: `Restored v${pkg.history[0]}.` })
                }
        }

        function onReset(): void {
                resetInstallState()
                toast('Packages restored to shipped defaults', { description: 'Versions, enable states and history cleared.' })
        }

        return (
                <GlassCard class="p-5">
                        {/* Header */}
                        <div class="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-white/[0.075]">
                                <div>
                                        <p class="kicker mb-1">Modular Registry</p>
                                        <p class="flex items-center gap-2 font-heading text-[14.5px] font-semibold tracking-tight">
                                                <span class="text-primary"><Package class="size-4" aria-hidden="true" /></span>
                                                Live Widget Package Studio
                                        </p>
                                </div>
                                <button
                                        type="button"
                                        onClick={() => openInStudio()}
                                        class={cn(
                                                'flex items-center gap-1.5 rounded-[7px] btn-tint-soft px-3 py-1.5 text-[12px] font-medium whitespace-nowrap',
                                                focusRing,
                                        )}
                                >
                                        <Eye class="size-3.5" aria-hidden="true" />
                                        Open Sandbox
                                        <ArrowRight class="size-3" aria-hidden="true" />
                                </button>
                        </div>

                        {/* Filter + summary strip */}
                        <div class="flex flex-wrap items-center gap-2.5 mb-3">
                                <Segmented
                                        compact
                                        options={FILTER_OPTIONS}
                                        value={filter()}
                                        onchange={setFilter}
                                />
                                <div class="flex flex-wrap items-center gap-2 ml-auto">
                                        <span class="font-mono text-[11px] tabular px-2 py-1 rounded-[6px] border bg-white/[0.025] border-white/[0.08] text-muted-foreground">
                                                {stats().enabled}/{stats().total} enabled
                                        </span>
                                        <Show when={stats().updates > 0}>
                                                <span class="font-mono text-[11px] tabular px-2 py-1 rounded-[6px] border bg-white/[0.09] border-white/[0.2] text-foreground">
                                                        {stats().updates} update{stats().updates === 1 ? '' : 's'}
                                                </span>
                                        </Show>
                                        <Show when={stats().problems > 0}>
                                                <span class="font-mono text-[11px] tabular px-2 py-1 rounded-[6px] border bg-white/[0.06] border-white/[0.16] text-white/80">
                                                        {stats().problems} warn
                                                </span>
                                        </Show>
                                        <button
                                                type="button"
                                                onClick={onReset}
                                                class={cn('flex items-center gap-1.5 rounded-[7px] btn-surface-cta px-2.5 py-1.5 text-[11.5px] font-medium', focusRing)}
                                        >
                                                <RotateCcw class="size-3" aria-hidden="true" /> Defaults
                                        </button>
                                </div>
                        </div>

                        <p class="text-[12px] text-muted-foreground mb-4 leading-relaxed">
                                Toggle modular packages with live monochrome previews. Your dashboard layout, widget spans, and preferences remain intact as user overrides.
                        </p>

                        {/* Gallery grid */}
                        <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
                                <For each={filteredPackages()}>
                                        {(pkg) => {
                                                const Icon = untrack(() => CATEGORY_ICONS[pkg.manifest.category])
                                                const pkgWidgets = () => widgetsIn()[pkg.manifest.id] ?? []
                                                const previewType = () => activeWidgetType(pkg.manifest.id)

                                                return (
                                                        <div
                                                                class={cn(
                                                                        'flex flex-col rounded-[11px] border overflow-hidden transition-colors',
                                                                        pkg.enabled
                                                                                ? 'border-white/[0.1] bg-white/[0.018]'
                                                                                : 'border-white/[0.06] bg-white/[0.008] opacity-80',
                                                                )}
                                                        >
                                                                {/* Card header */}
                                                                <div class="flex items-start gap-2.5 p-3.5 pb-2.5">
                                                                        <span
                                                                                class={cn(
                                                                                        'grid place-items-center size-8 rounded-[7px] border shrink-0 transition-colors',
                                                                                        pkg.enabled ? 'bg-white/[0.08] border-white/[0.16] text-foreground' : 'bg-white/[0.02] border-white/[0.07] text-muted-foreground',
                                                                                )}
                                                                                aria-hidden="true"
                                                                        >
                                                                                <Icon class="size-3.5" />
                                                                        </span>
                                                                        <div class="flex-1 min-w-0">
                                                                                <div class="flex items-center gap-1.5 flex-wrap">
                                                                                        <p class="text-[13px] font-semibold tracking-tight truncate">{pkg.manifest.name}</p>
                                                                                        <span class="font-mono text-[10.5px] tabular text-muted-foreground">
                                                                                                v{pkg.version}
                                                                                                <Show when={pkg.updateAvailable}>
                                                                                                        <span class="text-foreground"> → v{pkg.manifest.latest}</span>
                                                                                                </Show>
                                                                                        </span>
                                                                                </div>
                                                                                <p class="font-mono text-[10px] text-muted-foreground/70 truncate mt-0.5">{pkg.manifest.id}</p>
                                                                        </div>
                                                                        <div class="shrink-0 pt-0.5">
                                                                                <Show
                                                                                        when={pkg.manifest.locked}
                                                                                        fallback={
                                                                                                <Toggle
                                                                                                        checked={pkg.enabled}
                                                                                                        onchange={(v) => onToggle(pkg, v)}
                                                                                                        label={`Enable ${pkg.manifest.name}`}
                                                                                                />
                                                                                        }
                                                                                >
                                                                                        <span
                                                                                                class="inline-flex items-center gap-1 rounded-[5px] border border-white/[0.1] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-foreground"
                                                                                                title="System packages cannot be disabled"
                                                                                        >
                                                                                                <Check class="size-2.5" aria-hidden="true" /> Core
                                                                                        </span>
                                                                                </Show>
                                                                        </div>
                                                                </div>

                                                                {/* Live monochrome preview bay */}
                                                                <Show when={previewType()}>
                                                                        {(type) => (
                                                                                <div class="mx-3.5 mb-2.5 rounded-[8px] border border-white/[0.075] bg-[oklch(0.11_0_0)] relative overflow-hidden h-[112px]">
                                                                                        <div
                                                                                                aria-hidden="true"
                                                                                                class="pointer-events-none absolute inset-0 dot-grid opacity-35"
                                                                                        />
                                                                                        <Show
                                                                                                when={pkg.enabled}
                                                                                                fallback={
                                                                                                        <div
                                                                                                                class="absolute inset-0 flex items-center justify-center"
                                                                                                                style="background-image: repeating-linear-gradient(-45deg, transparent, transparent 8px, rgba(255,255,255,0.025) 8px, rgba(255,255,255,0.025) 9px);"
                                                                                                        >
                                                                                                                <span class="rounded-[5px] border border-white/[0.12] bg-background/90 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                                                                                                                        Disabled
                                                                                                                </span>
                                                                                                        </div>
                                                                                                }
                                                                                        >
                                                                                                <div
                                                                                                        aria-hidden="true"
                                                                                                        class="pointer-events-none absolute top-0 left-0 origin-top-left p-3"
                                                                                                        style="width: 200%; height: 200%; transform: scale(0.5);"
                                                                                                >
                                                                                                        <div class="h-full w-full overflow-hidden">
                                                                                                                <WidgetContent type={type()} />
                                                                                                        </div>
                                                                                                </div>
                                                                                        </Show>
                                                                                        <button
                                                                                                type="button"
                                                                                                onClick={() => openInStudio(type())}
                                                                                                class={cn(
                                                                                                        'absolute right-2 bottom-2 z-10 rounded-[5px] border border-white/[0.14] bg-background/85 backdrop-blur-sm px-2 py-0.5 font-mono text-[10px] text-foreground/85 hover:bg-white/[0.14] hover:text-foreground transition-colors',
                                                                                                        focusRing,
                                                                                                )}
                                                                                        >
                                                                                                Sandbox ↗
                                                                                        </button>
                                                                                </div>
                                                                        )}
                                                                </Show>

                                                                {/* Description & widget selector chips */}
                                                                <div class="px-3.5 pb-3 flex-1 flex flex-col justify-between gap-2.5">
                                                                        <div>
                                                                                <p class="text-[12px] text-muted-foreground leading-relaxed line-clamp-2">
                                                                                        {pkg.manifest.description}
                                                                                </p>
                                                                                <Show when={pkgWidgets().length > 1}>
                                                                                        <div class="flex flex-wrap gap-1 mt-2">
                                                                                                <For each={pkgWidgets()}>
                                                                                                        {(w) => {
                                                                                                                const selected = () => activeWidgetType(pkg.manifest.id) === w.type
                                                                                                                return (
                                                                                                                        <button
                                                                                                                                type="button"
                                                                                                                                onClick={() => onSelectPreview(pkg.manifest.id, w.type)}
                                                                                                                                aria-pressed={selected() ? 'true' : 'false'}
                                                                                                                                class={cn(
                                                                                                                                        'rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] transition-colors',
                                                                                                                                        selected()
                                                                                                                                                ? 'bg-white/[0.13] border-white/[0.28] text-foreground'
                                                                                                                                                : 'bg-white/[0.02] border-white/[0.07] text-muted-foreground hover:text-foreground hover:bg-white/[0.06]',
                                                                                                                                )}
                                                                                                                        >
                                                                                                                                {w.type}
                                                                                                                        </button>
                                                                                                                )
                                                                                                        }}
                                                                                                </For>
                                                                                        </div>
                                                                                </Show>
                                                                                <Show when={pkg.problems.length > 0}>
                                                                                        <p class="flex items-center gap-1.5 text-[11.5px] text-white/75 mt-2">
                                                                                                <AlertTriangle class="size-3 shrink-0" aria-hidden="true" />
                                                                                                <span class="truncate">{pkg.problems[0]!.message}</span>
                                                                                        </p>
                                                                                </Show>
                                                                        </div>

                                                                        {/* Footer actions */}
                                                                        <div class="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                                                                                <span class="font-mono text-[10.5px] tabular text-muted-foreground/80">
                                                                                        {pkgWidgets().length > 0
                                                                                                ? `${pkgWidgets().length} widget${pkgWidgets().length === 1 ? '' : 's'}`
                                                                                                : pkg.manifest.category}
                                                                                        {' · '}
                                                                                        {pkg.manifest.permissions.length} perm
                                                                                </span>
                                                                                <div class="flex items-center gap-1.5">
                                                                                        <Show when={pkg.history.length > 0}>
                                                                                                <button
                                                                                                        type="button"
                                                                                                        onClick={() => onRollback(pkg)}
                                                                                                        aria-label={`Roll ${pkg.manifest.name} back to v${pkg.history[0]}`}
                                                                                                        title={`Roll back to v${pkg.history[0]}`}
                                                                                                        class={cn(
                                                                                                                'inline-flex items-center gap-1 rounded-[6px] border border-white/[0.09] bg-white/[0.03] px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors',
                                                                                                                focusRing,
                                                                                                        )}
                                                                                                >
                                                                                                        <History class="size-3" aria-hidden="true" /> v{pkg.history[0]}
                                                                                                </button>
                                                                                        </Show>
                                                                                        <Show when={pkg.updateAvailable && pkg.enabled}>
                                                                                                <button
                                                                                                        type="button"
                                                                                                        onClick={() => onUpdate(pkg)}
                                                                                                        disabled={busyId() === pkg.manifest.id}
                                                                                                        class={cn(
                                                                                                                'inline-flex items-center gap-1 rounded-[6px] btn-tint-solid px-2.5 py-1 text-[11px] font-medium',
                                                                                                                focusRing,
                                                                                                        )}
                                                                                                >
                                                                                                        <RefreshCw
                                                                                                                class={cn('size-3', busyId() === pkg.manifest.id && 'animate-spin')}
                                                                                                                aria-hidden="true"
                                                                                                        />
                                                                                                        {busyId() === pkg.manifest.id ? 'Installing…' : `Update v${pkg.manifest.latest}`}
                                                                                                </button>
                                                                                        </Show>
                                                                                </div>
                                                                        </div>
                                                                </div>
                                                        </div>
                                                )
                                        }}
                                </For>
                        </div>
                </GlassCard>
        )
}
