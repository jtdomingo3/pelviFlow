import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import {
  addWorkoutLog,
  clearActiveSession,
  getActiveSession,
  getDailyCheckIns,
  getProgramProgress,
  getSettings,
  getWorkoutLogs,
  resetAllData,
  saveSettings,
  upsertDailyCheckIn,
} from '../db/database';
import { DEFAULT_USER_SETTINGS, todayDateString } from '../db/schema';
import {
  computeWorkoutStreak,
  evaluateFlareUpStatus,
  evaluatePhase3Gate,
} from '../logic/progression';
import { scheduleDailyReminder } from '../services/notificationService';
import {
  DailyCheckIn,
  FlareUpStatus,
  GateStatus,
  ProgramProgress,
  SavedWorkoutSession,
  UserSettings,
  WorkoutLog,
} from '../types';
import { DailyCheckInModal } from '../components/DailyCheckInModal';

interface AppContextValue {
  ready: boolean;
  today: string;
  settings: UserSettings;
  progress: ProgramProgress;
  gateStatus: GateStatus;
  flareStatus: FlareUpStatus;
  workoutLogs: WorkoutLog[];
  dailyCheckIns: DailyCheckIn[];
  todayCheckIn: DailyCheckIn | null;
  activeSession: SavedWorkoutSession | null;
  streak: number;
  refreshAll: () => Promise<void>;
  refreshActiveSession: () => Promise<void>;
  discardActiveSession: () => Promise<void>;
  updateSettings: (partial: Partial<UserSettings>) => Promise<UserSettings>;
  recordWorkout: (log: Omit<WorkoutLog, 'id'>) => Promise<void>;
  saveCheckIn: (entry: Omit<DailyCheckIn, 'id'>) => Promise<void>;
  openCheckInModal: (completedRoutineLabel?: string) => void;
  wipeAllData: () => Promise<void>;
}

const defaultProgress: ProgramProgress = {
  id: 1,
  currentPhase: 1,
  currentWeek: 1,
  phase3Unlocked: false,
  phase3UnlockReason: 'locked',
  flareUpModeActive: false,
  flareUpReason: null,
  lastUpdatedAt: new Date().toISOString(),
};

const defaultGate: GateStatus = {
  unlocked: false,
  reason: 'locked',
  weeksCompleted: 0,
  requiredWeeks: 12,
  avgPain14d: null,
  painLogs14d: 0,
  requiredPainLogs14d: 7,
  maxAllowedAvgPain: 2,
  summaryText: 'Complete Weeks 1–12 with avg pain ≤ 2/10, or confirm clinician clearance.',
};

const defaultFlare: FlareUpStatus = {
  active: false,
  reason: null,
  latestPainScore: null,
  latestDate: null,
};

const AppContext = createContext<AppContextValue>({
  ready: false,
  today: todayDateString(),
  settings: DEFAULT_USER_SETTINGS,
  progress: defaultProgress,
  gateStatus: defaultGate,
  flareStatus: defaultFlare,
  workoutLogs: [],
  dailyCheckIns: [],
  todayCheckIn: null,
  activeSession: null,
  streak: 0,
  refreshAll: async () => {},
  refreshActiveSession: async () => {},
  discardActiveSession: async () => {},
  updateSettings: async () => DEFAULT_USER_SETTINGS,
  recordWorkout: async () => {},
  saveCheckIn: async () => {},
  openCheckInModal: () => {},
  wipeAllData: async () => {},
});

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState(() => todayDateString());
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [progress, setProgress] = useState<ProgramProgress>(defaultProgress);
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLog[]>([]);
  const [dailyCheckIns, setDailyCheckIns] = useState<DailyCheckIn[]>([]);
  const [activeSession, setActiveSession] = useState<SavedWorkoutSession | null>(null);
  const [gateStatus, setGateStatus] = useState<GateStatus>(defaultGate);
  const [flareStatus, setFlareStatus] = useState<FlareUpStatus>(defaultFlare);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInRoutineLabel, setCheckInRoutineLabel] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    const currentToday = todayDateString();
    setToday(currentToday);
    const [s, logs, checkIns, prog, savedSession] = await Promise.all([
      getSettings(),
      getWorkoutLogs(),
      getDailyCheckIns(),
      getProgramProgress(),
      getActiveSession(),
    ]);
    const liveGate = evaluatePhase3Gate(s, logs, checkIns, currentToday);
    const liveFlare = evaluateFlareUpStatus(checkIns, currentToday);

    setSettings(s);
    setWorkoutLogs(logs);
    setDailyCheckIns(checkIns);
    setActiveSession(savedSession);
    setProgress({
      ...prog,
      phase3Unlocked: liveGate.unlocked,
      phase3UnlockReason: liveGate.reason,
      flareUpModeActive: liveFlare.active,
      flareUpReason: liveFlare.reason,
    });
    setGateStatus(liveGate);
    setFlareStatus(liveFlare);
    setReady(true);
  }, []);

  const refreshActiveSession = useCallback(async () => {
    try {
      const saved = await getActiveSession();
      setActiveSession(saved);
    } catch {
      // ignore transient DB read issues
    }
  }, []);

  const discardActiveSession = useCallback(async () => {
    await clearActiveSession();
    setActiveSession(null);
  }, []);

  useEffect(() => {
    refreshAll().catch(() => {
      setReady(true);
    });
  }, [refreshAll]);

  // Re-evaluate date-dependent flare/gate/streak status when returning to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshAll().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [refreshAll]);

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      const next = await saveSettings(partial);
      await refreshAll();
      return next;
    },
    [refreshAll]
  );

  const recordWorkout = useCallback(
    async (log: Omit<WorkoutLog, 'id'>) => {
      await addWorkoutLog(log);
      await refreshAll();
    },
    [refreshAll]
  );

  const saveCheckIn = useCallback(
    async (entry: Omit<DailyCheckIn, 'id'>) => {
      await upsertDailyCheckIn(entry);
      await refreshAll();
    },
    [refreshAll]
  );

  const wipeAllData = useCallback(async () => {
    await scheduleDailyReminder(false, 20, 0).catch(() => {});
    await resetAllData();
    await refreshAll();
  }, [refreshAll]);

  const openCheckInModal = useCallback((completedRoutineLabel?: string) => {
    setCheckInRoutineLabel(completedRoutineLabel ?? null);
    setCheckInOpen(true);
  }, []);

  const todayCheckIn = dailyCheckIns.find((c) => c.date === today) ?? null;
  const streak = computeWorkoutStreak(workoutLogs, today);

  return (
    <AppContext.Provider
      value={{
        ready,
        today,
        settings,
        progress,
        gateStatus,
        flareStatus,
        workoutLogs,
        dailyCheckIns,
        todayCheckIn,
        activeSession,
        streak,
        refreshAll,
        refreshActiveSession,
        discardActiveSession,
        updateSettings,
        recordWorkout,
        saveCheckIn,
        openCheckInModal,
        wipeAllData,
      }}
    >
      {children}
      <DailyCheckInModal
        visible={checkInOpen}
        initialCheckIn={todayCheckIn}
        completedRoutineLabel={checkInRoutineLabel}
        onClose={() => {
          setCheckInOpen(false);
          setCheckInRoutineLabel(null);
        }}
        onSave={saveCheckIn}
      />
    </AppContext.Provider>
  );
};

export function useApp() {
  return useContext(AppContext);
}
