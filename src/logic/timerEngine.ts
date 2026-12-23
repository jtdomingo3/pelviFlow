import { EXERCISES } from '../data/exercises';
import { resolveRoutineForWeek } from '../data/program';
import {
  ActiveQueueItem,
  Routine,
  SavedWorkoutSession,
  TimerStage,
  UserSettings,
} from '../types';

export const SIDE_SWITCH_DURATION_SEC = 5;
export const PRE_ROLL_DURATION_SEC = 3;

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
  remainingMs: number;
  segmentDurationMs: number;
  segmentEndAtMs: number | null; // wall-clock anchor for drift-free countdown
  lastTickAtMs: number;
  elapsedActiveSec: number;
  activeElapsedMs: number;
  totalElapsedSec: number;
  totalElapsedMs: number;
  breathElapsedMs: number;
  isPaused: boolean;
}

export interface CreateTimerOptions {
  withPreRoll?: boolean;
  preRollSec?: number;
  nowMs?: number;
}

function syncDerivedSecs(state: Omit<TimerState, 'remainingSec' | 'elapsedActiveSec' | 'totalElapsedSec'>): TimerState {
  return {
    ...state,
    remainingSec: state.stage === 'completed' ? 0 : Math.max(0, Math.ceil(state.remainingMs / 1000)),
    elapsedActiveSec: Math.floor(state.activeElapsedMs / 1000),
    totalElapsedSec: Math.floor(state.totalElapsedMs / 1000),
  };
}

export function createInitialTimerState(
  queue: ActiveQueueItem[],
  options: CreateTimerOptions = {}
): TimerState {
  const nowMs = options.nowMs ?? Date.now();
  if (queue.length === 0) {
    return syncDerivedSecs({
      queue,
      currentIndex: 0,
      stage: 'completed',
      remainingMs: 0,
      segmentDurationMs: 0,
      segmentEndAtMs: null,
      lastTickAtMs: nowMs,
      activeElapsedMs: 0,
      totalElapsedMs: 0,
      breathElapsedMs: 0,
      isPaused: true,
    });
  }

  if (options.withPreRoll) {
    const preRollMs = Math.max(1, options.preRollSec ?? PRE_ROLL_DURATION_SEC) * 1000;
    return syncDerivedSecs({
      queue,
      currentIndex: 0,
      stage: 'pre_roll',
      remainingMs: preRollMs,
      segmentDurationMs: preRollMs,
      segmentEndAtMs: nowMs + preRollMs,
      lastTickAtMs: nowMs,
      activeElapsedMs: 0,
      totalElapsedMs: 0,
      breathElapsedMs: 0,
      isPaused: false,
    });
  }

  const firstDurMs = queue[0].targetDurationSec * 1000;
  return syncDerivedSecs({
    queue,
    currentIndex: 0,
    stage: 'active',
    remainingMs: firstDurMs,
    segmentDurationMs: firstDurMs,
    segmentEndAtMs: nowMs + firstDurMs,
    lastTickAtMs: nowMs,
    activeElapsedMs: 0,
    totalElapsedMs: 0,
    breathElapsedMs: 0,
    isPaused: false,
  });
}

export function resumeTimerFromSnapshot(
  queue: ActiveQueueItem[],
  snapshot: SavedWorkoutSession,
  nowMs: number = Date.now()
): TimerState {
  if (queue.length === 0) {
    return createInitialTimerState([], { nowMs });
  }
  const safeIndex = Math.max(0, Math.min(queue.length - 1, snapshot.currentIndex));
  const safeStage: TimerStage =
    snapshot.stage === 'ready' ? 'active' : snapshot.stage;
  const fallbackMs = queue[safeIndex].targetDurationSec * 1000;
  const safeRemainingMs = Math.max(1000, snapshot.remainingMs || fallbackMs);
  const safeSegmentDurMs = Math.max(safeRemainingMs, snapshot.segmentDurationMs || fallbackMs);

  // Resume in paused state so user can get settled before hitting Play
  return syncDerivedSecs({
    queue,
    currentIndex: safeIndex,
    stage: safeStage,
    remainingMs: safeRemainingMs,
    segmentDurationMs: safeSegmentDurMs,
    segmentEndAtMs: null,
    lastTickAtMs: nowMs,
    activeElapsedMs: Math.max(0, snapshot.activeElapsedMs),
    totalElapsedMs: Math.max(0, snapshot.totalElapsedMs),
    breathElapsedMs: Math.max(0, snapshot.breathElapsedMs),
    isPaused: true,
  });
}

