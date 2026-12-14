import React, { useState } from 'react';
import { CPPulseLogo } from './CPPulseLogo';
import { useAuth } from '../context/AuthContext';
import { Check, AlertCircle } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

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

export const OnboardingModal: React.FC = () => {
  const { user, completeOnboarding } = useAuth();

  const detectedTz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Dhaka';
  const defaultTz = COMMON_TIMEZONES.includes(detectedTz) ? detectedTz : 'Asia/Dhaka';

  const [username, setUsername] = useState(
    (user?.displayName || 'coder')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .substring(0, 15)
  );
  const [displayName, setDisplayName] = useState(user?.displayName || 'Coder');
  const [codeforcesHandle, setCodeforcesHandle] = useState('');
  const [university, setUniversity] = useState('');
  const [timezone, setTimezone] = useState(defaultTz);
  const [weeklyTarget, setWeeklyTarget] = useState(4);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    const cleanCf = codeforcesHandle.trim();
    if (!cleanCf) {
      setErrorMsg("A valid Codeforces handle is required to complete onboarding.");
      setIsSubmitting(false);
      return;
    }

    try {
      // Validate that public Codeforces profile exists before completing onboarding
      const checkRes = await apiFetch(`/api/platforms/validate-handle?platform=codeforces&handle=${encodeURIComponent(cleanCf)}`);
      const checkData = await checkRes.json().catch(() => ({}));
      if (!checkData.exists) {
        setErrorMsg(checkData.error || `Codeforces handle "${cleanCf}" not found. Please provide an existing public Codeforces handle.`);
        setIsSubmitting(false);
        return;
      }

      await completeOnboarding({
        username,
        displayName,
        codeforcesHandle: checkData.userInfo?.handle || cleanCf,
        university,
        timezone,
        weeklyTarget,
        preferredReminderTime: reminderTime
      });
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to set up profile. Please try a different username.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="pulse-onboarding-overlay bg-black/75 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="pulse-onboarding-title" className="pulse-onboarding-card w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-8 shadow-2xl text-slate-100 animate-in fade-in duration-200">
        <div className="flex items-center gap-3">
          <CPPulseLogo size="lg" />
          <div>
            <h2 id="pulse-onboarding-title" className="text-xl font-bold tracking-tight text-white">Welcome to CP Pulse</h2>
            <p className="text-xs text-slate-400">Let's set up your personal practice rhythm</p>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="setup-username" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Username <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                id="setup-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                placeholder="e.g. tour_fan"
                maxLength={30}
                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">For exact friend requests without exposing email.</p>
            </div>

            <div>
              <label htmlFor="setup-displayName" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Display Name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                id="setup-displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your Name"
                maxLength={60}
                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="setup-codeforcesHandle" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Codeforces Handle <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                id="setup-codeforcesHandle"
                value={codeforcesHandle}
                onChange={(e) => setCodeforcesHandle(e.target.value)}
                placeholder="e.g. tourist (Required)"
                maxLength={50}
                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Public profile validated via Codeforces API. (Note: Profile existence does not prove account ownership).
              </p>
            </div>

            <div>
              <label htmlFor="setup-university" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                University <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                id="setup-university"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                placeholder="e.g. BUET, MIT, Tsinghua..."
                maxLength={100}
                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">Self-reported institution.</p>
            </div>
          </div>

          <div>
            <label htmlFor="setup-timezone" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Your Timezone
            </label>
            <select
              id="setup-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">Streaks reset at midnight in this timezone.</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Weekly Goal</span>
                <p className="text-xs text-slate-400">Qualifying practice target days per week</p>
              </div>
              <span className="shrink-0 text-lg font-bold text-emerald-400">{weeklyTarget} days</span>
            </div>
            <div className="grid grid-cols-7 gap-1 pt-1 sm:gap-2">
              {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                <button
                  key={num}
                  type="button"
                  aria-pressed={weeklyTarget === num}
                  onClick={() => setWeeklyTarget(num)}
                  className={`min-w-0 min-h-9 rounded-lg text-xs font-semibold transition ${
                    weeklyTarget === num
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                  }`}
                >
                  {num}d
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="setup-reminderTime" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Daily Reminder Time
              </label>
              <div className="relative">
                <input
                  type="time"
                  id="setup-reminderTime"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                <Check className="inline w-3.5 h-3.5 text-emerald-400 mr-1" />
                Private logs by default.
                <br />
                <Check className="inline w-3.5 h-3.5 text-emerald-400 mr-1" />
                Automatic suppression when practice already qualified!
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-3 text-sm font-semibold text-white shadow-lg transition active:scale-98"
          >
            {isSubmitting ? "Setting up..." : "Begin Practice"}
          </button>
        </form>
      </div>
    </div>
  );
};
