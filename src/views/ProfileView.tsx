import { ProfileAvatar } from '../components/ProfileAvatar';
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import type { User as FirebaseUser } from 'firebase/auth';
import { PageHeading } from '../components/SectionControls';
import { useNotifications } from '../context/NotificationContext';
import { usePractice } from '../context/PracticeContext';
import { useContests } from '../context/ContestContext';
import { CodeforcesRatingChart } from '../components/CodeforcesRatingChart';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { UserLevelRankCard } from "../components/UserLevelRankCard";
import { CodeforcesOwnershipCard } from "../components/CodeforcesOwnershipCard";
import { LinkedAccountsSection} from '../components/LinkedAccountsSection';
import { LinkedAccount } from '../types';
import { apiFetch } from '../lib/apiClient';
import {
  User, Bell, Clock, Globe, Shield, Download, Trash2, Check, ChevronDown,
  AlertCircle, ExternalLink, Code2, Share2, Layers, KeyRound, Lock, Info, Trophy, School, RefreshCw, Copy
} from 'lucide-react';

const COMMON_TIMEZONES = [
  'Asia/Dhaka',
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'America/Chicago',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Moscow',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
  'UTC'
];

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <details className="pulse-settings-section">
    <summary>{title}<ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="pulse-settings-body">{children}</div>
  </details>;
}

