// Pure logic & locator registry for Project Delta's in-context Discovery
// Onboarding — pulsing beacons, exact "WHERE & HOW" breadcrumbs, and a
// non-blocking Wayfinder map pointing directly to every real setting/control.
import type { TabId } from '@/state/store'

export type LearnerPersonaId = 'exam' | 'university' | 'self-paced' | 'revision'
export type OnboardingPaceId = 'guided' | 'balanced' | 'fast'

export type ProgressiveHintId =
  | 'quick-switch'
  | 'profile-settings'
  | 'home-skill-tree'
  | 'learning-player'
  | 'syllabus-editor'
  | 'study-goals'
  | 'settings-appearance'
  | 'settings-layout'
  | 'settings-notifications'

export interface PersonaProfile {
  id: LearnerPersonaId
  title: string
  tagline: string
  recommendedTab: TabId
}

export interface DiscoverySpot {
  id: ProgressiveHintId
  /** Tab where the anchor lives, or 'global' if visible across workspace chrome. */
  tab: TabId | 'global'
  /** Exact breadcrumb showing WHERE this control lives. */
  location: string
  /** Short feature/setting title. */
  title: string
  /** Concise HOW-to explanation (1 sentence, zero wall of text). */
  how: string
  /** Selector for the real DOM control/card (supports comma-separated fallback). */
  selector: string
  /** Optional jumpToSettings() signal before scrolling on Profile page. */
  openSettings?: boolean
  /** Optional primary button label that interacts with or focuses the real control. */
  tryLabel?: string
  /** Optional action mode when user clicks tryLabel. */
  tryAction?: 'click' | 'focus-input' | 'scroll'
  /** Which personas benefit most from this spot (always discoverable in the map). */
  personas: readonly LearnerPersonaId[]
  /** Offset tweak for beacon dot relative to element top-right corner. */
  beaconCorner?: 'top-right' | 'center-right' | 'top-left'
  rewardXp: number
}

export const ONBOARDING_SETUP_XP = 50
export const PROGRESSIVE_HINT_XP = 15
export const PROGRESSIVE_BONUS_XP = 40

export const PERSONA_PROFILES: readonly PersonaProfile[] = [
  {
    id: 'exam',
    title: 'Competitive Exam',
    tagline: 'Countdowns, goals & mock prep',
    recommendedTab: 'home',
  },
  {
    id: 'university',
    title: 'University',
    tagline: 'Courses, lectures & syllabus',
    recommendedTab: 'learning',
  },
  {
    id: 'self-paced',
    title: 'Self-Taught',
    tagline: 'Custom tracks & layout',
    recommendedTab: 'learning',
  },
  {
    id: 'revision',
    title: 'Revision',
    tagline: 'Quick jumps & shortcuts',
    recommendedTab: 'tests',
  },
] as const

