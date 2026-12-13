import React, { createContext, useContext, useEffect, useState, useMemo, useRef } from 'react';
import { useAuth } from './AuthContext';
import { PracticeLog, StreakStats, TimerState, WeeklyReviewStats } from '../types';
import { calculateStreaks, calculateWeeklyReview, getLocalDateString, normalizeProblemIdentifier, getMondayOfWeek } from '../lib/streakEngine';
import { DEMO_PRACTICE_LOGS } from '../lib/demoData';
import { apiFetch } from '../lib/apiClient';
import { watchSavedData, changeSavedData, refreshSavedData } from '../lib/clientStorage';

interface PracticeContextType {
  logs: PracticeLog[];
  loading: boolean;
  streaks: StreakStats;
  timer: TimerState;
  timerSecondsRemaining: number;
  timerElapsedMinutes: number;
  uncertainElapsed: number | null;
  clearUncertainElapsed: () => void;
  startTimer: (presetMinutes?: number) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  resetTimer: (presetMinutes?: number) => void;
  finishTimer: (confirmedMinutes?: number) => number;
  addLog: (logData: Omit<PracticeLog, 'id' | 'userId' | 'createdAt' | 'updatedAt' | 'timestamp'>) => Promise<string>;
  updateLog: (id: string, updates: Partial<PracticeLog>) => Promise<void>;
  deleteLog: (id: string) => Promise<void>;
  solvedIdentifiersSet: Set<string>;
  exportLogsJson: () => string;
  getWeeklyReview: (weekMonday?: string) => WeeklyReviewStats;
}

const PracticeContext = createContext<PracticeContextType | undefined>(undefined);

/**
 * Strips all undefined fields to prevent Firestore serialization crashes
 */
function cleanFirestorePayload<T extends Record<string, any>>(obj: T): T {
  const result: any = {};
  for (const key of Object.keys(obj)) {
    if (obj[key] !== undefined) {
      result[key] = obj[key];
    }
  }
  return result;
}

