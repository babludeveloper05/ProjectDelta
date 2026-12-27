// Browser-local SQLite engine (sql.js WebAssembly + IndexedDB binary storage).
// All catalog reads, question lookups, and user mutations persist locally in a
// real SQLite database file (`delta.sqlite`) with zero backend server.

import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import type { StoreApi } from 'zustand/vanilla'
import type {
  Achievement,
  ActivityItem,
  Chapter,
  DoubtItem,
  DoubtReplyItem,
  HeatCell,
  LiveSession,
  NoteItem,
  Question,
  Subject,
  TestItem,
  Video,
} from '../data/content/content-types'
import { registerBaseCatalog } from '../data/content/curriculum'
import type { ContentPayload, DeltaState, HistoryRow, VideoProgress } from '../state/store'
import { clearDbBytes, loadDbBytes, saveDbBytes } from './idb'
import { SCHEMA_SQL } from './schema'
import { seedDatabaseIfEmpty } from './seed'

const APP_STATE_KEYS = [
  'streak',
  'dailyGoalHours',
  'hoursToday',
  'customCountdownDate',
  'countdownLabel',
  'quickScratch',
  'widgets',
  'gridMode',
  'onboardingDone',
  'onboardingPersona',
  'onboardingPace',
  'onboardingDismissedHints',
  'onboardingCompletedHints',
  'onboardingHintsMuted',
  'onboardingXpAwarded',
  'onboardingBonusAwarded',
  'customCurriculum',
  'selectedSubjects',
  'liveAttended',
  'profile',
  'focusLenMin',
  'focusLeft',
  'focusSessionsToday',
  'focusSessionsTotal',
  'unlockedExtra',
  'votedDoubts',
  'doubtsAsked',
  'points',
  'pointsToday',
  'claimedQuestsByDate',
  'soundEnabled',
  'dashboardView',
  'nightOwlCount',
  'earlyBirdCount',
  'lastOwlDay',
  'lastBirdDay',
  'notifications',
  'lastActiveDay',
  'nextClassIdx',
  'notifPrefs',
  'reduceMotion',
  'density',
  'numericStyle',
  'accent',
  'uiScale',
  'streakWeek',
  'notifNoCollapse',
  'autoCloudSave',
  'lastAutoSaveAt',
  'localRowsSeeded',
] as const satisfies readonly (keyof DeltaState)[]

export interface DatabaseSnapshot {
  content: ContentPayload
  videoProgress: Record<string, VideoProgress>
  appState: Partial<DeltaState>
  wasSeeded: boolean
}

let dbInstance: Database | null = null
let initPromise: Promise<{ db: Database; wasSeeded: boolean }> | null = null
let persistTimer: ReturnType<typeof setTimeout> | null = null
let dirty = false
let lifecycleWired = false
let lastSeededFlag = false
let syncUnsub: (() => void) | null = null
let syncSuspended = false

// Reference snapshot so subscriber only rewrites tables that actually changed.
interface LastSyncedRefs {
  subjects?: Subject[]
  chapters?: Chapter[]
  videos?: Video[]
  tests?: TestItem[]
  liveSessions?: LiveSession[]
  achievements?: Achievement[]
  activity?: ActivityItem[]
  history?: HistoryRow[]
  notes?: NoteItem[]
  doubts?: DoubtItem[]
  studyHours?: { day: string; hours: number }[]
  scoreTrend?: { test: string; score: number }[]
  subjectCompletion?: { subject: string; value: number }[]
  studyHeatmap?: HeatCell[]
  videoProgress?: Record<string, VideoProgress>
  appStateJson: Map<string, string>
}

const lastRefs: LastSyncedRefs = {
  appStateJson: new Map(),
}

function wirePersistLifecycle() {
  if (lifecycleWired || typeof window === 'undefined') return
  lifecycleWired = true
  const onLeave = () => {
    void flushPersist()
  }
  window.addEventListener('pagehide', onLeave)
  window.addEventListener('beforeunload', onLeave)
}

