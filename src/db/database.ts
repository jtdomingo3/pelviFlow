import * as SQLite from 'expo-sqlite';
import {
  DailyCheckIn,
  ProgramProgress,
  SavedWorkoutSession,
  UserSettings,
  WorkoutLog,
} from '../types';
import { DEFAULT_USER_SETTINGS, SCHEMA_SQL, SCHEMA_VERSION, todayDateString } from './schema';
import {
  computeCurrentWeek,
  evaluateFlareUpStatus,
  evaluatePhase3Gate,
  weekToPhase,
} from '../logic/progression';
import { validateBackupPayload } from '../logic/backupValidation';

const DB_NAME = 'pelviflow.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  // Always ensure base schema exists first (idempotent IF NOT EXISTS)
  await db.execAsync(SCHEMA_SQL);

  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < SCHEMA_VERSION) {
    // Future schema ALTER TABLE migrations belong here keyed by version
    // v1 -> v2 introduces active_session_state (created idempotently by SCHEMA_SQL above)
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  }

  // Seed default program_progress row if missing
  const existing = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM program_progress WHERE id = 1'
  );
  if (!existing) {
    await db.runAsync(
      `INSERT INTO program_progress (
        id, current_phase, current_week, phase3_unlocked,
        phase3_unlock_reason, flare_up_mode_active, flare_up_reason, last_updated_at
      ) VALUES (1, 1, 1, 0, 'locked', 0, NULL, ?)`,
      [new Date().toISOString()]
    );
  }
}

/**
 * Serialized singleton DB opener so concurrent fresh-install calls never race
 * against table creation or migrations.
 */
export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    try {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await runMigrations(db);
      dbInstance = db;
      return db;
    } catch (err) {
      dbInitPromise = null;
      throw err;
    }
  })();

  return dbInitPromise;
}

async function runExclusive(
  db: SQLite.SQLiteDatabase,
  task: (txn: SQLite.SQLiteDatabase) => Promise<void>
): Promise<void> {
  if (typeof db.withExclusiveTransactionAsync === 'function') {
    await db.withExclusiveTransactionAsync(async (txn) => {
      await task(txn);
    });
  } else {
    await db.withTransactionAsync(async () => {
      await task(db);
    });
  }
}

export async function getSettings(): Promise<UserSettings> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM user_settings'
  );
  const result: UserSettings = { ...DEFAULT_USER_SETTINGS };
  const map = new Map(rows.map((r) => [r.key, r.value]));

  for (const key of Object.keys(DEFAULT_USER_SETTINGS) as (keyof UserSettings)[]) {
    if (!map.has(key)) continue;
    const raw = map.get(key)!;
    try {
      (result as unknown as Record<string, unknown>)[key] = JSON.parse(raw);
    } catch {
      // ignore malformed row and keep default
    }
  }
  return result;
}

export async function saveSettings(partial: Partial<UserSettings>): Promise<UserSettings> {
  const db = await getDb();
  await runExclusive(db, async (txn) => {
    for (const [key, val] of Object.entries(partial)) {
      await txn.runAsync(
        `INSERT INTO user_settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [key, JSON.stringify(val)]
      );
    }
  });
  const updated = await getSettings();
  await recomputeAndSaveProgress(updated);
  return updated;
}

export async function getWorkoutLogs(): Promise<WorkoutLog[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    date: string;
    started_at: string;
    completed_at: string;
    routine_id: string;
    routine_title: string;
    phase: number;
    week: number;
    duration_sec: number;
    exercises_completed: number;
    total_exercises: number;
    was_gentle_fallback: number;
    pain_after: number | null;
    notes: string | null;
  }>('SELECT * FROM workout_logs ORDER BY completed_at DESC');

  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    routineId: r.routine_id,
    routineTitle: r.routine_title,
    phase: r.phase,
    week: r.week,
    durationSec: r.duration_sec,
    exercisesCompleted: r.exercises_completed,
    totalExercises: r.total_exercises,
    wasGentleFallback: r.was_gentle_fallback === 1,
    painAfter: r.pain_after,
    notes: r.notes ?? '',
  }));
}

export async function addWorkoutLog(log: Omit<WorkoutLog, 'id'>): Promise<number> {
  const db = await getDb();
  const res = await db.runAsync(
    `INSERT INTO workout_logs (
      date, started_at, completed_at, routine_id, routine_title,
      phase, week, duration_sec, exercises_completed, total_exercises,
      was_gentle_fallback, pain_after, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      log.date,
      log.startedAt,
      log.completedAt,
      log.routineId,
      log.routineTitle,
      log.phase,
      log.week,
      log.durationSec,
      log.exercisesCompleted,
      log.totalExercises,
      log.wasGentleFallback ? 1 : 0,
      log.painAfter ?? null,
      log.notes ?? '',
    ]
  );
  await recomputeAndSaveProgress();
  return res.lastInsertRowId;
}

export async function getDailyCheckIns(): Promise<DailyCheckIn[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    date: string;
    pelvic_pain: number;
    buttock_pain: number;
    ejaculated_today: number;
    libido_level: number;
    ejaculatory_comfort: number | null;
    sitting_hours: number;
    walk_minutes: number;
    notes: string;
    updated_at: string;
  }>('SELECT * FROM daily_checkins ORDER BY date DESC');

  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    pelvicPain: r.pelvic_pain,
    buttockPain: r.buttock_pain,
    ejaculatedToday: r.ejaculated_today === 1,
    libidoLevel: r.libido_level,
    ejaculatoryComfort: r.ejaculatory_comfort,
    sittingHours: r.sitting_hours,
    walkMinutes: r.walk_minutes,
    notes: r.notes,
    updatedAt: r.updated_at,
  }));
}

