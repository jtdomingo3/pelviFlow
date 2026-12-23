export type ExerciseCategory = 'Relaxation' | 'Mobility' | 'Core' | 'Coordination';

export type AnimationMode = 'hold' | 'rep' | 'breath_drop';

export type PoseId =
  | 'diaphragmatic-breathing'
  | 'reverse-kegels'
  | 'wide-knee-childs-pose'
  | 'happy-baby'
  | 'reclined-figure-4'
  | 'supported-butterfly'
  | 'supported-deep-squat'
  | 'cat-cow'
  | 'supine-pelvic-tilts'
  | 'half-kneeling-hip-flexor'
  | 'adductor-rock-backs'
  | 'relaxed-glute-bridge'
  | 'dead-bug'
  | 'bird-dog'
  | 'bodyweight-glute-bridge'
  | 'contract-relax-elevators'
  | 'quick-pulses-reset';

export type PropKind = 'mat' | 'pillow' | 'chair' | 'towel' | 'bolster';

export interface BreathPattern {
  inhaleSec: number;
  holdInSec?: number;
  exhaleSec: number;
  holdOutSec?: number;
}

export interface Exercise {
  id: PoseId;
  name: string;
  shortName: string;
  category: ExerciseCategory;
  animationMode: AnimationMode;
  phases: (1 | 2 | 3)[];
  unilateral: boolean;
  isStrengthening: boolean;
  isCoordination: boolean;
  defaultDurationSec?: number;
  defaultReps?: number;
  repCycleSec?: number; // e.g., 8s for 4s release / 4s neutral
  repPhaseLabels?: [string, string]; // e.g., ['Gentle Lift (2s)', 'Full Drop (6s)']
  repPhaseSplit?: number; // fraction of repCycleSec spent in phase A (0..1)
  defaultSets: number;
  defaultRestSec: number;
  breathPattern: BreathPattern;
  cueShort: string;
  howTo: string[];
  avoid: string[];
  props: PropKind[];
  targetAreas: string[];
}

export interface WorkoutStepPrescription {
  exerciseId: PoseId;
  sets: number;
  durationSec?: number; // for timed holds
  reps?: number; // for dynamic reps
  restSec?: number;
  note?: string;
  requiresCoordinationGate?: boolean;
  minWeek?: number;
}

export interface Routine {
  id: string;
  title: string;
  subtitle: string;
  kind: 'phase' | 'bonus' | 'flare_up' | 'gentle_fallback';
  phase?: 1 | 2 | 3;
  estimatedMinutes: number;
  goal: string;
  safetyNote?: string;
  steps: WorkoutStepPrescription[];
}

export interface PhaseDefinition {
  phase: 1 | 2 | 3;
  title: string;
  shortTitle: string;
  monthsLabel: string;
  weekStart: number;
  weekEnd: number;
  durationLabel: string;
  goal: string;
  safetyRule: string;
  unlockCriteria: string;
  routineId: string;
  weekProgressions: {
    weeks: string;
    focus: string;
    adjustment: string;
  }[];
}

export interface WorkoutLog {
  id?: number;
  date: string; // YYYY-MM-DD
  startedAt: string; // ISO
  completedAt: string; // ISO
  routineId: string;
  routineTitle: string;
  phase: number;
  week: number;
  durationSec: number;
  exercisesCompleted: number;
  totalExercises: number;
  wasGentleFallback: boolean;
  painAfter?: number | null;
  notes?: string;
}

export interface DailyCheckIn {
  id?: number;
  date: string; // YYYY-MM-DD (unique per day, upsert)
  pelvicPain: number; // 0-10
  buttockPain: number; // 0-10
  ejaculatedToday: boolean;
  libidoLevel: number; // 1-5
  ejaculatoryComfort: number | null; // 1-5 optional
  sittingHours: number; // 0-16
  walkMinutes: number; // 0-180
  notes: string;
  updatedAt: string;
}

export interface UserSettings {
  darkMode: boolean;
  defaultRestSec: number;
  breathInhaleSec: number;
  breathExhaleSec: number;
  voiceCuesEnabled: boolean;
  breathVoiceCuesEnabled: boolean;
  chimesEnabled: boolean;
  hapticsEnabled: boolean;
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  appLockEnabled: boolean;
  pinCode: string; // empty string if not set
  discreetTitleEnabled: boolean;
  clinicianClearedPhase3: boolean;
  programStartDate: string; // YYYY-MM-DD
  manualWeekOverride: number | null; // null = auto from startDate/progress
}

export interface ProgramProgress {
  id: number; // singleton row 1
  currentPhase: 1 | 2 | 3;
  currentWeek: number; // 1..24
  phase3Unlocked: boolean;
  phase3UnlockReason: string;
  flareUpModeActive: boolean;
  flareUpReason: string | null;
  lastUpdatedAt: string;
}

export interface GateStatus {
  unlocked: boolean;
  reason: 'locked' | 'clinician_override' | 'criteria_met';
  weeksCompleted: number;
  requiredWeeks: number;
  avgPain14d: number | null;
  painLogs14d: number;
  requiredPainLogs14d: number;
  maxAllowedAvgPain: number;
  summaryText: string;
}

export interface FlareUpStatus {
  active: boolean;
  reason: string | null;
  latestPainScore: number | null;
  latestDate: string | null;
}

export type TimerStage =
  | 'pre_roll'
  | 'ready'
  | 'active'
  | 'switch_sides'
  | 'rest'
  | 'completed';

export interface SavedWorkoutSession {
  routineId: string;
  routineTitle: string;
  currentIndex: number;
  stage: Exclude<TimerStage, 'completed'>;
  remainingMs: number;
  segmentDurationMs: number;
  activeElapsedMs: number;
  totalElapsedMs: number;
  breathElapsedMs: number;
  wasGentleFallback: boolean;
  startedAt: string;
  savedAt: string;
  week: number;
}

export interface ActiveQueueItem {
  queueIndex: number;
  stepIndex: number;
  totalSteps: number;
  exercise: Exercise;
  setNumber: number;
  totalSets: number;
  side: 'both' | 'left' | 'right';
  mode: 'timed' | 'reps';
  targetDurationSec: number;
  targetReps: number;
  repCycleSec: number;
  restAfterSec: number;
  note?: string;
}
