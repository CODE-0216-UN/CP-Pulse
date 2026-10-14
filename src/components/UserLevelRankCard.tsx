import React, { useState } from 'react';
import { UserProfile, UserSummary } from '../types';
import { calculateLevelFromXp, getCumulativeXpForLevel } from '../lib/xpEngine';
import { Trophy, HelpCircle, Flame, Target, Award, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';

interface UserLevelRankCardProps {
  userProfile?: UserProfile | null;
  summary?: UserSummary | null;
}

export const UserLevelRankCard: React.FC<UserLevelRankCardProps> = ({ userProfile, summary }) => {
  const [showHowXpWorks, setShowHowXpWorks] = useState(false);

  const totalXp = Number(userProfile?.totalXp ?? summary?.totalXp ?? 0);
  const levelInfo = calculateLevelFromXp(totalXp);
  const ranks = userProfile?.ranks || summary?.ranks || {};

  const solvesXp = userProfile?.xpBreakdown?.solvesXp ?? summary?.xpBreakdown?.solvesXp ?? 0;
  const habitXp = userProfile?.xpBreakdown?.practiceHabitXp ?? summary?.xpBreakdown?.practiceHabitXp ?? 0;
  const contestXp = userProfile?.xpBreakdown?.contestXp ?? summary?.xpBreakdown?.contestXp ?? 0;
  const competitiveXp = solvesXp + contestXp;

  const currentLevelStartXp = getCumulativeXpForLevel(levelInfo.level);
  const isMaxLevel = levelInfo.level >= 999;
  const isCfVerified = userProfile?.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified';

  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-6 shadow-xl">
      {/* Top Banner: Level & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-indigo-600 shadow-md shadow-emerald-950/40 text-white font-black text-xl">
            Lv.{levelInfo.level}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xl font-extrabold text-white tracking-tight">
                {levelInfo.title}
              </h3>
              {isMaxLevel && (
                <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-500/30">
                  MAX LEVEL
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
              <span>CP Pulse Level Curve (Lv. 0–999)</span>
              <span>&bull;</span>
              <span className="text-emerald-400 font-semibold">{totalXp.toLocaleString()} Total XP</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowHowXpWorks(!showHowXpWorks)}
          className="flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-750 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
        >
          <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>How XP Works</span>
          {showHowXpWorks ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Level Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">
            {isMaxLevel ? (
              <span className="font-semibold text-amber-400">Maximum Level 999 Reached</span>
            ) : (
              <>
                Level Progress: <strong className="text-white">{levelInfo.xpInCurrentLevel}</strong> / {levelInfo.xpRequiredForNextLevel} XP
              </>
            )}
          </span>
          <span className="font-bold text-emerald-400">{levelInfo.levelProgressPercent}%</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800 p-0.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-indigo-500 transition-all duration-500"
            style={{ width: `${levelInfo.levelProgressPercent}%` }}
          />
        </div>
        {!isMaxLevel && (
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Current: Lv.{levelInfo.level}</span>
            <span>Next: Lv.{levelInfo.level + 1} ({levelInfo.xpRequiredForNextLevel - levelInfo.xpInCurrentLevel} XP to level up)</span>
          </div>
        )}
      </div>

      {/* The 4 Competitive Platform Ranks */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Platform Rankings
            </h4>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">Asia/Dhaka Standardized</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Global Rank */}
          <div className="rounded-2xl border border-slate-800 bg-slate-850/80 p-3.5 space-y-1">
            <span className="text-[10px] font-semibold text-slate-400 block uppercase tracking-wider">
              Global Rank
            </span>
            <div className="text-xl font-black text-amber-400">
              {ranks.overall && ranks.overall !== 'Unranked' ? `#${ranks.overall}` : 'Unranked'}
            </div>
            <p className="text-[10px] text-slate-500">Competitive XP</p>
          </div>

          {/* Friends Rank */}
          <div className="rounded-2xl border border-slate-800 bg-slate-850/80 p-3.5 space-y-1">
            <span className="text-[10px] font-semibold text-slate-400 block uppercase tracking-wider">
              Friends Rank
            </span>
            <div className="text-xl font-black text-emerald-400">
              {ranks.friends && ranks.friends !== 'Unranked' ? `#${ranks.friends}` : 'Unranked'}
            </div>
            <p className="text-[10px] text-slate-500">Among friends</p>
          </div>

          {/* Solving Rank (All Time & Monthly) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-850/80 p-3.5 space-y-1">
            <span className="text-[10px] font-semibold text-slate-400 block uppercase tracking-wider">
              Solving Rank
            </span>
            <div className="text-xl font-black text-teal-400">
              {ranks.solving && ranks.solving !== 'Unranked' ? `#${ranks.solving}` : 'Unranked'}
            </div>
            <p className="text-[10px] text-slate-500">
              {ranks.solvingMonthly && ranks.solvingMonthly !== 'Unranked' ? `Monthly #${ranks.solvingMonthly}` : 'Verified solves'}
            </p>
          </div>

          {/* Contest Rank */}
          <div className="rounded-2xl border border-slate-800 bg-slate-850/80 p-3.5 space-y-1">
            <span className="text-[10px] font-semibold text-slate-400 block uppercase tracking-wider">
              Contest Rank
            </span>
            <div className="text-xl font-black text-indigo-400">
              {ranks.contest && ranks.contest !== 'Unranked' ? `#${ranks.contest}` : 'Unranked'}
            </div>
            <p className="text-[10px] text-slate-500">Authentic rated rounds</p>
          </div>
        </div>
      </div>

      {/* XP Breakdown Grid */}
      <div className="space-y-3 pt-2 border-t border-slate-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          XP Ledger Breakdown
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-800/80 bg-slate-850/50 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Verified Solves XP</span>
              <Target className="w-3.5 h-3.5 text-teal-400" />
            </div>
            <span className="text-lg font-bold text-white">{solvesXp.toLocaleString()} XP</span>
            <p className="text-[10px] text-slate-500">50–170 XP per unique verified solve</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-850/50 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Habit Consistency XP</span>
              <Flame className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <span className="text-lg font-bold text-white">{habitXp.toLocaleString()} XP</span>
            <p className="text-[10px] text-slate-500">20 XP / qualifying practice day (Personal Level)</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-850/50 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Rated Contests XP</span>
              <Award className="w-3.5 h-3.5 text-indigo-400" />
            </div>
            <span className="text-lg font-bold text-white">{contestXp.toLocaleString()} XP</span>
            <p className="text-[10px] text-slate-500">100 XP per authentic rated contest</p>
          </div>
        </div>
      </div>

      {/* Explanatory Guide: How XP Works & Codeforces Rank vs CP Pulse Rank */}
      {showHowXpWorks && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-5 space-y-3.5 text-xs text-slate-300 leading-relaxed animate-in fade-in">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>How CP Pulse XP &amp; Honest Rankings Work</span>
          </h4>

          <div className="space-y-2">
            <p>
              <strong>1. Codeforces Rank vs CP Pulse Rank:</strong> Your Codeforces rank (e.g., <em>Specialist</em>, <em>Expert</em>) measures official Codeforces rating from live rounds. In contrast, <strong>CP Pulse Rank</strong> is an authentic platform-wide ranking measuring consistency, unique solved problems, and verified contest participation.
            </p>
            <p>
              <strong>2. Unverified Handles Give 0 Competitive XP:</strong> Entering a public handle (like <code>tourist</code>) only validates that the profile exists publicly. Until ownership is verified via your profile token challenge, an account receives <strong>0 competitive XP</strong>, 0 initial level, and is <strong>Unranked</strong> in Solving and Contest rankings.
            </p>
            <p>
              <strong>3. Personal Level vs Competitive Ranks:</strong> Practice habit XP rewards daily discipline (&ge; 5 active minutes + 1 log) and contributes to your Personal Level (Lv. 0–999). However, competitive Global, Solving, and Contest ranks use <strong>only verified unique solves and authentic contest participation</strong> to ensure fair competitive leaderboards.
            </p>
            <p>
              <strong>4. Single Solve Rule:</strong> A unique problem grants solve XP exactly once across Codeforces, VJudge mirrors, manual logs, resyncs, and migrations.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