export const PracticeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, userProfile, isDemoMode } = useAuth();
  const [logs, setLogs] = useState<PracticeLog[]>([]);
  const [loading, setLoading] = useState(true);

  // Account-scoped timer storage key
  const userTimerKey = useMemo(() => {
    const id = user?.uid || (isDemoMode ? 'demo_user_101' : 'guest');
    return `cp_pulse_timer_state_${id}`;
  }, [user?.uid, isDemoMode]);

  const [timer, setTimer] = useState<TimerState>(() => {
    try {
      const saved = localStorage.getItem('cp_pulse_timer_state_guest');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      // ignore
    }
    return {
      startedAt: null,
      pausedAt: null,
      accumulatedSeconds: 0,
      targetSeconds: 15 * 60,
      isRunning: false,
      presetMinutes: 15
    };
  });

  const [currentSecondsRemaining, setCurrentSecondsRemaining] = useState<number>(timer.targetSeconds);
  const [uncertainElapsed, setUncertainElapsed] = useState<number | null>(null);

  // Switch timer state when active account changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(userTimerKey);
      if (saved) {
        const parsed: TimerState = JSON.parse(saved);
        setTimer(parsed);
        // Check for uncertain elapsed time if left running while suspended
        if (parsed.isRunning && parsed.startedAt) {
          const now = Date.now();
          const rawElapsed = Math.floor((now - parsed.startedAt) / 1000);
          // If away for more than target + 20 minutes, flag for confirmation
          if (rawElapsed > parsed.targetSeconds + 20 * 60) {
            setUncertainElapsed(Math.floor((parsed.accumulatedSeconds + rawElapsed) / 60));
          }
        }
      } else {
        setTimer({
          startedAt: null,
          pausedAt: null,
          accumulatedSeconds: 0,
          targetSeconds: 15 * 60,
          isRunning: false,
          presetMinutes: 15,
          sessionUserId: user?.uid
        });
      }
    } catch (e) {
      // ignore
    }
  }, [userTimerKey]);

  // Sync timer to account-scoped localStorage
  useEffect(() => {
    localStorage.setItem(userTimerKey, JSON.stringify(timer));
  }, [timer, userTimerKey]);

  // Interval timer tick
  useEffect(() => {
    const updateCountdown = () => {
      if (!timer.isRunning || !timer.startedAt) {
        const remaining = Math.max(0, timer.targetSeconds - timer.accumulatedSeconds);
        setCurrentSecondsRemaining(remaining);
        return;
      }

      const now = Date.now();
      const elapsedSinceStart = Math.floor((now - timer.startedAt) / 1000);
      const totalElapsed = timer.accumulatedSeconds + elapsedSinceStart;
      const remaining = Math.max(0, timer.targetSeconds - totalElapsed);
      setCurrentSecondsRemaining(remaining);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [timer]);

  // Load Practice Logs
  useEffect(() => {
    if (isDemoMode) {
      setLogs(DEMO_PRACTICE_LOGS);
      setLoading(false);
      return;
    }

    if (!user) {
      setLogs([]);
      setLoading(false);
      return;
    }

    setLogs([]);
    setLoading(true);
    return watchSavedData<PracticeLog[]>(user, 'practiceLogs', items => {
      setLogs(items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)));
      setLoading(false);
    }, error => {
      console.warn('Could not load practiceLogs:', error);
      setLoading(false);
    });
  }, [user, isDemoMode]);

  // Recalculate streaks whenever logs or profile changes
  const streaks = useMemo(() => {
    return calculateStreaks(logs, userProfile);
  }, [logs, userProfile]);

  // Set of normalized solved identifiers for deduplication
  const solvedIdentifiersSet = useMemo(() => {
    const set = new Set<string>();
    for (const log of logs) {
      if (log.status === 'solved') {
        const norm = normalizeProblemIdentifier(log.platform, log.problemTitle, log.problemIdentifier);
        set.add(norm);
      }
    }
    return set;
  }, [logs]);

  // Timer actions
  const startTimer = (presetMinutes?: number) => {
    const mins = presetMinutes || timer.presetMinutes || 15;
    const targetSec = mins * 60;
    setTimer({
      startedAt: Date.now(),
      pausedAt: null,
      accumulatedSeconds: 0,
      targetSeconds: targetSec,
      isRunning: true,
      presetMinutes: mins,
      sessionUserId: user?.uid
    });
    setUncertainElapsed(null);
  };

  const pauseTimer = () => {
    if (!timer.isRunning || !timer.startedAt) return;
    const now = Date.now();
    const elapsedSinceStart = Math.floor((now - timer.startedAt) / 1000);
    setTimer({
      ...timer,
      startedAt: null,
      pausedAt: now,
      accumulatedSeconds: timer.accumulatedSeconds + elapsedSinceStart,
      isRunning: false
    });
  };

  const resumeTimer = () => {
    if (timer.isRunning) return;
    setTimer({
      ...timer,
      startedAt: Date.now(),
      pausedAt: null,
      isRunning: true
    });
  };

  const resetTimer = (presetMinutes?: number) => {
    const mins = presetMinutes !== undefined ? presetMinutes : timer.presetMinutes;
    setTimer({
      startedAt: null,
      pausedAt: null,
      accumulatedSeconds: 0,
      targetSeconds: mins * 60,
      isRunning: false,
      presetMinutes: mins,
      sessionUserId: user?.uid
    });
    setUncertainElapsed(null);
  };

  const finishTimer = (confirmedMinutes?: number): number => {
    let activeMinutes = confirmedMinutes;
    if (activeMinutes === undefined) {
      let totalSec = timer.accumulatedSeconds;
      if (timer.isRunning && timer.startedAt) {
        totalSec += Math.floor((Date.now() - timer.startedAt) / 1000);
      }
      activeMinutes = Math.max(1, Math.round(totalSec / 60));
    }
    resetTimer();
    return activeMinutes;
  };

  const timerElapsedMinutes = useMemo(() => {
    let totalSec = timer.accumulatedSeconds;
    if (timer.isRunning && timer.startedAt) {
      totalSec += Math.floor((Date.now() - timer.startedAt) / 1000);
    }
    return Math.floor(totalSec / 60);
  }, [timer, currentSecondsRemaining]);

  // Practice Log CRUD
  const reconcileSavedLog = async (account: NonNullable<typeof user>, logId: string, action: 'save' | 'delete') => {
    const idToken = await account.getIdToken();
    const response = await apiFetch('/api/practice-logs/reconcile', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, logId }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      throw new Error(data.error || `Could not reconcile practice log (HTTP ${response.status}).`);
    }
  };

  const addLog = async (logData: Omit<PracticeLog, 'id' | 'userId' | 'createdAt' | 'updatedAt' | 'timestamp'>): Promise<string> => {
    const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const userId = user?.uid || (isDemoMode ? 'demo_user_101' : 'guest');
    const nowIso = new Date().toISOString();
    const normIdentifier = normalizeProblemIdentifier(logData.platform, logData.problemTitle, logData.problemIdentifier);

    // Validate active minutes & prevent future dates
    const safeMinutes = Math.max(1, Math.min(1440, Number(logData.activeMinutes) || 1));
    const todayStr = getLocalDateString(new Date(), userProfile?.timezone || 'Asia/Dhaka');
    const safeDate = logData.sessionDate > todayStr ? todayStr : logData.sessionDate;

    const fullLog: PracticeLog = cleanFirestorePayload({
      ...logData,
      id: logId,
      userId,
      activeMinutes: safeMinutes,
      sessionDate: safeDate,
      problemIdentifier: normIdentifier,
      timestamp: Date.now(),
      createdAt: nowIso,
      updatedAt: nowIso
    });

    if (isDemoMode) {
      setLogs((prev) => [fullLog, ...prev]);
      return logId;
    }

    if (!user) throw new Error("Must be logged in to save practice logs.");

    await changeSavedData(user, 'practiceLogs', logId, 'POST', fullLog);

    await reconcileSavedLog(user, logId, 'save');

    return logId;
  };

  const updateLog = async (id: string, updates: Partial<PracticeLog>) => {
    if (isDemoMode) {
      setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates, updatedAt: new Date().toISOString() } : l)));
      return;
    }

    if (!user) return;

    const mergedUpdates: any = cleanFirestorePayload({
      ...updates,
      updatedAt: new Date().toISOString()
    });

    if (updates.platform && updates.problemTitle) {
      mergedUpdates.problemIdentifier = normalizeProblemIdentifier(updates.platform, updates.problemTitle, updates.problemIdentifier);
    }
    await changeSavedData(user, 'practiceLogs', id, 'PUT', mergedUpdates);

    await reconcileSavedLog(user, id, 'save');
  };

  const deleteLog = async (id: string) => {
    if (isDemoMode) {
      setLogs((prev) => prev.filter((l) => l.id !== id));
      return;
    }

    if (!user) return;

    await reconcileSavedLog(user, id, 'delete');
    refreshSavedData('practiceLogs');
  };

  const getWeeklyReview = (weekMonday?: string): WeeklyReviewStats => {
    const mondayStr = weekMonday || getMondayOfWeek(getLocalDateString(new Date(), userProfile?.timezone || 'Asia/Dhaka'));
    return calculateWeeklyReview(logs, mondayStr, userProfile);
  };

  const exportLogsJson = () => {
    return JSON.stringify(logs, null, 2);
  };

  return (
    <PracticeContext.Provider
      value={{
        logs,
        loading,
        streaks,
        timer,
        timerSecondsRemaining: currentSecondsRemaining,
        timerElapsedMinutes,
        uncertainElapsed,
        clearUncertainElapsed: () => setUncertainElapsed(null),
        startTimer,
        pauseTimer,
        resumeTimer,
        resetTimer,
        finishTimer,
        addLog,
        updateLog,
        deleteLog,
        solvedIdentifiersSet,
        exportLogsJson,
        getWeeklyReview
      }}
    >
      {children}
    </PracticeContext.Provider>
  );
};

export function usePractice() {
  const context = useContext(PracticeContext);
  if (!context) throw new Error('usePractice must be used within PracticeProvider');
  return context;
}