export async function upsertDailyCheckIn(checkIn: Omit<DailyCheckIn, 'id'>): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO daily_checkins (
      date, pelvic_pain, buttock_pain, ejaculated_today,
      libido_level, ejaculatory_comfort, sitting_hours, walk_minutes, notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(date) DO UPDATE SET
      pelvic_pain = excluded.pelvic_pain,
      buttock_pain = excluded.buttock_pain,
      ejaculated_today = excluded.ejaculated_today,
      libido_level = excluded.libido_level,
      ejaculatory_comfort = excluded.ejaculatory_comfort,
      sitting_hours = excluded.sitting_hours,
      walk_minutes = excluded.walk_minutes,
      notes = excluded.notes,
      updated_at = excluded.updated_at`,
    [
      checkIn.date,
      checkIn.pelvicPain,
      checkIn.buttockPain,
      checkIn.ejaculatedToday ? 1 : 0,
      checkIn.libidoLevel,
      checkIn.ejaculatoryComfort,
      checkIn.sittingHours,
      checkIn.walkMinutes,
      checkIn.notes ?? '',
      checkIn.updatedAt || new Date().toISOString(),
    ]
  );
  await recomputeAndSaveProgress();
}

export async function getActiveSession(): Promise<SavedWorkoutSession | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    routine_id: string;
    routine_title: string;
    current_index: number;
    stage: string;
    remaining_ms: number;
    segment_duration_ms: number;
    active_elapsed_ms: number;
    total_elapsed_ms: number;
    breath_elapsed_ms: number;
    was_gentle_fallback: number;
    started_at: string;
    saved_at: string;
    week: number;
  }>('SELECT * FROM active_session_state WHERE id = 1');

  if (!row) return null;
  const validStages = new Set(['pre_roll', 'ready', 'active', 'switch_sides', 'rest']);
  if (!validStages.has(row.stage)) return null;

  return {
    routineId: row.routine_id,
    routineTitle: row.routine_title,
    currentIndex: row.current_index,
    stage: row.stage as SavedWorkoutSession['stage'],
    remainingMs: row.remaining_ms,
    segmentDurationMs: row.segment_duration_ms,
    activeElapsedMs: row.active_elapsed_ms,
    totalElapsedMs: row.total_elapsed_ms,
    breathElapsedMs: row.breath_elapsed_ms,
    wasGentleFallback: row.was_gentle_fallback === 1,
    startedAt: row.started_at,
    savedAt: row.saved_at,
    week: row.week,
  };
}

export async function saveActiveSession(session: SavedWorkoutSession): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO active_session_state (
      id, routine_id, routine_title, current_index, stage,
      remaining_ms, segment_duration_ms, active_elapsed_ms,
      total_elapsed_ms, breath_elapsed_ms, was_gentle_fallback,
      started_at, saved_at, week
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      routine_id = excluded.routine_id,
      routine_title = excluded.routine_title,
      current_index = excluded.current_index,
      stage = excluded.stage,
      remaining_ms = excluded.remaining_ms,
      segment_duration_ms = excluded.segment_duration_ms,
      active_elapsed_ms = excluded.active_elapsed_ms,
      total_elapsed_ms = excluded.total_elapsed_ms,
      breath_elapsed_ms = excluded.breath_elapsed_ms,
      was_gentle_fallback = excluded.was_gentle_fallback,
      started_at = excluded.started_at,
      saved_at = excluded.saved_at,
      week = excluded.week`,
    [
      session.routineId,
      session.routineTitle,
      session.currentIndex,
      session.stage,
      Math.max(0, Math.round(session.remainingMs)),
      Math.max(1000, Math.round(session.segmentDurationMs)),
      Math.max(0, Math.round(session.activeElapsedMs)),
      Math.max(0, Math.round(session.totalElapsedMs)),
      Math.max(0, Math.round(session.breathElapsedMs)),
      session.wasGentleFallback ? 1 : 0,
      session.startedAt,
      session.savedAt,
      session.week,
    ]
  );
}

export async function clearActiveSession(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM active_session_state WHERE id = 1');
}

export async function getProgramProgress(): Promise<ProgramProgress> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: number;
    current_phase: number;
    current_week: number;
    phase3_unlocked: number;
    phase3_unlock_reason: string;
    flare_up_mode_active: number;
    flare_up_reason: string | null;
    last_updated_at: string;
  }>('SELECT * FROM program_progress WHERE id = 1');

  if (!row) {
    return recomputeAndSaveProgress();
  }

  return {
    id: 1,
    currentPhase: (row.current_phase as 1 | 2 | 3) || 1,
    currentWeek: row.current_week || 1,
    phase3Unlocked: row.phase3_unlocked === 1,
    phase3UnlockReason: row.phase3_unlock_reason,
    flareUpModeActive: row.flare_up_mode_active === 1,
    flareUpReason: row.flare_up_reason,
    lastUpdatedAt: row.last_updated_at,
  };
}

