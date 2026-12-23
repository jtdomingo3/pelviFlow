import {
  DailyCheckIn,
  FlareUpStatus,
  GateStatus,
  UserSettings,
  WorkoutLog,
} from '../types';

export const PHASE3_REQUIRED_WEEKS = 12;
export const PHASE3_REQUIRED_PAIN_LOGS_14D = 7;
export const PHASE3_MAX_AVG_PAIN = 2.0;
export const FLARE_UP_PAIN_THRESHOLD = 5;

function parseDateUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function daysBetween(startDate: string, endDate: string): number {
  const ms = parseDateUTC(endDate) - parseDateUTC(startDate);
  return Math.floor(ms / 86_400_000);
}

export function addDays(dateStr: string, delta: number): string {
  const ms = parseDateUTC(dateStr) + delta * 86_400_000;
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes current week (1..24) based on manual override or program start date.
 */
export function computeCurrentWeek(
  settings: Pick<UserSettings, 'programStartDate' | 'manualWeekOverride'>,
  today: string
): number {
  if (settings.manualWeekOverride !== null && settings.manualWeekOverride >= 1) {
    return Math.max(1, Math.min(24, Math.floor(settings.manualWeekOverride)));
  }
  const elapsedDays = Math.max(0, daysBetween(settings.programStartDate, today));
  return Math.max(1, Math.min(24, Math.floor(elapsedDays / 7) + 1));
}

export function weekToPhase(week: number): 1 | 2 | 3 {
  if (week <= 4) return 1;
  if (week <= 12) return 2;
  return 3;
}

/**
 * Calculates max pain score for a check-in (worst of pelvic or buttock/post-ejaculation pain).
 */
export function checkInPeakPain(c: Pick<DailyCheckIn, 'pelvicPain' | 'buttockPain'>): number {
  return Math.max(c.pelvicPain, c.buttockPain);
}

/**
 * Calculates average peak pain across check-ins in the last `windowDays` ending on `today`.
 */
export function computeRecentPainStats(
  checkIns: DailyCheckIn[],
  today: string,
  windowDays: number = 14
): { count: number; avgPeakPain: number | null; avgPelvicPain: number | null; avgButtockPain: number | null } {
  const start = addDays(today, -(windowDays - 1));
  const recent = checkIns.filter((c) => c.date >= start && c.date <= today);
  if (recent.length === 0) {
    return { count: 0, avgPeakPain: null, avgPelvicPain: null, avgButtockPain: null };
  }
  const peakSum = recent.reduce((acc, c) => acc + checkInPeakPain(c), 0);
  const pelvicSum = recent.reduce((acc, c) => acc + c.pelvicPain, 0);
  const buttockSum = recent.reduce((acc, c) => acc + c.buttockPain, 0);
  const n = recent.length;
  return {
    count: n,
    avgPeakPain: Number((peakSum / n).toFixed(2)),
    avgPelvicPain: Number((pelvicSum / n).toFixed(2)),
    avgButtockPain: Number((buttockSum / n).toFixed(2)),
  };
}

/**
 * Counts how many weeks (1..24) have genuinely been completed via elapsed program time
 * since `programStartDate` OR distinct logged workout weeks.
 *
 * Importantly, `manualWeekOverride` alone does NOT bypass the 12-week Phase 3 clinical gate.
 */
export function computeWeeksCompleted(
  settings: Pick<UserSettings, 'programStartDate' | 'manualWeekOverride'>,
  workoutLogs: WorkoutLog[],
  today: string
): number {
  const elapsedCalendarDays = Math.max(0, daysBetween(settings.programStartDate, today));
  const elapsedCalendarWeeks = Math.floor(elapsedCalendarDays / 7);
  const distinctLoggedWeeks = new Set(workoutLogs.map((l) => l.week)).size;
  return Math.min(
    24,
    Math.max(elapsedCalendarWeeks, distinctLoggedWeeks >= 12 ? 12 : distinctLoggedWeeks)
  );
}

/**
 * Critical Clinical Safety Rule:
 * Phase 3 remains locked until:
 *   (a) Weeks 1-12 completed AND average pain <= 2/10 over 14 days (with at least 7 logged check-ins), OR
 *   (b) User manually confirms clinician clearance in Settings.
 */
export function evaluatePhase3Gate(
  settings: Pick<UserSettings, 'clinicianClearedPhase3' | 'programStartDate' | 'manualWeekOverride'>,
  workoutLogs: WorkoutLog[],
  checkIns: DailyCheckIn[],
  today: string
): GateStatus {
  const weeksCompleted = computeWeeksCompleted(settings, workoutLogs, today);
  const stats = computeRecentPainStats(checkIns, today, 14);

  if (settings.clinicianClearedPhase3) {
    return {
      unlocked: true,
      reason: 'clinician_override',
      weeksCompleted,
      requiredWeeks: PHASE3_REQUIRED_WEEKS,
      avgPain14d: stats.avgPeakPain,
      painLogs14d: stats.count,
      requiredPainLogs14d: PHASE3_REQUIRED_PAIN_LOGS_14D,
      maxAllowedAvgPain: PHASE3_MAX_AVG_PAIN,
      summaryText: 'Unlocked via clinician clearance in Settings.',
    };
  }

  const meetsWeeks = weeksCompleted >= PHASE3_REQUIRED_WEEKS;
  const meetsLogCount = stats.count >= PHASE3_REQUIRED_PAIN_LOGS_14D;
  const meetsPain = stats.avgPeakPain !== null && stats.avgPeakPain <= PHASE3_MAX_AVG_PAIN;

  if (meetsWeeks && meetsLogCount && meetsPain) {
    return {
      unlocked: true,
      reason: 'criteria_met',
      weeksCompleted,
      requiredWeeks: PHASE3_REQUIRED_WEEKS,
      avgPain14d: stats.avgPeakPain,
      painLogs14d: stats.count,
      requiredPainLogs14d: PHASE3_REQUIRED_PAIN_LOGS_14D,
      maxAllowedAvgPain: PHASE3_MAX_AVG_PAIN,
      summaryText: `Unlocked! 14-day avg pain ${stats.avgPeakPain}/10 after ${weeksCompleted} weeks.`,
    };
  }

  const blockers: string[] = [];
  if (!meetsWeeks) {
    blockers.push(`complete Weeks 1–12 (${weeksCompleted}/${PHASE3_REQUIRED_WEEKS})`);
  }
  if (!meetsLogCount) {
    blockers.push(`log ${PHASE3_REQUIRED_PAIN_LOGS_14D}+ check-ins in 14d (${stats.count}/${PHASE3_REQUIRED_PAIN_LOGS_14D})`);
  } else if (!meetsPain) {
    blockers.push(`lower 14-day avg pain to ≤ 2/10 (currently ${stats.avgPeakPain}/10)`);
  }

  return {
    unlocked: false,
    reason: 'locked',
    weeksCompleted,
    requiredWeeks: PHASE3_REQUIRED_WEEKS,
    avgPain14d: stats.avgPeakPain,
    painLogs14d: stats.count,
    requiredPainLogs14d: PHASE3_REQUIRED_PAIN_LOGS_14D,
    maxAllowedAvgPain: PHASE3_MAX_AVG_PAIN,
    summaryText: `Locked for safety: ${blockers.join(', ')}, or confirm clinician clearance.`,
  };
}

/**
 * Flare-Up Auto-Adjust:
 * If the latest check-in within the last 48h has pelvic pain >= 5 OR buttock/post-ejaculation pain >= 5,
 * activate Flare-Up Mode automatically.
 */
export function evaluateFlareUpStatus(
  checkIns: DailyCheckIn[],
  today: string
): FlareUpStatus {
  const cutoff = addDays(today, -1); // today or yesterday
  const recent = checkIns
    .filter((c) => c.date >= cutoff && c.date <= today)
    .sort((a, b) => (a.date > b.date ? -1 : 1));

  if (recent.length === 0) {
    return { active: false, reason: null, latestPainScore: null, latestDate: null };
  }

  const latest = recent[0];
  const peak = checkInPeakPain(latest);

  if (latest.buttockPain >= FLARE_UP_PAIN_THRESHOLD && latest.ejaculatedToday) {
    return {
      active: true,
      reason: `Post-ejaculatory flare logged (${latest.buttockPain}/10). Strengthening paused.`,
      latestPainScore: peak,
      latestDate: latest.date,
    };
  }

  if (peak >= FLARE_UP_PAIN_THRESHOLD) {
    const label = latest.pelvicPain >= latest.buttockPain ? 'pelvic pain' : 'buttock pain';
    return {
      active: true,
      reason: `Elevated ${label} logged (${peak}/10). Gentle relief mode active.`,
      latestPainScore: peak,
      latestDate: latest.date,
    };
  }

  return { active: false, reason: null, latestPainScore: peak, latestDate: latest.date };
}

/**
 * Computes consecutive workout streak ending today (or yesterday if not done yet today).
 */
export function computeWorkoutStreak(logs: WorkoutLog[], today: string): number {
  const uniqueDates = new Set(logs.map((l) => l.date));
  if (uniqueDates.size === 0) return 0;

  let cursor = uniqueDates.has(today) ? today : addDays(today, -1);
  if (!uniqueDates.has(cursor)) return 0;

  let streak = 0;
  while (uniqueDates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/**
 * Monthly completion percentage (distinct workout days in the last 30 days / 30).
 */
export function computeCompletionRate(logs: WorkoutLog[], today: string, windowDays = 30): number {
  const start = addDays(today, -(windowDays - 1));
  const uniqueDays = new Set(logs.filter((l) => l.date >= start && l.date <= today).map((l) => l.date));
  return Math.round((uniqueDays.size / Math.max(1, windowDays)) * 100);
}

/**
 * Computes 30 / 90 / 180 day analytics summary for charts and Doctor Visit Export.
 */
export function buildPeriodSummary(
  logs: WorkoutLog[],
  checkIns: DailyCheckIn[],
  today: string,
  days: 30 | 90 | 180
) {
  const start = addDays(today, -(days - 1));
  const periodLogs = logs.filter((l) => l.date >= start && l.date <= today);
  const periodCheckIns = checkIns
    .filter((c) => c.date >= start && c.date <= today)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const uniqueWorkoutDays = new Set(periodLogs.map((l) => l.date)).size;
  const totalMinutes = Math.round(periodLogs.reduce((s, l) => s + l.durationSec, 0) / 60);
  const adherencePct = Math.round((uniqueWorkoutDays / days) * 100);
  const flareUpDays = periodCheckIns.filter((c) => checkInPeakPain(c) >= FLARE_UP_PAIN_THRESHOLD).length;
  const postEjacFlares = periodCheckIns.filter(
    (c) => c.ejaculatedToday && c.buttockPain >= FLARE_UP_PAIN_THRESHOLD
  ).length;

  const avg = (vals: number[]) =>
    vals.length === 0 ? null : Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));

  const comfortVals = periodCheckIns
    .map((c) => c.ejaculatoryComfort)
    .filter((v): v is number => v !== null && v !== undefined);

  return {
    days,
    start,
    end: today,
    sessionsCompleted: periodLogs.length,
    uniqueWorkoutDays,
    adherencePct,
    totalMinutes,
    checkInCount: periodCheckIns.length,
    avgPelvicPain: avg(periodCheckIns.map((c) => c.pelvicPain)),
    avgButtockPain: avg(periodCheckIns.map((c) => c.buttockPain)),
    avgLibido: avg(periodCheckIns.map((c) => c.libidoLevel)),
    avgEjaculatoryComfort: avg(comfortVals),
    avgSittingHours: avg(periodCheckIns.map((c) => c.sittingHours)),
    avgWalkMinutes: avg(periodCheckIns.map((c) => c.walkMinutes)),
    flareUpDays,
    postEjacFlares,
    checkIns: periodCheckIns,
    logs: periodLogs,
  };
}

/**
 * Generates clean CSV text for doctor visit sharing.
 */
export function buildDoctorCsv(
  logs: WorkoutLog[],
  checkIns: DailyCheckIn[],
  today: string,
  days: 30 | 90 | 180
): string {
  const summary = buildPeriodSummary(logs, checkIns, today, days);
  const workoutsByDate = new Map<string, WorkoutLog[]>();
  for (const log of summary.logs) {
    const list = workoutsByDate.get(log.date) || [];
    list.push(log);
    workoutsByDate.set(log.date, list);
  }

  const header = [
    'Date',
    'Workout_Completed',
    'Routine',
    'Pelvic_Pain_0_10',
    'Buttock_Pain_0_10',
    'Ejaculated_Today',
    'Libido_1_5',
    'Ejaculatory_Comfort_1_5',
    'Sitting_Hours',
    'Walk_Minutes',
    'Notes',
  ].join(',');

  const dates = new Set<string>([
    ...summary.checkIns.map((c) => c.date),
    ...summary.logs.map((l) => l.date),
  ]);
  const sortedDates = Array.from(dates).sort();
  const checkInByDate = new Map(summary.checkIns.map((c) => [c.date, c]));

  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const rows = sortedDates.map((date) => {
    const c = checkInByDate.get(date);
    const dayLogs = workoutsByDate.get(date) || [];
    const routines = dayLogs.map((l) => l.routineTitle).join('; ');
    return [
      date,
      dayLogs.length > 0 ? 'Yes' : 'No',
      esc(routines),
      c ? c.pelvicPain : '',
      c ? c.buttockPain : '',
      c ? (c.ejaculatedToday ? 'Yes' : 'No') : '',
      c ? c.libidoLevel : '',
      c && c.ejaculatoryComfort !== null ? c.ejaculatoryComfort : '',
      c ? c.sittingHours : '',
      c ? c.walkMinutes : '',
      esc(c ? c.notes : ''),
    ].join(',');
  });

  return [header, ...rows].join('\n');
}
