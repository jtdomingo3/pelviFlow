import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  addWorkoutLog,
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
import {
  DailyCheckIn,
  FlareUpStatus,
  GateStatus,
  ProgramProgress,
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
  streak: number;
  refreshAll: () => Promise<void>;
  updateSettings: (partial: Partial<UserSettings>) => Promise<UserSettings>;
  recordWorkout: (log: Omit<WorkoutLog, 'id'>) => Promise<void>;
  saveCheckIn: (entry: Omit<DailyCheckIn, 'id'>) => Promise<void>;
  openCheckInModal: () => void;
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
  streak: 0,
  refreshAll: async () => {},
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
  const [gateStatus, setGateStatus] = useState<GateStatus>(defaultGate);
  const [flareStatus, setFlareStatus] = useState<FlareUpStatus>(defaultFlare);
  const [checkInOpen, setCheckInOpen] = useState(false);

  const refreshAll = useCallback(async () => {
    const currentToday = todayDateString();
    setToday(currentToday);
    const [s, logs, checkIns, prog] = await Promise.all([
      getSettings(),
      getWorkoutLogs(),
      getDailyCheckIns(),
      getProgramProgress(),
    ]);
    setSettings(s);
    setWorkoutLogs(logs);
    setDailyCheckIns(checkIns);
    setProgress(prog);
    setGateStatus(evaluatePhase3Gate(s, logs, checkIns, currentToday));
    setFlareStatus(evaluateFlareUpStatus(checkIns, currentToday));
    setReady(true);
  }, []);

  useEffect(() => {
    refreshAll().catch(() => {
      setReady(true);
    });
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
    await resetAllData();
    await refreshAll();
  }, [refreshAll]);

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
        streak,
        refreshAll,
        updateSettings,
        recordWorkout,
        saveCheckIn,
        openCheckInModal: () => setCheckInOpen(true),
        wipeAllData,
      }}
    >
      {children}
      <DailyCheckInModal
        visible={checkInOpen}
        initialCheckIn={todayCheckIn}
        onClose={() => setCheckInOpen(false)}
        onSave={saveCheckIn}
      />
    </AppContext.Provider>
  );
};

export function useApp() {
  return useContext(AppContext);
}