function attachDevHandle(db: Database) {
  if (typeof window === 'undefined' || !import.meta.env.DEV) return
  const handle = {
    wasSeeded: () => lastSeededFlag,
    tables: (): Record<string, number> => {
      const res = db.exec(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      const names = (res[0]?.values ?? []).map((row) => String(row[0]))
      const counts: Record<string, number> = {}
      for (const name of names) {
        const c = db.exec(`SELECT COUNT(*) FROM "${name.replace(/"/g, '""')}"`)
        counts[name] = Number(c[0]?.values[0]?.[0] ?? 0)
      }
      return counts
    },
    query: (sql: string, params?: SqlValue[]) => {
      const stmt = db.prepare(sql)
      if (params) stmt.bind(params)
      const rows: Record<string, SqlValue>[] = []
      while (stmt.step()) {
        rows.push(stmt.getAsObject())
      }
      stmt.free()
      return rows
    },
    exportSizeBytes: () => db.export().byteLength,
  }
  ;(window as unknown as { __deltaDb: typeof handle }).__deltaDb = handle
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const bin = atob(base64)
  const buf = new ArrayBuffer(bin.length)
  const view = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) {
    view[i] = bin.charCodeAt(i)
  }
  return buf
}

async function loadSqlWasmBinary(): Promise<ArrayBuffer> {
  // Dynamic virtual module keeps SQLite WASM in a separate async JS chunk with
  // zero runtime HTTP request for /sql-wasm.wasm (avoids proxy/subpath/CORS errors).
  const mod = await import('virtual:sql-wasm-base64')
  return decodeBase64ToArrayBuffer(mod.default)
}

export async function initSqliteDatabase(): Promise<{ db: Database; wasSeeded: boolean }> {
  if (dbInstance) return { db: dbInstance, wasSeeded: lastSeededFlag }
  if (initPromise) return initPromise

  initPromise = (async () => {
    const wasmBinary = await loadSqlWasmBinary()
    const SQL = await initSqlJs({
      wasmBinary,
    })

    const existingBytes = await loadDbBytes()
    const db = existingBytes && existingBytes.byteLength > 0 ? new SQL.Database(existingBytes) : new SQL.Database()

    db.run(SCHEMA_SQL)
    const wasSeeded = await seedDatabaseIfEmpty(db)

    if (wasSeeded || !existingBytes) {
      await saveDbBytes(db.export())
    }

    dbInstance = db
    lastSeededFlag = wasSeeded
    wirePersistLifecycle()
    attachDevHandle(db)
    return { db, wasSeeded }
  })().catch((err) => {
    initPromise = null
    throw err
  })

  return initPromise
}

export function getSqliteDb(): Database | null {
  return dbInstance
}

export function schedulePersist(delayMs = 200): void {
  dirty = true
  if (persistTimer !== null) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    void flushPersist()
  }, delayMs)
}

