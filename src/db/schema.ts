/**
 * SQLite schema for PelviFlow (100% local, zero cloud dependency).
 */
export const SCHEMA_VERSION = 2;

export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workout_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  routine_id TEXT NOT NULL,
  routine_title TEXT NOT NULL,
  phase INTEGER NOT NULL,
  week INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL,
  exercises_completed INTEGER NOT NULL,
  total_exercises INTEGER NOT NULL,
  was_gentle_fallback INTEGER NOT NULL DEFAULT 0,
  pain_after INTEGER,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_workout_logs_date ON workout_logs(date);

CREATE TABLE IF NOT EXISTS daily_checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  pelvic_pain INTEGER NOT NULL,
  buttock_pain INTEGER NOT NULL,
  ejaculated_today INTEGER NOT NULL DEFAULT 0,
  libido_level INTEGER NOT NULL,
  ejaculatory_comfort INTEGER,
  sitting_hours REAL NOT NULL DEFAULT 6,
  walk_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_daily_checkins_date ON daily_checkins(date);

CREATE TABLE IF NOT EXISTS user_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS program_progress (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  current_phase INTEGER NOT NULL DEFAULT 1,
  current_week INTEGER NOT NULL DEFAULT 1,
  phase3_unlocked INTEGER NOT NULL DEFAULT 0,
  phase3_unlock_reason TEXT NOT NULL DEFAULT 'locked',
  flare_up_mode_active INTEGER NOT NULL DEFAULT 0,
  flare_up_reason TEXT,
  last_updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS active_session_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  routine_id TEXT NOT NULL,
  routine_title TEXT NOT NULL,
  current_index INTEGER NOT NULL,
  stage TEXT NOT NULL,
  remaining_ms INTEGER NOT NULL,
  segment_duration_ms INTEGER NOT NULL,
  active_elapsed_ms INTEGER NOT NULL,
  total_elapsed_ms INTEGER NOT NULL,
  breath_elapsed_ms INTEGER NOT NULL,
  was_gentle_fallback INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  week INTEGER NOT NULL
);
`;

export function todayDateString(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const DEFAULT_USER_SETTINGS = {
  darkMode: false,
  defaultRestSec: 20,
  breathInhaleSec: 4,
  breathExhaleSec: 6,
  voiceCuesEnabled: true,
  breathVoiceCuesEnabled: true,
  chimesEnabled: true,
  hapticsEnabled: true,
  reminderEnabled: false,
  reminderHour: 20,
  reminderMinute: 0,
  appLockEnabled: false,
  pinCode: '',
  discreetTitleEnabled: false,
  clinicianClearedPhase3: false,
  programStartDate: todayDateString(),
  manualWeekOverride: null as number | null,
};