export function createSnapshotFromTimer(
  state: TimerState,
  meta: {
    routineId: string;
    routineTitle: string;
    week: number;
    startedAt: string;
    wasGentleFallback: boolean;
    nowMs?: number;
  }
): SavedWorkoutSession | null {
  if (state.stage === 'completed' || state.queue.length === 0) return null;
  const nowMs = meta.nowMs ?? Date.now();
  const effectiveRemainingMs =
    !state.isPaused && state.segmentEndAtMs !== null
      ? Math.max(0, state.segmentEndAtMs - nowMs)
      : state.remainingMs;
  return {
    routineId: meta.routineId,
    routineTitle: meta.routineTitle,
    currentIndex: state.currentIndex,
    stage: state.stage,
    remainingMs: Math.round(effectiveRemainingMs),
    segmentDurationMs: Math.round(state.segmentDurationMs),
    activeElapsedMs: Math.round(state.activeElapsedMs),
    totalElapsedMs: Math.round(state.totalElapsedMs),
    breathElapsedMs: Math.round(state.breathElapsedMs),
    wasGentleFallback: meta.wasGentleFallback,
    startedAt: meta.startedAt,
    savedAt: new Date(nowMs).toISOString(),
    week: meta.week,
  };
}

export type TimerEvent =
  | { type: 'SIDE_SWITCH_START'; nextItem: ActiveQueueItem }
  | { type: 'REST_START'; nextItem: ActiveQueueItem; durationSec: number }
  | { type: 'EXERCISE_START'; item: ActiveQueueItem }
  | { type: 'COUNTDOWN_TICK'; remainingSec: number }
  | { type: 'COMPLETED' };

/**
 * Pauses the timer while preserving exact remaining milliseconds and breath phase.
 */
export function pauseTimer(state: TimerState, nowMs: number = Date.now()): TimerState {
  if (state.isPaused || state.stage === 'completed' || state.stage === 'ready') {
    return state;
  }
  const advanced = advanceTimerTo(state, nowMs).state;
  if (advanced.stage === 'completed') return advanced;
  const exactRemaining =
    advanced.segmentEndAtMs !== null
      ? Math.max(0, advanced.segmentEndAtMs - nowMs)
      : advanced.remainingMs;

  return syncDerivedSecs({
    ...advanced,
    remainingMs: exactRemaining,
    segmentEndAtMs: null,
    lastTickAtMs: nowMs,
    isPaused: true,
  });
}

/**
 * Resumes from exact remaining milliseconds using a fresh wall-clock end timestamp.
 */
export function resumeTimer(state: TimerState, nowMs: number = Date.now()): TimerState {
  if (!state.isPaused || state.stage === 'completed' || state.stage === 'ready') {
    return state;
  }
  const remainingMs = Math.max(100, state.remainingMs);
  return syncDerivedSecs({
    ...state,
    remainingMs,
    segmentEndAtMs: nowMs + remainingMs,
    lastTickAtMs: nowMs,
    isPaused: false,
  });
}

/**
 * Drift-free wall-clock timer reducer.
 * Computes remaining time from `segmentEndAtMs - nowMs` and cleanly advances
 * through one or more segment transitions if the app briefly backgrounded.
 */
