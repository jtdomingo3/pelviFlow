import { EXERCISES } from '../data/exercises';
import { resolveRoutineForWeek } from '../data/program';
import {
  ActiveQueueItem,
  Routine,
  TimerStage,
  UserSettings,
} from '../types';

export const SIDE_SWITCH_DURATION_SEC = 5;

export interface BuildQueueOptions {
  week: number;
  settings: Pick<UserSettings, 'defaultRestSec'>;
  phase3Unlocked: boolean;
  flareUpModeActive: boolean;
}

/**
 * Expands a Routine into a flat deterministic playback queue honoring:
 *  - minWeek rules (e.g., Relaxed Bridge W7+, Quick Pulses W17+)
 *  - Symptom-gated coordination drills (Phase 3 Elevators & Quick Pulses)
 *  - Flare-Up safety filter (temporarily hides strengthening drills)
 *  - Multi-set and Unilateral (left -> right) sequencing
 */
export function buildWorkoutQueue(
  routine: Routine,
  options: BuildQueueOptions
): ActiveQueueItem[] {
  const resolved = resolveRoutineForWeek(routine, options.week);
  const filteredSteps = resolved.steps.filter((step) => {
    const exercise = EXERCISES[step.exerciseId];
    if (!exercise) return false;
    if (step.minWeek && options.week < step.minWeek) return false;
    if (step.requiresCoordinationGate && !options.phase3Unlocked) return false;
    if (options.flareUpModeActive && exercise.isStrengthening) return false;
    return true;
  });

  const queue: ActiveQueueItem[] = [];
  let queueIndex = 0;

  filteredSteps.forEach((step, stepIndex) => {
    const exercise = EXERCISES[step.exerciseId];
    const mode: 'timed' | 'reps' = step.reps && !step.durationSec ? 'reps' : 'timed';
    const repCycleSec = exercise.repCycleSec ?? 6;
    const targetReps = step.reps ?? exercise.defaultReps ?? 10;
    const targetDurationSec =
      mode === 'timed'
        ? step.durationSec ?? exercise.defaultDurationSec ?? 45
        : Math.max(4, Math.round(targetReps * repCycleSec));
    const restAfterSec = step.restSec ?? options.settings.defaultRestSec ?? exercise.defaultRestSec;

    for (let setNumber = 1; setNumber <= step.sets; setNumber++) {
      if (exercise.unilateral) {
        queue.push({
          queueIndex: queueIndex++,
          stepIndex,
          totalSteps: filteredSteps.length,
          exercise,
          setNumber,
          totalSets: step.sets,
          side: 'left',
          mode,
          targetDurationSec,
          targetReps,
          repCycleSec,
          restAfterSec: SIDE_SWITCH_DURATION_SEC,
          note: step.note,
        });
        queue.push({
          queueIndex: queueIndex++,
          stepIndex,
          totalSteps: filteredSteps.length,
          exercise,
          setNumber,
          totalSets: step.sets,
          side: 'right',
          mode,
          targetDurationSec,
          targetReps,
          repCycleSec,
          restAfterSec,
          note: step.note,
        });
      } else {
        queue.push({
          queueIndex: queueIndex++,
          stepIndex,
          totalSteps: filteredSteps.length,
          exercise,
          setNumber,
          totalSets: step.sets,
          side: 'both',
          mode,
          targetDurationSec,
          targetReps,
          repCycleSec,
          restAfterSec,
          note: step.note,
        });
      }
    }
  });

  return queue;
}

export interface TimerState {
  queue: ActiveQueueItem[];
  currentIndex: number;
  stage: TimerStage;
  remainingSec: number;
  elapsedActiveSec: number;
  totalElapsedSec: number;
  isPaused: boolean;
}

export function createInitialTimerState(queue: ActiveQueueItem[]): TimerState {
  if (queue.length === 0) {
    return {
      queue,
      currentIndex: 0,
      stage: 'completed',
      remainingSec: 0,
      elapsedActiveSec: 0,
      totalElapsedSec: 0,
      isPaused: true,
    };
  }
  return {
    queue,
    currentIndex: 0,
    stage: 'active',
    remainingSec: queue[0].targetDurationSec,
    elapsedActiveSec: 0,
    totalElapsedSec: 0,
    isPaused: false,
  };
}

export type TimerEvent =
  | { type: 'SIDE_SWITCH_START'; nextItem: ActiveQueueItem }
  | { type: 'REST_START'; nextItem: ActiveQueueItem; durationSec: number }
  | { type: 'EXERCISE_START'; item: ActiveQueueItem }
  | { type: 'COUNTDOWN_TICK'; remainingSec: number }
  | { type: 'COMPLETED' };

/**
 * Pure 1-second tick reducer for the workout timer engine.
 */
