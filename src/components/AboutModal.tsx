import React from 'react';
import { CPPulseLogo } from './CPPulseLogo';
import { X, ShieldCheck, Heart, Code2 , Activity } from 'lucide-react';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-3xl border border-slate-700 bg-slate-850 p-6 sm:p-7 shadow-2xl space-y-5 text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 rounded-full p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-3 pt-2">
          <CPPulseLogo size="xl" showText={false} className="mx-auto" />
          <div>
            <h2 className="text-2xl font-extrabold text-white tracking-tight">CP Pulse</h2>
            <p className="text-xs text-slate-400">Competitive Programming Habit &amp; Multi-Platform Solves Tracker</p>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-center">
          <p className="text-xs font-semibold text-emerald-300 uppercase tracking-widest">Creator Credit</p>
          <p className="mt-1 text-base font-bold text-white tracking-tight">
            Created by MD. MAHADI HASAN FAHIM
          </p>
        </div>

        <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
          <div className="flex items-start gap-2.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>Dedicated habit discipline tracking requiring 5+ minutes of active session practice to secure each qualifying day.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Code2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>Counts the same problem only once across 30 online judges, including VJudge mirrors.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <span>Granular privacy tiers, zero-email anonymous username authentication, and private practice logs.</span>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span>Version 2.4.0</span>
          <span>CP Pulse Platform</span>
        </div>
      </div>
    </div>
  );
};
