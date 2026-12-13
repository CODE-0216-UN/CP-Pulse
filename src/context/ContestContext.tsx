import React, { createContext, useContext, useEffect, useState, useMemo, useRef } from 'react';
import { collection, query, where, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { Contest, ContestRegistrationStatus } from '../types';
import { DEMO_CONTESTS } from '../lib/demoData';
import { apiFetch } from '../lib/apiClient';

interface ContestContextType {
  myContests: Contest[];
  publicContests: Contest[];
  loading: boolean;
  publicLoading: boolean;
  publicError: string | null;
  addContest: (contest: Omit<Contest, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateContest: (id: string, updates: Partial<Contest>) => Promise<void>;
  deleteContest: (id: string) => Promise<void>;
  updateRegistrationStatus: (id: string, status: ContestRegistrationStatus) => Promise<void>;
  addPublicContestToMyContests: (publicContest: Contest) => Promise<void>;
  refreshPublicContests: () => Promise<void>;
  nextUpcomingContest: Contest | null;
}

const ContestContext = createContext<ContestContextType | undefined>(undefined);

export const ContestProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isDemoMode } = useAuth();
  const [myContests, setMyContests] = useState<Contest[]>([]);
  const [publicContests, setPublicContests] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);
  const [publicLoading, setPublicLoading] = useState(true);
  const [publicError, setPublicError] = useState<string | null>(null);
  const publicRequest = useRef<AbortController | null>(null);

  // Load user's saved contests
  useEffect(() => {
    if (isDemoMode) {
      setMyContests(DEMO_CONTESTS);
      setLoading(false);
      return;
    }

    if (!user) {
      setMyContests([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const contestQuery = query(
      collection(db, 'contests'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      contestQuery,
      (snapshot) => {
        const items: Contest[] = [];
        snapshot.forEach((snap) => {
          items.push(snap.data() as Contest);
        });
        // Sort chronologically by startTime
        items.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
        setMyContests(items);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'contests');
      }
    );

    return () => unsubscribe();
  }, [user, isDemoMode]);

  // Load public contest feed from backend API
  const refreshPublicContests = async () => {
    if (publicRequest.current) return;
    const controller = new AbortController();
    publicRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    setPublicLoading(true);
    setPublicError(null);
    try {
      const res = await apiFetch('/api/public-contests', { signal: controller.signal });
      if (!res.ok) throw new Error('Contest feed request failed.');
      const data = await res.json();
      if (!data.success || !Array.isArray(data.contests)) throw new Error('Invalid contest feed.');
      const now = new Date().toISOString();
      const contests: Contest[] = data.contests.map((contest: Contest) => ({
        id: contest.id,
        userId: 'public',
        name: contest.name,
        platform: contest.platform,
        division: contest.division || '',
        url: contest.url,
        startTime: contest.startTime,
        durationMinutes: contest.durationMinutes || 120,
        registrationStatus: 'not_registered',
        reminders: [1440, 60, 15],
        isPublicDiscovered: true,
        createdAt: now,
        updatedAt: now,
      }));
      setPublicContests(contests);
    } catch {
      setPublicError(controller.signal.aborted
        ? 'The contest feed took too long to respond. Use Refresh to retry.'
        : 'The contest feed is unavailable. Use Refresh to retry.');
    } finally {
      clearTimeout(timeout);
      publicRequest.current = null;
      setPublicLoading(false);
    }
  };

  useEffect(() => {
    refreshPublicContests();
  }, []);

  const addContest = async (contestData: Omit<Contest, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const contestId = 'contest_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const userId = user?.uid || (isDemoMode ? 'demo_user_101' : 'guest');
    const nowIso = new Date().toISOString();

    const newContest: Contest = {
      ...contestData,
      id: contestId,
      userId,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    if (isDemoMode) {
      setMyContests((prev) => [...prev, newContest].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()));
      return contestId;
    }

    if (!user) throw new Error("Must be signed in to save contests.");

    try {
      const ref = doc(db, 'contests', contestId);
      await setDoc(ref, newContest);
      return contestId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `contests/${contestId}`);
    }
  };

  const updateContest = async (id: string, updates: Partial<Contest>) => {
    if (isDemoMode) {
      setMyContests((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c)));
      return;
    }

    if (!user) return;

    try {
      const ref = doc(db, 'contests', id);
      await setDoc(ref, { ...updates, updatedAt: new Date().toISOString() }, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contests/${id}`);
    }
  };

  const deleteContest = async (id: string) => {
    if (isDemoMode) {
      setMyContests((prev) => prev.filter((c) => c.id !== id));
      return;
    }

    if (!user) return;

    try {
      const ref = doc(db, 'contests', id);
      await deleteDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `contests/${id}`);
    }
  };

  const updateRegistrationStatus = async (id: string, status: ContestRegistrationStatus) => {
    await updateContest(id, { registrationStatus: status });
  };

  const addPublicContestToMyContests = async (pub: Contest) => {
    // Check if already in myContests
    const exists = myContests.some((c) => c.name === pub.name && c.startTime === pub.startTime);
    if (exists) return;

    await addContest({
      name: pub.name,
      platform: pub.platform,
      division: pub.division,
      url: pub.url,
      startTime: pub.startTime,
      durationMinutes: pub.durationMinutes,
      registrationStatus: 'registered',
      reminders: [1440, 60, 15]
    });
  };

  // Find next upcoming contest (future start time, not past)
  const nextUpcomingContest = useMemo(() => {
    const now = Date.now();
    const upcoming = myContests.filter((c) => {
      const startMs = new Date(c.startTime).getTime();
      const endMs = startMs + (c.durationMinutes || 120) * 60 * 1000;
      return endMs > now;
    });
    return upcoming.length > 0 ? upcoming[0] : null;
  }, [myContests]);

  return (
    <ContestContext.Provider
      value={{
        myContests,
        publicContests,
        loading,
        publicLoading,
        publicError,
        addContest,
        updateContest,
        deleteContest,
        updateRegistrationStatus,
        addPublicContestToMyContests,
        refreshPublicContests,
        nextUpcomingContest
      }}
    >
      {children}
    </ContestContext.Provider>
  );
};

export function useContests() {
  const context = useContext(ContestContext);
  if (!context) throw new Error('useContests must be used within ContestProvider');
  return context;
}
