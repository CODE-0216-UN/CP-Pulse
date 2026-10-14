import React from 'react';

export const ShimmerBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`bg-slate-800/60 rounded-xl motion-safe:animate-pulse ${className}`}
    role="status"
    aria-label="Loading..."
  />
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6 w-full animate-in fade-in duration-200" aria-busy="true" aria-label="Loading dashboard statistics">
    {/* Top metric cards */}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
          <div className="flex justify-between items-center">
            <ShimmerBlock className="h-3 w-20" />
            <ShimmerBlock className="h-6 w-6 rounded-lg" />
          </div>
          <ShimmerBlock className="h-7 w-28" />
          <ShimmerBlock className="h-2.5 w-16" />
        </div>
      ))}
    </div>

    {/* Platform breakdown bar skeleton */}
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
      <div className="flex justify-between items-center">
        <ShimmerBlock className="h-4 w-36" />
        <ShimmerBlock className="h-4 w-24" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <ShimmerBlock key={i} className="h-14 rounded-xl" />
        ))}
      </div>
    </div>

    {/* Heatmap skeleton */}
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
      <ShimmerBlock className="h-4 w-40" />
      <ShimmerBlock className="h-28 w-full rounded-xl" />
    </div>

    {/* Recent solves list skeleton */}
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
      <ShimmerBlock className="h-4 w-32" />
      <div className="space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-slate-800/80 bg-slate-850/50">
            <div className="space-y-1.5 flex-1">
              <ShimmerBlock className="h-3.5 w-1/3" />
              <ShimmerBlock className="h-2.5 w-1/4" />
            </div>
            <ShimmerBlock className="h-5 w-16 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const ProfileSkeleton: React.FC = () => (
  <div className="space-y-6 w-full" aria-busy="true" aria-label="Loading profile">
    <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
      <div className="flex items-center gap-4">
        <ShimmerBlock className="h-20 w-20 rounded-2xl shrink-0" />
        <div className="space-y-2 flex-1">
          <ShimmerBlock className="h-5 w-40" />
          <ShimmerBlock className="h-3.5 w-24" />
          <ShimmerBlock className="h-3 w-56" />
        </div>
      </div>
    </div>

    {/* Linked Accounts skeleton */}
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
      <ShimmerBlock className="h-4 w-32" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[1, 2].map((i) => (
          <ShimmerBlock key={i} className="h-16 rounded-xl" />
        ))}
      </div>
    </div>

    {/* Codeforces chart skeleton */}
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
      <ShimmerBlock className="h-4 w-44" />
      <ShimmerBlock className="h-48 w-full rounded-xl" />
    </div>
  </div>
);

export const LeaderboardSkeleton: React.FC = () => (
  <div className="space-y-3 w-full" aria-busy="true" aria-label="Loading leaderboard">
    {[1, 2, 3, 4, 5, 6, 7].map((i) => (
      <div key={i} className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="flex items-center gap-3 flex-1">
          <ShimmerBlock className="h-6 w-6 rounded-full shrink-0" />
          <ShimmerBlock className="h-9 w-9 rounded-xl shrink-0" />
          <div className="space-y-1.5 flex-1">
            <ShimmerBlock className="h-3.5 w-32" />
            <ShimmerBlock className="h-2.5 w-20" />
          </div>
        </div>
        <ShimmerBlock className="h-6 w-14 rounded-lg" />
      </div>
    ))}
  </div>
);

export const ComparisonSkeleton: React.FC = () => (
  <div className="space-y-6 w-full" aria-busy="true" aria-label="Loading comparison data">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {[1, 2].map((i) => (
        <div key={i} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center gap-3">
            <ShimmerBlock className="h-12 w-12 rounded-xl" />
            <div className="space-y-1.5 flex-1">
              <ShimmerBlock className="h-4 w-32" />
              <ShimmerBlock className="h-3 w-20" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2">
            {[1, 2, 3].map((j) => (
              <ShimmerBlock key={j} className="h-14 rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </div>

    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
      <ShimmerBlock className="h-4 w-48" />
      <ShimmerBlock className="h-40 w-full rounded-xl" />
    </div>
  </div>
);

export const ContestSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full" aria-busy="true" aria-label="Loading contests">
    {[1, 2, 3, 4].map((i) => (
      <div key={i} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <div className="flex justify-between items-start">
          <ShimmerBlock className="h-4 w-20 rounded-md" />
          <ShimmerBlock className="h-3 w-16" />
        </div>
        <ShimmerBlock className="h-5 w-3/4" />
        <div className="flex items-center gap-4 pt-2">
          <ShimmerBlock className="h-3.5 w-24" />
          <ShimmerBlock className="h-3.5 w-20" />
        </div>
        <ShimmerBlock className="h-9 w-full rounded-xl pt-2" />
      </div>
    ))}
  </div>
);

export const SubmissionsSkeleton: React.FC = () => (
  <div className="space-y-2 w-full" aria-busy="true" aria-label="Loading submissions">
    {[1, 2, 3, 4, 5, 6].map((i) => (
      <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-slate-800/80 bg-slate-900/40">
        <div className="space-y-1.5 flex-1">
          <ShimmerBlock className="h-3.5 w-2/5" />
          <ShimmerBlock className="h-2.5 w-1/4" />
        </div>
        <div className="flex items-center gap-2">
          <ShimmerBlock className="h-5 w-16 rounded-md" />
          <ShimmerBlock className="h-5 w-12 rounded-md" />
        </div>
      </div>
    ))}
  </div>
);
