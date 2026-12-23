import { PhaseDefinition, Routine, WorkoutStepPrescription } from '../types';

export const PHASE_DEFINITIONS: PhaseDefinition[] = [
  {
    phase: 1,
    title: 'Phase 1: Down-Training & Spasm Release',
    shortTitle: 'Down-Training',
    monthsLabel: 'Month 1 • Weeks 1–4',
    weekStart: 1,
    weekEnd: 4,
    durationLabel: '~15 min/day',
    goal: 'Calm hypertonic pelvic floor muscles, relieve post-ejaculation buttock ache, and restore normal resting muscle length. Zero Kegels.',
    safetyRule: 'No squeezing or strengthening drills allowed during Month 1.',
    unlockCriteria: 'Available immediately on Day 1.',
    routineId: 'phase-1-daily',
    weekProgressions: [
      {
        weeks: 'Weeks 1–2',
        focus: 'Establish gentle down-training rhythm',
        adjustment: 'Breathing 180s, Child’s Pose 45s, Happy Baby 30s, Deep Squat 30s.',
      },
      {
        weeks: 'Weeks 3–4',
        focus: 'Deepen resting release & hip ease',
        adjustment: 'Breathing 240–300s, Child’s Pose 60s, Happy Baby 45s, Deep Squat 60s.',
      },
    ],
  },
  {
    phase: 2,
    title: 'Phase 2: Mobility, Circulation & Pelvic Balance',
    shortTitle: 'Mobility & Flow',
    monthsLabel: 'Months 2–3 • Weeks 5–12',
    weekStart: 5,
    weekEnd: 12,
    durationLabel: '~18–20 min/day',
    goal: 'Maintain down-training, unlock tight hip flexors and adductors, and boost pelvic circulation and parasympathetic tone.',
    safetyRule: 'Includes optional 20–30 min brisk walking log. Relaxed Glute Bridge starts in Week 7 (paused automatically during flare-ups).',
    unlockCriteria: 'Unlocks smoothly after completing Phase 1 (Week 5+).',
    routineId: 'phase-2-daily',
    weekProgressions: [
      {
        weeks: 'Weeks 5–6',
        focus: 'Hip & spinal flow without strengthening',
        adjustment: 'Cat-Cow, Pelvic Tilts, Hip Flexor Stretch, Adductor Rock-Backs + Cool-down.',
      },
      {
        weeks: 'Weeks 7–12',
        focus: 'Circulation & relaxed posterior support',
        adjustment: 'Introduces Relaxed Glute Bridge (exhale lift, soft pelvic floor) alongside brisk walks.',
      },
    ],
  },
  {
    phase: 3,
    title: 'Phase 3: Functional Coordination & Maintenance',
    shortTitle: 'Coordination',
    monthsLabel: 'Months 4–6 • Weeks 13–24',
    weekStart: 13,
    weekEnd: 24,
    durationLabel: '~20–25 min/day',
    goal: 'Rebuild elastic, full-range pelvic floor control (contraction + complete relaxation) for smooth function and lasting symptom remission.',
    safetyRule: 'Symptom-gated unlock! Every session opens with release and closes with full down-training.',
    unlockCriteria: 'Requires Weeks 1–12 completed with average pain ≤ 2/10 over 14 days, OR clinician clearance in Settings.',
    routineId: 'phase-3-daily',
    weekProgressions: [
      {
        weeks: 'Weeks 13–16',
        focus: 'Core stability + 1:3 Elevators',
        adjustment: 'Dead Bug, Bird-Dog, Glute Bridge, and 2s lift / 6s full drop Elevators.',
      },
      {
        weeks: 'Weeks 17–24',
        focus: 'Responsive coordination & maintenance',
        adjustment: 'Adds Coordinated Quick Pulses (1s gentle pulse / 4s complete reset), 6–8 reps.',
      },
    ],
  },
];