export async function flushPersist(): Promise<void> {
  if (persistTimer !== null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  if (!dirty || !dbInstance) return
  dirty = false
  try {
    await saveDbBytes(dbInstance.export())
  } catch (err) {
    dirty = true
    console.error('[sqlite] persist failed:', err)
  }
}

export async function exportSqliteDatabaseBytes(): Promise<Uint8Array> {
  const { db } = await initSqliteDatabase()
  await flushPersist()
  return db.export()
}

export async function importSqliteDatabaseBytes(bytes: Uint8Array): Promise<void> {
  if (!bytes || bytes.byteLength < 100) {
    throw new Error('The selected file is empty or not a valid SQLite database.')
  }
  const wasmBinary = await loadSqlWasmBinary()
  const SQL = await initSqlJs({ wasmBinary })
  const candidate = new SQL.Database(bytes)
  try {
    const res = candidate.exec(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('subjects', 'chapters', 'videos', 'app_state')`,
    )
    const found = new Set((res[0]?.values ?? []).map((row) => String(row[0])))
    if (found.size < 4) {
      throw new Error('This SQLite file is missing required Project Delta tables.')
    }
    await saveDbBytes(candidate.export())
  } finally {
    try {
      candidate.close()
    } catch {
      /* ignore close errors */
    }
  }
}

export async function resetSqliteDatabase(): Promise<void> {
  if (persistTimer !== null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  dirty = false
  if (syncUnsub) {
    syncUnsub()
    syncUnsub = null
  }
  if (dbInstance) {
    try {
      dbInstance.close()
    } catch {
      /* ignore close errors */
    }
    dbInstance = null
  }
  initPromise = null
  lastSeededFlag = false
  lastRefs.appStateJson.clear()
  lastRefs.subjects = undefined
  lastRefs.chapters = undefined
  lastRefs.videos = undefined
  lastRefs.tests = undefined
  lastRefs.liveSessions = undefined
  lastRefs.achievements = undefined
  lastRefs.activity = undefined
  lastRefs.history = undefined
  lastRefs.notes = undefined
  lastRefs.doubts = undefined
  lastRefs.studyHours = undefined
  lastRefs.scoreTrend = undefined
  lastRefs.subjectCompletion = undefined
  lastRefs.studyHeatmap = undefined
  lastRefs.videoProgress = undefined
  await clearDbBytes()
}

function queryRows<T>(db: Database, sql: string, mapRow: (row: Record<string, SqlValue>) => T): T[] {
  const stmt = db.prepare(sql)
  const out: T[] = []
  while (stmt.step()) {
    out.push(mapRow(stmt.getAsObject()))
  }
  stmt.free()
  return out
}

function safeParseJson<T>(raw: SqlValue | undefined, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function loadContentFromDb(db: Database): ContentPayload {
  const subjects = queryRows<Subject>(
    db,
    `SELECT id, name, icon, color, topics_json FROM subjects ORDER BY sort_order ASC`,
    (r) => {
      const topics = r.topics_json ? safeParseJson<string[] | undefined>(r.topics_json, undefined) : undefined
      return {
        id: String(r.id),
        name: String(r.name),
        icon: String(r.icon),
        color: String(r.color),
        ...(topics && topics.length > 0 ? { topics } : {}),
      }
    },
  )

  const chapters = queryRows<Chapter>(
    db,
    `SELECT id, subject_id, number, title, topic_count, duration_min FROM chapters ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      subjectId: String(r.subject_id),
      number: Number(r.number),
      title: String(r.title),
      topicCount: Number(r.topic_count),
      durationMin: Number(r.duration_min),
    }),
  )

  const videos = queryRows<Video>(
    db,
    `SELECT id, chapter_id, subject_id, number, title, instructor, duration_sec FROM videos ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      chapterId: String(r.chapter_id),
      subjectId: String(r.subject_id),
      number: Number(r.number),
      title: String(r.title),
      instructor: String(r.instructor),
      durationSec: Number(r.duration_sec),
    }),
  )

  const tests = queryRows<TestItem>(
    db,
    `SELECT id, name, type, subject, question_count, duration_min, deadline_hours, difficulty FROM tests ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      name: String(r.name),
      type: String(r.type),
      subject: String(r.subject),
      questionCount: Number(r.question_count),
      durationMin: Number(r.duration_min),
      deadlineHours: r.deadline_hours === null || r.deadline_hours === undefined ? null : Number(r.deadline_hours),
      difficulty: String(r.difficulty) as TestItem['difficulty'],
    }),
  )

  const liveSessions = queryRows<LiveSession>(
    db,
    `SELECT id, subject, topic, instructor, starts_in_hours, viewers, is_live FROM live_sessions ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      subject: String(r.subject),
      topic: String(r.topic),
      instructor: String(r.instructor),
      startsInHours: Number(r.starts_in_hours),
      viewers: Number(r.viewers),
      isLive: Number(r.is_live) === 1,
    }),
  )

  const achievements = queryRows<Achievement>(
    db,
    `SELECT id, title, description, category, rarity, icon, earned, earned_at, progress FROM achievements ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      title: String(r.title),
      description: String(r.description),
      category: String(r.category) as Achievement['category'],
      rarity: String(r.rarity) as Achievement['rarity'],
      icon: String(r.icon),
      earned: Number(r.earned) === 1,
      earnedAt: r.earned_at === null || r.earned_at === undefined ? null : String(r.earned_at),
      progress: Number(r.progress),
    }),
  )

  const activity = queryRows<ActivityItem>(
    db,
    `SELECT id, type, label, minutes_ago FROM activity ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      type: String(r.type),
      label: String(r.label),
      minutesAgo: Number(r.minutes_ago),
    }),
  )

  const history = queryRows<HistoryRow>(
    db,
    `SELECT id, name, type, subject, days_ago, score, total, time_taken, trend FROM test_history ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      name: String(r.name),
      type: String(r.type),
      subject: String(r.subject),
      daysAgo: Number(r.days_ago),
      score: Number(r.score),
      total: Number(r.total),
      timeTaken: Number(r.time_taken),
      trend: Number(r.trend),
    }),
  )

  const notes = queryRows<NoteItem>(
    db,
    `SELECT id, title, subject, content, tags_json, pinned, updated_at FROM notes ORDER BY sort_order ASC`,
    (r) => ({
      id: String(r.id),
      title: String(r.title),
      subject: String(r.subject),
      content: String(r.content),
      tags: safeParseJson<string[]>(r.tags_json, []),
      ...(Number(r.pinned) === 1 ? { pinned: true } : {}),
      updatedAt: Number(r.updated_at),
    }),
  )

  const doubts = queryRows<DoubtItem>(
    db,
    `SELECT id, text, subject, asker, answers, upvotes, hours_ago, resolved, mine, replies_json, accepted_reply_id FROM doubts ORDER BY sort_order ASC`,
    (r) => {
      const replies = r.replies_json ? safeParseJson<DoubtReplyItem[] | undefined>(r.replies_json, undefined) : undefined
      return {
        id: String(r.id),
        text: String(r.text),
        subject: String(r.subject),
        asker: String(r.asker),
        answers: Number(r.answers),
        upvotes: Number(r.upvotes),
        hoursAgo: Number(r.hours_ago),
        resolved: Number(r.resolved) === 1,
        mine: Number(r.mine) === 1,
        ...(replies ? { replies } : {}),
        ...(r.accepted_reply_id ? { acceptedReplyId: String(r.accepted_reply_id) } : {}),
      }
    },
  )

  const studyHours = queryRows<{ day: string; hours: number }>(
    db,
    `SELECT day, hours FROM study_hours ORDER BY sort_order ASC`,
    (r) => ({ day: String(r.day), hours: Number(r.hours) }),
  )

  const scoreTrend = queryRows<{ test: string; score: number }>(
    db,
    `SELECT test, score FROM score_trend ORDER BY sort_order ASC`,
    (r) => ({ test: String(r.test), score: Number(r.score) }),
  )

  const subjectCompletion = queryRows<{ subject: string; value: number }>(
    db,
    `SELECT subject, value FROM subject_completion ORDER BY sort_order ASC`,
    (r) => ({ subject: String(r.subject), value: Number(r.value) }),
  )

  const studyHeatmap = queryRows<HeatCell>(
    db,
    `SELECT date, minutes FROM study_heatmap ORDER BY date ASC`,
    (r) => ({ date: String(r.date), minutes: Number(r.minutes) }),
  )

  return {
    subjects,
    chapters,
    videos,
    tests,
    liveSessions,
    achievements,
    activity,
    history,
    notes,
    doubts,
    studyHours,
    scoreTrend,
    subjectCompletion,
    studyHeatmap,
  }
}

