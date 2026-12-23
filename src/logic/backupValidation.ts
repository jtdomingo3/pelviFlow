import { DailyCheckIn, UserSettings, WorkoutLog } from '../types';
import { DEFAULT_USER_SETTINGS } from '../db/schema';

export interface ValidatedBackupPayload {
  app: 'PelviFlow';
  schemaVersion: number;
  exportedAt?: string;
  settings: Partial<UserSettings>;
  workoutLogs: Omit<WorkoutLog, 'id'>[];
  dailyCheckIns: Omit<DailyCheckIn, 'id'>[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(val: unknown): val is string {
  if (typeof val !== 'string' || !DATE_RE.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isFiniteNumberInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

const BOOLEAN_SETTING_KEYS: (keyof UserSettings)[] = [
  'darkMode',
  'voiceCuesEnabled',
  'breathVoiceCuesEnabled',
  'chimesEnabled',
  'hapticsEnabled',
  'reminderEnabled',
  'appLockEnabled',
  'discreetTitleEnabled',
  'clinicianClearedPhase3',
];

const NUMBER_SETTING_RANGES: Partial<Record<keyof UserSettings, [number, number]>> = {
  defaultRestSec: [5, 300],
  breathInhaleSec: [2, 12],
  breathExhaleSec: [2, 16],
  reminderHour: [0, 23],
  reminderMinute: [0, 59],
};

/**
 * Validates an exported PelviFlow JSON backup strictly before any local data is modified.
 * Throws a clear Error message describing the first invalid field.
 */
export function validateBackupPayload(raw: unknown): ValidatedBackupPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup format: expected a JSON object.');
  }

  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'PelviFlow') {
    throw new Error('Invalid PelviFlow backup file (missing app identifier).');
  }

  const schemaVersion = obj.schemaVersion === undefined ? 1 : obj.schemaVersion;
  if (!isFiniteNumberInRange(schemaVersion, 1, 2)) {
    throw new Error(`Unsupported backup schema version: ${String(obj.schemaVersion)}.`);
  }

  // Validate settings (allowlist known keys & types)
  const settings: Partial<UserSettings> = {};
  if (obj.settings !== undefined) {
    if (!obj.settings || typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
      throw new Error('Invalid backup: settings must be an object.');
    }
    const rawSettings = obj.settings as Record<string, unknown>;
    const allowedKeys = new Set(Object.keys(DEFAULT_USER_SETTINGS));
    for (const [k, v] of Object.entries(rawSettings)) {
      if (!allowedKeys.has(k)) continue; // silently ignore unknown legacy keys
      const key = k as keyof UserSettings;
      if (BOOLEAN_SETTING_KEYS.includes(key)) {
        if (typeof v !== 'boolean') {
          throw new Error(`Invalid backup setting "${key}": expected boolean.`);
        }
        (settings as Record<string, unknown>)[key] = v;
      } else if (key in NUMBER_SETTING_RANGES) {
        const [min, max] = NUMBER_SETTING_RANGES[key]!;
        if (!isFiniteNumberInRange(v, min, max)) {
          throw new Error(`Invalid backup setting "${key}": expected number in ${min}..${max}.`);
        }
        (settings as Record<string, unknown>)[key] = v;
      } else if (key === 'pinCode') {
        if (typeof v !== 'string' || !/^(\d{4})?$/.test(v)) {
          throw new Error('Invalid backup setting "pinCode": must be empty or 4 digits.');
        }
        settings.pinCode = v;
      } else if (key === 'programStartDate') {
        if (!isValidDateString(v)) {
          throw new Error('Invalid backup setting "programStartDate": expected YYYY-MM-DD.');
        }
        settings.programStartDate = v;
      } else if (key === 'manualWeekOverride') {
        if (v !== null && !isFiniteNumberInRange(v, 1, 24)) {
          throw new Error('Invalid backup setting "manualWeekOverride": expected null or 1..24.');
        }
        settings.manualWeekOverride = v === null ? null : Math.floor(v);
      }
    }
  }

  // Validate workoutLogs
  const workoutLogs: Omit<WorkoutLog, 'id'>[] = [];
  if (obj.workoutLogs !== undefined) {
    if (!Array.isArray(obj.workoutLogs)) {
      throw new Error('Invalid backup: workoutLogs must be an array.');
    }
    obj.workoutLogs.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') {
        throw new Error(`Invalid workout log at index ${idx}.`);
      }
      const l = entry as Record<string, unknown>;
      if (!isValidDateString(l.date)) {
        throw new Error(`Workout log #${idx + 1} has invalid date.`);
      }
      if (typeof l.routineId !== 'string' || !l.routineId.trim()) {
        throw new Error(`Workout log #${idx + 1} is missing routineId.`);
      }
      if (typeof l.routineTitle !== 'string' || !l.routineTitle.trim()) {
        throw new Error(`Workout log #${idx + 1} is missing routineTitle.`);
      }
      if (!isFiniteNumberInRange(l.phase, 1, 3)) {
        throw new Error(`Workout log #${idx + 1} has invalid phase (expected 1..3).`);
      }
      if (!isFiniteNumberInRange(l.week, 1, 24)) {
        throw new Error(`Workout log #${idx + 1} has invalid week (expected 1..24).`);
      }
      if (!isFiniteNumberInRange(l.durationSec, 0, 86400)) {
        throw new Error(`Workout log #${idx + 1} has invalid durationSec.`);
      }
      if (l.painAfter !== null && l.painAfter !== undefined && !isFiniteNumberInRange(l.painAfter, 0, 10)) {
        throw new Error(`Workout log #${idx + 1} has invalid painAfter (expected 0..10).`);
      }
      const completedAt = typeof l.completedAt === 'string' && l.completedAt ? l.completedAt : `${l.date}T12:00:00Z`;
      const startedAt = typeof l.startedAt === 'string' && l.startedAt ? l.startedAt : completedAt;
      workoutLogs.push({
        date: l.date,
        startedAt,
        completedAt,
        routineId: l.routineId.trim(),
        routineTitle: l.routineTitle.trim(),
        phase: Math.floor(l.phase),
        week: Math.floor(l.week),
        durationSec: Math.round(l.durationSec),
        exercisesCompleted: isFiniteNumberInRange(l.exercisesCompleted, 0, 100)
          ? Math.floor(l.exercisesCompleted)
          : 0,
        totalExercises: isFiniteNumberInRange(l.totalExercises, 0, 100)
          ? Math.floor(l.totalExercises)
          : 0,
        wasGentleFallback: Boolean(l.wasGentleFallback),
        painAfter: l.painAfter === undefined || l.painAfter === null ? null : Math.round(l.painAfter),
        notes: typeof l.notes === 'string' ? l.notes : '',
      });
    });
  }

  // Validate dailyCheckIns
  const dailyCheckIns: Omit<DailyCheckIn, 'id'>[] = [];
  if (obj.dailyCheckIns !== undefined) {
    if (!Array.isArray(obj.dailyCheckIns)) {
      throw new Error('Invalid backup: dailyCheckIns must be an array.');
    }
    obj.dailyCheckIns.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') {
        throw new Error(`Invalid check-in at index ${idx}.`);
      }
      const c = entry as Record<string, unknown>;
      if (!isValidDateString(c.date)) {
        throw new Error(`Check-in #${idx + 1} has invalid date.`);
      }
      if (!isFiniteNumberInRange(c.pelvicPain, 0, 10)) {
        throw new Error(`Check-in #${idx + 1} has invalid pelvicPain (expected 0..10).`);
      }
      if (!isFiniteNumberInRange(c.buttockPain, 0, 10)) {
        throw new Error(`Check-in #${idx + 1} has invalid buttockPain (expected 0..10).`);
      }
      if (!isFiniteNumberInRange(c.libidoLevel, 1, 5)) {
        throw new Error(`Check-in #${idx + 1} has invalid libidoLevel (expected 1..5).`);
      }
      if (
        c.ejaculatoryComfort !== null &&
        c.ejaculatoryComfort !== undefined &&
        !isFiniteNumberInRange(c.ejaculatoryComfort, 1, 5)
      ) {
        throw new Error(`Check-in #${idx + 1} has invalid ejaculatoryComfort (expected 1..5 or null).`);
      }
      const sittingHours = c.sittingHours === undefined ? 6 : c.sittingHours;
      if (!isFiniteNumberInRange(sittingHours, 0, 24)) {
        throw new Error(`Check-in #${idx + 1} has invalid sittingHours (expected 0..24).`);
      }
      const walkMinutes = c.walkMinutes === undefined ? 0 : c.walkMinutes;
      if (!isFiniteNumberInRange(walkMinutes, 0, 720)) {
        throw new Error(`Check-in #${idx + 1} has invalid walkMinutes (expected 0..720).`);
      }

      dailyCheckIns.push({
        date: c.date,
        pelvicPain: Math.round(c.pelvicPain),
        buttockPain: Math.round(c.buttockPain),
        ejaculatedToday: Boolean(c.ejaculatedToday),
        libidoLevel: Math.round(c.libidoLevel),
        ejaculatoryComfort:
          c.ejaculatoryComfort === null || c.ejaculatoryComfort === undefined
            ? null
            : Math.round(c.ejaculatoryComfort),
        sittingHours,
        walkMinutes: Math.round(walkMinutes),
        notes: typeof c.notes === 'string' ? c.notes : '',
        updatedAt: typeof c.updatedAt === 'string' && c.updatedAt ? c.updatedAt : `${c.date}T12:00:00Z`,
      });
    });
  }

  return {
    app: 'PelviFlow',
    schemaVersion: Math.floor(schemaVersion),
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
    settings,
    workoutLogs,
    dailyCheckIns,
  };
}
