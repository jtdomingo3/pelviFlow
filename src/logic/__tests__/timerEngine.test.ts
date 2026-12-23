import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRE_ROLL_DURATION_SEC,
  addRestSeconds,
  advanceTimerTo,
  buildWorkoutQueue,
  createInitialTimerState,
  createSnapshotFromTimer,
  formatTimeMMSS,
  getBreathPhase,
  getExerciseBreathCue,
  getRepState,
  pauseTimer,
  resumeTimer,
  resumeTimerFromSnapshot,
  skipRestOrSwitch,
  tickTimerState,
} from '../timerEngine';
import { ROUTINES } from '../../data/program';
import { EXERCISES, EXERCISE_LIST } from '../../data/exercises';
import { EXERCISE_POSES } from '../../components/exercisePoses';

test('Every exercise has a matching SVG pose animation and every routine step is valid', () => {
  for (const ex of EXERCISE_LIST) {
    assert.ok(EXERCISE_POSES[ex.id], `Missing pose definition for ${ex.id}`);
  }
  for (const routine of Object.values(ROUTINES)) {
    for (const step of routine.steps) {
      assert.ok(EXERCISES[step.exerciseId], `Unknown exercise ${step.exerciseId} in ${routine.id}`);
    }
  }
});

test('Phase 1 contains zero Kegel squeezing or strengthening drills', () => {
  const queue = buildWorkoutQueue(ROUTINES['phase-1-daily'], {
    week: 1,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });
  assert.ok(queue.length > 0);
  assert.equal(queue.some((q) => q.exercise.isStrengthening), false);
  assert.equal(queue.some((q) => q.exercise.isCoordination), false);
});

test('Phase 3 hides coordination drills when symptom gate is locked', () => {
  const lockedQueue = buildWorkoutQueue(ROUTINES['phase-3-daily'], {
    week: 18,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });
  assert.equal(lockedQueue.some((q) => q.exercise.isCoordination), false);

  const unlockedQueue = buildWorkoutQueue(ROUTINES['phase-3-daily'], {
    week: 18,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: true,
    flareUpModeActive: false,
  });
  assert.equal(unlockedQueue.some((q) => q.exercise.id === 'contract-relax-elevators'), true);
  assert.equal(unlockedQueue.some((q) => q.exercise.id === 'quick-pulses-reset'), true);
});

test('Flare-Up Mode automatically hides all strengthening drills', () => {
  const queue = buildWorkoutQueue(ROUTINES['phase-3-daily'], {
    week: 20,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: true,
    flareUpModeActive: true,
  });
  assert.equal(queue.some((q) => q.exercise.isStrengthening), false);
  assert.ok(queue.length >= 4); // Opening & closing down-training remain safe
});