export function loadVideoProgressFromDb(db: Database): Record<string, VideoProgress> {
  const rows = queryRows<{ videoId: string; fraction: number; completed: boolean }>(
    db,
    `SELECT video_id, fraction, completed FROM video_progress`,
    (r) => ({
      videoId: String(r.video_id),
      fraction: Number(r.fraction),
      completed: Number(r.completed) === 1,
    }),
  )
  const map: Record<string, VideoProgress> = {}
  for (const row of rows) {
    map[row.videoId] = { fraction: row.fraction, completed: row.completed }
  }
  return map
}

export function loadAppStateFromDb(db: Database): Partial<DeltaState> {
  const rows = queryRows<{ key: string; valueJson: string }>(
    db,
    `SELECT key, value_json FROM app_state`,
    (r) => ({ key: String(r.key), valueJson: String(r.value_json) }),
  )
  const out: Record<string, unknown> = {}
  for (const row of rows) {
    try {
      out[row.key] = JSON.parse(row.valueJson)
      lastRefs.appStateJson.set(row.key, row.valueJson)
    } catch {
      /* ignore corrupt single row */
    }
  }
  return out as Partial<DeltaState>
}

export async function loadDatabaseSnapshot(): Promise<DatabaseSnapshot> {
  const { db, wasSeeded } = await initSqliteDatabase()
  const content = loadContentFromDb(db)
  const videoProgress = loadVideoProgressFromDb(db)
  const appState = loadAppStateFromDb(db)

  // Register catalog loaded from SQLite as base data for custom curriculum edits.
  registerBaseCatalog(content.subjects, content.chapters, content.videos)

  // Record loaded references so we don't immediately rewrite identical tables.
  lastRefs.subjects = content.subjects
  lastRefs.chapters = content.chapters
  lastRefs.videos = content.videos
  lastRefs.tests = content.tests
  lastRefs.liveSessions = content.liveSessions
  lastRefs.achievements = content.achievements
  lastRefs.activity = content.activity
  lastRefs.history = content.history
  lastRefs.notes = content.notes
  lastRefs.doubts = content.doubts
  lastRefs.studyHours = content.studyHours
  lastRefs.scoreTrend = content.scoreTrend
  lastRefs.subjectCompletion = content.subjectCompletion
  lastRefs.studyHeatmap = content.studyHeatmap
  lastRefs.videoProgress = videoProgress

  return { content, videoProgress, appState, wasSeeded }
}

