import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut, signInWithCustomToken } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { UserProfile } from '../types';
import { DEMO_USER_PROFILE } from '../lib/demoData';
import { apiFetch } from '../lib/apiClient';
import { ClientStorageRequestError, getSavedProfile } from '../lib/clientStorage';

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  needsOnboarding: boolean;
  isDemoMode: boolean;
  generatedRecoveryCodes: string[] | null;
  clearGeneratedRecoveryCodes: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithUsernamePassword: (username: string, password: string) => Promise<void>;
  signUpWithUsernamePassword: (data: {
    username: string;
    displayName: string;
    password: string;
    codeforcesHandle?: string;
    timezone?: string;
    weeklyTarget?: number;
  }) => Promise<string[]>; // Returns recovery codes
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
  recoverAccount: (username: string, recoveryCode: string, newPassword: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  toggleDemoMode: (enable?: boolean) => void;
  completeOnboarding: (data: {
    username: string;
    displayName: string;
    avatarUrl?: string;
    codeforcesHandle?: string;
    university?: string;
    timezone: string;
    weeklyTarget: number;
    preferredReminderTime: string;
  }) => Promise<boolean>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  exportUserData: () => Promise<string>;
  deleteUserAccount: () => Promise<{ success: boolean; errors?: string[] }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [generatedRecoveryCodes, setGeneratedRecoveryCodes] = useState<string[] | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    return localStorage.getItem('cp_pulse_demo_mode') === 'true';
  });

  useEffect(() => {
    if (isDemoMode) {
      setUser(null);
      setUserProfile(DEMO_USER_PROFILE);
      setNeedsOnboarding(false);
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const data = await getSavedProfile<UserProfile>(currentUser);
          if (auth.currentUser !== currentUser) return;
          if (data) {
            // Check session revocation
            if (data.sessionsRevokedAt) {
              const tokenResult = await currentUser.getIdTokenResult();
              const authTimeMs = new Date(tokenResult.authTime).getTime();
              if (authTimeMs < data.sessionsRevokedAt) {
                console.warn("Session revoked by password change. Signing out.");
                await signOut(auth);
                setUser(null);
                setUserProfile(null);
                setLoading(false);
                return;
              }
            }
            setUserProfile(data);
            setNeedsOnboarding(false);
          } else {
            setUserProfile(null);
            setNeedsOnboarding(true);
          }
        } catch (err) {
          if (auth.currentUser !== currentUser) return;
          if (err instanceof ClientStorageRequestError && err.status === 401) {
            await signOut(auth);
            return;
          }
          console.error("Error loading user profile:", err);
          setNeedsOnboarding(false);
        }
      } else {
        setUserProfile(null);
        setNeedsOnboarding(false);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [isDemoMode]);

  const toggleDemoMode = (enable?: boolean) => {
    const nextState = enable !== undefined ? enable : !isDemoMode;
    setIsDemoMode(nextState);
    localStorage.setItem('cp_pulse_demo_mode', String(nextState));
    if (nextState) {
      setUser(null);
      setUserProfile(DEMO_USER_PROFILE);
      setNeedsOnboarding(false);
    } else {
      if (auth.currentUser) {
        setUser(auth.currentUser);
      } else {
        setUser(null);
        setUserProfile(null);
      }
    }
  };

  const signInWithGoogle = async () => {
    if (isDemoMode) {
      toggleDemoMode(false);
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Google sign in failed:", err);
      throw err;
    }
  };

  const signInWithUsernamePassword = async (username: string, password: string) => {
    if (isDemoMode) {
      toggleDemoMode(false);
    }

    const res = await apiFetch('/api/auth/login-username', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Invalid username or password.");
    }

    // Sign in with returned custom token
    await signInWithCustomToken(auth, data.customToken);
  };

  const signUpWithUsernamePassword = async (data: {
    username: string;
    displayName: string;
    password: string;
    codeforcesHandle?: string;
    timezone?: string;
    weeklyTarget?: number;
  }): Promise<string[]> => {
    if (isDemoMode) {
      toggleDemoMode(false);
    }

    const res = await apiFetch('/api/auth/register-username', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    const resData = await res.json();
    if (!res.ok || !resData.success) {
      throw new Error(resData.error || "Failed to register account.");
    }

    // Save recovery codes to state for user download
    const codes = resData.recoveryCodes || [];
    setGeneratedRecoveryCodes(codes);

    // Sign in with custom token
    await signInWithCustomToken(auth, resData.customToken);
    return codes;
  };

  const changePassword = async (oldPassword: string, newPassword: string) => {
    if (!user) throw new Error("Must be signed in.");
    const idToken = await user.getIdToken();

    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`
      },
      body: JSON.stringify({ oldPassword, newPassword })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Failed to update password.");
    }
  };

  const recoverAccount = async (username: string, recoveryCode: string, newPassword: string) => {
    const res = await apiFetch('/api/auth/recover-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, recoveryCode, newPassword })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Account recovery failed.");
    }

    if (data.customToken) {
      await signInWithCustomToken(auth, data.customToken);
    }
  };

  const signOutUser = async () => {
    if (isDemoMode) {
      toggleDemoMode(false);
      return;
    }
    try {
      if (user) {
        const idToken = await user.getIdToken();
        const savedToken = typeof localStorage !== 'undefined' ? localStorage.getItem('cp_pulse_fcm_token') : null;
        await apiFetch('/api/fcm/unregister-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ token: savedToken || undefined })
        }).catch(() => {});
        localStorage.removeItem('cp_pulse_fcm_token');
      }
    } catch (err) {
      console.warn("Could not unregister token on logout:", err);
    }
    await signOut(auth);
    setUserProfile(null);
    setNeedsOnboarding(false);
  };

  const completeOnboarding = async (data: {
    username: string;
    displayName: string;
    avatarUrl?: string;
    codeforcesHandle?: string;
    university?: string;
    timezone: string;
    weeklyTarget: number;
    preferredReminderTime: string;
  }): Promise<boolean> => {
    if (!user) return false;

    const cleanUsername = data.username.toLowerCase().trim().replace(/[^a-z0-9_]/g, '');
    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      throw new Error("Username must be between 3 and 30 characters.");
    }

    try {
      const cleanCf = data.codeforcesHandle?.trim() || '';
      if (!cleanCf) {
        throw new Error("A valid Codeforces handle is required to complete onboarding.");
      }

      // Server-authoritative onboarding flow: validates Codeforces handle existence,
      // reserves username, and securely creates user profile and summary via Admin SDK.
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/users/onboarding', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          username: cleanUsername,
          displayName: data.displayName.trim() || cleanUsername,
          avatarUrl: data.avatarUrl || user.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${cleanUsername}`,
          codeforcesHandle: cleanCf,
          university: data.university?.trim() || '',
          timezone: data.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka',
          weeklyTarget: data.weeklyTarget || 4,
          preferredReminderTime: data.preferredReminderTime || '20:00'
        })
      });

      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error(result.error || `Onboarding failed with HTTP ${res.status}`);
      }

      setUserProfile(result.profile);
      setNeedsOnboarding(false);
      return true;
    } catch (err: any) {
      console.error("Onboarding error:", err);
      throw err;
    }
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (isDemoMode) {
      setUserProfile((prev) => (prev ? { ...prev, ...updates, updatedAt: new Date().toISOString() } : null));
      return;
    }
    if (!user || !userProfile) return;

    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/users/update-profile', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(updates)
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error(result.error || `Profile update failed (HTTP ${res.status})`);
      }
      if (result.user) {
        setUserProfile(result.user);
      } else {
        setUserProfile((prev) => (prev ? { ...prev, ...result.updates, updatedAt: new Date().toISOString() } : null));
      }
    } catch (err: any) {
      console.error("Profile update error:", err);
      throw err;
    }
  };

  const exportUserData = async (): Promise<string> => {
    return JSON.stringify({
      exportDate: new Date().toISOString(),
      userProfile,
      notice: "CP Pulse Personal Archive"
    }, null, 2);
  };

  const deleteUserAccount = async (): Promise<{ success: boolean; errors?: string[] }> => {
    if (isDemoMode) {
      toggleDemoMode(false);
      return { success: true };
    }
    if (!user) return { success: false, errors: ["No active user to delete."] };

    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/auth/account', {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${idToken}`
        }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await signOut(auth);
        setUser(null);
        setUserProfile(null);
        return { success: true };
      } else {
        // Accurate partial cleanup error reporting
        const errorList = Array.isArray(data.errors) && data.errors.length > 0
          ? data.errors
          : [data.error || data.message || `Account purge failed (HTTP ${res.status})`];
        return { success: false, errors: errorList };
      }
    } catch (err: any) {
      return { success: false, errors: [err.message] };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        loading,
        needsOnboarding,
        isDemoMode,
        generatedRecoveryCodes,
        clearGeneratedRecoveryCodes: () => setGeneratedRecoveryCodes(null),
        signInWithGoogle,
        signInWithUsernamePassword,
        signUpWithUsernamePassword,
        changePassword,
        recoverAccount,
        signOutUser,
        toggleDemoMode,
        completeOnboarding,
        updateProfile,
        exportUserData,
        deleteUserAccount
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