export function tickTimerState(state: TimerState): { state: TimerState; events: TimerEvent[] } {
  if (state.isPaused || state.stage === 'completed' || state.stage === 'ready') {
    return { state, events: [] };
  }

  const events: TimerEvent[] = [];
  const nextTotalElapsed = state.totalElapsedSec + 1;
  const nextElapsedActive =
    state.stage === 'active' ? state.elapsedActiveSec + 1 : state.elapsedActiveSec;

  if (state.remainingSec > 1) {
    const nextRem = state.remainingSec - 1;
    if (nextRem <= 3) {
      events.push({ type: 'COUNTDOWN_TICK', remainingSec: nextRem });
    }
    return {
      state: {
        ...state,
        remainingSec: nextRem,
        elapsedActiveSec: nextElapsedActive,
        totalElapsedSec: nextTotalElapsed,
      },
      events,
    };
  }

  // Current segment reached 0 -> transition!
  const currentItem = state.queue[state.currentIndex];
  const nextItem = state.queue[state.currentIndex + 1];

  if (state.stage === 'active') {
    if (!nextItem) {
      events.push({ type: 'COMPLETED' });
      return {
        state: {
          ...state,
          stage: 'completed',
          remainingSec: 0,
          elapsedActiveSec: nextElapsedActive,
          totalElapsedSec: nextTotalElapsed,
          isPaused: true,
        },
        events,
      };
    }

    // Unilateral auto-transition: Left -> 5s "Switch Sides" -> Right
    if (
      currentItem.exercise.id === nextItem.exercise.id &&
      currentItem.setNumber === nextItem.setNumber &&
      currentItem.side === 'left' &&
      nextItem.side === 'right'
    ) {
      events.push({ type: 'SIDE_SWITCH_START', nextItem });
      return {
        state: {
          ...state,
          stage: 'switch_sides',
          remainingSec: SIDE_SWITCH_DURATION_SEC,
          elapsedActiveSec: nextElapsedActive,
          totalElapsedSec: nextTotalElapsed,
        },
        events,
      };
    }

    // Normal rest between sets/exercises
    const restDur = Math.max(5, currentItem.restAfterSec);
    events.push({ type: 'REST_START', nextItem, durationSec: restDur });
    return {
      state: {
        ...state,
        stage: 'rest',
        remainingSec: restDur,
        elapsedActiveSec: nextElapsedActive,
        totalElapsedSec: nextTotalElapsed,
      },
      events,
    };
  }

  // Leaving 'switch_sides' or 'rest' -> start next queue item
  if (nextItem) {
    events.push({ type: 'EXERCISE_START', item: nextItem });
    return {
      state: {
        ...state,
        currentIndex: state.currentIndex + 1,
        stage: 'active',
        remainingSec: nextItem.targetDurationSec,
        elapsedActiveSec: nextElapsedActive,
        totalElapsedSec: nextTotalElapsed,
      },
      events,
    };
  }

  events.push({ type: 'COMPLETED' });
  return {
    state: {
      ...state,
      stage: 'completed',
      remainingSec: 0,
      elapsedActiveSec: nextElapsedActive,
      totalElapsedSec: nextTotalElapsed,
      isPaused: true,
    },
    events,
  };
}

export function skipRestOrSwitch(state: TimerState): TimerState {
  if (state.stage !== 'rest' && state.stage !== 'switch_sides') return state;
  const nextItem = state.queue[state.currentIndex + 1];
  if (!nextItem) {
    return { ...state, stage: 'completed', remainingSec: 0, isPaused: true };
  }
  return {
    ...state,
    currentIndex: state.currentIndex + 1,
    stage: 'active',
    remainingSec: nextItem.targetDurationSec,
  };
}

export function addRestSeconds(state: TimerState, delta: number = 15): TimerState {
  if (state.stage !== 'rest' && state.stage !== 'switch_sides') return state;
  return { ...state, remainingSec: Math.max(1, state.remainingSec + delta) };
}

export function jumpToQueueIndex(state: TimerState, nextIndex: number): TimerState {
  const clamped = Math.max(0, Math.min(state.queue.length - 1, nextIndex));
  const item = state.queue[clamped];
  if (!item) return state;
  return {
    ...state,
    currentIndex: clamped,
    stage: 'active',
    remainingSec: item.targetDurationSec,
  };
}

/**
 * Computes current breathing phase for the synchronized Breath Pacer Ring.
 */
export function getBreathPhase(
  elapsedSec: number,
  inhaleSec: number,
  exhaleSec: number
): { phase: 'inhale' | 'exhale'; progress: number; secRemaining: number; label: string } {
  const inh = Math.max(2, inhaleSec);
  const exh = Math.max(2, exhaleSec);
  const cycle = inh + exh;
  const pos = ((elapsedSec % cycle) + cycle) % cycle;
  if (pos < inh) {
    return {
      phase: 'inhale',
      progress: pos / inh,
      secRemaining: Math.ceil(inh - pos),
      label: `Inhale slowly • ${Math.ceil(inh - pos)}s`,
    };
  }
  const exPos = pos - inh;
  return {
    phase: 'exhale',
    progress: exPos / exh,
    secRemaining: Math.ceil(exh - exPos),
    label: `Exhale & soften • ${Math.ceil(exh - exPos)}s`,
  };
}

/**
 * Computes current rep count and sub-phase for rep-synced dynamic exercises.
 */
export function getRepState(
  item: ActiveQueueItem,
  remainingSec: number
): { currentRep: number; totalReps: number; label: string; phaseProgress: number; isPhaseA: boolean } {
  const elapsed = Math.max(0, item.targetDurationSec - remainingSec);
  const cycle = Math.max(2, item.repCycleSec);
  const currentRep = Math.min(item.targetReps, Math.floor(elapsed / cycle) + 1);
  const inCycle = elapsed % cycle;
  const split = item.exercise.repPhaseSplit ?? 0.5;
  const phaseADur = cycle * split;
  const labels = item.exercise.repPhaseLabels ?? ['Release', 'Return'];
  const isPhaseA = inCycle < phaseADur;
  return {
    currentRep,
    totalReps: item.targetReps,
    label: isPhaseA ? labels[0] : labels[1],
    phaseProgress: isPhaseA
      ? inCycle / Math.max(0.1, phaseADur)
      : (inCycle - phaseADur) / Math.max(0.1, cycle - phaseADur),
    isPhaseA,
  };
}

export function formatTimeMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
