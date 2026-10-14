import React, { useState, useMemo } from 'react';
import { CodeforcesSubmission } from '../types';
import { ExternalLink, Search, Filter, Clock, CheckCircle2, XCircle, AlertTriangle, FileCode, Info } from 'lucide-react';

interface CodeforcesSubmissionsTableProps {
  submissions: CodeforcesSubmission[];
  handle: string;
}

export const CodeforcesSubmissionsTable: React.FC<CodeforcesSubmissionsTableProps> = ({
  submissions,
  handle
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVerdict, setSelectedVerdict] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  // Filtered submissions
  const filtered = useMemo(() => {
    return submissions.filter(sub => {
      // Verdict filter
      if (selectedVerdict !== 'ALL') {
        if (selectedVerdict === 'OK' && sub.verdict !== 'OK') return false;
        if (selectedVerdict === 'WA' && sub.verdict !== 'WRONG_ANSWER') return false;
        if (selectedVerdict === 'TLE' && sub.verdict !== 'TIME_LIMIT_EXCEEDED') return false;
        if (selectedVerdict === 'OTHER' && (sub.verdict === 'OK' || sub.verdict === 'WRONG_ANSWER' || sub.verdict === 'TIME_LIMIT_EXCEEDED')) return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const pName = (sub.problem.name || '').toLowerCase();
        const pIndex = (sub.problem.index || '').toLowerCase();
        const cId = String(sub.problem.contestId || '');
        const lang = (sub.programmingLanguage || '').toLowerCase();
        const tags = (sub.problem.tags || []).join(' ').toLowerCase();

        return pName.includes(q) || pIndex.includes(q) || cId.includes(q) || lang.includes(q) || tags.includes(q);
      }

      return true;
    });
  }, [submissions, selectedVerdict, searchQuery]);

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const getVerdictBadge = (verdict?: string) => {
    if (verdict === 'OK') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-400 border border-emerald-500/20">
          <CheckCircle2 className="w-3 h-3" />
          Accepted
        </span>
      );
    }
    if (verdict === 'WRONG_ANSWER') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-0.5 text-[11px] font-bold text-rose-400 border border-rose-500/20">
          <XCircle className="w-3 h-3" />
          Wrong Answer
        </span>
      );
    }
    if (verdict === 'TIME_LIMIT_EXCEEDED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-400 border border-amber-500/20">
          <Clock className="w-3 h-3" />
          Time Limit Exceeded
        </span>
      );
    }
    if (verdict === 'MEMORY_LIMIT_EXCEEDED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/10 px-2 py-0.5 text-[11px] font-bold text-purple-400 border border-purple-500/20">
          Memory Limit Exceeded
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300 border border-slate-700">
        {verdict || 'Other'}
      </span>
    );
  };

  const getProblemUrl = (sub: CodeforcesSubmission) => {
    if (sub.problem.contestId) {
      return `https://codeforces.com/contest/${sub.problem.contestId}/problem/${sub.problem.index}`;
    }
    return `https://codeforces.com/problemset/problem/${sub.contestId}/${sub.problem.index}`;
  };

  const getSubmissionUrl = (sub: CodeforcesSubmission) => {
    if (sub.contestId) {
      return `https://codeforces.com/contest/${sub.contestId}/submission/${sub.id}`;
    }
    return `https://codeforces.com/submission/${sub.id}`;
  };

  return (
    <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
      {/* Notice header */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-800 bg-slate-850/60 p-3.5 text-xs text-slate-400">
        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <span className="font-bold text-white">Public Codeforces Submissions for {handle}:</span>{' '}
          Displays official public submission metadata. Multiple submissions can belong to a single problem. Source code is not hosted or stored within CP Pulse.
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by problem name, index (e.g. 1899A), tag, language..."
            className="w-full rounded-xl border border-slate-800 bg-slate-850 pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-850 p-1 border border-slate-800 self-start sm:self-auto flex-wrap">
          {(['ALL', 'OK', 'WA', 'TLE', 'OTHER'] as const).map(v => (
            <button
              key={v}
              onClick={() => {
                setSelectedVerdict(v);
                setCurrentPage(1);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                selectedVerdict === v
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {v === 'OK' ? 'Accepted' : v === 'WA' ? 'Wrong Answer' : v === 'TLE' ? 'TLE' : v === 'ALL' ? 'All Verdicts' : 'Other'}
            </button>
          ))}
        </div>
      </div>

      {/* Submissions Table / Cards */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-850/80 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <th className="py-3 px-4">When</th>
              <th className="py-3 px-4">Problem</th>
              <th className="py-3 px-4">Rating & Tags</th>
              <th className="py-3 px-4">Verdict</th>
              <th className="py-3 px-4">Time / Memory</th>
              <th className="py-3 px-4 text-right">Links</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                  No submissions matched your search or verdict filter.
                </td>
              </tr>
            ) : (
              paginated.map((sub) => {
                const subDate = new Date(sub.creationTimeSeconds * 1000);
                const probId = `${sub.problem.contestId || ''}${sub.problem.index}`;
                return (
                  <tr key={sub.id} className="hover:bg-slate-850/40 transition">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-400">
                      <div>{subDate.toLocaleDateString()}</div>
                      <div className="text-[10px] text-slate-500">{subDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <span className="text-emerald-400 font-mono text-[11px] font-bold">{probId}</span>
                        <span>{sub.problem.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                        {sub.programmingLanguage}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1 flex-wrap">
                        {sub.problem.rating ? (
                          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-400 border border-slate-700">
                            ★ {sub.problem.rating}
                          </span>
                        ) : null}
                        {(sub.problem.tags || []).slice(0, 2).map(tag => (
                          <span key={tag} className="rounded-md bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400 border border-slate-800">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      {getVerdictBadge(sub.verdict)}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-slate-400 text-[11px] font-mono">
                      <span>{sub.timeConsumedMillis} ms</span>
                      <span className="text-slate-600 mx-1">/</span>
                      <span>{Math.round(sub.memoryConsumedBytes / 1024)} KB</span>
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <a
                          href={getProblemUrl(sub)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg p-1 text-slate-400 hover:text-emerald-400 hover:bg-slate-800 transition"
                          title="Open Codeforces problem statement"
                        >
                          <FileCode className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={getSubmissionUrl(sub)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition"
                          title="View public submission on Codeforces"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
          <div>
            Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} submissions
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="rounded-lg border border-slate-700 bg-slate-850 px-3 py-1.5 text-xs text-slate-300 hover:text-white disabled:opacity-40 transition"
            >
              Previous
            </button>
            <span className="px-2 font-semibold text-slate-300">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="rounded-lg border border-slate-700 bg-slate-850 px-3 py-1.5 text-xs text-slate-300 hover:text-white disabled:opacity-40 transition"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