export function advanceTimerTo(
  state: TimerState,
  nowMs: number = Date.now()
): { state: TimerState; events: TimerEvent[] } {
  if (state.isPaused || state.stage === 'completed' || state.stage === 'ready') {
    return { state, events: [] };
  }

  const endAt = state.segmentEndAtMs ?? state.lastTickAtMs + state.remainingMs;
  const prevSec = Math.ceil(state.remainingMs / 1000);
  const clampedNow = Math.max(state.lastTickAtMs, nowMs);
  let remainingMs = endAt - clampedNow;
  let activeElapsedMs = state.activeElapsedMs;
  let totalElapsedMs = state.totalElapsedMs;
  let breathElapsedMs = state.breathElapsedMs;
  let stage: TimerStage = state.stage;
  let currentIndex = state.currentIndex;
  let segmentDurationMs = state.segmentDurationMs;
  let segmentEndAtMs: number | null = endAt;
  const events: TimerEvent[] = [];

  // Still inside current segment
  if (remainingMs > 0) {
    const deltaMs = Math.max(0, clampedNow - state.lastTickAtMs);
    if (stage !== 'pre_roll') {
      totalElapsedMs += deltaMs;
    }
    if (stage === 'active') {
      activeElapsedMs += deltaMs;
      breathElapsedMs += deltaMs;
    }
    const nextSec = Math.ceil(remainingMs / 1000);
    if (nextSec < prevSec && nextSec >= 1 && nextSec <= 3) {
      events.push({ type: 'COUNTDOWN_TICK', remainingSec: nextSec });
    }
    return {
      state: syncDerivedSecs({
        queue: state.queue,
        currentIndex,
        stage,
        remainingMs,
        segmentDurationMs,
        segmentEndAtMs,
        lastTickAtMs: clampedNow,
        activeElapsedMs,
        totalElapsedMs,
        breathElapsedMs,
        isPaused: false,
      }),
      events,
    };
  }

  // Segment finished — consume remaining time and walk through transitions deterministically
  let cursorMs = state.lastTickAtMs;
  let guard = 0;

  while (remainingMs <= 0 && guard < 120) {
    guard += 1;
    const consumedMs = Math.max(0, segmentEndAtMs! - cursorMs);
    if (stage !== 'pre_roll') {
      totalElapsedMs += consumedMs;
    }
    if (stage === 'active') {
      activeElapsedMs += consumedMs;
      breathElapsedMs += consumedMs;
    }
    cursorMs = segmentEndAtMs!;

    const currentItem = state.queue[currentIndex];
    const nextItem = state.queue[currentIndex + 1];

    if (stage === 'pre_roll') {
      if (!currentItem) {
        stage = 'completed';
        remainingMs = 0;
        segmentEndAtMs = null;
        events.push({ type: 'COMPLETED' });
        break;
      }
      stage = 'active';
      segmentDurationMs = currentItem.targetDurationSec * 1000;
      segmentEndAtMs = cursorMs + segmentDurationMs;
      breathElapsedMs = 0;
      events.push({ type: 'EXERCISE_START', item: currentItem });
    } else if (stage === 'active') {
      if (!nextItem) {
        stage = 'completed';
        remainingMs = 0;
        segmentEndAtMs = null;
        events.push({ type: 'COMPLETED' });
        break;
      }

      // Unilateral auto-transition: Left -> 5s "Switch Sides" -> Right
      if (
        currentItem.exercise.id === nextItem.exercise.id &&
        currentItem.setNumber === nextItem.setNumber &&
        currentItem.side === 'left' &&
        nextItem.side === 'right'
      ) {
        stage = 'switch_sides';
        segmentDurationMs = SIDE_SWITCH_DURATION_SEC * 1000;
        segmentEndAtMs = cursorMs + segmentDurationMs;
        events.push({ type: 'SIDE_SWITCH_START', nextItem });
      } else {
        const restDurSec = Math.max(5, currentItem.restAfterSec);
        stage = 'rest';
        segmentDurationMs = restDurSec * 1000;
        segmentEndAtMs = cursorMs + segmentDurationMs;
        events.push({ type: 'REST_START', nextItem, durationSec: restDurSec });
      }
    } else {
      // Leaving 'switch_sides' or 'rest' -> start next queue item
      if (nextItem) {
        currentIndex += 1;
        stage = 'active';
        segmentDurationMs = nextItem.targetDurationSec * 1000;
        segmentEndAtMs = cursorMs + segmentDurationMs;
        breathElapsedMs = 0;
        events.push({ type: 'EXERCISE_START', item: nextItem });
      } else {
        stage = 'completed';
        remainingMs = 0;
        segmentEndAtMs = null;
        events.push({ type: 'COMPLETED' });
        break;
      }
    }

    remainingMs = segmentEndAtMs - clampedNow;
  }

  if (stage !== 'completed' && remainingMs > 0) {
    const trailingDelta = Math.max(0, clampedNow - cursorMs);
    if (stage !== 'pre_roll') {
      totalElapsedMs += trailingDelta;
    }
    if (stage === 'active') {
      activeElapsedMs += trailingDelta;
      breathElapsedMs += trailingDelta;
    }
  }

  return {
    state: syncDerivedSecs({
      queue: state.queue,
      currentIndex,
      stage,
      remainingMs: stage === 'completed' ? 0 : Math.max(0, remainingMs),
      segmentDurationMs: stage === 'completed' ? 0 : segmentDurationMs,
      segmentEndAtMs: stage === 'completed' ? null : segmentEndAtMs,
      lastTickAtMs: clampedNow,
      activeElapsedMs,
      totalElapsedMs,
      breathElapsedMs,
      isPaused: stage === 'completed',
    }),
    events,
  };
}