/** Query practice test questions directly from the SQLite `questions` table. */
export async function queryQuestionsFromDb(count: number, subjectNames?: readonly string[]): Promise<Question[]> {
  const { db } = await initSqliteDatabase()
  const pool =
    subjectNames && subjectNames.length > 0 ? [...subjectNames] : ['Physics', 'Chemistry', 'Maths']

  const allRows = queryRows<{
    subject: string
    text: string
    options: string[]
    correctIndex: number
    explanation: string
    isGeneric: boolean
  }>(
    db,
    `SELECT subject, text, options_json, correct_index, explanation, is_generic FROM questions ORDER BY sort_order ASC`,
    (r) => ({
      subject: String(r.subject),
      text: String(r.text),
      options: safeParseJson<string[]>(r.options_json, []),
      correctIndex: Number(r.correct_index),
      explanation: String(r.explanation),
      isGeneric: Number(r.is_generic) === 1,
    }),
  )

  const bySubject = new Map<string, typeof allRows>()
  const generic: typeof allRows = []
  for (const row of allRows) {
    if (row.isGeneric) {
      generic.push(row)
      continue
    }
    const list = bySubject.get(row.subject) ?? []
    list.push(row)
    bySubject.set(row.subject, list)
  }

  return Array.from({ length: count }, (_, i) => {
    const subject = pool[i % pool.length]!
    const bank = bySubject.get(subject)
    const active = bank && bank.length > 0 ? bank : generic
    const q = active[i % Math.max(1, active.length)]
    if (!q) {
      return {
        id: `q-${i + 1}`,
        text: `Q${i + 1}. Question unavailable`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
        explanation: '',
        subject,
      }
    }
    return {
      id: `q-${i + 1}`,
      text: `Q${i + 1}. ${q.text}`,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      subject,
    }
  })
}

