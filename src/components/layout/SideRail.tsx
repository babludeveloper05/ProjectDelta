// SideRail — slim dark left vertical navigation rail (desktop) + compact
// mobile header and bottom navigation strip. Mirrors the rounded inset
// workspace shell pattern with stacked icon+label destinations, quick-create
// action trigger, flyout workspaces menu, and bottom utility controls.
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import type { Component } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore, type TabId } from '@/state/store'
import { pathForTab } from '@/lib/routes'
import { resolve } from '@/lib/navigation'
import { Avatar, DeltaLogo, IconButton } from '@/components/ui'
import NotificationBell from './NotificationBell'
import { openPalette } from '@/state/palette-state.solid'
import { playActionTick } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import {
  BookOpen,
  ClipboardList,
  GraduationCap,
  House,
  ListChecks,
  MessageCircle,
  NotebookPen,
  Pencil,
  Search,
  Target,
  Timer,
  X,
} from '@/components/icons'
import type { LucideIconProps } from '@/components/icons'

type IconComponent = Component<LucideIconProps>

export const RAIL_ITEMS: { id: TabId; label: string; icon: IconComponent }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'learning', label: 'Learn', icon: GraduationCap },
  { id: 'notes', label: 'Notes', icon: NotebookPen },
  { id: 'tests', label: 'Tests', icon: ClipboardList },
  { id: 'syllabus', label: 'Syllabus', icon: ListChecks },
]

export const TAB_LABELS: Partial<Record<TabId, string>> = {
  home: 'Quest Hub',
  learning: 'Learning',
  tests: 'Test Arena',
  notes: 'Notes',
  focus: 'Focus Studio',
  analytics: 'Analytics',
  profile: 'Profile & Settings',
  syllabus: 'Syllabus Map',
  doubts: 'Doubt Forum',
  playground: 'Board Editor',
}

