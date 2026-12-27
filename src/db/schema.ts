// Normalized SQLite schema for Project Delta (browser-local sql.js database).
// Every catalog entity and user-owned record lives in its own typed table;
// scalar settings/preferences/profile live in `app_state` as JSON values.

export const DB_SCHEMA_VERSION = 2

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  topics_json TEXT,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  topic_count INTEGER NOT NULL,
  duration_min INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chapters_subject ON chapters(subject_id, number);

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  instructor TEXT NOT NULL,
  duration_sec INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_videos_chapter ON videos(chapter_id, number);
CREATE INDEX IF NOT EXISTS idx_videos_subject ON videos(subject_id);

CREATE TABLE IF NOT EXISTS tests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  subject TEXT NOT NULL,
  question_count INTEGER NOT NULL,
  duration_min INTEGER NOT NULL,
  deadline_hours INTEGER,
  difficulty TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  text TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL,
  is_generic INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject, sort_order);

CREATE TABLE IF NOT EXISTS live_sessions (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  topic TEXT NOT NULL,
  instructor TEXT NOT NULL,
  starts_in_hours REAL NOT NULL,
  viewers INTEGER NOT NULL,
  is_live INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  rarity TEXT NOT NULL,
  icon TEXT NOT NULL,
  earned INTEGER NOT NULL,
  earned_at TEXT,
  progress REAL NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  label TEXT NOT NULL,
  minutes_ago INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS test_history (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  subject TEXT NOT NULL,
  days_ago INTEGER NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  time_taken INTEGER NOT NULL,
  trend INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_subject ON notes(subject);

CREATE TABLE IF NOT EXISTS doubts (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  subject TEXT NOT NULL,
  asker TEXT NOT NULL,
  answers INTEGER NOT NULL,
  upvotes INTEGER NOT NULL,
  hours_ago INTEGER NOT NULL,
  resolved INTEGER NOT NULL,
  mine INTEGER NOT NULL,
  replies_json TEXT,
  accepted_reply_id TEXT,
  sort_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doubts_subject ON doubts(subject);

CREATE TABLE IF NOT EXISTS study_hours (
  day TEXT PRIMARY KEY,
  hours REAL NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS score_trend (
  test TEXT PRIMARY KEY,
  score INTEGER NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subject_completion (
  subject TEXT PRIMARY KEY,
  value REAL NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS study_heatmap (
  date TEXT PRIMARY KEY,
  minutes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS video_progress (
  video_id TEXT PRIMARY KEY,
  fraction REAL NOT NULL,
  completed INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`
