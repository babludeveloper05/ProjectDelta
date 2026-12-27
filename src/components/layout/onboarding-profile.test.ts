import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeDiscoveryProgress,
  DISCOVERY_SPOTS,
  getDiscoverySpot,
  getPersonaProfile,
  resolveBeaconCoords,
  resolveBeaconsForTab,
  sortSpotsForPersona,
} from './onboarding-profile'

test('DISCOVERY_SPOTS covers core global controls, Settings sections, and tab editors', () => {
  const ids = DISCOVERY_SPOTS.map((s) => s.id)
  assert.ok(ids.includes('quick-switch'))
  assert.ok(ids.includes('profile-settings'))
  assert.ok(ids.includes('study-goals'))
  assert.ok(ids.includes('settings-appearance'))
  assert.ok(ids.includes('settings-layout'))
  assert.ok(ids.includes('settings-notifications'))
  assert.ok(ids.includes('learning-player'))
  assert.ok(ids.includes('syllabus-editor'))
  assert.ok(DISCOVERY_SPOTS.every((s) => s.location.length > 0 && s.how.length > 0 && s.selector.length > 0))
})

test('resolveBeaconsForTab surfaces global + active tab spots and respects mute/seen', () => {
  const home = resolveBeaconsForTab('home', [], [], false)
  assert.deepEqual(
    home.map((s) => s.id),
    ['quick-switch', 'profile-settings', 'home-skill-tree'],
  )

  const profile = resolveBeaconsForTab('profile', ['profile-settings'], [], false)
  assert.ok(profile.some((s) => s.id === 'settings-appearance'))
  assert.ok(!profile.some((s) => s.id === 'profile-settings'))

  assert.deepEqual(resolveBeaconsForTab('home', [], [], true), [])
})

test('sortSpotsForPersona puts undiscovered and persona-relevant settings first', () => {
  const sorted = sortSpotsForPersona('self-paced', ['quick-switch'], [])
  assert.equal(sorted[sorted.length - 1]?.id, 'quick-switch')
  assert.ok(sorted[0]!.personas.includes('self-paced'))
})

test('computeDiscoveryProgress accurately tracks seen, completed, and Explorer completion', () => {
  const initial = computeDiscoveryProgress('guided', [], [])
  assert.equal(initial.total, DISCOVERY_SPOTS.length)
  assert.equal(initial.completed, 0)
  assert.equal(initial.allCompleted, false)

  const partial = computeDiscoveryProgress('guided', ['quick-switch'], ['settings-appearance', 'study-goals'])
  assert.equal(partial.completed, 2)
  assert.equal(partial.seen, 3)
  assert.equal(partial.allCompleted, false)

  const allDone = computeDiscoveryProgress(
    'guided',
    [],
    DISCOVERY_SPOTS.map((s) => s.id),
  )
  assert.equal(allDone.completed, DISCOVERY_SPOTS.length)
  assert.equal(allDone.pct, 100)
  assert.equal(allDone.allCompleted, true)
})

test('resolveBeaconCoords positions beacon accurately relative to target corners', () => {
  const r = { left: 100, top: 200, right: 300, bottom: 260, width: 200, height: 60 }
  assert.deepEqual(resolveBeaconCoords(r, 'top-right'), { x: 298, y: 202 })
  assert.deepEqual(resolveBeaconCoords(r, 'center-right'), { x: 292, y: 230 })
  assert.deepEqual(resolveBeaconCoords(r, 'top-left'), { x: 108, y: 208 })
})

test('getDiscoverySpot and getPersonaProfile resolve entries cleanly', () => {
  assert.equal(getDiscoverySpot('settings-appearance')?.location, 'Avatar › Settings › Appearance')
  assert.equal(getDiscoverySpot('profile-settings')?.tab, 'global')
  assert.equal(getPersonaProfile('university').recommendedTab, 'learning')
})