export const ROUTINES: Record<string, Routine> = {
  'phase-1-daily': {
    id: 'phase-1-daily',
    title: 'Phase 1 Daily Release',
    subtitle: 'Down-training & spasm relief • Zero Kegels',
    kind: 'phase',
    phase: 1,
    estimatedMinutes: 15,
    goal: 'Lengthen tight pelvic floor fibers and soothe post-ejaculatory ache.',
    safetyNote: 'Stay at a calm 4/10 stretch intensity. Never push or squeeze.',
    steps: [
      { exerciseId: 'diaphragmatic-breathing', sets: 1, durationSec: 240, restSec: 15 },
      { exerciseId: 'reverse-kegels', sets: 1, reps: 12, restSec: 20 },
      { exerciseId: 'wide-knee-childs-pose', sets: 2, durationSec: 50, restSec: 20 },
      { exerciseId: 'happy-baby', sets: 2, durationSec: 40, restSec: 20 },
      { exerciseId: 'reclined-figure-4', sets: 2, durationSec: 40, restSec: 15 },
      { exerciseId: 'supported-butterfly', sets: 2, durationSec: 60, restSec: 15 },
      { exerciseId: 'supported-deep-squat', sets: 2, durationSec: 45, restSec: 20 },
    ],
  },

  'phase-2-daily': {
    id: 'phase-2-daily',
    title: 'Phase 2 Mobility & Balance',
    subtitle: 'Pelvic circulation, hip opening & calm flow',
    kind: 'phase',
    phase: 2,
    estimatedMinutes: 19,
    goal: 'Unlock hip flexors and adductors while maintaining effortless pelvic relaxation.',
    safetyNote: 'Pair with an optional 20–30 min brisk walk today for healthy circulation.',
    steps: [
      { exerciseId: 'diaphragmatic-breathing', sets: 1, durationSec: 120, restSec: 15 },
      { exerciseId: 'reverse-kegels', sets: 1, reps: 12, restSec: 20 },
      { exerciseId: 'cat-cow', sets: 2, reps: 10, restSec: 20 },
      { exerciseId: 'supine-pelvic-tilts', sets: 2, reps: 10, restSec: 20 },
      { exerciseId: 'half-kneeling-hip-flexor', sets: 2, durationSec: 40, restSec: 15 },
      { exerciseId: 'adductor-rock-backs', sets: 2, reps: 10, restSec: 20 },
      {
        exerciseId: 'relaxed-glute-bridge',
        sets: 2,
        reps: 10,
        restSec: 30,
        minWeek: 7,
        note: 'Introduced Weeks 7–12 with soft pelvic floor',
      },
      { exerciseId: 'wide-knee-childs-pose', sets: 1, durationSec: 60, restSec: 15 },
      { exerciseId: 'reclined-figure-4', sets: 1, durationSec: 45, restSec: 15 },
      { exerciseId: 'supported-deep-squat', sets: 1, durationSec: 60, restSec: 20 },
    ],
  },

  'phase-3-daily': {
    id: 'phase-3-daily',
    title: 'Phase 3 Functional Coordination',
    subtitle: 'Symptom-gated stability, release-first coordination',
    kind: 'phase',
    phase: 3,
    estimatedMinutes: 23,
    goal: 'Build elastic, full-range contraction and complete drop relaxation.',
    safetyNote: 'Always begins and ends with down-training. Full drop matters more than squeeze force.',
    steps: [
      // Mandatory opening release
      { exerciseId: 'diaphragmatic-breathing', sets: 1, durationSec: 90, restSec: 15 },
      { exerciseId: 'reverse-kegels', sets: 1, reps: 8, restSec: 20 },
      // Core & Hip stability
      { exerciseId: 'dead-bug', sets: 2, reps: 8, restSec: 30 },
      { exerciseId: 'bird-dog', sets: 2, reps: 8, restSec: 30 },
      { exerciseId: 'bodyweight-glute-bridge', sets: 2, reps: 12, restSec: 30 },
      // Balanced Pelvic Coordination (gated!)
      {
        exerciseId: 'contract-relax-elevators',
        sets: 2,
        reps: 8,
        restSec: 45,
        requiresCoordinationGate: true,
        note: 'Gentle 40% lift (2s) → full release (6s)',
      },
      {
        exerciseId: 'quick-pulses-reset',
        sets: 2,
        reps: 8,
        restSec: 45,
        requiresCoordinationGate: true,
        minWeek: 17,
        note: 'Weeks 17–24 • 1s crisp gentle pulse → 4s reset',
      },
      // Mandatory closing down-training
      { exerciseId: 'happy-baby', sets: 1, durationSec: 45, restSec: 15 },
      { exerciseId: 'supported-butterfly', sets: 1, durationSec: 60, restSec: 15 },
      { exerciseId: 'wide-knee-childs-pose', sets: 1, durationSec: 60, restSec: 15 },
    ],
  },

  'post-ejaculation-reset': {
    id: 'post-ejaculation-reset',
    title: 'Post-Ejaculation 5-Min Reset',
    subtitle: 'Quick calming release for lingering tightness',
    kind: 'bonus',
    estimatedMinutes: 5,
    goal: 'Rapidly down-regulate pelvic spasms and soothe post-ejaculatory ache.',
    steps: [
      { exerciseId: 'diaphragmatic-breathing', sets: 1, durationSec: 120, restSec: 10 },
      { exerciseId: 'wide-knee-childs-pose', sets: 1, durationSec: 90, restSec: 10 },
      { exerciseId: 'supported-butterfly', sets: 1, durationSec: 90, restSec: 10 },
    ],
  },

  'flare-up-soothing': {
    id: 'flare-up-soothing',
    title: 'Flare-Up Relief Session',
    subtitle: 'Pure breathing & gentle supported stretches',
    kind: 'flare_up',
    estimatedMinutes: 8,
    goal: 'Calm active pelvic pain (≥ 5/10) with zero squeezing, zero strain, and zero strengthening.',
    safetyNote: 'Strengthening & coordination drills are temporarily paused while your symptoms settle.',
    steps: [
      { exerciseId: 'diaphragmatic-breathing', sets: 1, durationSec: 180, restSec: 15 },
      { exerciseId: 'reverse-kegels', sets: 1, reps: 8, restSec: 20 },
      { exerciseId: 'supported-butterfly', sets: 1, durationSec: 120, restSec: 15 },
      { exerciseId: 'wide-knee-childs-pose', sets: 1, durationSec: 90, restSec: 15 },
    ],
  },

  'gentle-fallback': {
    id: 'gentle-fallback',
    title: 'Gentle Mode Recovery',
    subtitle: 'Ultra-soft down-training fallback',
    kind: 'gentle_fallback',
    estimatedMinutes: 6,
    goal: 'Reset tension immediately if any workout move feels too tight or uncomfortable.',
    steps: [
      { exerciseId: 'diaphragmatic-breathing', sets: 1, durationSec: 150, restSec: 15 },
      { exerciseId: 'supported-butterfly', sets: 1, durationSec: 90, restSec: 15 },
      { exerciseId: 'wide-knee-childs-pose', sets: 1, durationSec: 90, restSec: 15 },
    ],
  },
};