export function syncStoreStateToDb(state: DeltaState): void {
  const db = dbInstance
  if (!db || syncSuspended || !state.contentHydrated) return

  const now = Date.now()
  let mutated = false

  db.run('BEGIN TRANSACTION')
  try {
    if (state.subjects !== lastRefs.subjects) {
      db.run('DELETE FROM subjects')
      const stmt = db.prepare(
        `INSERT INTO subjects (id, name, icon, color, topics_json, sort_order) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      state.subjects.forEach((s, i) => {
        stmt.run([s.id, s.name, s.icon, s.color, s.topics ? JSON.stringify(s.topics) : null, i])
      })
      stmt.free()
      lastRefs.subjects = state.subjects
      mutated = true
    }

    if (state.chapters !== lastRefs.chapters) {
      db.run('DELETE FROM chapters')
      const stmt = db.prepare(
        `INSERT INTO chapters (id, subject_id, number, title, topic_count, duration_min, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      state.chapters.forEach((c, i) => {
        stmt.run([c.id, c.subjectId, c.number, c.title, c.topicCount, c.durationMin, i])
      })
      stmt.free()
      lastRefs.chapters = state.chapters
      mutated = true
    }

    if (state.videos !== lastRefs.videos) {
      db.run('DELETE FROM videos')
      const stmt = db.prepare(
        `INSERT INTO videos (id, chapter_id, subject_id, number, title, instructor, duration_sec, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.videos.forEach((v, i) => {
        stmt.run([v.id, v.chapterId, v.subjectId, v.number, v.title, v.instructor, v.durationSec, i])
      })
      stmt.free()
      lastRefs.videos = state.videos
      mutated = true
    }

    if (state.tests !== lastRefs.tests) {
      db.run('DELETE FROM tests')
      const stmt = db.prepare(
        `INSERT INTO tests (id, name, type, subject, question_count, duration_min, deadline_hours, difficulty, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.tests.forEach((t, i) => {
        stmt.run([t.id, t.name, t.type, t.subject, t.questionCount, t.durationMin, t.deadlineHours, t.difficulty, i])
      })
      stmt.free()
      lastRefs.tests = state.tests
      mutated = true
    }

    if (state.liveSessions !== lastRefs.liveSessions) {
      db.run('DELETE FROM live_sessions')
      const stmt = db.prepare(
        `INSERT INTO live_sessions (id, subject, topic, instructor, starts_in_hours, viewers, is_live, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.liveSessions.forEach((ls, i) => {
        stmt.run([ls.id, ls.subject, ls.topic, ls.instructor, ls.startsInHours, ls.viewers, ls.isLive ? 1 : 0, i])
      })
      stmt.free()
      lastRefs.liveSessions = state.liveSessions
      mutated = true
    }

    if (state.achievements !== lastRefs.achievements) {
      db.run('DELETE FROM achievements')
      const stmt = db.prepare(
        `INSERT INTO achievements (id, title, description, category, rarity, icon, earned, earned_at, progress, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.achievements.forEach((a, i) => {
        stmt.run([a.id, a.title, a.description, a.category, a.rarity, a.icon, a.earned ? 1 : 0, a.earnedAt, a.progress, i])
      })
      stmt.free()
      lastRefs.achievements = state.achievements
      mutated = true
    }

    if (state.activity !== lastRefs.activity) {
      db.run('DELETE FROM activity')
      const stmt = db.prepare(
        `INSERT INTO activity (id, type, label, minutes_ago, sort_order) VALUES (?, ?, ?, ?, ?)`,
      )
      state.activity.forEach((a, i) => {
        stmt.run([a.id, a.type, a.label, a.minutesAgo, i])
      })
      stmt.free()
      lastRefs.activity = state.activity
      mutated = true
    }

    if (state.history !== lastRefs.history) {
      db.run('DELETE FROM test_history')
      const stmt = db.prepare(
        `INSERT INTO test_history (id, name, type, subject, days_ago, score, total, time_taken, trend, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.history.forEach((h, i) => {
        stmt.run([h.id, h.name, h.type, h.subject, h.daysAgo, h.score, h.total, h.timeTaken, h.trend, i])
      })
      stmt.free()
      lastRefs.history = state.history
      mutated = true
    }

    if (state.notes !== lastRefs.notes) {
      db.run('DELETE FROM notes')
      const stmt = db.prepare(
        `INSERT INTO notes (id, title, subject, content, tags_json, pinned, updated_at, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.notes.forEach((n, i) => {
        stmt.run([n.id, n.title, n.subject, n.content, JSON.stringify(n.tags), n.pinned ? 1 : 0, n.updatedAt, i])
      })
      stmt.free()
      lastRefs.notes = state.notes
      mutated = true
    }

    if (state.doubts !== lastRefs.doubts) {
      db.run('DELETE FROM doubts')
      const stmt = db.prepare(
        `INSERT INTO doubts (id, text, subject, asker, answers, upvotes, hours_ago, resolved, mine, replies_json, accepted_reply_id, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      state.doubts.forEach((d, i) => {
        stmt.run([
          d.id,
          d.text,
          d.subject,
          d.asker,
          d.answers,
          d.upvotes,
          d.hoursAgo,
          d.resolved ? 1 : 0,
          d.mine ? 1 : 0,
          d.replies ? JSON.stringify(d.replies) : null,
          d.acceptedReplyId ?? null,
          i,
        ])
      })
      stmt.free()
      lastRefs.doubts = state.doubts
      mutated = true
    }

    if (state.studyHours !== lastRefs.studyHours) {
      db.run('DELETE FROM study_hours')
      const stmt = db.prepare(`INSERT INTO study_hours (day, hours, sort_order) VALUES (?, ?, ?)`)
      state.studyHours.forEach((h, i) => {
        stmt.run([h.day, h.hours, i])
      })
      stmt.free()
      lastRefs.studyHours = state.studyHours
      mutated = true
    }

    if (state.scoreTrend !== lastRefs.scoreTrend) {
      db.run('DELETE FROM score_trend')
      const stmt = db.prepare(`INSERT INTO score_trend (test, score, sort_order) VALUES (?, ?, ?)`)
      state.scoreTrend.forEach((t, i) => {
        stmt.run([t.test, t.score, i])
      })
      stmt.free()
      lastRefs.scoreTrend = state.scoreTrend
      mutated = true
    }

    if (state.subjectCompletion !== lastRefs.subjectCompletion) {
      db.run('DELETE FROM subject_completion')
      const stmt = db.prepare(`INSERT INTO subject_completion (subject, value, sort_order) VALUES (?, ?, ?)`)
      state.subjectCompletion.forEach((c, i) => {
        stmt.run([c.subject, c.value, i])
      })
      stmt.free()
      lastRefs.subjectCompletion = state.subjectCompletion
      mutated = true
    }

    if (state.studyHeatmap !== lastRefs.studyHeatmap) {
      db.run('DELETE FROM study_heatmap')
      const stmt = db.prepare(`INSERT INTO study_heatmap (date, minutes) VALUES (?, ?)`)
      state.studyHeatmap.forEach((cell) => {
        stmt.run([cell.date, cell.minutes])
      })
      stmt.free()
      lastRefs.studyHeatmap = state.studyHeatmap
      mutated = true
    }

    if (state.videoProgress !== lastRefs.videoProgress) {
      const prev = lastRefs.videoProgress ?? {}
      const upsert = db.prepare(
        `INSERT OR REPLACE INTO video_progress (video_id, fraction, completed, updated_at) VALUES (?, ?, ?, ?)`,
      )
      for (const [videoId, vp] of Object.entries(state.videoProgress)) {
        const old = prev[videoId]
        if (!old || old.fraction !== vp.fraction || old.completed !== vp.completed) {
          upsert.run([videoId, vp.fraction, vp.completed ? 1 : 0, now])
          mutated = true
        }
      }
      upsert.free()
      lastRefs.videoProgress = state.videoProgress
    }

    const kvStmt = db.prepare(
      `INSERT OR REPLACE INTO app_state (key, value_json, updated_at) VALUES (?, ?, ?)`,
    )
    for (const key of APP_STATE_KEYS) {
      const raw = state[key]
      const json = JSON.stringify(raw === undefined ? null : raw)
      if (lastRefs.appStateJson.get(key) !== json) {
        kvStmt.run([key, json, now])
        lastRefs.appStateJson.set(key, json)
        mutated = true
      }
    }
    kvStmt.free()

    db.run('COMMIT')
  } catch (err) {
    try {
      db.run('ROLLBACK')
    } catch {
      /* ignore rollback failure */
    }
    console.error('[sqlite] sync failed:', err)
  }

  if (mutated) {
    schedulePersist(200)
  }
}

export function startDbSync(store: StoreApi<DeltaState>): () => void {
  if (syncUnsub) syncUnsub()
  syncUnsub = store.subscribe((next) => {
    syncStoreStateToDb(next)
  })
  // Persist initial app_state defaults once so SQLite holds the full device state.
  syncStoreStateToDb(store.getState())
  return syncUnsub
}

export function withDbSyncSuspended<T>(fn: () => T): T {
  syncSuspended = true
  try {
    return fn()
  } finally {
    syncSuspended = false
  }
}
