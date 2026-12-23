import * as SQLite from 'expo-sqlite';
import {
  DailyCheckIn,
  ProgramProgress,
  UserSettings,
  WorkoutLog,
} from '../types';
import { DEFAULT_USER_SETTINGS, SCHEMA_SQL, todayDateString } from './schema';
import {
  computeCurrentWeek,
  evaluateFlareUpStatus,
  evaluatePhase3Gate,
  weekToPhase,
} from '../logic/progression';

const DB_NAME = 'pelviflow.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync(DB_NAME);
  await dbInstance.execAsync(SCHEMA_SQL);

  // Seed default program_progress row if missing
  const existing = await dbInstance.getFirstAsync<{ id: number }>(
    'SELECT id FROM program_progress WHERE id = 1'
  );
  if (!existing) {
    await dbInstance.runAsync(
      `INSERT INTO program_progress (id, current_phase, current_week, phase3_unlocked, phase3_unlock_reason, flare_up_mode_active, flare_up_reason, last_updated_at)
       VALUES (1, 1, 1, 0, 'locked', 0, NULL, ?)`,
      [new Date().toISOString()]
    );
  }

  return dbInstance;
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
  for (const [key, val] of Object.entries(partial)) {
    await db.runAsync(
      `INSERT INTO user_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, JSON.stringify(val)]
    );
  }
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
      schemaVersion: 1,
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
  const parsed = JSON.parse(jsonString);
  if (!parsed || parsed.app !== 'PelviFlow') {
    throw new Error('Invalid PelviFlow backup file.');
  }

  const db = await getDb();
  let workoutsImported = 0;
  let checkInsImported = 0;

  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM workout_logs; DELETE FROM daily_checkins; DELETE FROM user_settings;');

    if (parsed.settings && typeof parsed.settings === 'object') {
      for (const [key, val] of Object.entries(parsed.settings as Partial<UserSettings>)) {
        await db.runAsync(
          `INSERT INTO user_settings (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          [key, JSON.stringify(val)]
        );
      }
    }

    if (Array.isArray(parsed.workoutLogs)) {
      for (const l of parsed.workoutLogs as WorkoutLog[]) {
        await db.runAsync(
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
    }

    if (Array.isArray(parsed.dailyCheckIns)) {
      for (const c of parsed.dailyCheckIns as DailyCheckIn[]) {
        await db.runAsync(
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
            c.sittingHours ?? 6,
            c.walkMinutes ?? 0,
            c.notes ?? '',
            c.updatedAt ?? new Date().toISOString(),
          ]
        );
        checkInsImported += 1;
      }
    }
  });

  await recomputeAndSaveProgress();
  return { workoutsImported, checkInsImported };
}

export async function resetAllData(): Promise<void> {
  const db = await getDb();
  await db.execAsync(
    'DELETE FROM workout_logs; DELETE FROM daily_checkins; DELETE FROM user_settings;'
  );
  await recomputeAndSaveProgress({ ...DEFAULT_USER_SETTINGS, programStartDate: todayDateString() });
}