/**
 * Backward-compatible 1-second tick reducer (delegates to wall-clock advanceTimerTo).
 */
export function tickTimerState(state: TimerState): { state: TimerState; events: TimerEvent[] } {
  if (state.isPaused || state.stage === 'completed' || state.stage === 'ready') {
    return { state, events: [] };
  }
  const baseMs = state.lastTickAtMs ?? 0;
  return advanceTimerTo(
    {
      ...state,
      segmentEndAtMs: state.segmentEndAtMs ?? baseMs + state.remainingMs,
    },
    baseMs + 1000
  );
}

export function skipRestOrSwitch(
  state: TimerState,
  nowMs: number = state.lastTickAtMs
): TimerState {
  if (state.stage === 'pre_roll') {
    const firstItem = state.queue[state.currentIndex];
    if (!firstItem) {
      return syncDerivedSecs({
        ...state,
        stage: 'completed',
        remainingMs: 0,
        segmentEndAtMs: null,
        lastTickAtMs: nowMs,
        isPaused: true,
      });
    }
    const durMs = firstItem.targetDurationSec * 1000;
    return syncDerivedSecs({
      ...state,
      stage: 'active',
      remainingMs: durMs,
      segmentDurationMs: durMs,
      segmentEndAtMs: state.isPaused ? null : nowMs + durMs,
      lastTickAtMs: nowMs,
      breathElapsedMs: 0,
    });
  }

  if (state.stage !== 'rest' && state.stage !== 'switch_sides') return state;
  const nextItem = state.queue[state.currentIndex + 1];
  if (!nextItem) {
    return syncDerivedSecs({
      ...state,
      stage: 'completed',
      remainingMs: 0,
      segmentEndAtMs: null,
      lastTickAtMs: nowMs,
      isPaused: true,
    });
  }
  const durMs = nextItem.targetDurationSec * 1000;
  return syncDerivedSecs({
    ...state,
    currentIndex: state.currentIndex + 1,
    stage: 'active',
    remainingMs: durMs,
    segmentDurationMs: durMs,
    segmentEndAtMs: state.isPaused ? null : nowMs + durMs,
    lastTickAtMs: nowMs,
    breathElapsedMs: 0,
  });
}

export function addRestSeconds(
  state: TimerState,
  delta: number = 15,
  nowMs: number = state.lastTickAtMs
): TimerState {
  if (state.stage !== 'rest' && state.stage !== 'switch_sides') return state;
  const deltaMs = delta * 1000;
  const currentRem =
    !state.isPaused && state.segmentEndAtMs !== null
      ? Math.max(0, state.segmentEndAtMs - nowMs)
      : state.remainingMs;
  const nextRem = Math.max(1000, currentRem + deltaMs);
  const nextDur = Math.max(nextRem, state.segmentDurationMs + (delta > 0 ? deltaMs : 0));

  return syncDerivedSecs({
    ...state,
    remainingMs: nextRem,
    segmentDurationMs: nextDur,
    segmentEndAtMs: state.isPaused ? null : nowMs + nextRem,
    lastTickAtMs: nowMs,
  });
}

