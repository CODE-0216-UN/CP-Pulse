import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useContests } from '../context/ContestContext';
import { Contest, ContestRegistrationStatus } from '../types';
import { Trophy, Plus, ExternalLink, Clock, Calendar, Check, AlertCircle, RefreshCw, BookmarkPlus, Trash2, Edit2, Info, Compass } from 'lucide-react';

const COMMON_PLATFORMS = ['Codeforces', 'AtCoder', 'LeetCode', 'CodeChef', 'ICPC', 'Kattis', 'Other'];

export const ContestsView: React.FC = () => {
  const { userProfile } = useAuth();
  const {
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
    refreshPublicContests
  } = useContests();

  const userTimezone = userProfile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka';

  const [activeTab, setActiveTab] = useState<'my_contests' | 'discovery'>('my_contests');
  const [filterPeriod, setFilterPeriod] = useState<'upcoming' | 'ongoing' | 'past'>('upcoming');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingContestId, setEditingContestId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState('Codeforces');
  const [division, setDivision] = useState('Div. 2');
  const [url, setUrl] = useState('');
  const [startTimeLocal, setStartTimeLocal] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [registrationStatus, setRegistrationStatus] = useState<ContestRegistrationStatus>('registered');
  const [reminders, setReminders] = useState<number[]>([1440, 60, 15]);
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [trackingId, setTrackingId] = useState<string | null>(null);

  // Format countdown
  const getContestTimingState = (startTimeIso: string, durationMins: number) => {
    const startMs = new Date(startTimeIso).getTime();
    const endMs = startMs + durationMins * 60 * 1000;
    const now = Date.now();

    if (now >= startMs && now <= endMs) {
      const remainingMins = Math.round((endMs - now) / (1000 * 60));
      return { status: 'ongoing', text: `LIVE (${remainingMins}m left)` };
    } else if (now > endMs) {
      return { status: 'past', text: 'Ended' };
    } else {
      const diffMs = startMs - now;
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const days = Math.floor(hours / 24);
      if (days > 0) return { status: 'upcoming', text: `Starts in ${days}d ${hours % 24}h` };
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      return { status: 'upcoming', text: `Starts in ${hours}h ${mins}m` };
    }
  };

  const handleOpenAddModal = () => {
    setActionError('');
    setEditingContestId(null);
    setName('');
    setPlatform('Codeforces');
    setDivision('Div. 2');
    setUrl('');
    // Default to tomorrow 8:00 PM local (do NOT use toISOString() which shifts to UTC)
    const d = new Date(Date.now() + 86400000);
    d.setHours(20, 0, 0, 0);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    setStartTimeLocal(`${year}-${month}-${day}T${hours}:${mins}`);
    setDurationMinutes(120);
    setRegistrationStatus('registered');
    setReminders([1440, 60, 15]);
    setIsModalOpen(true);
  };

  const handleEditClick = (contest: Contest) => {
    setActionError('');
    setEditingContestId(contest.id);
    setName(contest.name);
    setPlatform(contest.platform);
    setDivision(contest.division || '');
    setUrl(contest.url);
    const dateObj = new Date(contest.startTime);
    // Format YYYY-MM-DDTHH:mm
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    const hours = String(dateObj.getHours()).padStart(2, '0');
    const mins = String(dateObj.getMinutes()).padStart(2, '0');
    setStartTimeLocal(`${year}-${month}-${day}T${hours}:${mins}`);
    setDurationMinutes(contest.durationMinutes || 120);
    setRegistrationStatus(contest.registrationStatus);
    setReminders(contest.reminders || [1440, 60, 15]);
    setIsModalOpen(true);
  };

  const handleSaveContest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setActionError('Enter a contest name.');
      return;
    }
    setActionError('');
    setIsSaving(true);

    try {
      const utcIsoString = new Date(startTimeLocal).toISOString();

      if (editingContestId) {
        await updateContest(editingContestId, {
          name: name.trim(),
          platform,
          division: division.trim(),
          url: url.trim(),
          startTime: utcIsoString,
          durationMinutes: Number(durationMinutes) || 120,
          registrationStatus,
          reminders
        });
      } else {
        await addContest({
          name: name.trim(),
          platform,
          division: division.trim(),
          url: url.trim(),
          startTime: utcIsoString,
          durationMinutes: Number(durationMinutes) || 120,
          registrationStatus,
          reminders
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      setActionError('Could not save the contest. Check your connection and try again.');
      console.error('Save contest error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTrackContest = async (contest: Contest) => {
    setTrackingId(contest.id);
    setActionError('');
    try {
      await addPublicContestToMyContests(contest);
    } catch {
      setActionError('Could not track this contest. Try again.');
    } finally {
      setTrackingId(null);
    }
  };

  const toggleLeadTime = (mins: number) => {
    if (reminders.includes(mins)) {
      setReminders(reminders.filter((m) => m !== mins));
    } else {
      setReminders([...reminders, mins].sort((a, b) => b - a));
    }
  };

  // Filter My Contests
  const filteredMyContests = myContests.filter((c) => {
    const timing = getContestTimingState(c.startTime, c.durationMinutes || 120);
    return timing.status === filterPeriod;
  });

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* View Switcher & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-1 self-start">
          <button
            onClick={() => setActiveTab('my_contests')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'my_contests'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>My Contests ({myContests.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('discovery')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'discovery'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Contest Discovery</span>
          </button>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Custom Contest</span>
        </button>
      </div>

      {/* Crucial Disclaimer Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400 flex items-start gap-3">
        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-white">Personal Tracking Notice:</strong> Marking a contest as &ldquo;Registered&rdquo; in CP Pulse is a personal reminder mark to prevent forgetting. It does not automatically register your account on Codeforces or AtCoder. All contest times are converted to your device timezone (<code className="text-emerald-400 font-semibold">{userTimezone}</code>).
        </p>
      </div>

      {/* Tab 1: My Contests */}
      {activeTab === 'my_contests' && (
        <div className="space-y-4">
          {/* Sub-filter: Upcoming / Ongoing / Past */}
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            {(['upcoming', 'ongoing', 'past'] as const).map((period) => (
              <button
                key={period}
                onClick={() => setFilterPeriod(period)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                  filterPeriod === period
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {period}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
              Loading your contests...
            </div>
          ) : filteredMyContests.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-center space-y-3">
              <Trophy className="w-8 h-8 text-slate-600 mx-auto" />
              <h4 className="text-sm font-semibold text-slate-300">No {filterPeriod} contests tracked</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {filterPeriod === 'upcoming'
                  ? 'Add your custom upcoming rounds or browse official contest feeds in the Discovery tab.'
                  : `No contests found in the ${filterPeriod} period.`}
              </p>
              {filterPeriod === 'upcoming' && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    onClick={handleOpenAddModal}
                    className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white transition"
                  >
                    Add Contest Manually
                  </button>
                  <button
                    onClick={() => setActiveTab('discovery')}
                    className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-emerald-400 hover:bg-slate-800 transition"
                  >
                    Browse Discovery Feed
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {filteredMyContests.map((c) => {
                const timing = getContestTimingState(c.startTime, c.durationMinutes || 120);
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5 hover:border-slate-700/80 transition space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300 border border-slate-700">
                            {c.platform}
                          </span>
                          {c.division && (
                            <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-300 border border-indigo-500/20">
                              {c.division}
                            </span>
                          )}
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border ${
                            timing.status === 'ongoing'
                              ? 'bg-rose-500/20 text-rose-400 border-rose-500/30 animate-pulse'
                              : timing.status === 'upcoming'
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                              : 'bg-slate-800 text-slate-500 border-slate-800'
                          }`}>
                            {timing.text}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <h4 className="text-base font-bold text-white">{c.name}</h4>
                          {c.url && (
                            <a
                              href={c.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-400 hover:text-emerald-400 transition"
                              title="Go to contest website"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        <p className="text-xs text-slate-400">
                          {new Date(c.startTime).toLocaleString(undefined, {
                            timeZone: userTimezone,
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZoneName: 'short'
                          })} &bull; Duration: {c.durationMinutes} mins
                        </p>
                      </div>

                      {/* Registration Status Selector */}
                      <div className="flex flex-col sm:items-end gap-2 shrink-0">
                        <div className="flex items-center gap-1 rounded-xl bg-slate-800/80 p-1 border border-slate-700">
                          {(['not_registered', 'registered', 'attended'] as const).map((st) => (
                            <button
                              key={st}
                              onClick={() => updateRegistrationStatus(c.id, st)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                c.registrationStatus === st
                                  ? st === 'registered'
                                    ? 'bg-emerald-600 text-white'
                                    : st === 'attended'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-slate-700 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {st === 'registered' ? 'Registered' : st === 'attended' ? 'Attended' : 'Not Reg.'}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <button
                            onClick={() => handleEditClick(c)}
                            className="p-1 text-slate-400 hover:text-white transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteContest(c.id)}
                            className="p-1 text-slate-400 hover:text-rose-400 transition"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Reminders summary */}
                    {c.reminders && c.reminders.length > 0 && (
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-800/60">
                        <Clock className="w-3 h-3 text-slate-500" />
                        <span>Scheduled Reminders:</span>
                        <div className="flex gap-1.5">
                          {c.reminders.map((mins) => (
                            <span key={mins} className="rounded-md bg-slate-800 px-1.5 py-0.2 text-slate-300 font-medium">
                              {mins >= 1440 ? `${Math.floor(mins / 1440)}d before` : mins >= 60 ? `${Math.floor(mins / 60)}h before` : `${mins}m before`}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Discovery Feed */}
      {activeTab === 'discovery' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-white">Upcoming Public Rounds</h3>
              <p className="text-xs text-slate-400">
                Official contests fetched from Codeforces API with local cache. Tap &ldquo;Add to My Contests&rdquo; to track.
              </p>
            </div>
            <button
              onClick={refreshPublicContests}
              disabled={publicLoading}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${publicLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {publicError && <p role="alert" className="text-sm text-rose-400">{publicError}</p>}
          {actionError && !isModalOpen && <p role="alert" className="text-sm text-rose-400">{actionError}</p>}
          {publicLoading ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
              Fetching public rounds from Codeforces API...
            </div>
          ) : !publicContests.length && !publicError ? (
            <p className="pulse-status">No upcoming public contests right now.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {publicContests.map((pc) => {
                const isAlreadyTracked = myContests.some(
                  (c) => c.name.toLowerCase() === pc.name.toLowerCase()
                );
                return (
                  <div
                    key={pc.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5 hover:border-slate-700 transition"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300 border border-slate-700">
                          {pc.platform}
                        </span>
                        {pc.division && (
                          <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-300 border border-indigo-500/20">
                            {pc.division}
                          </span>
                        )}
                      </div>
                      <h4 className="text-base font-bold text-white pt-1">{pc.name}</h4>
                      <p className="text-xs text-slate-400">
                        {new Date(pc.startTime).toLocaleString(undefined, {
                          timeZone: userTimezone,
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZoneName: 'short'
                        })} &bull; Duration: {pc.durationMinutes} mins
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isAlreadyTracked ? (
                        <span className="flex items-center gap-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          <span>Tracked</span>
                        </span>
                      ) : (
                        <button
                          disabled={trackingId !== null}
                          onClick={() => handleTrackContest(pc)}
                          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition active:scale-95"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>{trackingId === pc.id ? 'Adding…' : 'Add to My Contests'}</span>
                        </button>
                      )}

                      {pc.url && (
                        <a
                          href={pc.url}
                          target="_blank"
                          aria-label={`Open ${pc.name}`}
                          rel="noopener noreferrer"
                          className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-400 hover:text-white transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Contest Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 sm:p-8 shadow-2xl text-slate-100 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white">
              {editingContestId ? 'Edit Tracked Contest' : 'Add Custom Contest'}
            </h3>
            <p className="text-xs text-slate-400">
              Add any university, local, or platform round to your personal schedule.
            </p>

            <form onSubmit={handleSaveContest} className="mt-5 space-y-4">
              {actionError && <p role="alert" className="text-sm text-rose-400">{actionError}</p>}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Contest Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Codeforces Round 1011 (Div. 2)"
                  maxLength={150}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Platform <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {COMMON_PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Division / Round Type
                  </label>
                  <input
                    type="text"
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                    placeholder="e.g. Div. 2, Beginner, ICPC"
                    maxLength={60}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Contest Page URL <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://codeforces.com/contest/..."
                  maxLength={500}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Start Date &amp; Time ({userTimezone}) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={startTimeLocal}
                    onChange={(e) => setStartTimeLocal(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10080"
                    required
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(parseInt(e.target.value, 10) || 120)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Registration Tracking Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['registered', 'not_registered', 'attended'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRegistrationStatus(st)}
                      className={`py-2 rounded-xl text-xs font-semibold transition border ${
                        registrationStatus === st
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                          : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st === 'registered' ? 'Registered' : st === 'attended' ? 'Attended' : 'Not Registered'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lead time reminders */}
              <div className="rounded-xl border border-slate-800 bg-slate-850 p-3.5 space-y-2">
                <span className="text-xs font-semibold text-slate-300">Push &amp; In-app Reminders</span>
                <p className="text-[11px] text-slate-400">Select when you want to receive alerts before the start time:</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {[
                    { mins: 1440, label: '24 hours before' },
                    { mins: 60, label: '1 hour before' },
                    { mins: 15, label: '15 mins before' },
                  ].map((lead) => {
                    const isSelected = reminders.includes(lead.mins);
                    return (
                      <button
                        key={lead.mins}
                        type="button"
                        onClick={() => toggleLeadTime(lead.mins)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition border ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        {isSelected ? <Check className="inline w-3 h-3 mr-1" /> : null}
                        {lead.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-400 hover:text-white transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95"
                >
                  {isSaving ? 'Saving...' : editingContestId ? 'Update Contest' : 'Save Contest'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