export const DISCOVERY_SPOTS: readonly DiscoverySpot[] = [
  {
    id: 'quick-switch',
    tab: 'global',
    location: 'Top bar › Quick switch',
    title: 'Jump to any setting or page',
    how: 'Click here or press Ctrl/⌘+K to search settings, lectures, notes, and shortcuts.',
    selector: 'button[aria-label="Search or jump to anything"], button[aria-label="Search Project Delta"], button[aria-label="Search Project Delta (Ctrl+K)"]',
    tryLabel: 'Open palette',
    tryAction: 'click',
    personas: ['exam', 'university', 'self-paced', 'revision'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'profile-settings',
    tab: 'global',
    location: 'Sidebar / Top bar › Avatar',
    title: 'Profile & all Settings live here',
    how: 'Click your avatar to open your profile, goals, theme, density, motion, and backups.',
    selector: '[aria-label="Your profile and settings"]',
    tryLabel: 'Open Settings',
    tryAction: 'click',
    personas: ['exam', 'university', 'self-paced', 'revision'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'study-goals',
    tab: 'profile',
    location: 'Avatar › Settings › Study Goals',
    title: 'Daily hours & countdown date',
    how: 'Set how many hours you aim to study per day, rename your countdown, and pick a target date.',
    selector: '[data-guide="study-goals"]',
    openSettings: true,
    tryLabel: 'Focus input',
    tryAction: 'focus-input',
    personas: ['exam', 'university', 'revision'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'settings-appearance',
    tab: 'profile',
    location: 'Avatar › Settings › Appearance',
    title: 'Theme tint, scale, density & motion',
    how: 'Switch accent colors, UI zoom scale, card density, numerals, and reduced motion right here.',
    selector: '[data-guide="settings-appearance"]',
    openSettings: true,
    personas: ['exam', 'university', 'self-paced', 'revision'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'settings-layout',
    tab: 'profile',
    location: 'Avatar › Settings › Dashboard Layout',
    title: 'Rearrange & customize widgets',
    how: 'Pick a layout preset or open the board editor to add, remove, drag, and resize tiles.',
    selector: '[data-guide="settings-layout"]',
    openSettings: true,
    personas: ['self-paced', 'exam'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'settings-notifications',
    tab: 'profile',
    location: 'Avatar › Settings › Notifications',
    title: 'Notification & alert rules',
    how: 'Allow or mute each notification type individually, or send a test alert to preview.',
    selector: '[data-guide="settings-notifications"]',
    openSettings: true,
    personas: ['exam', 'university'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'home-skill-tree',
    tab: 'home',
    location: 'Home › Interactive Skill Tree',
    title: 'Branching chapter mastery map',
    how: 'Click any chapter node to inspect its lectures, check progress, and jump straight in.',
    selector: '[data-guide="skill-tree"]',
    tryLabel: 'Jump to map',
    tryAction: 'scroll',
    personas: ['exam', 'university', 'self-paced'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'learning-player',
    tab: 'learning',
    location: 'Learn › Lectures',
    title: 'Chaptered video player controls',
    how: 'Pick any lecture to open the inline player with hover frame previews, chapter jumps, speed presets, and Space/M keys.',
    selector: '[data-guide="featured-player"]',
    tryLabel: 'Jump to lectures',
    tryAction: 'scroll',
    personas: ['university', 'self-paced', 'revision'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
  {
    id: 'syllabus-editor',
    tab: 'syllabus',
    location: 'Syllabus › Subject editor',
    title: 'Customize subjects & chapters',
    how: 'Add your own subjects and comma-separated topics — tests, lessons, and Skill Tree adapt live.',
    selector: '[data-guide="syllabus-editor"]',
    tryLabel: 'Add subject',
    tryAction: 'focus-input',
    personas: ['exam', 'university', 'self-paced'],
    beaconCorner: 'top-right',
    rewardXp: PROGRESSIVE_HINT_XP,
  },
] as const

export function getPersonaProfile(id: LearnerPersonaId): PersonaProfile {
  return PERSONA_PROFILES.find((p) => p.id === id) ?? PERSONA_PROFILES[0]!
}

export function getDiscoverySpot(id: ProgressiveHintId): DiscoverySpot | null {
  return DISCOVERY_SPOTS.find((s) => s.id === id) ?? null
}

/** Spots that should display a live pulsing beacon on the current tab. */
export function resolveBeaconsForTab(
  tab: TabId,
  dismissedIds: readonly string[],
  completedIds: readonly string[],
  muted: boolean,
): DiscoverySpot[] {
  if (muted) return []
  const seen = new Set<string>([...dismissedIds, ...completedIds])
  return DISCOVERY_SPOTS.filter(
    (spot) => (spot.tab === 'global' || spot.tab === tab) && !seen.has(spot.id),
  )
}

/** Sorts the full "Where settings live" map so the user's persona priorities appear first. */
export function sortSpotsForPersona(
  persona: LearnerPersonaId,
  dismissedIds: readonly string[],
  completedIds: readonly string[],
): DiscoverySpot[] {
  const seen = new Set<string>([...dismissedIds, ...completedIds])
  return DISCOVERY_SPOTS.toSorted((a, b) => {
    const aDone = seen.has(a.id) ? 1 : 0
    const bDone = seen.has(b.id) ? 1 : 0
    if (aDone !== bDone) return aDone - bDone
    const aRel = a.personas.includes(persona) ? 0 : 1
    const bRel = b.personas.includes(persona) ? 0 : 1
    return aRel - bRel
  })
}

export interface DiscoveryProgress {
  completed: number
  seen: number
  total: number
  pct: number
  allCompleted: boolean
}

export function computeDiscoveryProgress(
  _pace: OnboardingPaceId,
  dismissedIds: readonly string[],
  completedIds: readonly string[],
): DiscoveryProgress {
  const total = DISCOVERY_SPOTS.length
  const doneSet = new Set(completedIds)
  const seenSet = new Set([...dismissedIds, ...completedIds])
  let completed = 0
  let seen = 0
  for (const spot of DISCOVERY_SPOTS) {
    if (doneSet.has(spot.id)) completed++
    if (seenSet.has(spot.id)) seen++
  }
  return {
    completed,
    seen,
    total,
    pct: total > 0 ? Math.round((seen / total) * 100) : 100,
    allCompleted: total > 0 && completed === total,
  }
}

export function resolveBeaconCoords(
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  corner: DiscoverySpot['beaconCorner'] = 'top-right',
): { x: number; y: number } {
  if (corner === 'center-right') {
    return { x: rect.right - 8, y: rect.top + rect.height / 2 }
  }
  if (corner === 'top-left') {
    return { x: rect.left + 8, y: rect.top + 8 }
  }
  return { x: rect.right - 2, y: rect.top + 2 }
}