function AndroidWidgetSection({ user }: { user: FirebaseUser | null }) {
  const [shareText, setShareText] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [showManualCopy, setShowManualCopy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connection, setConnection] = useState<{ code: string; expiresAt: number } | null>(null);
  const [pairing, setPairing] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const android = /Android/i.test(navigator.userAgent);
  const pairLink = connection && `intent://pair?code=${encodeURIComponent(connection.code)}#Intent;scheme=cppulse-widget;package=com.cppulse.widget.installtest;end`;

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const refreshConnection = async () => {
      try {
        const token = await user.getIdToken();
        const response = await apiFetch('/api/widget-connection', {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          signal: controller.signal
        });
        if (response.ok) {
          const state = await response.json();
          if (!controller.signal.aborted) {
            setConnected(state.connected === true);
          }
        }
      } catch {
        // A transient network error leaves the last known connection state visible.
      }
    };
    void refreshConnection();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshConnection();
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [user]);

  useEffect(() => {
    if (!connection) return;
    const timer = window.setTimeout(() => setConnection(null), Math.max(0, connection.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [connection]);

  const manageConnection = async (method: 'POST' | 'DELETE') => {
    if (!user) return;
    setPairing(true);
    setConnection(null);
    setStatus('');
    try {
      const token = await user.getIdToken();
      const response = await apiFetch('/api/widget-connection', {
        method,
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('Widget connection request failed.');
      if (method === 'DELETE') {
        setConnected(false);
        setStatus('Widget disconnected.');
      } else {
        const next = await response.json();
        if (typeof next.code !== 'string' || !Number.isFinite(next.expiresAt)) throw new Error('Invalid connection link.');
        setConnection(next);
        setStatus('Open the widget app to confirm this connection.');
      }
    } catch {
      setStatus('Could not manage the connection. Please try again.');
    } finally {
      setPairing(false);
    }
  };
  const widgetLink = shareText && `intent://import?snapshot=${encodeURIComponent(shareText)}#Intent;scheme=cppulse-widget;package=com.cppulse.widget.installtest;end`;

  const prepare = async () => {
    if (!user) return;
    setLoading(true);
    setShareText('');
    setStatus('');
    setShowManualCopy(false);
    try {
      const token = await user.getIdToken();
      const response = await apiFetch('/api/widget-summary', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('Could not load the widget summary.');
      const { streaks, nextContest, generatedAt } = await response.json();
      const contestTime = Date.parse(nextContest?.startTime ?? '');
      const updatedTime = Date.parse(generatedAt ?? '');
      const snapshot = {
        v: 1,
        streak: Math.max(0, Math.min(9999, Math.trunc(Number(streaks?.currentDailyStreak) || 0))),
        percent: Math.max(0, Math.min(100, Math.trunc(Number(streaks?.weeklyPercent) || 0))),
        goal: String(streaks?.weeklyGoalProgress ?? '0 days').slice(0, 32),
        contest: String(nextContest?.name ?? 'No upcoming contest').slice(0, 90),
        contestTime: Number.isFinite(contestTime) ? new Date(contestTime).toISOString() : '',
        updated: new Date(Number.isFinite(updatedTime) ? updatedTime : Date.now()).toISOString()
      };
      setShareText('CP_PULSE_WIDGET_V1\n' + JSON.stringify(snapshot));
      setStatus('Widget data is ready.');
    } catch {
      setStatus('Could not prepare widget data. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text: shareText });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setStatus('Sharing is unavailable. Copy the widget data and paste it in CP Pulse Widget.');
      }
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setStatus('Copied. Paste the data in the CP Pulse Widget app.');
    } catch {
      setShowManualCopy(true);
      setStatus('Select the widget data below and copy it, then paste it in CP Pulse Widget.');
    }
  };

  return (
    <SettingsSection title="Android Home-Screen Widget">
      <p className="text-sm text-slate-400">
        Install the Android widget, then connect it once in Chrome on your phone. It refreshes your streak, weekly goal and next contest in the background.
      </p>
      {connected && <p className="text-sm text-emerald-400">An Android widget is connected.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <a href="/downloads/CP-Pulse-Widget-Android-v1.0.3.apk" download className="pulse-button pulse-secondary">
          <Download size={17} aria-hidden="true" /> Download Android Widget APK
        </a>
        {android && user && <button type="button" className="pulse-button pulse-primary" disabled={pairing} onClick={() => manageConnection('POST')}>
          {pairing ? 'Working…' : connected ? 'Prepare new connection' : 'Prepare widget connection'}
        </button>}
        {pairLink && <a href={pairLink} className="pulse-button pulse-primary">Open Widget App</a>}
        {user && (connected || connection) && <button type="button" className="pulse-button pulse-secondary" disabled={pairing} onClick={() => manageConnection('DELETE')}>
          Disconnect widget
        </button>}
      </div>
      {user && <button type="button" className="pulse-link" aria-expanded={showManual} onClick={() => setShowManual(value => !value)}>
        Manual update options
      </button>}
      {user && showManual && <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="pulse-button pulse-secondary" disabled={loading} onClick={prepare}>
          {loading ? 'Preparing…' : 'Prepare Widget Data'}
        </button>
        {shareText && <>
          {android && <a className="pulse-button pulse-primary" href={widgetLink}>Update Android Widget</a>}
          {typeof navigator.share === 'function' && <button type="button" className="pulse-button pulse-secondary" onClick={share}>
            Share to Android widget
          </button>}
          <button type="button" className="pulse-button pulse-secondary" onClick={copy}>Copy widget data</button>
        </>}
      </div>}
      {showManualCopy && shareText && <textarea
        className="mt-3 w-full rounded-lg border border-slate-700 p-2 text-sm"
        aria-label="Widget data to copy"
        rows={4}
        value={shareText}
        readOnly
        onFocus={event => event.currentTarget.select()}
      />}
      {status && <p role="status" className="mt-2 text-sm text-slate-400">{status}</p>}
    </SettingsSection>
  );
}

export const ProfileView: React.FC<{ actions?: React.ReactNode }> = ({ actions }) => {
  const {
    user,
    userProfile,
    updateProfile,
    changePassword,
    signOutUser,
    isDemoMode,
    exportUserData,
    deleteUserAccount
  } = useAuth();

  const {
    permissionStatus,
    configStatus,
    fcmToken,
    enableNotifications,
    sendTestNotification,
    isPushSupported
  } = useNotifications();

  const { streaks, exportLogsJson } = usePractice();
  const { myContests } = useContests();

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [codeforcesHandle, setCodeforcesHandle] = useState(userProfile?.codeforcesHandle || '');
  const [university, setUniversity] = useState(userProfile?.university || '');
  const [department, setDepartment] = useState(userProfile?.department || '');
  const [bio, setBio] = useState(userProfile?.bio || '');
  const [profileVisibility, setProfileVisibility] = useState<'public' | 'friends' | 'private'>(userProfile?.profileVisibility || 'friends');
  const [universityVisibility, setUniversityVisibility] = useState<'public' | 'friends' | 'private'>(userProfile?.universityVisibility || 'friends');
  const [activityVisibility, setActivityVisibility] = useState<'public' | 'friends' | 'private'>(userProfile?.activityVisibility || 'friends');
  const [linkedAccountsVisibility, setLinkedAccountsVisibility] = useState<'public' | 'friends' | 'private'>(userProfile?.linkedAccountsVisibility || 'friends');
  const [linkedAccounts, setLinkedAccounts] = useState<Record<string, LinkedAccount>>(userProfile?.linkedAccounts || {});
  const [allowComparison, setAllowComparison] = useState<boolean>(userProfile?.allowComparison !== false);

  const [timezone, setTimezone] = useState(userProfile?.timezone || 'Asia/Dhaka');
  const [weeklyTarget, setWeeklyTarget] = useState(userProfile?.weeklyTarget || 4);
  const [reminderTime, setReminderTime] = useState(userProfile?.preferredReminderTime || '20:00');
  const [enableDailyReminder, setEnableDailyReminder] = useState(userProfile?.enableDailyReminder ?? true);
  const [enableContestReminder, setEnableContestReminder] = useState(userProfile?.enableContestReminder ?? true);
  const [enableWeeklyGoalReminder, setEnableWeeklyGoalReminder] = useState(userProfile?.enableWeeklyGoalReminder ?? true);

  // Codeforces Sync / Data State
  const [ownCfStats, setOwnCfStats] = useState<any>(null);
  const [ownCfHeatmap, setOwnCfHeatmap] = useState<any>(null);
  const [cfSyncing, setCfSyncing] = useState(false);
  const [cfError, setCfError] = useState<string | null>(null);
  const [hasPasswordCredentials, setHasPasswordCredentials] = useState<boolean | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);

  useEffect(() => {
    if (user) {
      user.getIdToken().then(idToken => {
        apiFetch('/api/auth/credential-status', {
          headers: { Authorization: `Bearer ${idToken}` }
        })
          .then(r => r.json())
          .then(data => {
            if (data.success && typeof data.hasPasswordCredentials === 'boolean') {
              setHasPasswordCredentials(data.hasPasswordCredentials);
            }
          })
          .catch(() => {});
      });
    }
  }, [user]);

  // Load own CF data if handle configured
  useEffect(() => {
    if (userProfile?.codeforcesHandle) {
      apiFetch(`/api/codeforces/user-data?handle=${encodeURIComponent(userProfile.codeforcesHandle)}`)
        .then(r => r.json())
        .then(data => {
          if (data.success) {
            setOwnCfStats(data.stats);
            setOwnCfHeatmap(data.heatmap);
          }
        })
        .catch(() => {});
    }
  }, [userProfile?.codeforcesHandle]);

  const handleSyncCodeforces = async () => {
    if (!codeforcesHandle.trim()) return;
    setCfSyncing(true);
    setCfError(null);
    try {
      const idToken = user ? await user.getIdToken() : '';
      const res = await apiFetch('/api/codeforces/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify({ handle: codeforcesHandle.trim() })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to sync Codeforces data.');
      }
      setOwnCfStats(data.stats);
      // Reload heatmap
      const hmRes = await apiFetch(`/api/codeforces/user-data?handle=${encodeURIComponent(data.stats.handle)}`);
      const hmJson = await hmRes.json();
      if (hmJson.success) setOwnCfHeatmap(hmJson.heatmap);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err: any) {
      setCfError(err.message || 'Failed to sync Codeforces handle.');
    } finally {
      setCfSyncing(false);
    }
  };

  // Password Change State
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState<string | null>(null);
  const [passwordChangeError, setPasswordChangeError] = useState<string | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Recovery Code Regeneration State
  const [regenPassword, setRegenPassword] = useState('');
  const [isRegeneratingCodes, setIsRegeneratingCodes] = useState(false);
  const [regenCodesSuccess, setRegenCodesSuccess] = useState<string[] | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [regenCopied, setRegenCopied] = useState(false);
  const [regenDownloaded, setRegenDownloaded] = useState(false);
  const [showRegenModal, setShowRegenModal] = useState(false);

  const [isEnablingNotifs, setIsEnablingNotifs] = useState(false);
  const [isSendingTestNotif, setIsSendingTestNotif] = useState(false);
  const [testNotifResult, setTestNotifResult] = useState<{ message: string; success: boolean } | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteErrors, setDeleteErrors] = useState<string[] | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    const cleanCf = codeforcesHandle.trim();

    if (!isDemoMode && !cleanCf) {
      setCfError("Codeforces handle is required and cannot be left empty in Profile Settings.");
      return;
    }

    setIsSaving(true);
    setCfError(null);

    // If handle changed from existing profile, validate that it exists
    if (!isDemoMode && cleanCf && cleanCf.toLowerCase() !== (userProfile?.codeforcesHandle || '').toLowerCase()) {
      try {
        const checkRes = await apiFetch(`/api/platforms/validate-handle?platform=codeforces&handle=${encodeURIComponent(cleanCf)}`);
        const checkData = await checkRes.json().catch(() => ({}));
        if (!checkData.exists) {
          setCfError(checkData.error || `Codeforces handle "${cleanCf}" does not exist. Please enter a valid handle.`);
          setIsSaving(false);
          return;
        }
      } catch (err: any) {
        setCfError(err.message || "Failed to validate Codeforces handle.");
        setIsSaving(false);
        return;
      }
    }

    try {
      await updateProfile({
        displayName: displayName.trim(),
        codeforcesHandle: cleanCf,
        university: university.trim(),
        department: department.trim(),
        bio: bio.trim(),
        profileVisibility,
        universityVisibility,
        activityVisibility,
        linkedAccounts,
        linkedAccountsVisibility,
        allowComparison,
        timezone,
        weeklyTarget,
        preferredReminderTime: reminderTime,
        enableDailyReminder,
        enableContestReminder,
        enableWeeklyGoalReminder
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      setSettingsError('Could not save settings. Check your connection and try again.');
      console.error('Save profile error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeSuccess(null);
    setPasswordChangeError(null);
    setIsChangingPassword(true);

    try {
      await changePassword(oldPassword, newPassword);
      setPasswordChangeSuccess("Password updated successfully. Other active sessions revoked.");
      setOldPassword('');
      setNewPassword('');
    } catch (err: any) {
      setPasswordChangeError(err.message || "Failed to change password.");
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleRegenerateCodesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsRegeneratingCodes(true);
    setRegenError(null);
    setRegenCodesSuccess(null);
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/auth/regenerate-recovery-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ password: regenPassword })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to regenerate recovery codes.');
      }
      setRegenCodesSuccess(data.recoveryCodes || []);
      setRegenPassword('');
    } catch (err: any) {
      setRegenError(err.message || 'Failed to regenerate recovery codes.');
    } finally {
      setIsRegeneratingCodes(false);
    }
  };

  const handleCopyRegenCodes = () => {
    if (!regenCodesSuccess) return;
    navigator.clipboard?.writeText(regenCodesSuccess.join('\n'));
    setRegenCopied(true);
    setTimeout(() => setRegenCopied(false), 3000);
  };

  const handleDownloadRegenCodes = () => {
    if (!regenCodesSuccess) return;
    const content = `CP PULSE REGENERATED RECOVERY CODES\nAccount: ${userProfile?.username}\nRegenerated: ${new Date().toISOString()}\n\nAll prior recovery codes are now invalid. Each code below can be used once to recover your account if you forget your password.\n\n` +
      regenCodesSuccess.map((code, idx) => `${idx + 1}. ${code}`).join('\n') +
      `\n\nKeep these codes offline.`;

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cp_pulse_recovery_codes_${userProfile?.username || 'user'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setRegenDownloaded(true);
  };

  const handleEnableNotifications = async () => {
    setIsEnablingNotifs(true);
    setTestNotifResult(null);
    try {
      const res = await enableNotifications();
      setTestNotifResult({ message: res.message, success: res.success });
      setTimeout(() => setTestNotifResult(null), 7000);
    } catch (err: any) {
      setTestNotifResult({ message: err.message || "Failed to enable notifications.", success: false });
      setTimeout(() => setTestNotifResult(null), 7000);
    } finally {
      setIsEnablingNotifs(false);
    }
  };

  const handleTestNotification = async () => {
    setIsSendingTestNotif(true);
    setTestNotifResult(null);
    try {
      const res = await sendTestNotification();
      setTestNotifResult({ message: res.message, success: res.success });
      setTimeout(() => setTestNotifResult(null), 8000);
    } catch (err: any) {
      setTestNotifResult({ message: err.message || "Failed to send test notification.", success: false });
      setTimeout(() => setTestNotifResult(null), 8000);
    } finally {
      setIsSendingTestNotif(false);
    }
  };

  const handleExportPdfReport = async () => {
    if (!user) return;
    setExportingPdf(true);
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/export/pdf', {
        headers: { Authorization: "Bearer " + idToken }
      });
      if (!res.ok) throw new Error("PDF export failed.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cp_pulse_report_" + (userProfile?.username || "user") + "_" + new Date().toISOString().slice(0, 10) + ".pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert(e.message || "Failed to download PDF report.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportJsonBackup = async () => {
    if (!user) return;
    setExportingJson(true);
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/export/json', {
        headers: { Authorization: "Bearer " + idToken }
      });
      if (!res.ok) throw new Error("JSON backup failed.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cp_pulse_backup_" + (userProfile?.username || "user") + "_" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert(e.message || "Failed to download JSON backup.");
    } finally {
      setExportingJson(false);
    }
  };

  const handleExecuteAccountDeletion = async () => {
    const result = await deleteUserAccount();
    if (!result.success && result.errors) {
      setDeleteErrors(result.errors);
    } else {
      setShowDeleteConfirm(false);
    }
  };


  return (
    <div className="pulse-section pulse-profile">
      <PageHeading title="Profile" actions={actions} />
      <div className="pulse-panel pulse-profile-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <ProfileAvatar className="h-[60px] w-[60px] rounded-[14px] border border-[var(--pulse-line)]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="pulse-block-title">
                  {userProfile?.displayName || 'Competitive Programmer'}
                </h2>
              </div>
              <span className="pulse-status">@{userProfile?.username}</span>

              {userProfile?.codeforcesHandle && (
                <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-400">
                  <span>CF: {userProfile.codeforcesHandle}</span>
                  <a
                    href={`https://codeforces.com/profile/${userProfile.codeforcesHandle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    <ExternalLink className="w-3 h-3 inline" />
                  </a>
                </div>
              )}
            </div>
          </div>

          <button type="button" className="pulse-button pulse-secondary" onClick={signOutUser}>Sign Out</button>
        </div>
      </div>

      {saveSuccess && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-400 animate-in fade-in">
          <Check className="w-4 h-4 shrink-0" />
          <span>Settings successfully updated.</span>
        </div>
      )}

            {/* Level 0–999, CP Pulse Title, and 4 Competitive Ranks */}
      <AndroidWidgetSection key={user?.uid} user={user} />

      <SettingsSection title="Level and rankings"><UserLevelRankCard userProfile={userProfile} /></SettingsSection>

      {/* Codeforces Account Ownership Challenge UI */}
      {user && !isDemoMode && userProfile?.codeforcesHandle && (
        <CodeforcesOwnershipCard
          handle={userProfile.codeforcesHandle}
          isVerified={userProfile?.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified'}
          onVerificationSuccess={() => {
            setSaveSuccess(true);
            setTimeout(() => setSaveSuccess(false), 3000);
          }}
        />
      )}

      {/* Main Settings Form */}
      <form onSubmit={handleSaveProfile} className="pulse-settings-form" onInvalid={event => {
        if (event.target instanceof HTMLElement) event.target.closest('details')?.setAttribute('open', '');
      }}>
        {/* Profile Settings */}
        <SettingsSection title="Profile and timezone">
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-white">Profile &amp; Timezone</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Codeforces Handle {!isDemoMode && <span className="text-rose-400">*</span>}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required={!isDemoMode}
                  value={codeforcesHandle}
                  onChange={(e) => {
                    setCodeforcesHandle(e.target.value);
                    if (cfError) setCfError(null);
                  }}
                  placeholder={isDemoMode ? "Optional in demo mode" : "Required (e.g. tourist)"}
                  maxLength={50}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
                {!isDemoMode && <button
                  type="button"
                  onClick={handleSyncCodeforces}
                  disabled={cfSyncing || !codeforcesHandle.trim()}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2.5 text-xs font-bold text-white transition disabled:opacity-40 shrink-0 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cfSyncing ? 'animate-spin' : ''}`} />
                  <span>Sync</span>
                </button>}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Public profile validated via Codeforces REST API. (Note: Profile existence does not prove account ownership).
              </p>
              {cfError && <p role="alert" className="mt-1 text-[11px] text-rose-400 font-semibold">{cfError}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                University Name <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                placeholder="e.g. BUET, MIT, Tsinghua..."
                maxLength={100}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">Self-reported institution affiliation.</p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Department / Major <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Computer Science, EEE..."
                maxLength={80}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Short Bio <span className="text-slate-500 font-normal">(Optional)</span>
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A few words about your algorithmic journey, languages, or goals..."
              maxLength={200}
              rows={2}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Streaks reset at midnight in this timezone. Consistent timezone calculations prevent duplicate qualifying days.
            </p>
          </div>
        </div>
        </SettingsSection>

        {/* Privacy & Visibility Settings */}
        <SettingsSection title="Privacy and visibility">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Privacy &amp; Profile Visibility</h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Separate visibility controls ensure private notes, credentials, reminder times, and device tokens remain strictly owner-only.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {/* Profile Visibility */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Profile Visibility
              </label>
              <select
                value={profileVisibility}
                onChange={(e) => setProfileVisibility(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="public">Public to signed-in users</option>
                <option value="friends">Friends only (Default)</option>
                <option value="private">Private (Only you)</option>
              </select>
              <p className="mt-1 text-[10px] text-slate-500">Controls who can open your profile card.</p>
            </div>

            {/* University Details Visibility */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                University Visibility
              </label>
              <select
                value={universityVisibility}
                onChange={(e) => setUniversityVisibility(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="public">Public to signed-in users</option>
                <option value="friends">Friends only</option>
                <option value="private">Private</option>
              </select>
              <p className="mt-1 text-[10px] text-slate-500">Controls institution & department display.</p>
            </div>

            {/* Progress & Submissions Visibility */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Activity Visibility
              </label>
              <select
                value={activityVisibility}
                onChange={(e) => setActivityVisibility(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="public">Public to signed-in users</option>
                <option value="friends">Friends only</option>
                <option value="private">Private</option>
              </select>
              <p className="mt-1 text-[10px] text-slate-500">Controls streaks, charts, & submissions.</p>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/80">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={allowComparison}
                onChange={(e) => setAllowComparison(e.target.checked)}
                className="h-4 w-4 rounded-md border-slate-700 bg-slate-800 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <span className="text-xs font-semibold text-white block">Allow &ldquo;Compare with me&rdquo;</span>
                <span className="text-[11px] text-slate-400">Allow friends and permitted viewers to compare performance side-by-side.</span>
              </div>
            </label>
          </div>
        </div>
        </SettingsSection>

        {/* Optional Linked Accounts (LeetCode, AtCoder, CodeChef, VJudge, and other platforms) */}
        <SettingsSection title="Linked accounts">
        <LinkedAccountsSection
          linkedAccounts={linkedAccounts}
          visibility={linkedAccountsVisibility}
          onUpdateAccounts={async (updated) => {
            setLinkedAccounts(updated);
            if (!user) return;
            try {
              const idToken = await user.getIdToken();
              await apiFetch('/api/users/update-profile', {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${idToken}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ linkedAccounts: updated })
              });
            } catch (err) {
              console.error("Failed to update linked accounts:", err);
            }
          }}
          onUpdateVisibility={(vis) => setLinkedAccountsVisibility(vis)}
        />
        </SettingsSection>

        {/* Weekly Target Settings */}
        <SettingsSection title="Weekly goal">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Weekly Practice Target</h3>
              <p className="text-xs text-slate-400">Qualifying days required per Monday–Sunday week</p>
            </div>
            <span className="text-lg font-bold text-emerald-400">{weeklyTarget} days</span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            {[1, 2, 3, 4, 5, 6, 7].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setWeeklyTarget(num)}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition ${
                  weeklyTarget === num
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {num}d
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            Note: Goal changes take effect next Monday. Historical targets are preserved and do not rewrite past weeks.
          </p>
        </div>
        </SettingsSection>

        {/* Notification & Background Alerts Settings */}
        <SettingsSection title="Notifications and reminders">
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-white">Notifications &amp; Schedule</h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Automated practice habit alerts and contest start reminders</p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {permissionStatus === 'granted' ? (
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>Browser Notifications Allowed</span>
                </span>
              ) : permissionStatus === 'denied' ? (
                <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 border border-rose-500/30 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  <span>Notifications Blocked</span>
                </span>
              ) : (
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-400 border border-slate-700">
                  Not Enabled
                </span>
              )}
            </div>
          </div>

          {/* Blocked permission message */}
          {permissionStatus === 'denied' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong className="block text-white">Notifications are blocked in your browser settings.</strong>
                To receive contest and daily practice reminders, click the lock or settings icon in your address bar, set &ldquo;Notifications&rdquo; to Allow, and refresh this page.
              </div>
            </div>
          )}

          {/* Unsupported browser message */}
          {!isPushSupported && (
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-850 p-3.5 text-xs text-slate-400">
              <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span>Web push notifications are not supported in this browser or environment. In-app notifications will still appear when you visit CP Pulse.</span>
            </div>
          )}

          {/* Simple Enable Notifications Button */}
          {permissionStatus !== 'granted' && isPushSupported && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div>
                <span className="text-xs font-bold text-white block">Enable Practice &amp; Contest Reminders</span>
                <p className="text-[11px] text-emerald-200/80 mt-0.5">
                  Get notified before registered contests and daily habit streak deadlines.
                </p>
              </div>
              <button
                type="button"
                onClick={handleEnableNotifications}
                disabled={isEnablingNotifs}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95 disabled:opacity-50 shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{isEnablingNotifs ? 'Enabling...' : 'Enable Notifications'}</span>
              </button>
            </div>
          )}

          {/* Backend Push Configuration Status */}
          {(!configStatus.serviceAccountConfigured || !configStatus.vapidKeyConfigured) ? (
            <div className="rounded-xl border border-slate-800 bg-slate-850/80 p-3.5 text-xs text-slate-400 space-y-1.5">
              <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Background Alerts: Offline</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Push notifications are not set up yet. In-app notifications and session timers continue functioning normally while you use CP Pulse.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-xs text-slate-300 space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Background Alerts: Available</span>
              </div>
              <p className="text-[11px] text-slate-400">
                {fcmToken
                  ? 'This device is registered to receive timely contest reminders and practice streak alerts.'
                  : 'Notifications are ready. Click Enable Notifications below to register this device.'}
              </p>
            </div>
          )}

          {/* Sync token button if permission granted but token missing and VAPID key is configured */}
          {permissionStatus === 'granted' && isPushSupported && !fcmToken && configStatus.vapidKeyConfigured && (
            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-slate-850">
              <span className="text-xs text-slate-400">Push credentials detected. Sync device registration:</span>
              <button
                type="button"
                onClick={handleEnableNotifications}
                disabled={isEnablingNotifs}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50"
              >
                {isEnablingNotifs ? 'Registering...' : 'Register Device'}
              </button>
            </div>
          )}

          {/* Habit & Contest Preferences */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-200">Daily Practice Reminder</span>
                <p className="text-[11px] text-slate-400">Alert at chosen time; suppressed once practice qualifies today</p>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
                />
                <input
                  type="checkbox"
                  checked={enableDailyReminder}
                  onChange={(e) => setEnableDailyReminder(e.target.checked)}
                  className="h-4 w-4 rounded-sm border-slate-700 bg-slate-800 text-emerald-600 focus:ring-0"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <div>
                <span className="text-xs font-semibold text-slate-200">Contest Reminders</span>
                <p className="text-[11px] text-slate-400">24h, 1h, and 15m lead times before registered contests</p>
              </div>
              <input
                type="checkbox"
                checked={enableContestReminder}
                onChange={(e) => setEnableContestReminder(e.target.checked)}
                className="h-4 w-4 rounded-sm border-slate-700 bg-slate-800 text-emerald-600 focus:ring-0"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <div>
                <span className="text-xs font-semibold text-slate-200">Weekly Target Cutoff Reminder</span>
                <p className="text-[11px] text-slate-400">Alert on weekend if weekly goal is still incomplete</p>
              </div>
              <input
                type="checkbox"
                checked={enableWeeklyGoalReminder}
                onChange={(e) => setEnableWeeklyGoalReminder(e.target.checked)}
                className="h-4 w-4 rounded-sm border-slate-700 bg-slate-800 text-emerald-600 focus:ring-0"
              />
            </div>
          </div>

          {/* Test Notification Section */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <span className="text-xs font-semibold text-slate-200 block">Test Notification Delivery</span>
                <span className="text-[11px] text-slate-500">Sends a test reminder through the backend scheduler to verify inbox and push delivery.</span>
              </div>
              <button
                type="button"
                onClick={handleTestNotification}
                disabled={isSendingTestNotif}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-850 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition disabled:opacity-50"
              >
                <Bell className={`w-3.5 h-3.5 text-emerald-400 ${isSendingTestNotif ? 'animate-bounce' : ''}`} />
                <span>{isSendingTestNotif ? 'Sending...' : 'Send Test Notification'}</span>
              </button>
            </div>

            {testNotifResult && (
              <div className={`p-3 rounded-xl text-xs border ${
                testNotifResult.success
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}>
                {testNotifResult.message}
              </div>
            )}
          </div>
        </div>
        </SettingsSection>

        {settingsError && <p role="alert" className="text-sm text-rose-400">{settingsError}</p>}
        <button
          type="submit"
          disabled={isSaving}
          className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-3 text-sm font-bold text-white shadow-lg transition active:scale-98"
        >
          {isSaving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Codeforces Analytics for Own Account */}
      {codeforcesHandle && ownCfStats && (
        <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white tracking-tight">Your Codeforces Analytics</h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 font-mono">@{ownCfStats.handle}</span>
              <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                userProfile?.linkedAccounts?.codeforces?.verificationStatus === "ownership_verified"
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                  : "bg-amber-500/10 text-amber-400 border-amber-500/20"
              }`}>
                {userProfile?.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified'
                  ? 'Ownership Verified'
                  : 'Public Profile Validated'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
              <span className="text-[10px] text-slate-400 block font-semibold">Current Rating</span>
              <span className="text-xl font-black text-emerald-400">
                {ownCfStats.userInfo?.rating || 'Unrated'}
              </span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
              <span className="text-[10px] text-slate-400 block font-semibold">Max Rating</span>
              <span className="text-xl font-black text-amber-400">
                {ownCfStats.userInfo?.maxRating || '—'}
              </span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
              <span className="text-[10px] text-slate-400 block font-semibold">Unique Solves (All)</span>
              <span className="text-xl font-black text-white">
                {ownCfStats.uniqueAcceptedProblemsCount}
              </span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
              <span className="text-[10px] text-slate-400 block font-semibold">Past 30d Solves</span>
              <span className="text-xl font-black text-emerald-400">
                {ownCfStats.uniqueAcceptedLast30Days}
              </span>
            </div>
          </div>

          {/* Rating Chart */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Rating History Chart
            </h4>
            <CodeforcesRatingChart
              primaryRatingHistory={ownCfStats.ratingHistory || []}
              primaryHandle={ownCfStats.handle}
              height={260}
            />
          </div>

          {/* 12-Month Heatmap */}
          <ActivityHeatmap
            cfSubmissionCounts={ownCfHeatmap?.submissionCountsByDate || {}}
            cfUniqueSolveCounts={ownCfHeatmap?.uniqueSolvesCountsByDate || {}}
            cpPulseQualifyingDates={streaks.qualifyingDatesSet}
            timezone={timezone}
          />
        </div>
      )}

      {/* Password Change Section (Username accounts) */}
      {!isDemoMode && hasPasswordCredentials === true && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Change Password</h3>
          </div>
          <p className="text-xs text-slate-400">
            Updating your password invalidates all existing sessions on other devices.
          </p>

          {passwordChangeSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400">
              {passwordChangeSuccess}
            </div>
          )}
          {passwordChangeError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {passwordChangeError}
            </div>
          )}

          <form onSubmit={handleChangePasswordSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">New Password (6+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isChangingPassword}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-white transition disabled:opacity-50"
            >
              {isChangingPassword ? 'Updating...' : 'Update Password & Revoke Sessions'}
            </button>
          </form>
        </div>
      )}

      {/* Recovery Codes Regeneration (Username accounts) */}
      {!isDemoMode && hasPasswordCredentials === true && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">One-Time Recovery Codes</h3>
            </div>
            <span className="text-[10px] text-slate-500 font-medium">Offline fallback (No email OTP)</span>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            CP Pulse does not use email or SMS verification. Single-use recovery codes are the only way to reset your password if you ever forget it. If you have consumed codes or want a fresh set, you can regenerate them with your current password.
          </p>

          {regenCodesSuccess && (
            <div className="space-y-3 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Check className="w-4 h-4" />
                <span>Fresh Recovery Codes Generated (Old codes are now invalid)</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono text-emerald-300">
                {regenCodesSuccess.map((code, idx) => (
                  <span key={idx} className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-center">
                    {code}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyRegenCodes}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-750 px-3 py-1.5 text-xs font-semibold text-white transition"
                >
                  {regenCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{regenCopied ? 'Copied' : 'Copy All'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRegenCodes}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{regenDownloaded ? 'Downloaded' : 'Download (.txt)'}</span>
                </button>
              </div>
            </div>
          )}

          {regenError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {regenError}
            </div>
          )}

          {!showRegenModal ? (
            <button
              type="button"
              onClick={() => { setShowRegenModal(true); setRegenError(null); }}
              className="rounded-xl border border-slate-700 bg-slate-850 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white transition"
            >
              Regenerate Recovery Codes (CP-XXXX-XXXX)
            </button>
          ) : (
            <form onSubmit={handleRegenerateCodesSubmit} className="space-y-3 p-4 rounded-xl border border-slate-800 bg-slate-850">
              <span className="text-xs font-semibold text-slate-200 block">Confirm Password to Regenerate Codes</span>
              <div className="max-w-sm">
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isRegeneratingCodes}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  {isRegeneratingCodes ? 'Generating...' : 'Confirm & Generate New Codes'}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowRegenModal(false); setRegenError(null); setRegenPassword(''); }}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Data Export & Account Deletion */}
      <SettingsSection title="Exports and account data">
        <div className="space-y-4">
        <p className="text-xs text-slate-400">
          {isDemoMode ? 'Sign in to download your personal reports and backups.' : 'Download your activity as a PDF or export your account history as JSON.'}
        </p>

        {user && !isDemoMode && <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleExportPdfReport}
            disabled={exportingPdf}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingPdf ? 'Generating PDF...' : 'Download PDF Report'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportJsonBackup}
            disabled={exportingJson}
            className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-850 hover:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:text-white transition active:scale-95 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span>{exportingJson ? 'Exporting JSON...' : 'Download JSON Backup'}</span>
          </button>

            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-300 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account &amp; All Data</span>
            </button>
        </div>}
      </div>

      </SettingsSection>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-slate-100 space-y-4">
            <h4 className="text-base font-bold text-white">Permanently Delete Account?</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              This permanently deletes your account, username, practice history, contests, notifications and linked app data. This cannot be undone.
            </p>

            {deleteErrors && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                Cleanup warnings: {deleteErrors.join(', ')}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteAccountDeletion}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-bold text-white transition active:scale-95"
              >
                Permanently Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
