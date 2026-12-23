import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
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
import { clearActiveSession, saveActiveSession } from '../db/database';
import {
  PRE_ROLL_DURATION_SEC,
  SIDE_SWITCH_DURATION_SEC,
  addRestSeconds,
  advanceTimerTo,
  buildWorkoutQueue,
  createInitialTimerState,
  createSnapshotFromTimer,
  formatTimeMMSS,
  getExerciseBreathCue,
  getRepState,
  jumpToQueueIndex,
  pauseTimer,
  resumeTimer,
  resumeTimerFromSnapshot,
  skipRestOrSwitch,
  TimerEvent,
  TimerState,
} from '../logic/timerEngine';
import {
  playChime,
  playChimeThenSpeak,
  speakCueThenChime,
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
const SNAPSHOT_SAVE_INTERVAL_MS = 5000;

export const WorkoutPlayerScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'WorkoutPlayer'>>();
  const {
    settings,
    progress,
    gateStatus,
    flareStatus,
    activeSession,
    refreshActiveSession,
    recordWorkout,
    openCheckInModal,
    today,
  } = useApp();

  const shouldResumeRef = useRef(
    Boolean(route.params.resume && activeSession && activeSession.routineId === route.params.routineId)
  );
  const initialSnapshotRef = useRef(shouldResumeRef.current ? activeSession : null);

  const [activeRoutineId, setActiveRoutineId] = useState(route.params.routineId);
  const [wasGentleFallback, setWasGentleFallback] = useState(
    initialSnapshotRef.current?.wasGentleFallback ?? false
  );
  const [audioMuted, setAudioMuted] = useState(false);
  const [tipsVisible, setTipsVisible] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const startedAtRef = useRef<string>(
    initialSnapshotRef.current?.startedAt ?? new Date().toISOString()
  );
  const lastBreathPhaseKeyRef = useRef<string | null>(null);
  const introSuppressUntilMsRef = useRef<number>(0);
  const lastSnapshotSavedAtRef = useRef<number>(0);
  const allowExitRef = useRef(false);

  // Live audio preference refs so timers & callbacks always respect Mute immediately
  const audioFlagsRef = useRef({
    chimes: settings.chimesEnabled && !audioMuted,
    voice: settings.voiceCuesEnabled && !audioMuted,
    breathVoice: settings.voiceCuesEnabled && settings.breathVoiceCuesEnabled && !audioMuted,
    haptics: settings.hapticsEnabled && !audioMuted,
  });
  useEffect(() => {
    audioFlagsRef.current = {
      chimes: settings.chimesEnabled && !audioMuted,
      voice: settings.voiceCuesEnabled && !audioMuted,
      breathVoice: settings.voiceCuesEnabled && settings.breathVoiceCuesEnabled && !audioMuted,
      haptics: settings.hapticsEnabled && !audioMuted,
    };
    if (audioMuted) {
      stopSpeech();
    }
  }, [
    settings.chimesEnabled,
    settings.voiceCuesEnabled,
    settings.breathVoiceCuesEnabled,
    settings.hapticsEnabled,
    audioMuted,
  ]);

  const routine = ROUTINES[activeRoutineId] ?? ROUTINES['phase-1-daily'];

  // Freeze queue settings per routine switch so background context updates never wipe a running session
  const buildQueueForRoutine = useCallback(
    (routineId: string) => {
      const targetRoutine = ROUTINES[routineId] ?? ROUTINES['phase-1-daily'];
      return buildWorkoutQueue(targetRoutine, {
        week: progress.currentWeek,
        settings: { defaultRestSec: settings.defaultRestSec },
        phase3Unlocked: gateStatus.unlocked,
        flareUpModeActive: flareStatus.active,
      });
    },
    [progress.currentWeek, settings.defaultRestSec, gateStatus.unlocked, flareStatus.active]
  );

  const [timer, setTimer] = useState<TimerState>(() => {
    const initialQueue = buildQueueForRoutine(route.params.routineId);
    if (initialSnapshotRef.current) {
      return resumeTimerFromSnapshot(initialQueue, initialSnapshotRef.current, Date.now());
    }
    return createInitialTimerState(initialQueue, {
      withPreRoll: true,
      preRollSec: PRE_ROLL_DURATION_SEC,
      nowMs: Date.now(),
    });
  });

  const timerRef = useRef<TimerState>(timer);
  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);

  const persistSnapshot = useCallback(
    (state: TimerState, routineId = activeRoutineId, gentle = wasGentleFallback, force = false) => {
      const now = Date.now();
      if (!force && now - lastSnapshotSavedAtRef.current < SNAPSHOT_SAVE_INTERVAL_MS) return;
      const targetRoutine = ROUTINES[routineId] ?? ROUTINES['phase-1-daily'];
      const snap = createSnapshotFromTimer(state, {
        routineId: targetRoutine.id,
        routineTitle: targetRoutine.title,
        week: progress.currentWeek,
        startedAt: startedAtRef.current,
        wasGentleFallback: gentle,
        nowMs: now,
      });
      if (!snap) return;
      lastSnapshotSavedAtRef.current = now;
      saveActiveSession(snap).catch(() => {});
    },
    [activeRoutineId, wasGentleFallback, progress.currentWeek]
  );

  const dispatchEvents = useCallback((events: TimerEvent[]) => {
    const { chimes, voice, haptics } = audioFlagsRef.current;
    for (const ev of events) {
      if (ev.type === 'COUNTDOWN_TICK') {
        playChime('tick', chimes).catch(() => {});
        triggerHaptic('light', haptics).catch(() => {});
      } else if (ev.type === 'SIDE_SWITCH_START') {
        triggerHaptic('medium', haptics).catch(() => {});
        playChimeThenSpeak('switch_side', 'Switch sides.', chimes, voice);
      } else if (ev.type === 'REST_START') {
        triggerHaptic('medium', haptics).catch(() => {});
        playChimeThenSpeak(
          'rest_start',
          `Rest ${ev.durationSec} seconds. Next: ${ev.nextItem.exercise.shortName}.`,
          chimes,
          voice
        );
      } else if (ev.type === 'EXERCISE_START') {
        triggerHaptic('light', haptics).catch(() => {});
        const sideCue =
          ev.item.side === 'left'
            ? 'Left side.'
            : ev.item.side === 'right'
            ? 'Right side.'
            : '';
        // Give the exercise name announcement room so "Inhale"/"Exhale" never talks over it
        introSuppressUntilMsRef.current = Date.now() + (voice ? 2600 : 400);
        lastBreathPhaseKeyRef.current = null;
        playChimeThenSpeak('inhale', `${ev.item.exercise.shortName}. ${sideCue}`, chimes, voice);
      } else if (ev.type === 'COMPLETED') {
        triggerHaptic('success', haptics).catch(() => {});
        playChimeThenSpeak(
          'complete',
          'Session complete. Great work softening and resetting today.',
          chimes,
          voice
        );
      }
    }
  }, []);

  // Speak pre-roll intro once on fresh launch
  useEffect(() => {
    const first = timerRef.current.queue[0];
    if (!first || initialSnapshotRef.current) return;
    if (timerRef.current.stage === 'pre_roll') {
      const { chimes, voice } = audioFlagsRef.current;
      playChimeThenSpeak(
        'rest_start',
        `Get into position for ${first.exercise.shortName}. Starting in 3 seconds.`,
        chimes,
        voice
      );
    }
    persistSnapshot(timerRef.current, activeRoutineId, wasGentleFallback, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wake lock ONLY while workout is actively running (not paused or completed)
  const shouldKeepAwake = timer.stage !== 'completed' && !timer.isPaused;
  useEffect(() => {
    if (shouldKeepAwake) {
      activateKeepAwakeAsync(WAKE_TAG).catch(() => {});
    } else {
      deactivateKeepAwake(WAKE_TAG).catch(() => {});
    }
    return () => {
      deactivateKeepAwake(WAKE_TAG).catch(() => {});
    };
  }, [shouldKeepAwake]);

  // Clean up audio & wake lock on unmount
  useEffect(() => {
    return () => {
      deactivateKeepAwake(WAKE_TAG).catch(() => {});
      stopSpeech();
      unloadChimes().catch(() => {});
      refreshActiveSession().catch(() => {});
    };
  }, [refreshActiveSession]);

  // Drift-free wall-clock timer tick loop (polls at 100ms, computes from segmentEndAtMs - Date.now())
  useEffect(() => {
    if (timer.isPaused || timer.stage === 'completed') return;
    const handle = setInterval(() => {
      const prevStage = timerRef.current.stage;
      const prevIdx = timerRef.current.currentIndex;
      const { state: next, events } = advanceTimerTo(timerRef.current, Date.now());
      timerRef.current = next;
      setTimer(next);
      if (events.length > 0) {
        dispatchEvents(events);
      }
      if (next.stage !== 'completed') {
        const stageChanged = prevStage !== next.stage || prevIdx !== next.currentIndex;
        persistSnapshot(next, activeRoutineId, wasGentleFallback, stageChanged);
      }
    }, 100);
    return () => clearInterval(handle);
  }, [timer.isPaused, timer.stage, dispatchEvents, persistSnapshot, activeRoutineId, wasGentleFallback]);

  // AppState listener: auto-pause & persist exact remaining ms when backgrounded/inactive
  // (e.g., phone call or screen lock) so exercises never silently fast-forward while away.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (appState) => {
      const now = Date.now();
      if (appState === 'background' || appState === 'inactive') {
        stopSpeech();
        if (!timerRef.current.isPaused && timerRef.current.stage !== 'completed') {
          const paused = pauseTimer(timerRef.current, now);
          timerRef.current = paused;
          setTimer(paused);
          persistSnapshot(paused, activeRoutineId, wasGentleFallback, true);
        } else {
          persistSnapshot(timerRef.current, activeRoutineId, wasGentleFallback, true);
        }
      } else if (appState === 'active') {
        if (!timerRef.current.isPaused && timerRef.current.stage !== 'completed') {
          const { state: next, events } = advanceTimerTo(timerRef.current, now);
          timerRef.current = next;
          setTimer(next);
          if (events.length > 0) {
            dispatchEvents(events);
          }
          if (next.stage !== 'completed') {
            persistSnapshot(next, activeRoutineId, wasGentleFallback, true);
          }
        }
      }
    });
    return () => sub.remove();
  }, [persistSnapshot, activeRoutineId, wasGentleFallback, dispatchEvents]);

  const confirmExitSession = useCallback(
    (onConfirm?: () => void) => {
      Alert.alert(
        'End Session?',
        'You can save your spot to resume later, or discard this session.',
        [
          { text: 'Keep Going', style: 'cancel' },
          {
            text: 'Save & Pause',
            onPress: async () => {
              const paused = pauseTimer(timerRef.current, Date.now());
              timerRef.current = paused;
              persistSnapshot(paused, activeRoutineId, wasGentleFallback, true);
              await refreshActiveSession();
              allowExitRef.current = true;
              if (onConfirm) onConfirm();
              else navigation.goBack();
            },
          },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: async () => {
              await clearActiveSession().catch(() => {});
              await refreshActiveSession();
              allowExitRef.current = true;
              if (onConfirm) onConfirm();
              else navigation.goBack();
            },
          },
        ]
      );
    },
    [activeRoutineId, wasGentleFallback, persistSnapshot, refreshActiveSession, navigation]
  );

  // Intercept Android hardware back button during active sessions
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (timerRef.current.stage === 'completed' || allowExitRef.current) {
        return false;
      }
      confirmExitSession();
      return true;
    });
    return () => sub.remove();
  }, [confirmExitSession]);

  // Intercept swipe/gesture back navigation cleanly via React Navigation beforeRemove
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (timerRef.current.stage === 'completed' || allowExitRef.current) {
        return;
      }
      e.preventDefault();
      confirmExitSession(() => navigation.dispatch(e.data.action));
    });
    return unsubscribe;
  }, [navigation, confirmExitSession]);

  const currentItem = timer.queue[timer.currentIndex];
  const nextItem = timer.queue[timer.currentIndex + 1];

  // Unified eyes-free breath cue calculator (synced for hold stretches AND rep exercises)
  const breath = currentItem
    ? getExerciseBreathCue(
        currentItem,
        timer.breathElapsedMs,
        settings.breathInhaleSec,
        settings.breathExhaleSec
      )
    : null;
  const inhaleSec = breath?.inhaleSec ?? settings.breathInhaleSec;
  const exhaleSec = breath?.exhaleSec ?? settings.breathExhaleSec;
  const breathPhaseKey = breath?.phaseKey ?? null;

  // Eyes-free audio guidance: TTS says "Inhale" -> inhale chime, then "Exhale" -> exhale chime
  useEffect(() => {
    if (
      timer.stage !== 'active' ||
      timer.isPaused ||
      tipsVisible ||
      !breath ||
      !currentItem ||
      !breathPhaseKey
    ) {
      return;
    }
    if (lastBreathPhaseKeyRef.current === breathPhaseKey) return;

    const isFirstPhaseAfterStart = lastBreathPhaseKeyRef.current === null;
    lastBreathPhaseKeyRef.current = breathPhaseKey;

    // Avoid talking over the exercise title announcement right at start or 3-2-1 countdown ticks
    if (isFirstPhaseAfterStart && Date.now() < introSuppressUntilMsRef.current) {
      return;
    }
    if (timer.remainingSec <= 3) {
      return;
    }

    const { chimes, breathVoice, haptics } = audioFlagsRef.current;
    const chimeKey = breath.phase === 'inhale' ? 'inhale' : 'exhale';
    const isShortPhase = breath.phaseDurationSec <= 1.5;

    triggerHaptic('light', haptics).catch(() => {});
    if (breathVoice) {
      speakCueThenChime(breath.cueText, chimeKey, true, chimes, {
        rate: isShortPhase ? 1.12 : 0.96,
        fallbackDelayMs: isShortPhase ? 520 : 950,
      });
    } else if (chimes) {
      playChime(chimeKey, true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [breathPhaseKey, timer.stage, timer.isPaused, timer.remainingSec, tipsVisible, currentItem?.queueIndex]);

  // Persist workout log automatically and clear crash-recovery snapshot on completion
  useEffect(() => {
    if (timer.stage !== 'completed' || hasSaved || timer.queue.length === 0) return;
    setHasSaved(true);
    allowExitRef.current = true;
    clearActiveSession()
      .then(() => refreshActiveSession())
      .catch(() => {});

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
  }, [
    timer.stage,
    hasSaved,
    timer.queue,
    timer.totalElapsedSec,
    recordWorkout,
    today,
    routine,
    progress,
    wasGentleFallback,
    refreshActiveSession,
  ]);

  const handleClose = useCallback(() => {
    if (timerRef.current.stage === 'completed') {
      allowExitRef.current = true;
      navigation.goBack();
      return;
    }
    confirmExitSession();
  }, [navigation, confirmExitSession]);

  const handleTogglePause = () => {
    const now = Date.now();
    if (timerRef.current.isPaused) {
      const resumed = resumeTimer(timerRef.current, now);
      timerRef.current = resumed;
      setTimer(resumed);
      persistSnapshot(resumed, activeRoutineId, wasGentleFallback, true);
    } else {
      stopSpeech();
      const paused = pauseTimer(timerRef.current, now);
      timerRef.current = paused;
      setTimer(paused);
      persistSnapshot(paused, activeRoutineId, wasGentleFallback, true);
    }
  };

  const handleSkipRestOrPreRoll = () => {
    const next = skipRestOrSwitch(timerRef.current, Date.now());
    timerRef.current = next;
    setTimer(next);
    lastBreathPhaseKeyRef.current = null;
    const item = next.queue[next.currentIndex];
    if (next.stage === 'active' && item) {
      dispatchEvents([{ type: 'EXERCISE_START', item }]);
      persistSnapshot(next, activeRoutineId, wasGentleFallback, true);
    } else if (next.stage === 'completed') {
      dispatchEvents([{ type: 'COMPLETED' }]);
    }
  };

  const handleAddRest = (deltaSec: number) => {
    const next = addRestSeconds(timerRef.current, deltaSec, Date.now());
    timerRef.current = next;
    setTimer(next);
    persistSnapshot(next, activeRoutineId, wasGentleFallback, true);
  };

  const handleJump = (nextIndex: number) => {
    const next = jumpToQueueIndex(timerRef.current, nextIndex, Date.now());
    timerRef.current = next;
    setTimer(next);
    lastBreathPhaseKeyRef.current = null;
    const item = next.queue[next.currentIndex];
    if (item) {
      dispatchEvents([{ type: 'EXERCISE_START', item }]);
      persistSnapshot(next, activeRoutineId, wasGentleFallback, true);
    }
  };

  const handleSkipForward = () => {
    if (timerRef.current.stage === 'pre_roll') {
      handleSkipRestOrPreRoll();
      return;
    }
    if (timerRef.current.currentIndex >= timerRef.current.queue.length - 1) {
      const finished: TimerState = {
        ...timerRef.current,
        stage: 'completed',
        remainingSec: 0,
        remainingMs: 0,
        segmentEndAtMs: null,
        isPaused: true,
      };
      timerRef.current = finished;
      setTimer(finished);
      dispatchEvents([{ type: 'COMPLETED' }]);
    } else {
      handleJump(timerRef.current.currentIndex + 1);
    }
  };

  const handleSwitchToGentle = () => {
    Alert.alert(
      'Too Tight or Uncomfortable?',
      'Switch right now to Gentle Mode (pure breathing + supported Butterfly + Child’s Pose).',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch to Gentle Mode',
          onPress: () => {
            const gentleQueue = buildQueueForRoutine('gentle-fallback');
            const freshState = createInitialTimerState(gentleQueue, {
              withPreRoll: true,
              preRollSec: PRE_ROLL_DURATION_SEC,
              nowMs: Date.now(),
            });
            startedAtRef.current = new Date().toISOString();
            lastBreathPhaseKeyRef.current = null;
            timerRef.current = freshState;
            setWasGentleFallback(true);
            setHasSaved(false);
            setActiveRoutineId('gentle-fallback');
            setTimer(freshState);
            persistSnapshot(freshState, 'gentle-fallback', true, true);
            const { chimes, voice } = audioFlagsRef.current;
            playChimeThenSpeak(
              'rest_start',
              'Switching to gentle recovery mode. Take a slow breath.',
              chimes,
              voice
            );
          },
        },
      ]
    );
  };

  // COMPLETED SCREEN
  if (timer.stage === 'completed') {
    const completedLabel = `${routine.title} (${formatTimeMMSS(timer.totalElapsedSec)})`;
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
              feel softer right now. We’ve pre-filled today’s quick check-in with this routine so
              logging takes under 15 seconds.
            </Text>
          </Card>
          <AppButton
            label="Quick Post-Workout Check-In (15s)"
            size="lg"
            onPress={() => {
              allowExitRef.current = true;
              navigation.goBack();
              setTimeout(() => openCheckInModal(completedLabel), 250);
            }}
            style={{ width: '100%', marginBottom: 12 }}
          />
          <AppButton
            label="Done"
            variant="secondary"
            size="lg"
            onPress={() => {
              allowExitRef.current = true;
              navigation.goBack();
            }}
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
          <AppButton
            label="Back"
            onPress={() => {
              allowExitRef.current = true;
              navigation.goBack();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  const isPreRoll = timer.stage === 'pre_roll';
  const isRest = timer.stage === 'rest' || timer.stage === 'switch_sides';
  const overallFraction = (timer.currentIndex + (isPreRoll ? 0 : 1)) / Math.max(1, timer.queue.length);
  const repInfo =
    currentItem.mode === 'reps' ? getRepState(currentItem, timer.remainingSec) : null;

  const restTargetItem = nextItem ?? currentItem;
  const restRingTotal =
    timer.stage === 'switch_sides'
      ? Math.max(SIDE_SWITCH_DURATION_SEC, Math.round(timer.segmentDurationMs / 1000))
      : Math.max(timer.remainingSec, Math.round(timer.segmentDurationMs / 1000));

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable onPress={handleClose} style={[styles.iconBtn, { backgroundColor: theme.colors.surfaceSoft }]}>
          <Ionicons name="close" size={22} color={theme.colors.text} />
        </Pressable>
        <View style={styles.topCenter}>
          <Text style={[styles.topStep, { color: theme.colors.textMuted }]}>
            {isPreRoll
              ? 'GET INTO POSITION'
              : `EXERCISE ${currentItem.stepIndex + 1} OF ${currentItem.totalSteps}`}
          </Text>
          <Text style={[styles.topTitle, { color: theme.colors.text }]} numberOfLines={1}>
            {isPreRoll
              ? currentItem.exercise.shortName
              : isRest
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
        {isPreRoll ? (
          /* ===================== 3-SECOND PRE-ROLL OVERLAY ===================== */
          <View style={styles.restContainer}>
            <Badge label="SET PHONE DOWN & SETTLE IN" tone="sage" />
            <Text style={[styles.restHeading, { color: theme.colors.text }]}>
              Get Into Position
            </Text>
            <View style={{ marginVertical: 14 }}>
              <CircularTimer
                remainingSec={timer.remainingSec}
                totalSec={PRE_ROLL_DURATION_SEC}
                size={156}
                accentColor={theme.colors.primary}
                subtitle={timer.isPaused ? 'PAUSED' : 'READY IN'}
              />
            </View>
            <Text style={[styles.previewLabel, { color: theme.colors.textMuted }]}>
              FIRST UP • {currentItem.exercise.shortName.toUpperCase()}
              {currentItem.side === 'left' ? ' • LEFT SIDE' : ''}
            </Text>
            <ExerciseAnimator
              poseId={currentItem.exercise.id}
              side={currentItem.side}
              isPlaying={!timer.isPaused}
              inhaleSec={inhaleSec}
              exhaleSec={exhaleSec}
              repCycleSec={currentItem.repCycleSec}
              repPhaseSplit={currentItem.exercise.repPhaseSplit}
              animationMode={currentItem.exercise.animationMode}
              height={186}
              compact
            />
            <AppButton
              label="Start Now"
              variant="secondary"
              onPress={handleSkipRestOrPreRoll}
              style={{ width: '100%', marginTop: 14 }}
            />
          </View>
        ) : isRest ? (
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
                totalSec={restRingTotal}
                size={156}
                accentColor={theme.colors.accent}
                subtitle={timer.isPaused ? 'PAUSED' : timer.stage === 'switch_sides' ? 'SWITCH' : 'REST'}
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
                onPress={() => handleAddRest(15)}
                style={{ flex: 1 }}
              />
              <AppButton
                label="Skip Rest"
                variant="primary"
                onPress={handleSkipRestOrPreRoll}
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
              {breath && (
                <BreathPacer
                  phase={breath.phase}
                  progress={breath.progress}
                  label={repInfo ? repInfo.label : breath.label}
                  inhaleSec={inhaleSec}
                  exhaleSec={exhaleSec}
                />
              )}
            </View>

            <View style={styles.timerRow}>
              <CircularTimer
                remainingSec={timer.remainingSec}
                totalSec={currentItem.targetDurationSec}
                size={146}
                subtitle={
                  timer.isPaused
                    ? 'PAUSED'
                    : currentItem.mode === 'reps'
                    ? `REP ${repInfo?.currentRep ?? 1}/${repInfo?.totalReps ?? 1}`
                    : 'HOLD'
                }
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
            onPress={() => handleJump(timer.currentIndex - 1)}
            disabled={timer.currentIndex === 0 || isPreRoll}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                opacity: timer.currentIndex === 0 || isPreRoll ? 0.35 : 1,
              },
            ]}
          >
            <Ionicons name="play-skip-back" size={22} color={theme.colors.text} />
          </Pressable>

          <Pressable
            onPress={handleTogglePause}
            style={[styles.playPauseBtn, { backgroundColor: theme.colors.primary }]}
          >
            <Ionicons
              name={timer.isPaused ? 'play' : 'pause'}
              size={30}
              color={theme.colors.textOnPrimary}
            />
          </Pressable>

          <Pressable
            onPress={handleSkipForward}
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
