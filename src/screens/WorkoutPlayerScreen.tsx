import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { ROUTINES } from '../data/program';
import {
  addRestSeconds,
  buildWorkoutQueue,
  createInitialTimerState,
  formatTimeMMSS,
  getBreathPhase,
  getRepState,
  jumpToQueueIndex,
  skipRestOrSwitch,
  tickTimerState,
  TimerState,
} from '../logic/timerEngine';
import {
  playChime,
  speakCue,
  stopSpeech,
  triggerHaptic,
  unloadChimes,
} from '../services/audioService';
import { ExerciseAnimator } from '../components/ExerciseAnimator';
import { CircularTimer } from '../components/CircularTimer';
import { BreathPacer } from '../components/BreathPacer';
import { FormTipsSheet } from '../components/FormTipsSheet';
import { AppButton, Badge, Card } from '../components/ui';
import { RootStackParamList } from '../navigation/RootNavigator';

const WAKE_TAG = 'pelviflow-workout-player';

export const WorkoutPlayerScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'WorkoutPlayer'>>();
  const { settings, progress, recordWorkout, openCheckInModal, today } = useApp();

  const [activeRoutineId, setActiveRoutineId] = useState(route.params.routineId);
  const [wasGentleFallback, setWasGentleFallback] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [tipsVisible, setTipsVisible] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const startedAtRef = useRef<string>(new Date().toISOString());
  const lastBreathPhaseRef = useRef<'inhale' | 'exhale' | null>(null);

  const routine = ROUTINES[activeRoutineId] ?? ROUTINES['phase-1-daily'];

  const queue = useMemo(
    () =>
      buildWorkoutQueue(routine, {
        week: progress.currentWeek,
        settings: { defaultRestSec: settings.defaultRestSec },
        phase3Unlocked: progress.phase3Unlocked,
        flareUpModeActive: progress.flareUpModeActive,
      }),
    [routine, progress.currentWeek, progress.phase3Unlocked, progress.flareUpModeActive, settings.defaultRestSec]
  );

  const [timer, setTimer] = useState<TimerState>(() => createInitialTimerState(queue));
  const timerRef = useRef<TimerState>(timer);
  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);

  // Reset timer if user switches to Gentle Mode fallback or queue updates
  useEffect(() => {
    const fresh = createInitialTimerState(queue);
    timerRef.current = fresh;
    setTimer(fresh);
    lastBreathPhaseRef.current = null;
  }, [queue]);

  // Keep screen awake throughout active workout and rest timers
  useEffect(() => {
    activateKeepAwakeAsync(WAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(WAKE_TAG).catch(() => {});
      stopSpeech();
      unloadChimes().catch(() => {});
    };
  }, []);

  const currentItem = timer.queue[timer.currentIndex];
  const nextItem = timer.queue[timer.currentIndex + 1];

  const chimesOn = settings.chimesEnabled && !audioMuted;
  const voiceOn = settings.voiceCuesEnabled && !audioMuted;
  const hapticsOn = settings.hapticsEnabled && !audioMuted;

  // Initial voice cue on start
  useEffect(() => {
    if (currentItem && timer.stage === 'active' && timer.elapsedActiveSec === 0) {
      speakCue(
        `${currentItem.exercise.shortName}. ${currentItem.side === 'left' ? 'Left side.' : ''}`,
        voiceOn
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoutineId]);

  // Main 1-second timer tick loop (dispatches audio/haptic/voice side effects outside state updater)
  useEffect(() => {
    if (timer.isPaused || timer.stage === 'completed') return;
    const handle = setInterval(() => {
      const { state: next, events } = tickTimerState(timerRef.current);
      timerRef.current = next;
      setTimer(next);
      for (const ev of events) {
        if (ev.type === 'COUNTDOWN_TICK') {
          playChime('tick', chimesOn);
          triggerHaptic('light', hapticsOn);
        } else if (ev.type === 'SIDE_SWITCH_START') {
          playChime('switch_side', chimesOn);
          triggerHaptic('medium', hapticsOn);
          speakCue('Switch sides', voiceOn);
        } else if (ev.type === 'REST_START') {
          playChime('rest_start', chimesOn);
          triggerHaptic('medium', hapticsOn);
          speakCue(`Rest ${ev.durationSec} seconds. Next: ${ev.nextItem.exercise.shortName}`, voiceOn);
        } else if (ev.type === 'EXERCISE_START') {
          playChime('inhale', chimesOn);
          triggerHaptic('light', hapticsOn);
          const sideCue =
            ev.item.side === 'left'
              ? 'Left side.'
              : ev.item.side === 'right'
              ? 'Right side.'
              : '';
          speakCue(`${ev.item.exercise.shortName}. ${sideCue}`, voiceOn);
        } else if (ev.type === 'COMPLETED') {
          playChime('complete', chimesOn);
          triggerHaptic('success', hapticsOn);
          speakCue('Session complete. Great work softening and resetting today.', voiceOn);
        }
      }
    }, 1000);
    return () => clearInterval(handle);
  }, [timer.isPaused, timer.stage, chimesOn, voiceOn, hapticsOn]);

  // Honor user's custom breath cadence on hold/breathing exercises; keep rep-synced ratios intact
  const isHoldExercise = currentItem?.exercise.animationMode === 'hold';
  const inhaleSec = isHoldExercise
    ? settings.breathInhaleSec
    : currentItem?.exercise.breathPattern.inhaleSec ?? settings.breathInhaleSec;
  const exhaleSec = isHoldExercise
    ? settings.breathExhaleSec
    : currentItem?.exercise.breathPattern.exhaleSec ?? settings.breathExhaleSec;
  const breath = getBreathPhase(timer.elapsedActiveSec, inhaleSec, exhaleSec);

  useEffect(() => {
    if (timer.stage !== 'active' || timer.isPaused) return;
    if (lastBreathPhaseRef.current && lastBreathPhaseRef.current !== breath.phase) {
      if (currentItem?.exercise.id === 'diaphragmatic-breathing') {
        playChime(breath.phase === 'inhale' ? 'inhale' : 'exhale', chimesOn);
        triggerHaptic('light', hapticsOn);
      }
    }
    lastBreathPhaseRef.current = breath.phase;
  }, [breath.phase, timer.stage, timer.isPaused, currentItem?.exercise.id, chimesOn, hapticsOn]);

  // Persist workout log automatically on completion
  useEffect(() => {
    if (timer.stage !== 'completed' || hasSaved || timer.queue.length === 0) return;
    setHasSaved(true);
    const uniqueCompletedSteps = new Set(timer.queue.map((q) => q.stepIndex)).size;
    recordWorkout({
      date: today,
      startedAt: startedAtRef.current,
      completedAt: new Date().toISOString(),
      routineId: routine.id,
      routineTitle: routine.title,
      phase: routine.phase ?? progress.currentPhase,
      week: progress.currentWeek,
      durationSec: Math.max(30, timer.totalElapsedSec),
      exercisesCompleted: uniqueCompletedSteps,
      totalExercises: uniqueCompletedSteps,
      wasGentleFallback,
      painAfter: null,
      notes: wasGentleFallback ? 'Switched to Gentle Mode during session' : '',
    }).catch(() => {});
  }, [timer.stage, hasSaved, timer.queue, timer.totalElapsedSec, recordWorkout, today, routine, progress, wasGentleFallback]);

  const handleClose = useCallback(() => {
    if (timer.stage === 'completed') {
      navigation.goBack();
      return;
    }
    Alert.alert('End Session?', 'Your current progress won’t be logged if you leave early.', [
      { text: 'Keep Going', style: 'cancel' },
      { text: 'Exit', style: 'destructive', onPress: () => navigation.goBack() },
    ]);
  }, [timer.stage, navigation]);

  const handleSwitchToGentle = () => {
    Alert.alert(
      'Too Tight or Uncomfortable?',
      'Switch right now to Gentle Mode (pure breathing + supported Butterfly + Child’s Pose).',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch to Gentle Mode',
          onPress: () => {
            setWasGentleFallback(true);
            setHasSaved(false);
            startedAtRef.current = new Date().toISOString();
            setActiveRoutineId('gentle-fallback');
            speakCue('Switching to gentle recovery mode. Take a slow breath.', voiceOn);
          },
        },
      ]
    );
  };

  // COMPLETED SCREEN
  if (timer.stage === 'completed') {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
        <View style={styles.completeWrap}>
          <View style={[styles.completeCircle, { backgroundColor: theme.colors.surfaceSage }]}>
            <Ionicons name="checkmark" size={48} color={theme.colors.primary} />
          </View>
          <Text style={[styles.completeTitle, { color: theme.colors.text }]}>Session Complete</Text>
          <Text style={[styles.completeSub, { color: theme.colors.textSecondary }]}>
            {routine.title} • {formatTimeMMSS(timer.totalElapsedSec)} logged offline
          </Text>
          <Card tone="soft" style={styles.completeCard}>
            <Text style={[styles.completeNote, { color: theme.colors.text }]}>
              Take a quiet 10-second moment to notice whether your jaw, glutes, and pelvic floor
              feel softer right now. Logging your symptoms helps PelviFlow keep your progression
              safe.
            </Text>
          </Card>
          <AppButton
            label="Log Daily Check-In (30s)"
            size="lg"
            onPress={() => {
              navigation.goBack();
              setTimeout(() => openCheckInModal(), 250);
            }}
            style={{ width: '100%', marginBottom: 12 }}
          />
          <AppButton
            label="Done"
            variant="secondary"
            size="lg"
            onPress={() => navigation.goBack()}
            style={{ width: '100%' }}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!currentItem) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
        <View style={styles.completeWrap}>
          <Text style={[styles.completeTitle, { color: theme.colors.text }]}>No Exercises</Text>
          <AppButton label="Back" onPress={() => navigation.goBack()} />
        </View>
      </SafeAreaView>
    );
  }

  const isRest = timer.stage === 'rest' || timer.stage === 'switch_sides';
  const overallFraction = (timer.currentIndex + 1) / Math.max(1, timer.queue.length);
  const repInfo =
    currentItem.mode === 'reps' ? getRepState(currentItem, timer.remainingSec) : null;

  const restTargetItem = nextItem ?? currentItem;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable onPress={handleClose} style={[styles.iconBtn, { backgroundColor: theme.colors.surfaceSoft }]}>
          <Ionicons name="close" size={22} color={theme.colors.text} />
        </Pressable>
        <View style={styles.topCenter}>
          <Text style={[styles.topStep, { color: theme.colors.textMuted }]}>
            EXERCISE {currentItem.stepIndex + 1} OF {currentItem.totalSteps}
          </Text>
          <Text style={[styles.topTitle, { color: theme.colors.text }]} numberOfLines={1}>
            {isRest
              ? timer.stage === 'switch_sides'
                ? 'Switch Sides'
                : 'Rest & Settle'
              : currentItem.exercise.shortName}
          </Text>
        </View>
        <Pressable
          onPress={() => setAudioMuted((m) => !m)}
          style={[styles.iconBtn, { backgroundColor: theme.colors.surfaceSoft }]}
        >
          <Ionicons
            name={audioMuted ? 'volume-mute' : 'volume-high'}
            size={20}
            color={audioMuted ? theme.colors.flare : theme.colors.primary}
          />
        </Pressable>
      </View>

      {/* Overall Session Progress Bar */}
      <View style={[styles.progressTrack, { backgroundColor: theme.colors.border }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.round(overallFraction * 100)}%`, backgroundColor: theme.colors.primary },
          ]}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {isRest ? (
          /* ===================== REST / SWITCH-SIDES OVERLAY ===================== */
          <View style={styles.restContainer}>
            <Badge
              label={
                timer.stage === 'switch_sides'
                  ? 'UNILATERAL AUTO-SWITCH'
                  : 'REST & GET INTO POSITION'
              }
              tone="accent"
            />
            <Text style={[styles.restHeading, { color: theme.colors.text }]}>
              {timer.stage === 'switch_sides'
                ? 'Switch to Right Side'
                : `Up Next: ${restTargetItem.exercise.shortName}`}
            </Text>

            <View style={{ marginVertical: 14 }}>
              <CircularTimer
                remainingSec={timer.remainingSec}
                totalSec={
                  timer.stage === 'switch_sides'
                    ? 5
                    : Math.max(timer.remainingSec, currentItem.restAfterSec)
                }
                size={156}
                accentColor={theme.colors.accent}
                subtitle={timer.stage === 'switch_sides' ? 'SWITCH' : 'REST'}
              />
            </View>

            <Text style={[styles.previewLabel, { color: theme.colors.textMuted }]}>
              NEXT EXERCISE PREVIEW •{' '}
              {restTargetItem.side === 'left'
                ? `LEFT SIDE • SET ${restTargetItem.setNumber} OF ${restTargetItem.totalSets}`
                : restTargetItem.side === 'right'
                ? `RIGHT SIDE • SET ${restTargetItem.setNumber} OF ${restTargetItem.totalSets}`
                : `SET ${restTargetItem.setNumber} OF ${restTargetItem.totalSets}`}
            </Text>
            <ExerciseAnimator
              poseId={restTargetItem.exercise.id}
              side={restTargetItem.side}
              isPlaying={!timer.isPaused}
              inhaleSec={
                restTargetItem.exercise.animationMode === 'hold'
                  ? settings.breathInhaleSec
                  : restTargetItem.exercise.breathPattern.inhaleSec
              }
              exhaleSec={
                restTargetItem.exercise.animationMode === 'hold'
                  ? settings.breathExhaleSec
                  : restTargetItem.exercise.breathPattern.exhaleSec
              }
              repCycleSec={restTargetItem.repCycleSec}
              repPhaseSplit={restTargetItem.exercise.repPhaseSplit}
              animationMode={restTargetItem.exercise.animationMode}
              height={176}
              compact
            />

            <View style={styles.restBtns}>
              <AppButton
                label="+15s"
                variant="secondary"
                onPress={() => setTimer((prev) => addRestSeconds(prev, 15))}
                style={{ flex: 1 }}
              />
              <AppButton
                label="Skip Rest"
                variant="primary"
                onPress={() => setTimer((prev) => skipRestOrSwitch(prev))}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          /* ===================== ACTIVE EXERCISE VIEW ===================== */
          <View style={styles.activeContainer}>
            <View style={styles.metaRow}>
              <Badge
                label={`Set ${currentItem.setNumber} of ${currentItem.totalSets}`}
                tone="sage"
              />
              {currentItem.side !== 'both' && (
                <Badge
                  label={currentItem.side === 'left' ? 'LEFT SIDE' : 'RIGHT SIDE'}
                  tone={currentItem.side === 'left' ? 'primary' : 'accent'}
                />
              )}
              {repInfo && (
                <Badge label={`Rep ${repInfo.currentRep}/${repInfo.totalReps}`} tone="muted" />
              )}
            </View>

            <ExerciseAnimator
              poseId={currentItem.exercise.id}
              side={currentItem.side}
              isPlaying={!timer.isPaused}
              inhaleSec={inhaleSec}
              exhaleSec={exhaleSec}
              repCycleSec={currentItem.repCycleSec}
              repPhaseSplit={currentItem.exercise.repPhaseSplit}
              animationMode={currentItem.exercise.animationMode}
              height={212}
            />

            <View style={{ marginTop: 12, width: '100%' }}>
              <BreathPacer
                phase={breath.phase}
                progress={breath.progress}
                label={repInfo ? repInfo.label : breath.label}
                inhaleSec={inhaleSec}
                exhaleSec={exhaleSec}
              />
            </View>

            <View style={styles.timerRow}>
              <CircularTimer
                remainingSec={timer.remainingSec}
                totalSec={currentItem.targetDurationSec}
                size={146}
                subtitle={timer.isPaused ? 'PAUSED' : currentItem.mode === 'reps' ? `REP ${repInfo?.currentRep ?? 1}/${repInfo?.totalReps ?? 1}` : 'HOLD'}
              />
              <View style={styles.cueCol}>
                <Text style={[styles.cueHeading, { color: theme.colors.textMuted }]}>KEY CUE</Text>
                <Text style={[styles.cueText, { color: theme.colors.text }]}>
                  {currentItem.exercise.cueShort}
                </Text>
                <Pressable
                  onPress={() => setTipsVisible(true)}
                  style={[styles.tipsChip, { backgroundColor: theme.colors.surfaceSage }]}
                >
                  <Ionicons name="information-circle-outline" size={16} color={theme.colors.primary} />
                  <Text style={[styles.tipsText, { color: theme.colors.primary }]}>
                    Do / Avoid Form Tips
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* Controls Bar */}
        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => setTimer((prev) => jumpToQueueIndex(prev, prev.currentIndex - 1))}
            disabled={timer.currentIndex === 0}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                opacity: timer.currentIndex === 0 ? 0.35 : 1,
              },
            ]}
          >
            <Ionicons name="play-skip-back" size={22} color={theme.colors.text} />
          </Pressable>

          <Pressable
            onPress={() => setTimer((prev) => ({ ...prev, isPaused: !prev.isPaused }))}
            style={[styles.playPauseBtn, { backgroundColor: theme.colors.primary }]}
          >
            <Ionicons
              name={timer.isPaused ? 'play' : 'pause'}
              size={30}
              color={theme.colors.textOnPrimary}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              if (timer.currentIndex >= timer.queue.length - 1) {
                setTimer((prev) => ({ ...prev, stage: 'completed', remainingSec: 0, isPaused: true }));
              } else {
                setTimer((prev) => jumpToQueueIndex(prev, prev.currentIndex + 1));
              }
            }}
            style={[
              styles.ctrlBtn,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Ionicons name="play-skip-forward" size={22} color={theme.colors.text} />
          </Pressable>
        </View>

        {/* Instant Gentle Mode Fallback */}
        {activeRoutineId !== 'gentle-fallback' && (
          <Pressable
            onPress={handleSwitchToGentle}
            style={[
              styles.gentleBtn,
              {
                backgroundColor: theme.colors.flareSoft,
                borderColor: theme.colors.flare,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <Ionicons name="heart-outline" size={16} color={theme.colors.flare} />
            <Text style={[styles.gentleText, { color: theme.colors.flare }]}>
              Too Tight / Pain? Switch to Gentle Mode
            </Text>
          </Pressable>
        )}
      </ScrollView>

      <FormTipsSheet
        visible={tipsVisible}
        exercise={currentItem.exercise}
        onClose={() => setTipsVisible(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: { flex: 1, alignItems: 'center' },
  topStep: { fontSize: 10, fontWeight: '700', letterSpacing: 0.9 },
  topTitle: { fontSize: 16, fontWeight: '800', marginTop: 1 },
  progressTrack: { height: 4, width: '100%' },
  progressFill: { height: 4 },
  scroll: { padding: 18, paddingBottom: 32 },
  activeContainer: { alignItems: 'center' },
  restContainer: { alignItems: 'center', paddingTop: 6 },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
    justifyContent: 'center',
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 16,
    width: '100%',
  },
  cueCol: { flex: 1 },
  cueHeading: { fontSize: 10, fontWeight: '700', letterSpacing: 0.9, marginBottom: 4 },
  cueText: { fontSize: 14, lineHeight: 20, fontWeight: '500', marginBottom: 10 },
  tipsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tipsText: { fontSize: 12, fontWeight: '700' },
  restHeading: { fontSize: 22, fontWeight: '800', marginTop: 10, textAlign: 'center' },
  previewLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 8,
    alignSelf: 'flex-start',
  },
  restBtns: { flexDirection: 'row', gap: 12, width: '100%', marginTop: 14 },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    marginTop: 22,
    marginBottom: 16,
  },
  ctrlBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPauseBtn: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gentleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  gentleText: { fontSize: 13, fontWeight: '700' },
  completeWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 26,
  },
  completeCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  completeTitle: { fontSize: 28, fontWeight: '800' },
  completeSub: { fontSize: 14, marginTop: 6, marginBottom: 20 },
  completeCard: { width: '100%', marginBottom: 24 },
  completeNote: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
});