export function DesktopSideRail(): JSX.Element {
  const [quickOpen, setQuickOpen] = createSignal(false)

  const profileName = createMemo(() => app.profile.name)
  const onProfile = createMemo(() => app.activeTab === 'profile')

  createEffect(
    () => app.activeTab,
    () => {
      setQuickOpen(false)
    },
  )

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && quickOpen()) {
      setQuickOpen(false)
    }
  }

  onSettled(() => {
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  })



  const QUICK_ACTIONS: { label: string; subtitle: string; icon: IconComponent; run: () => void }[] = [
    {
      label: 'New study note',
      subtitle: 'Draft a quick formula or concept',
      icon: Pencil,
      run: () => {
        const sub = appStore.getState().subjects[0]?.name ?? 'General'
        appStore.getState().addNote({ title: 'Untitled note', subject: sub, content: '', tags: [] })
        app.setTab('notes')
        toast('Note created — start writing')
      },
    },
    {
      label: 'Start focus sprint',
      subtitle: 'Launch a timed distraction-free session',
      icon: Timer,
      run: () => app.setTab('focus'),
    },
    {
      label: 'Take practice test',
      subtitle: 'Open the timed Test Arena',
      icon: Target,
      run: () => app.setTab('tests'),
    },
    {
      label: 'Ask a doubt',
      subtitle: 'Post a question to your forum',
      icon: MessageCircle,
      run: () => app.setTab('doubts'),
    },
    {
      label: 'Browse lectures',
      subtitle: 'Continue your course modules',
      icon: BookOpen,
      run: () => app.setTab('learning'),
    },
  ]

  return (
    <aside
      aria-label="Primary workspace navigation"
      class="hidden lg:flex flex-col items-center justify-between w-[68px] shrink-0 pt-1.5 pb-3 px-0 select-none relative z-40"
    >
      {/* Top Group: Quick Action + Stacked Nav Destinations */}
      <div class="flex flex-col items-center gap-2.5 w-full">
        {/* Primary Quick-Create Trigger */}
        <div class="relative">
          <button
            type="button"
            onClick={() => {
              playActionTick(app.soundEnabled)
              setQuickOpen(!quickOpen())
            }}
            aria-label={quickOpen() ? 'Close quick create menu' : 'Quick create study action'}
            aria-expanded={quickOpen() ? 'true' : 'false'}
            aria-haspopup="menu"
            title="Quick create"
            class={cn(
              'grid place-items-center size-9 rounded-[9px] transition-all duration-150 active:scale-95',
              quickOpen()
                ? 'btn-tint-solid'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-foreground ring-1 ring-inset ring-white/[0.11]',
            )}
          >
            <Show when={quickOpen()} fallback={<Pencil class="size-[15px]" aria-hidden="true" />}>
              <X class="size-[15px]" aria-hidden="true" />
            </Show>
          </button>

          <Show when={quickOpen()}>
            <button
              type="button"
              class="fixed inset-0 z-[70] cursor-default"
              aria-label="Close quick create menu"
              onClick={() => setQuickOpen(false)}
            ></button>
            <div
              role="menu"
              aria-label="Quick study actions"
              class="absolute left-[calc(100%+12px)] top-0 z-[75] w-64 glass-strong rounded-[12px] elev-3 p-1.5"
            >
              <p class="px-2.5 pt-1.5 pb-1.5 kicker">
                Quick Actions
              </p>
              <For each={QUICK_ACTIONS}>
                {(action) => (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      setQuickOpen(false)
                      action.run()
                    }}
                    class="w-full flex items-center gap-2.5 rounded-[8px] px-2 py-2 text-left text-foreground/90 hover:bg-white/[0.075] hover:text-white transition-colors duration-150"
                  >
                    <span class="grid place-items-center size-7 rounded-[6px] bg-white/[0.06] text-foreground/85 shrink-0">
                      <action.icon class="size-3.5" aria-hidden="true" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block text-[12.5px] font-medium truncate">{action.label}</span>
                      <span class="block text-[11px] text-muted-foreground truncate">{action.subtitle}</span>
                    </span>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>

        <span aria-hidden="true" class="w-6 h-px bg-white/[0.08] my-0.5"></span>

        {/* Stacked Icon + Label Navigation Items */}
        <nav aria-label="Primary" class="flex flex-col items-center gap-1.5 w-full">
          <For each={RAIL_ITEMS}>
            {(item) => {
              const active = () => app.activeTab === item.id
              return (
                <a
                  href={resolve(pathForTab(item.id))}
                  aria-current={active() ? 'page' : undefined}
                  class={cn(
                    'relative group flex flex-col items-center gap-1 w-full py-1 transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.93] outline-none',
                    active() ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                  onClick={() => {
                    if (!active()) playActionTick(app.soundEnabled)
                  }}
                >
                  <Show when={active()}>
                    <span
                      aria-hidden="true"
                      class="nav-snap-y absolute left-0 top-1/2 -translate-y-1/2 h-6 w-[2.5px] rounded-r-[2px]"
                      style="background: var(--tint-signal)"
                    />
                  </Show>
                  <span
                    class={cn(
                      'grid place-items-center size-9 rounded-[9px] transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]',
                      active()
                        ? 'bg-transparent ring-1 ring-inset ring-white/[0.12] scale-[1.03]'
                        : 'bg-transparent group-hover:bg-white/[0.055]',
                    )}
                    style={active() ? 'color: var(--tint-signal)' : undefined}
                  >
                    <item.icon class="size-[17px] shrink-0" aria-hidden="true" />
                  </span>
                  <span class={cn('text-[10.5px] leading-none tracking-[0.01em] whitespace-nowrap', active() ? 'font-semibold text-foreground' : 'font-medium')}>
                    {item.label}
                  </span>
                </a>
              )
            }}
          </For>
        </nav>
      </div>

      {/* Bottom Utility Cluster */}
      <div class="flex flex-col items-center gap-2 w-full pt-2">
        <span aria-hidden="true" class="w-6 h-px bg-white/[0.08] mb-0.5"></span>

        <NotificationBell placement="rail" />

        <a
          href={resolve(pathForTab('profile'))}
          aria-label="Your profile and settings"
          aria-current={onProfile() ? 'page' : undefined}
          title="Profile & Settings"
          class={cn(
            'rounded-full transition-all duration-150 shrink-0 mt-1',
            onProfile()
              ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
              : 'opacity-90 hover:opacity-100 hover:ring-1 hover:ring-white/25',
          )}
        >
          <Avatar name={profileName()} size={32} />
        </a>
      </div>
    </aside>
  )
}

export function MobileTopBar(): JSX.Element {
  const profileName = createMemo(() => app.profile.name)
  const onProfile = createMemo(() => app.activeTab === 'profile')
  const pageTitle = createMemo(() => TAB_LABELS[app.activeTab] ?? 'Project Delta')

  return (
    <header class="lg:hidden shrink-0 h-12 px-3.5 border-b border-white/[0.08] bg-[oklch(0.115_0_0/0.96)] backdrop-blur-md flex items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 min-w-0">
        <a
          href={resolve(pathForTab('home'))}
          aria-label="Project Delta — go to Quest Hub"
          class="grid place-items-center size-7 rounded-[7px] shrink-0 transition-transform active:scale-95"
        >
          <DeltaLogo class="size-5.5" />
        </a>
        <h1 class="font-heading text-[14.5px] font-semibold tracking-tight text-foreground truncate">
          {pageTitle()}
        </h1>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <IconButton label="Search Project Delta" class="size-8" onclick={() => openPalette('topbar')}>
          <Search class="size-3.5" />
        </IconButton>
        <NotificationBell compact />
        <a
          href={resolve(pathForTab('profile'))}
          aria-label="Your profile and settings"
          aria-current={onProfile() ? 'page' : undefined}
          class={cn(
            'rounded-full transition-all shrink-0',
            onProfile() && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
          )}
        >
          <Avatar name={profileName()} size={28} />
        </a>
      </div>
    </header>
  )
}

const MOBILE_NAV_ITEMS: { id: TabId; label: string; icon: IconComponent }[] = [
  ...RAIL_ITEMS,
  { id: 'focus', label: 'Focus', icon: Timer },
]

export function MobileBottomNav(): JSX.Element {
  return (
    <nav
      aria-label="Mobile navigation"
      class="lg:hidden shrink-0 border-t border-white/[0.08] bg-[oklch(0.112_0_0/0.97)] backdrop-blur-md px-1 pt-0 pb-[max(0.25rem,env(safe-area-inset-bottom))] flex items-stretch justify-around"
    >
      <For each={MOBILE_NAV_ITEMS}>
        {(item) => {
          const active = () =>
            item.id === 'focus'
              ? app.activeTab === 'focus' || (app.activeTab === 'home' && app.dashboardView === 'focus')
              : app.activeTab === item.id && app.dashboardView !== 'focus'
          return (
            <a
              href={resolve(pathForTab(item.id))}
              aria-current={active() ? 'page' : undefined}
              onClick={() => {
                if (!active()) {
                  playActionTick(app.soundEnabled)
                  try {
                    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                      navigator.vibrate(6)
                    }
                  } catch {
                    /* vibrate unsupported */
                  }
                }
              }}
              class={cn(
                'relative flex-1 flex flex-col items-center justify-center gap-0.5 pt-2 pb-1 text-[10px] sm:text-[10.5px] font-medium transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.92] whitespace-nowrap',
                active() ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground',
              )}
              style={active() ? 'color: var(--tint-signal)' : undefined}
            >
              <Show when={active()}>
                <span
                  aria-hidden="true"
                  class="nav-snap-x absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-7 rounded-b-[2px]"
                  style="background: var(--tint-signal)"
                />
              </Show>
              <item.icon class={cn('size-4 shrink-0 transition-transform duration-150', active() && 'scale-[1.06]')} aria-hidden="true" />
              <span>{item.label}</span>
            </a>
          )
        }}
      </For>
    </nav>
  )
}