export async function recomputeAndSaveProgress(
  settingsOverride?: UserSettings
): Promise<ProgramProgress> {
  const db = await getDb();
  const settings = settingsOverride ?? (await getSettings());
  const logs = await getWorkoutLogs();
  const checkIns = await getDailyCheckIns();
  const today = todayDateString();

  const currentWeek = computeCurrentWeek(settings, today);
  const currentPhase = weekToPhase(currentWeek);
  const gate = evaluatePhase3Gate(settings, logs, checkIns, today);
  const flare = evaluateFlareUpStatus(checkIns, today);
  const nowIso = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO program_progress (
      id, current_phase, current_week, phase3_unlocked,
      phase3_unlock_reason, flare_up_mode_active, flare_up_reason, last_updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      current_phase = excluded.current_phase,
      current_week = excluded.current_week,
      phase3_unlocked = excluded.phase3_unlocked,
      phase3_unlock_reason = excluded.phase3_unlock_reason,
      flare_up_mode_active = excluded.flare_up_mode_active,
      flare_up_reason = excluded.flare_up_reason,
      last_updated_at = excluded.last_updated_at`,
    [
      currentPhase,
      currentWeek,
      gate.unlocked ? 1 : 0,
      gate.reason,
      flare.active ? 1 : 0,
      flare.reason,
      nowIso,
    ]
  );

  return {
    id: 1,
    currentPhase,
    currentWeek,
    phase3Unlocked: gate.unlocked,
    phase3UnlockReason: gate.reason,
    flareUpModeActive: flare.active,
    flareUpReason: flare.reason,
    lastUpdatedAt: nowIso,
  };
}

export async function exportJsonBackup(): Promise<string> {
  const settings = await getSettings();
  const workoutLogs = await getWorkoutLogs();
  const dailyCheckIns = await getDailyCheckIns();
  const progress = await getProgramProgress();

  return JSON.stringify(
    {
      app: 'PelviFlow',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings,
      progress,
      workoutLogs,
      dailyCheckIns,
    },
    null,
    2
  );
}

export async function importJsonBackup(jsonString: string): Promise<{
  workoutsImported: number;
  checkInsImported: number;
}> {
  if (!jsonString || !jsonString.trim()) {
    throw new Error('Paste a PelviFlow JSON backup before restoring.');
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Backup text is not valid JSON.');
  }

  // Strictly validate entire payload BEFORE deleting any local data
  const validated = validateBackupPayload(rawParsed);

  const db = await getDb();
  let workoutsImported = 0;
  let checkInsImported = 0;

  await runExclusive(db, async (txn) => {
    await txn.execAsync(
      'DELETE FROM workout_logs; DELETE FROM daily_checkins; DELETE FROM user_settings; DELETE FROM active_session_state;'
    );

    for (const [key, val] of Object.entries(validated.settings)) {
      await txn.runAsync(
        `INSERT INTO user_settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [key, JSON.stringify(val)]
      );
    }

    for (const l of validated.workoutLogs) {
      await txn.runAsync(
        `INSERT INTO workout_logs (
          date, started_at, completed_at, routine_id, routine_title,
          phase, week, duration_sec, exercises_completed, total_exercises,
          was_gentle_fallback, pain_after, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          l.date,
          l.startedAt,
          l.completedAt,
          l.routineId,
          l.routineTitle,
          l.phase,
          l.week,
          l.durationSec,
          l.exercisesCompleted,
          l.totalExercises,
          l.wasGentleFallback ? 1 : 0,
          l.painAfter ?? null,
          l.notes ?? '',
        ]
      );
      workoutsImported += 1;
    }

    for (const c of validated.dailyCheckIns) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO daily_checkins (
          date, pelvic_pain, buttock_pain, ejaculated_today,
          libido_level, ejaculatory_comfort, sitting_hours, walk_minutes, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.date,
          c.pelvicPain,
          c.buttockPain,
          c.ejaculatedToday ? 1 : 0,
          c.libidoLevel,
          c.ejaculatoryComfort ?? null,
          c.sittingHours,
          c.walkMinutes,
          c.notes,
          c.updatedAt,
        ]
      );
      checkInsImported += 1;
    }
  });

  await recomputeAndSaveProgress();
  return { workoutsImported, checkInsImported };
}

export async function resetAllData(): Promise<void> {
  const db = await getDb();
  await runExclusive(db, async (txn) => {
    await txn.execAsync(
      'DELETE FROM workout_logs; DELETE FROM daily_checkins; DELETE FROM user_settings; DELETE FROM active_session_state;'
    );
  });
  await recomputeAndSaveProgress({ ...DEFAULT_USER_SETTINGS, programStartDate: todayDateString() });
}
