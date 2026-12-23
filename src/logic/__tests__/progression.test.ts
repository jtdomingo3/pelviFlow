import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDoctorCsv,
  buildPeriodSummary,
  computeCompletionRate,
  computeCurrentWeek,
  computeWorkoutStreak,
  evaluateFlareUpStatus,
  evaluatePhase3Gate,
  weekToPhase,
} from '../progression';
import type { DailyCheckIn, WorkoutLog } from '../../types';

function makeCheckIn(date: string, pelvicPain: number, buttockPain = 0, ejaculatedToday = false): DailyCheckIn {
  return {
    date,
    pelvicPain,
    buttockPain,
    ejaculatedToday,
    libidoLevel: 4,
    ejaculatoryComfort: 4,
    sittingHours: 6,
    walkMinutes: 25,
    notes: '',
    updatedAt: `${date}T12:00:00Z`,
  };
}

function makeLog(date: string, week: number): WorkoutLog {
  return {
    date,
    startedAt: `${date}T10:00:00Z`,
    completedAt: `${date}T10:15:00Z`,
    routineId: 'phase-1-daily',
    routineTitle: 'Phase 1 Daily Release',
    phase: weekToPhase(week),
    week,
    durationSec: 900,
    exercisesCompleted: 7,
    totalExercises: 7,
    wasGentleFallback: false,
  };
}

test('computeCurrentWeek and weekToPhase respect 24-week curriculum boundaries', () => {
  assert.equal(computeCurrentWeek({ programStartDate: '2026-01-01', manualWeekOverride: null }, '2026-01-01'), 1);
  assert.equal(computeCurrentWeek({ programStartDate: '2026-01-01', manualWeekOverride: null }, '2026-01-29'), 5);
  assert.equal(computeCurrentWeek({ programStartDate: '2026-01-01', manualWeekOverride: null }, '2026-04-02'), 14);
  assert.equal(computeCurrentWeek({ programStartDate: '2026-01-01', manualWeekOverride: 19 }, '2026-01-01'), 19);

  assert.equal(weekToPhase(1), 1);
  assert.equal(weekToPhase(4), 1);
  assert.equal(weekToPhase(5), 2);
  assert.equal(weekToPhase(12), 2);
  assert.equal(weekToPhase(13), 3);
  assert.equal(weekToPhase(24), 3);
});

test('Phase 3 remains locked before Week 12 even with low pain', () => {
  const checkIns = [
    '2026-02-01',
    '2026-02-02',
    '2026-02-03',
    '2026-02-04',
    '2026-02-05',
    '2026-02-06',
    '2026-02-07',
  ].map((d) => makeCheckIn(d, 1, 0));

  const gate = evaluatePhase3Gate(
    { clinicianClearedPhase3: false, programStartDate: '2026-01-01', manualWeekOverride: 6 },
    [],
    checkIns,
    '2026-02-07'
  );
  assert.equal(gate.unlocked, false);
  assert.equal(gate.reason, 'locked');
});

test('Phase 3 remains locked at Week 13 if 14-day average pain > 2', () => {
  const checkIns = [
    '2026-04-01',
    '2026-04-02',
    '2026-04-03',
    '2026-04-04',
    '2026-04-05',
    '2026-04-06',
    '2026-04-07',
  ].map((d) => makeCheckIn(d, 3, 2));

  const gate = evaluatePhase3Gate(
    { clinicianClearedPhase3: false, programStartDate: '2026-01-01', manualWeekOverride: 13 },
    [],
    checkIns,
    '2026-04-07'
  );
  assert.equal(gate.unlocked, false);
  assert.equal(gate.avgPain14d, 3);
});

test('Phase 3 unlocks at Week 13 when 14-day avg pain <= 2 with sufficient logs', () => {
  const checkIns = [
    '2026-04-01',
    '2026-04-02',
    '2026-04-03',
    '2026-04-04',
    '2026-04-05',
    '2026-04-06',
    '2026-04-07',
  ].map((d) => makeCheckIn(d, 1, 2));

  const gate = evaluatePhase3Gate(
    { clinicianClearedPhase3: false, programStartDate: '2026-01-01', manualWeekOverride: 13 },
    [],
    checkIns,
    '2026-04-07'
  );
  assert.equal(gate.unlocked, true);
  assert.equal(gate.reason, 'criteria_met');
});

test('Phase 3 unlocks immediately when clinician clearance override is enabled', () => {
  const gate = evaluatePhase3Gate(
    { clinicianClearedPhase3: true, programStartDate: '2026-04-01', manualWeekOverride: 1 },
    [],
    [],
    '2026-04-02'
  );
  assert.equal(gate.unlocked, true);
  assert.equal(gate.reason, 'clinician_override');
});

test('Flare-Up auto-adjust triggers on pain >= 5 or post-ejaculatory flare', () => {
  const calm = evaluateFlareUpStatus([makeCheckIn('2026-04-07', 2, 1)], '2026-04-07');
  assert.equal(calm.active, false);

  const pelvicFlare = evaluateFlareUpStatus([makeCheckIn('2026-04-07', 6, 1)], '2026-04-07');
  assert.equal(pelvicFlare.active, true);

  const postEjacFlare = evaluateFlareUpStatus(
    [makeCheckIn('2026-04-06', 1, 5, true)],
    '2026-04-07'
  );
  assert.equal(postEjacFlare.active, true);
  assert.match(postEjacFlare.reason ?? '', /Post-ejaculatory/i);

  // Older than 48h clears automatically
  const stale = evaluateFlareUpStatus([makeCheckIn('2026-04-01', 8, 8, true)], '2026-04-07');
  assert.equal(stale.active, false);
});

test('Streak, completion rate, summary and CSV export behave accurately', () => {
  const logs = [
    makeLog('2026-04-05', 2),
    makeLog('2026-04-06', 2),
    makeLog('2026-04-07', 2),
  ];
  assert.equal(computeWorkoutStreak(logs, '2026-04-07'), 3);
  assert.equal(computeWorkoutStreak(logs, '2026-04-08'), 3); // grace if not done yet today
  assert.equal(computeWorkoutStreak(logs, '2026-04-09'), 0);
  assert.equal(computeCompletionRate(logs, '2026-04-07', 30), 10);

  const checkIns = [makeCheckIn('2026-04-07', 2, 1, false)];
  const summary = buildPeriodSummary(logs, checkIns, '2026-04-07', 30);
  assert.equal(summary.sessionsCompleted, 3);
  assert.equal(summary.avgPelvicPain, 2);

  const csv = buildDoctorCsv(logs, checkIns, '2026-04-07', 30);
  assert.match(csv, /^Date,Workout_Completed,Routine,/);
  assert.match(csv, /2026-04-07,Yes,"Phase 1 Daily Release",2,1,No,4,4,6,25,/);
});