export const BONUS_ROUTINES: Routine[] = [
  ROUTINES['post-ejaculation-reset'],
  ROUTINES['flare-up-soothing'],
];

/**
 * Adjusts durations/reps dynamically based on the active week (1..24).
 */
export function resolveRoutineForWeek(routine: Routine, week: number): Routine {
  const clampedWeek = Math.max(1, Math.min(24, week));

  const adjustedSteps: WorkoutStepPrescription[] = routine.steps.map((step) => {
    if (routine.id === 'phase-1-daily') {
      if (step.exerciseId === 'diaphragmatic-breathing') {
        return { ...step, durationSec: clampedWeek <= 2 ? 180 : 300 };
      }
      if (step.exerciseId === 'wide-knee-childs-pose') {
        return { ...step, durationSec: clampedWeek <= 2 ? 45 : 60 };
      }
      if (step.exerciseId === 'happy-baby') {
        return { ...step, durationSec: clampedWeek <= 2 ? 30 : 45 };
      }
      if (step.exerciseId === 'reclined-figure-4') {
        return { ...step, durationSec: clampedWeek <= 2 ? 35 : 45 };
      }
      if (step.exerciseId === 'supported-deep-squat') {
        return { ...step, durationSec: clampedWeek <= 2 ? 35 : 60 };
      }
    }

    if (routine.id === 'phase-3-daily' && step.exerciseId === 'quick-pulses-reset') {
      return { ...step, reps: clampedWeek <= 20 ? 6 : 8 };
    }

    return step;
  });

  return {
    ...routine,
    steps: adjustedSteps,
  };
}