export function jumpToQueueIndex(
  state: TimerState,
  nextIndex: number,
  nowMs: number = state.lastTickAtMs
): TimerState {
  const clamped = Math.max(0, Math.min(state.queue.length - 1, nextIndex));
  const item = state.queue[clamped];
  if (!item) return state;
  const durMs = item.targetDurationSec * 1000;
  return syncDerivedSecs({
    ...state,
    currentIndex: clamped,
    stage: 'active',
    remainingMs: durMs,
    segmentDurationMs: durMs,
    segmentEndAtMs: state.isPaused ? null : nowMs + durMs,
    lastTickAtMs: nowMs,
    breathElapsedMs: 0,
  });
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

/**
 * Unified breath & rep-synced cue calculator for eyes-free audio guidance.
 *
 * Ensures spoken "Inhale" / "Exhale" cues and chimes stay 100% aligned with both:
 *  - Hold stretches (custom inhale/exhale cadence from Settings)
 *  - Dynamic rep exercises whose Phase A is exhale (e.g., Bridges, Dead Bug, Elevators, Quick Pulses)
 *  - Dynamic rep exercises whose Phase A is inhale (e.g., Reverse Kegels, Cat-Cow, Pelvic Tilts)
 */
export function getExerciseBreathCue(
  item: ActiveQueueItem,
  breathElapsedMs: number,
  customInhaleSec: number,
  customExhaleSec: number
): {
  phase: 'inhale' | 'exhale';
  progress: number;
  secRemaining: number;
  label: string;
  cueText: string;
  phaseKey: string;
  phaseDurationSec: number;
  inhaleSec: number;
  exhaleSec: number;
} {
  const elapsedSec = Math.max(0, breathElapsedMs / 1000);

  if (item.exercise.animationMode === 'hold') {
    const inh = Math.max(2, customInhaleSec);
    const exh = Math.max(2, customExhaleSec);
    const cycle = inh + exh;
    const cycleIndex = Math.floor(elapsedSec / cycle);
    const b = getBreathPhase(elapsedSec, inh, exh);
    return {
      ...b,
      cueText: b.phase === 'inhale' ? 'Inhale' : 'Exhale',
      phaseKey: `${cycleIndex}:${b.phase}`,
      phaseDurationSec: b.phase === 'inhale' ? inh : exh,
      inhaleSec: inh,
      exhaleSec: exh,
    };
  }

  // Rep / breath_drop mode — derive exact phase order from repPhaseLabels[0]
  const cycle = Math.max(2, item.repCycleSec);
  const split = item.exercise.repPhaseSplit ?? 0.5;
  const phaseADur = cycle * split;
  const phaseBDur = Math.max(0.5, cycle - phaseADur);
  const labels = item.exercise.repPhaseLabels ?? ['Release', 'Return'];
  const firstLabelLower = labels[0].toLowerCase();
  const phaseAIsExhale =
    firstLabelLower.includes('exhale') ||
    firstLabelLower.includes('pulse') ||
    firstLabelLower.includes('lift');

  const cycleIndex = Math.floor(elapsedSec / cycle);
  const inCycle = elapsedSec % cycle;
  const isPhaseA = inCycle < phaseADur;
  const phase: 'inhale' | 'exhale' = isPhaseA
    ? phaseAIsExhale
      ? 'exhale'
      : 'inhale'
    : phaseAIsExhale
    ? 'inhale'
    : 'exhale';
  const phaseDurationSec = isPhaseA ? phaseADur : phaseBDur;
  const phaseProgress = isPhaseA
    ? inCycle / Math.max(0.1, phaseADur)
    : (inCycle - phaseADur) / Math.max(0.1, phaseBDur);
  const secRemaining = Math.max(1, Math.ceil((isPhaseA ? phaseADur - inCycle : cycle - inCycle)));

  const cueText =
    firstLabelLower.includes('pulse') && isPhaseA
      ? 'Exhale, pulse'
      : phase === 'inhale'
      ? 'Inhale'
      : 'Exhale';

  return {
    phase,
    progress: phaseProgress,
    secRemaining,
    label: isPhaseA ? labels[0] : labels[1],
    cueText,
    phaseKey: `${cycleIndex}:${isPhaseA ? 'A' : 'B'}:${phase}`,
    phaseDurationSec,
    inhaleSec: item.exercise.breathPattern.inhaleSec,
    exhaleSec: item.exercise.breathPattern.exhaleSec,
  };
}

export function formatTimeMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