test('Unilateral exercise auto-transitions Left -> 5s Switch Sides -> Right', () => {
  const fig4Routine = {
    ...ROUTINES['post-ejaculation-reset'],
    steps: [{ exerciseId: 'reclined-figure-4' as const, sets: 1, durationSec: 2, restSec: 10 }],
  };
  const queue = buildWorkoutQueue(fig4Routine, {
    week: 1,
    settings: { defaultRestSec: 15 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });
  assert.equal(queue.length, 2);
  assert.equal(queue[0].side, 'left');
  assert.equal(queue[1].side, 'right');

  let state = createInitialTimerState(queue);
  let r = tickTimerState(state); // 2 -> 1
  assert.equal(r.state.remainingSec, 1);

  r = tickTimerState(r.state); // 1 -> switch_sides (5s)
  assert.equal(r.state.stage, 'switch_sides');
  assert.equal(r.state.remainingSec, 5);
  assert.equal(r.events[0].type, 'SIDE_SWITCH_START');

  // Add +15s rest control works
  const extended = addRestSeconds(r.state, 15);
  assert.equal(extended.remainingSec, 20);

  // Skip rest jumps cleanly to right side active
  const skipped = skipRestOrSwitch(r.state);
  assert.equal(skipped.stage, 'active');
  assert.equal(skipped.currentIndex, 1);
  assert.equal(skipped.queue[skipped.currentIndex].side, 'right');

  // Completing right side finishes workout
  let end = tickTimerState(skipped);
  end = tickTimerState(end.state);
  assert.equal(end.state.stage, 'completed');
  assert.equal(end.events[0].type, 'COMPLETED');
});

test('Breath pacer, rep tracker, and MM:SS formatting are accurate', () => {
  const inh = getBreathPhase(2, 4, 6);
  assert.equal(inh.phase, 'inhale');
  assert.equal(inh.progress, 0.5);

  const exh = getBreathPhase(7, 4, 6);
  assert.equal(exh.phase, 'exhale');
  assert.equal(exh.progress, 0.5);

  const queue = buildWorkoutQueue(ROUTINES['phase-1-daily'], {
    week: 1,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });
  const rkItem = queue.find((q) => q.exercise.id === 'reverse-kegels')!;
  const rep = getRepState(rkItem, rkItem.targetDurationSec - 10);
  assert.equal(rep.currentRep, 2);
  assert.equal(rep.isPhaseA, true);

  assert.equal(formatTimeMMSS(0), '00:00');
  assert.equal(formatTimeMMSS(125), '02:05');
});

test('Every exercise has a distinct non-recycled pose configuration', () => {
  const signatures = new Map<string, string>();
  for (const ex of EXERCISE_LIST) {
    const pose = EXERCISE_POSES[ex.id];
    const sig = JSON.stringify({
      layout: pose.layout,
      pillows: pose.pillows,
      bolster: pose.bolster,
      chair: pose.chair,
      towel: pose.towel,
      showPulseWaves: pose.showPulseWaves,
      poseA: pose.poseA,
      poseB: pose.poseB,
    });
    assert.equal(
      signatures.has(sig),
      false,
      `Duplicate/recycled pose found between ${signatures.get(sig)} and ${ex.id}`
    );
    signatures.set(sig, ex.id);
  }
});

test('3-second pre-roll, wall-clock background catch-up, pause/resume ms precision, and crash recovery work cleanly', () => {
  const fig4Routine = {
    ...ROUTINES['post-ejaculation-reset'],
    steps: [{ exerciseId: 'reclined-figure-4' as const, sets: 1, durationSec: 10, restSec: 10 }],
  };
  const queue = buildWorkoutQueue(fig4Routine, {
    week: 1,
    settings: { defaultRestSec: 15 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });

  const t0 = 1_000_000;
  let state = createInitialTimerState(queue, { withPreRoll: true, preRollSec: PRE_ROLL_DURATION_SEC, nowMs: t0 });
  assert.equal(state.stage, 'pre_roll');
  assert.equal(state.remainingSec, 3);

  // Advance 1.4s into pre-roll
  let res = advanceTimerTo(state, t0 + 1400);
  assert.equal(res.state.stage, 'pre_roll');
  assert.equal(res.state.remainingMs, 1600);
  assert.equal(res.state.remainingSec, 2);

  // Advance past pre-roll into active Left side by 2.2s (t0 + 3600)
  res = advanceTimerTo(res.state, t0 + 3600);
  assert.equal(res.state.stage, 'active');
  assert.equal(res.state.queue[res.state.currentIndex].side, 'left');
  assert.equal(res.state.remainingMs, 9400);
  assert.equal(res.state.breathElapsedMs, 600);
  assert.equal(res.events[0].type, 'EXERCISE_START');

  // Pause & resume preserves exact milliseconds & breathElapsedMs
  const paused = pauseTimer(res.state, t0 + 4250);
  assert.equal(paused.isPaused, true);
  assert.equal(paused.remainingMs, 8750);
  assert.equal(paused.breathElapsedMs, 1250);

  // Sitting paused for 30s does not drift remaining time
  const stillPaused = advanceTimerTo(paused, t0 + 34250).state;
  assert.equal(stillPaused.remainingMs, 8750);

  const resumed = resumeTimer(stillPaused, t0 + 34250);
  assert.equal(resumed.segmentEndAtMs, t0 + 34250 + 8750);

  // Snapshot / crash-recovery round-trip restores paused at exact ms & side
  const snap = createSnapshotFromTimer(resumed, {
    routineId: fig4Routine.id,
    routineTitle: fig4Routine.title,
    week: 1,
    startedAt: '2026-12-23T06:00:00Z',
    wasGentleFallback: false,
    nowMs: t0 + 35000,
  });
  assert.ok(snap);
  assert.equal(snap.remainingMs, 8000);
  const restored = resumeTimerFromSnapshot(queue, snap, t0 + 50000);
  assert.equal(restored.isPaused, true);
  assert.equal(restored.remainingMs, 8000);
  assert.equal(restored.stage, 'active');

  // Multi-second background jump crosses Left -> 5s Switch Sides -> Right smoothly
  const jumped = advanceTimerTo(resumed, t0 + 34250 + 8750 + 5000 + 2000);
  assert.equal(jumped.state.stage, 'active');
  assert.equal(jumped.state.queue[jumped.state.currentIndex].side, 'right');
  assert.equal(jumped.state.remainingMs, 8000);
  assert.deepEqual(
    jumped.events.map((e) => e.type),
    ['SIDE_SWITCH_START', 'EXERCISE_START']
  );
});

test('Auto-pause on background/phone-call preserves pre_roll and active exercise without fast-forwarding', () => {
  const queue = buildWorkoutQueue(ROUTINES['phase-1-daily'], {
    week: 1,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });

  const t0 = 2_000_000;
  // Auto-pause during 3s pre-roll
  const preRoll = createInitialTimerState(queue, { withPreRoll: true, nowMs: t0 });
  const pausedPreRoll = pauseTimer(preRoll, t0 + 1100);
  assert.equal(pausedPreRoll.stage, 'pre_roll');
  assert.equal(pausedPreRoll.remainingMs, 1900);
  assert.equal(pausedPreRoll.isPaused, true);

  // 3-minute phone call passes -> still at pre_roll with 1900ms remaining
  const afterCallPreRoll = advanceTimerTo(pausedPreRoll, t0 + 181_100);
  assert.equal(afterCallPreRoll.state.stage, 'pre_roll');
  assert.equal(afterCallPreRoll.state.remainingMs, 1900);
  assert.equal(afterCallPreRoll.events.length, 0);

  // Resume, enter active Exercise 1, auto-pause again on background
  const resumedPre = resumeTimer(pausedPreRoll, t0 + 181_100);
  const active = advanceTimerTo(resumedPre, t0 + 181_100 + 4_500).state;
  assert.equal(active.stage, 'active');
  assert.equal(active.currentIndex, 0);
  const pausedActive = pauseTimer(active, t0 + 181_100 + 4_500);
  const expectedRem = pausedActive.remainingMs;

  // Another 5-minute interruption does NOT advance exercises or lose progress
  const afterLongCall = advanceTimerTo(pausedActive, t0 + 485_600);
  assert.equal(afterLongCall.state.currentIndex, 0);
  assert.equal(afterLongCall.state.stage, 'active');
  assert.equal(afterLongCall.state.remainingMs, expectedRem);
  assert.equal(afterLongCall.events.length, 0);
});

test('getExerciseBreathCue aligns inhale/exhale TTS cues across hold and rep exercises', () => {
  const phase1Queue = buildWorkoutQueue(ROUTINES['phase-1-daily'], {
    week: 1,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: false,
    flareUpModeActive: false,
  });

  // Hold stretch uses custom cadence (4s inhale / 6s exhale)
  const breathingItem = phase1Queue.find((q) => q.exercise.id === 'diaphragmatic-breathing')!;
  const holdIn = getExerciseBreathCue(breathingItem, 1000, 4, 6);
  assert.equal(holdIn.phase, 'inhale');
  assert.equal(holdIn.cueText, 'Inhale');
  assert.equal(holdIn.phaseKey, '0:inhale');

  const holdEx = getExerciseBreathCue(breathingItem, 4500, 4, 6);
  assert.equal(holdEx.phase, 'exhale');
  assert.equal(holdEx.cueText, 'Exhale');
  assert.equal(holdEx.phaseKey, '0:exhale');

  // Reverse Kegels (Phase A = Release/Inhale 4s, Phase B = Neutral/Exhale 4s)
  const rkItem = phase1Queue.find((q) => q.exercise.id === 'reverse-kegels')!;
  assert.equal(getExerciseBreathCue(rkItem, 500, 4, 6).phase, 'inhale');
  assert.equal(getExerciseBreathCue(rkItem, 4500, 4, 6).phase, 'exhale');

  // Phase 3 Elevators (Phase A = Exhale lift 2s, Phase B = Inhale full drop 6s)
  const phase3Queue = buildWorkoutQueue(ROUTINES['phase-3-daily'], {
    week: 20,
    settings: { defaultRestSec: 20 },
    phase3Unlocked: true,
    flareUpModeActive: false,
  });
  const elevators = phase3Queue.find((q) => q.exercise.id === 'contract-relax-elevators')!;
  const elevA = getExerciseBreathCue(elevators, 500, 4, 6);
  assert.equal(elevA.phase, 'exhale');
  assert.equal(elevA.cueText, 'Exhale');
  const elevB = getExerciseBreathCue(elevators, 3000, 4, 6);
  assert.equal(elevB.phase, 'inhale');
  assert.equal(elevB.cueText, 'Inhale');

  // Quick Pulses (Phase A = 1s Crisp Pulse -> 'Exhale, pulse', Phase B = 4s Reset -> 'Inhale')
  const pulses = phase3Queue.find((q) => q.exercise.id === 'quick-pulses-reset')!;
  const pulseA = getExerciseBreathCue(pulses, 200, 4, 6);
  assert.equal(pulseA.phase, 'exhale');
  assert.equal(pulseA.cueText, 'Exhale, pulse');
  const pulseB = getExerciseBreathCue(pulses, 2000, 4, 6);
  assert.equal(pulseB.phase, 'inhale');
  assert.equal(pulseB.cueText, 'Inhale');
});
