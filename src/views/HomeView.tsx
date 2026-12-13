import React from 'react';
import { CalendarDays, Check, ChevronRight, Clock3, Code2, Flame, Play, Plus, Target, Trophy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useContests } from '../context/ContestContext';
import { usePractice } from '../context/PracticeContext';
import { getPresetDateBounds, getTodayInTimezone } from '../lib/timezoneDates';

interface DashboardProps {
  onNavigate: (tab: string) => void;
  onLogPractice: () => void;
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function HomeView({ onNavigate, onLogPractice }: DashboardProps) {
  const { userProfile } = useAuth();
  const { logs, loading, streaks, timer, startTimer } = usePractice();
  const { nextUpcomingContest, loading: contestsLoading } = useContests();
  const timezone = userProfile?.timezone || 'Asia/Dhaka';
  const today = getTodayInTimezone(timezone);
  const week = getPresetDateBounds('week', timezone);
  const weeklyMinutes = new Map<string, number>();
  for (const log of logs) {
    if (log.sessionDate < week.startDate || log.sessionDate > today) continue;
    weeklyMinutes.set(log.sessionDate, (weeklyMinutes.get(log.sessionDate) || 0) + log.activeMinutes);
  }
  const scale = Math.max(30, ...weeklyMinutes.values());
  const weekStart = Date.parse(`${week.startDate}T00:00:00Z`);
  const recentLogs = [...logs].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.timestamp - a.timestamp).slice(0, 4);
  const activeTimer = timer.isRunning || timer.accumulatedSeconds > 0;
  const dailyGoalComplete = streaks.isTodayQualifying === 1;
  const dateLabel = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: timezone }).format();
  const name = userProfile?.displayName?.trim().split(/\s+/)[0];
  const nextDate = nextUpcomingContest && new Intl.DateTimeFormat('en', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timezone, timeZoneName: 'short',
  }).format(new Date(nextUpcomingContest.startTime));

  return <div className="pulse-dashboard">
    <div className="pulse-page-intro">
      <div><p className="pulse-date"><CalendarDays size={15} />{dateLabel}</p><h1>{name ? `Welcome, ${name}` : 'Today'}</h1></div>
    </div>
    <div className="pulse-top-grid">
      <section className="pulse-hero" aria-labelledby="today-practice">
        <div className="pulse-hero-content">
          <div className="pulse-hero-label"><span className="pulse-hero-icon">{dailyGoalComplete ? <Check size={16} /> : <Clock3 size={16} />}</span> Today’s practice</div>
          <h2 id="today-practice">{dailyGoalComplete ? 'Daily goal complete' : 'Build your streak'}</h2>
          <p>{dailyGoalComplete ? `${formatDuration(streaks.todayMinutes)} logged today` : 'Log a session of at least 5 minutes.'}</p>
          <div className="pulse-hero-actions">
            <button type="button" className="pulse-button pulse-primary" onClick={() => {
              if (!activeTimer) startTimer();
              onNavigate('practice');
            }}><Play size={15} fill="currentColor" /> {activeTimer ? 'Open timer' : 'Start practice'}</button>
            <button type="button" className="pulse-button pulse-hero-secondary" onClick={onLogPractice}><Plus size={18} /> Log practice</button>
          </div>
        </div>
        <div className="pulse-hero-art" aria-hidden="true" />
      </section>
      <section className="pulse-panel pulse-week" aria-labelledby="week-goal">
        <div className="pulse-panel-head"><h2 id="week-goal"><Target size={18} /> Weekly goal</h2><span>Mon–Sun</span></div>
        {loading ? <p className="pulse-status">Loading practice activity…</p> : <>
          <div className="pulse-goal-number">{streaks.qualifyingDaysThisWeek}<span> / {streaks.weeklyTarget} days</span></div>
          <progress className="pulse-progress" aria-label="Weekly practice goal" max={Math.max(1, streaks.weeklyTarget)} value={Math.min(streaks.qualifyingDaysThisWeek, streaks.weeklyTarget)} />
          <ul className="pulse-week-chart" aria-label="Active practice minutes by day">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, index) => {
              const date = new Date(weekStart + index * 86_400_000).toISOString().slice(0, 10);
              const minutes = weeklyMinutes.get(date) || 0;
              return <li key={date} aria-current={date === today ? 'date' : undefined} aria-label={`${label}, ${minutes} minutes${date === today ? ', today' : ''}`} title={`${label}: ${minutes}m`}>
                <div className="pulse-chart-track" aria-hidden="true"><div style={{ height: `${Math.max(8, minutes / scale * 100)}%` }} /></div><span aria-hidden="true">{label}</span>
              </li>;
            })}
          </ul>
        </>}
      </section>
    </div>
    <section className="pulse-metrics" aria-label="Practice stats">
      {[
        { label: 'Daily streak', value: `${streaks.currentDailyStreak}d`, icon: Flame, tone: 'warm', detail: `Best ${streaks.bestDailyStreak}d` },
        { label: 'This week', value: formatDuration(streaks.thisWeekMinutes), icon: Clock3, tone: 'mint', detail: 'Active practice' },
        { label: 'Solved', value: streaks.thisWeekSolves, icon: Code2, tone: 'blue', detail: 'This week' },
      ].map(({ label, value, icon: Icon, tone, detail }) => <div key={label} className="pulse-metric">
        <div className={`pulse-metric-icon pulse-${tone}`}><Icon size={18} /></div>
        <div className="pulse-metric-text"><p>{label}</p><strong>{loading ? '—' : value}</strong><small>{detail}</small></div>
      </div>)}
    </section>
    <div className="pulse-bottom-grid">
      <section className="pulse-panel pulse-activity" aria-labelledby="recent-practice">
        <div className="pulse-panel-head"><h2 id="recent-practice"><Code2 size={18} /> Recent practice</h2><button type="button" className="pulse-link" onClick={() => onNavigate('practice')}>All logs <ChevronRight size={16} /></button></div>
        {loading ? <p className="pulse-status">Loading logs…</p> : recentLogs.length ? <ul>
          {recentLogs.map(log => <li key={log.id}>
            <span className="pulse-log-text"><strong>{log.problemTitle}</strong><small>{log.platform} · {formatDuration(log.activeMinutes)}</small></span>
            <span className={`pulse-log-status ${log.status === 'solved' ? 'is-solved' : ''}`}>{log.status === 'solved' ? 'Solved' : log.status === 'need_help' ? 'Needs review' : 'Attempted'}</span>
          </li>)}
        </ul> : <p className="pulse-status">No sessions logged yet.</p>}
      </section>
      <section className="pulse-panel pulse-contest" aria-labelledby="next-contest">
        <div className="pulse-panel-head"><h2 id="next-contest"><Trophy size={18} /> Next contest</h2></div>
        {contestsLoading ? <p className="pulse-status">Loading your contests…</p> : nextUpcomingContest ? <>
          <p className="pulse-contest-platform">{nextUpcomingContest.platform}</p>
          <h3>{nextUpcomingContest.name}</h3>
          <p className="pulse-status pulse-contest-time"><CalendarDays size={15} /> {nextDate} · {formatDuration(nextUpcomingContest.durationMinutes)}</p>
        </> : <p className="pulse-status">No upcoming contests saved.</p>}
        <button type="button" className="pulse-button pulse-secondary" onClick={() => onNavigate('contests')}>{nextUpcomingContest ? 'View contests' : 'Find contests'} <ChevronRight size={16} /></button>
      </section>
    </div>
  </div>;
}
