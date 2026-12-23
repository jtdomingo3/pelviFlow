import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addRestSeconds,
  buildWorkoutQueue,
  createInitialTimerState,
  formatTimeMMSS,
  getBreathPhase,
  getRepState,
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
