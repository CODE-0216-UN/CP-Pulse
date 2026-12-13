import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePractice } from '../context/PracticeContext';
import { ActivityType, AssistanceLevel, PracticeLog, ProblemStatus } from '../types';
import { getLocalDateString, getPreviousDayString, getNextDayString, parseDateString } from '../lib/streakEngine';
import {
  Play, Pause, RotateCcw, Check, Plus, Edit2, Trash2, Search, Filter, Clock,
  ExternalLink, BookOpen, Code2, AlertCircle, Info, Calendar, ChevronLeft, ChevronRight, AlertTriangle
} from 'lucide-react';

import { PLATFORMS, PLATFORMS_MAP, normalizePlatform, detectPlatformFromUrl } from '../lib/platformRegistry';

const TOPICS = [
  'Implementation / Ad-hoc',
  'Dynamic Programming',
  'Graphs / Trees',
  'Binary Search',
  'Two Pointers / Sliding Window',
  'Math & Number Theory',
  'Data Structures (Segment Tree, Fenwick, DSU)',
  'Greedy',
  'Strings',
  'Bit Manipulation',
  'Geometry',
  'Other'
];

export function PracticeView({ openLog, clearLogRoute }: { openLog: boolean; clearLogRoute: () => void }) {
  const { userProfile } = useAuth();
  const {
    logs,
    loading,
    streaks,
    timer,
    timerSecondsRemaining,
    timerElapsedMinutes,
    uncertainElapsed,
    clearUncertainElapsed,
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    finishTimer,
    addLog,
    updateLog,
    deleteLog,
    getWeeklyReview
  } = usePractice();

  const [activeSubTab, setActiveSubTab] = useState<'timer' | 'calendar' | 'review'>('timer');

  // Log Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);

  // Form State
  const todayStr = getLocalDateString(new Date(), userProfile?.timezone || 'Asia/Dhaka');
  const [problemTitle, setProblemTitle] = useState('');
  const [problemUrl, setProblemUrl] = useState('');
  const [platform, setPlatform] = useState('Codeforces');
  const [problemIdentifier, setProblemIdentifier] = useState('');
  const [topic, setTopic] = useState('Implementation / Ad-hoc');
  const [activityType, setActivityType] = useState<ActivityType>('problem_solving');
  const [status, setStatus] = useState<ProblemStatus>('solved');
  const [assistance, setAssistance] = useState<AssistanceLevel>('independent');
  const [activeMinutes, setActiveMinutes] = useState(15);
  const [sessionDate, setSessionDate] = useState(todayStr);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [customPresetInput, setCustomPresetInput] = useState('');
  const [showCustomPresetInput, setShowCustomPresetInput] = useState(false);

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPlatform, setFilterPlatform] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // Deletion confirm state
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Calendar Month State (YYYY-MM)
  const [calendarMonth, setCalendarMonth] = useState(() => todayStr.substring(0, 7));

  // Format seconds to mm:ss
  const formatTime = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleOpenAddModal = useCallback(() => {
    setSaveError('');
    setEditingLogId(null);
    setProblemTitle('');
    setProblemUrl('');
    setPlatform('Codeforces');
    setProblemIdentifier('');
    setTopic('Implementation / Ad-hoc');
    setActivityType('problem_solving');
    setStatus('solved');
    setAssistance('independent');
    setActiveMinutes(15);
    setSessionDate(todayStr);
    setNotes('');
    setIsModalOpen(true);
  }, [todayStr]);

  useEffect(() => {
    if (!openLog) return;
    handleOpenAddModal();
    clearLogRoute();
  }, [openLog, handleOpenAddModal, clearLogRoute]);

  const handleFinishTimer = (confirmedMins?: number) => {
    const elapsedMins = finishTimer(confirmedMins);
    handleOpenAddModal();
    setActiveMinutes(Math.max(1, elapsedMins));
  };

  const handleEditClick = (log: PracticeLog) => {
    setSaveError('');
    setEditingLogId(log.id);
    setProblemTitle(log.problemTitle);
    setProblemUrl(log.problemUrl || '');
    setPlatform(log.platform);
    setProblemIdentifier(log.problemIdentifier || '');
    setTopic(log.topic || 'Other');
    setActivityType(log.activityType);
    setStatus(log.status);
    setAssistance(log.assistance);
    setActiveMinutes(log.activeMinutes);
    setSessionDate(log.sessionDate);
    setNotes(log.notes || '');
    setIsModalOpen(true);
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problemTitle.trim()) {
      setSaveError('Enter a problem title.');
      return;
    }
    setSaveError('');
    setIsSaving(true);

    try {
      if (editingLogId) {
        await updateLog(editingLogId, {
          problemTitle: problemTitle.trim(),
          problemUrl: problemUrl.trim(),
          platform,
          problemIdentifier: problemIdentifier.trim(),
          topic,
          activityType,
          status,
          assistance,
          activeMinutes: Number(activeMinutes) || 15,
          sessionDate,
          notes: notes.trim()
        });
      } else {
        await addLog({
          problemTitle: problemTitle.trim(),
          problemUrl: problemUrl.trim(),
          platform,
          problemIdentifier: problemIdentifier.trim(),
          topic,
          activityType,
          status,
          assistance,
          activeMinutes: Number(activeMinutes) || 15,
          sessionDate,
          notes: notes.trim()
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      setSaveError('Could not save the session. Check your connection and try again.');
      console.error('Save log error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await deleteLog(deleteTargetId);
      setDeleteTargetId(null);
    } catch (err) {
      console.error("Delete log error:", err);
    }
  };

  // Filter logs
  const filteredLogs = logs.filter((l) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const match =
        l.problemTitle.toLowerCase().includes(q) ||
        (l.topic && l.topic.toLowerCase().includes(q)) ||
        (l.notes && l.notes.toLowerCase().includes(q)) ||
        l.platform.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (filterPlatform !== 'all' && l.platform !== filterPlatform) return false;
    if (filterStatus !== 'all' && l.status !== filterStatus) return false;
    return true;
  });

  // Calendar Grid Builder
  const calendarDays = React.useMemo(() => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const lastDay = new Date(Date.UTC(y, m, 0));
    const totalDays = lastDay.getUTCDate();

    // Monday-based offset (0=Mon, 6=Sun)
    let startDayOfWeek = firstDay.getUTCDay() - 1;
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const days: { dateStr: string; dayNum: number; isCurrentMonth: boolean }[] = [];

    // Padding for days before month start
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push({ dateStr: '', dayNum: 0, isCurrentMonth: false });
    }

    // Days in current month
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({ dateStr, dayNum: d, isCurrentMonth: true });
    }

    return days;
  }, [calendarMonth]);

  const changeMonth = (offset: number) => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + offset, 1));
    const nextY = d.getUTCFullYear();
    const nextM = String(d.getUTCMonth() + 1).padStart(2, '0');
    setCalendarMonth(`${nextY}-${nextM}`);
  };

  const weeklyReview = getWeeklyReview();

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Uncertain elapsed time alert (if browser was suspended/away) */}
      {uncertainElapsed !== null && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold text-amber-300">Uncertain Elapsed Practice Time</h4>
              <p className="text-xs text-slate-300">
                The timer remained active while your device was suspended ({uncertainElapsed}m total). Confirm active minutes before logging to prevent false practice time.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                handleFinishTimer(timer.presetMinutes);
                clearUncertainElapsed();
              }}
              className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Use Preset ({timer.presetMinutes}m)
            </button>
            <button
              onClick={() => {
                handleFinishTimer(uncertainElapsed);
                clearUncertainElapsed();
              }}
              className="rounded-xl bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs"
            >
              Confirm All ({uncertainElapsed}m)
            </button>
          </div>
        </div>
      )}

      {/* Sub Tabs: Timer / Calendar / Weekly Review */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-1 self-start">
        <button
          onClick={() => setActiveSubTab('timer')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeSubTab === 'timer'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Practice Timer &amp; Logs</span>
        </button>
        <button
          onClick={() => setActiveSubTab('calendar')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeSubTab === 'calendar'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Practice Calendar</span>
        </button>
        <button
          onClick={() => setActiveSubTab('review')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeSubTab === 'review'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Weekly Review</span>
        </button>
      </div>

      {/* TAB 1: PRACTICE TIMER & LOGS */}
      {activeSubTab === 'timer' && (
        <div className="space-y-6">
          {/* Practice Timer Card */}
          <div className="rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-850 to-slate-900 p-6 sm:p-8 shadow-xl">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 rounded-full bg-emerald-400"></span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active Practice Timer</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">Focus &amp; Log Active Minutes</h2>
                <p className="text-xs text-slate-400 max-w-md">
                  State is scoped to your account. Timestamps survive refreshes and backgrounding; uncertain paused time is strictly verified.
                </p>

                {/* Presets */}
                <div className="flex items-center gap-2 pt-2">
                  {[5, 15, 25].map((m) => (
                    <button
                      key={m}
                      onClick={() => resetTimer(m)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        timer.presetMinutes === m && !showCustomPresetInput
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {m} mins
                    </button>
                  ))}

                  {showCustomPresetInput ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="1"
                        max="180"
                        value={customPresetInput}
                        onChange={(e) => setCustomPresetInput(e.target.value)}
                        placeholder="Mins"
                        className="w-16 rounded-xl border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button
                        onClick={() => {
                          const val = parseInt(customPresetInput, 10);
                          if (val > 0) {
                            resetTimer(val);
                            setShowCustomPresetInput(false);
                          }
                        }}
                        className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold text-white"
                      >
                        Set
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setShowCustomPresetInput(true)}
                      className="rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200"
                    >
                      Custom
                    </button>
                  )}
                </div>
              </div>

              {/* Clock Display & Actions */}
              <div className="flex flex-col items-center justify-center p-4 rounded-2xl border border-slate-800 bg-slate-900/80 shrink-0 min-w-[200px]">
                <span className="text-4xl sm:text-5xl font-mono font-bold tracking-tight text-white">
                  {formatTime(timerSecondsRemaining)}
                </span>
                <span className="text-[11px] text-slate-500 mt-1">
                  Elapsed: {timerElapsedMinutes} mins recorded
                </span>

                <div className="flex items-center gap-2 mt-4">
                  {!timer.isRunning ? (
                    <button
                      onClick={() => (timer.accumulatedSeconds > 0 ? resumeTimer() : startTimer())}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-md transition active:scale-95"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{timer.accumulatedSeconds > 0 ? 'Resume' : 'Start'}</span>
                    </button>
                  ) : (
                    <button
                      onClick={pauseTimer}
                      className="flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-md transition active:scale-95"
                    >
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      <span>Pause</span>
                    </button>
                  )}

                  <button
                    onClick={() => resetTimer()}
                    className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-400 hover:text-white hover:bg-slate-700 transition"
                    title="Reset timer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => handleFinishTimer()}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3 py-2 text-xs font-semibold text-white shadow-md transition active:scale-95"
                    title="Finish & log session"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Finish</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Header for Practice Logs & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div>
              <h3 className="text-lg font-bold text-white">Practice Log History</h3>
              <p className="text-xs text-slate-400">
                Qualifying day requires ≥5 active minutes &amp; ≥1 saved log. Solved status not mandatory.
              </p>
            </div>

            <button
              onClick={handleOpenAddModal}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Manual Log Entry</span>
            </button>
          </div>

          {/* Filters & Search */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search problems, topics, notes..."
                className="w-full rounded-xl border border-slate-800 bg-slate-900/60 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-xs text-slate-300 focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="solved">Solved</option>
                <option value="tried">Tried (Incomplete)</option>
                <option value="need_help">Need Help</option>
              </select>
            </div>
          </div>

          {/* Logs List */}
          <div className="space-y-3">
            {loading ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
                Loading practice sessions...
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-center space-y-2">
                <Code2 className="w-8 h-8 text-slate-600 mx-auto" />
                <h4 className="text-sm font-semibold text-slate-300">No practice sessions found</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Start a practice timer or log a problem manually to begin building your consistency.
                </p>
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="group rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5 hover:border-slate-700/80 transition space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300 border border-slate-700">
                          {log.platform}
                        </span>
                        {log.topic && (
                          <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-300 border border-indigo-500/20">
                            {log.topic}
                          </span>
                        )}
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border ${
                          log.status === 'solved'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : log.status === 'need_help'
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        }`}>
                          {log.status === 'solved' ? 'Solved' : log.status === 'need_help' ? 'Need Help' : 'Tried'}
                        </span>
                        <span className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-400 border border-slate-800">
                          {log.activityType.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <h4 className="text-base font-bold text-white">{log.problemTitle}</h4>
                        {log.problemUrl && (
                          <a
                            href={log.problemUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-slate-400 hover:text-emerald-400 transition"
                            title="Open problem in new tab"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Actions & date */}
                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                      <div className="text-right">
                        <div className="flex items-center gap-1 text-xs font-semibold text-emerald-400">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{log.activeMinutes} mins</span>
                        </div>
                        <span className="text-[11px] text-slate-500">{log.sessionDate}</span>
                      </div>

                      <div className="flex items-center gap-1 border-l border-slate-800 pl-3">
                        <button
                          onClick={() => handleEditClick(log)}
                          className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition"
                          title="Edit log"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTargetId(log.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                          title="Delete log"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {log.notes && (
                    <p className="text-xs text-slate-300 bg-slate-850/60 p-3 rounded-xl border border-slate-800/80 whitespace-pre-wrap leading-relaxed">
                      {log.notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PRACTICE CALENDAR */}
      {activeSubTab === 'calendar' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => changeMonth(-1)}
                className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:text-white"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className="text-base font-bold text-white tracking-tight">
                {new Date(calendarMonth + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </h3>
              <button
                onClick={() => changeMonth(1)}
                className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:text-white"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 text-slate-400">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
                <span>Qualifying (≥5m)</span>
              </span>
              <span className="flex items-center gap-1.5 text-slate-400">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span>
                <span>Short (&lt;5m)</span>
              </span>
            </div>
          </div>

          {/* Month Grid */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-semibold text-slate-400">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                <div key={day} className="py-1">{day}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {calendarDays.map((d, idx) => {
                if (!d.isCurrentMonth) {
                  return <div key={idx} className="h-14 sm:h-20 rounded-xl bg-slate-900/20 border border-slate-800/40" />;
                }

                const isQualifying = streaks.qualifyingDatesSet.has(d.dateStr);
                const dayLogs = logs.filter(l => l.sessionDate === d.dateStr);
                const dayMinutes = dayLogs.reduce((acc, l) => acc + (Number(l.activeMinutes) || 0), 0);
                const isShort = !isQualifying && dayLogs.length > 0;
                const isToday = d.dateStr === todayStr;

                return (
                  <div
                    key={d.dateStr}
                    onClick={() => {
                      setSessionDate(d.dateStr);
                      handleOpenAddModal();
                    }}
                    className={`h-14 sm:h-20 rounded-xl p-1.5 sm:p-2 border transition flex flex-col justify-between cursor-pointer ${
                      isQualifying
                        ? 'border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20'
                        : isShort
                        ? 'border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/15'
                        : 'border-slate-800 bg-slate-850/40 hover:bg-slate-800/60'
                    } ${isToday ? 'ring-2 ring-emerald-500/50' : ''}`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={isToday ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                        {d.dayNum}
                      </span>
                      {isQualifying && (
                        <Check className="w-3 h-3 text-emerald-400" />
                      )}
                    </div>

                    <div className="text-[10px] text-slate-400 truncate">
                      {dayLogs.length > 0 && (
                        <span className={isQualifying ? 'text-emerald-300 font-semibold' : 'text-amber-400'}>
                          {dayMinutes}m &bull; {dayLogs.length}l
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WEEKLY REVIEW */}
      {activeSubTab === 'review' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-850 to-slate-900 p-6 sm:p-7 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">Weekly Retrospective</span>
                <h3 className="text-xl font-bold text-white tracking-tight">
                  Week of {weeklyReview.weekMonday} to {weeklyReview.weekSunday}
                </h3>
              </div>
              <span className={`self-start rounded-full px-3 py-1 text-xs font-bold border ${
                weeklyReview.metTarget
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
              }`}>
                {weeklyReview.metTarget ? 'Target Achieved' : 'In Progress'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-850 p-4">
                <span className="text-xs text-slate-400 block">Practice Days</span>
                <span className="text-2xl font-black text-white">{weeklyReview.qualifyingDays} / {weeklyReview.targetDays}</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-850 p-4">
                <span className="text-xs text-slate-400 block">Total Active Time</span>
                <span className="text-2xl font-black text-emerald-400">{weeklyReview.totalMinutes}m</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-850 p-4">
                <span className="text-xs text-slate-400 block">Unique Solves</span>
                <span className="text-2xl font-black text-white">{weeklyReview.uniqueSolves}</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-850 p-4">
                <span className="text-xs text-slate-400 block">Current Streak</span>
                <span className="text-2xl font-black text-amber-400">{streaks.currentWeeklyStreak}w</span>
              </div>
            </div>

            {/* Need Help Breakdown */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Topics Requiring Attention (&ldquo;Need Help&rdquo;)
              </h4>
              {weeklyReview.needHelpTopics.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No problems flagged as &ldquo;Need Help&rdquo; this week.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {weeklyReview.needHelpTopics.map(t => (
                    <span key={t.topic} className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 font-semibold">
                      {t.topic}: {t.count} problem{t.count === 1 ? '' : 's'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Log Form Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 sm:p-8 shadow-2xl text-slate-100 animate-in fade-in zoom-in-95 max-h-[90dvh] overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="practice-log-title">
            <h3 id="practice-log-title" className="text-lg font-bold text-white">
              {editingLogId ? 'Edit Practice Log' : 'Save Practice Log'}
            </h3>
            <p className="text-xs text-slate-400">
              Problems do not need to be solved for practice to qualify (≥5 active minutes).
            </p>

            <form onSubmit={handleSaveLog} className="mt-5 space-y-4">
              <div>
                <label htmlFor="practice-problem-title" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Problem Title <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  id="practice-problem-title"
                  value={problemTitle}
                  onChange={(e) => setProblemTitle(e.target.value)}
                  placeholder="e.g. 1899A - Game with Integers"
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
                    {PLATFORMS.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} {p.syncSupported ? '⚡' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Topic / Algorithm
                  </label>
                  <select
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {TOPICS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Problem URL <span className="text-slate-500 font-normal">(Optional — auto-detects platform &amp; problem)</span>
                </label>
                <input
                  type="url"
                  value={problemUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProblemUrl(val);
                    if (val.trim()) {
                      const detected = detectPlatformFromUrl(val);
                      if (detected.platformId !== 'custom') {
                        setPlatform(detected.platformName);
                        if (!problemTitle && detected.extractedTitle) {
                          setProblemTitle(detected.extractedTitle);
                        }
                        if (detected.canonicalProblemId) {
                          setProblemIdentifier(detected.canonicalProblemId);
                        }
                      }
                    }
                  }}
                  placeholder="https://codeforces.com/problemset/problem/... or leetcode.com/problems/..."
                  maxLength={500}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Active Practice Minutes <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    required
                    value={activeMinutes}
                    onChange={(e) => setActiveMinutes(parseInt(e.target.value, 10) || 5)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">≥5 active minutes needed for streak qualification.</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Session Date
                  </label>
                  <input
                    type="date"
                    required
                    max={todayStr}
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProblemStatus)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="solved">Solved</option>
                    <option value="tried">Tried (Unsolved)</option>
                    <option value="need_help">Need Help</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Activity Type
                  </label>
                  <select
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value as ActivityType)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="problem_solving">Problem Solving</option>
                    <option value="code_review">Code Review</option>
                    <option value="concept_study">Concept Study</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Assistance
                  </label>
                  <select
                    value={assistance}
                    onChange={(e) => setAssistance(e.target.value as AssistanceLevel)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="independent">Independent</option>
                    <option value="hint_used">Hint Used</option>
                    <option value="solution_studied">Solution Studied</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Key Learnings &amp; Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="What algorithm or observation made the solution click? Any edge cases?"
                  maxLength={2000}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {saveError && <p role="alert" className="text-sm text-rose-400">{saveError}</p>}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95"
                >
                  {isSaving ? 'Saving...' : editingLogId ? 'Update Log' : 'Save Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-slate-100">
            <h4 className="text-base font-bold text-white">Delete Practice Log?</h4>
            <p className="mt-2 text-xs text-slate-400">
              This log will be removed from your records. Daily and weekly streaks will automatically be recalculated.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                onClick={() => setDeleteTargetId(null)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-bold text-white shadow-md transition active:scale-95"
              >
                Delete Log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
