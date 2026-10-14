import { adminDb } from './firebaseAdmin';
import { UserProfile, PracticeLog, Contest, SolvedProblemRecord, UserSummary } from '../types';
import PDFDocument from 'pdfkit';

/**
 * Generates authenticated, sanitized JSON backup of user data.
 * Strictly excludes credentials, password hashes, salts, recovery codes, auth secrets,
 * device tokens, and other users' private data.
 */
export async function generateUserJsonBackup(userId: string): Promise<Record<string, any>> {
  const [userDoc, summaryDoc, logsSnap, contestsSnap, solvesSnap, xpSnap] = await Promise.all([
    adminDb.collection('users').doc(userId).get(),
    adminDb.collection('userSummaries').doc(userId).get(),
    adminDb.collection('practiceLogs').where('userId', '==', userId).get(),
    adminDb.collection('contests').where('userId', '==', userId).get(),
    adminDb.collection('solvedProblems').where('userId', '==', userId).get(),
    adminDb.collection('xpLedger').where('userId', '==', userId).where('status', '==', 'active').get()
  ]);

  if (!userDoc.exists) {
    throw new Error('User not found.');
  }

  const rawUser = userDoc.data() as UserProfile;

  // Sanitize user profile: exclude internal sensitive auth hashes or private secrets
  const sanitizedProfile = {
    userId: rawUser.userId,
    username: rawUser.username,
    displayName: rawUser.displayName,
    avatarUrl: rawUser.avatarUrl,
    codeforcesHandle: rawUser.codeforcesHandle,
    university: rawUser.university || '',
    department: rawUser.department || '',
    bio: rawUser.bio || '',
    timezone: rawUser.timezone,
    weeklyTarget: rawUser.weeklyTarget,
    totalUniqueSolves: rawUser.totalUniqueSolves || 0,
    totalXp: rawUser.totalXp || 0,
    level: rawUser.level || 0,
    title: rawUser.title || 'Newcomer',
    xpBreakdown: rawUser.xpBreakdown || { solvesXp: 0, practiceHabitXp: 0, contestXp: 0 },
    ranks: rawUser.ranks || { overall: 'Unranked', friends: 'Unranked', solving: 'Unranked', contest: 'Unranked' },
    linkedAccounts: rawUser.linkedAccounts || {},
    createdAt: rawUser.createdAt,
    updatedAt: rawUser.updatedAt
  };

  const logs = logsSnap.docs.map((d) => {
    const data = d.data() as any;
    return {
      id: d.id,
      problemTitle: data.problemTitle,
      problemUrl: data.problemUrl,
      platform: data.platform,
      problemIdentifier: data.problemIdentifier,
      topic: data.topic,
      activityType: data.activityType,
      status: data.status,
      assistance: data.assistance,
      notes: data.notes,
      activeMinutes: data.activeMinutes || data.durationMinutes || 0,
      sessionDate: data.sessionDate || data.date,
      date: data.date || data.sessionDate,
      solvedAt: data.solvedAt || data.createdAt,
      createdAt: data.createdAt
    };
  });

  const contests = contestsSnap.docs.map((d) => {
    const data = d.data() as any;
    return {
      id: d.id,
      name: data.name,
      platform: data.platform,
      startTimeSeconds: data.startTimeSeconds || (data.startTime ? Math.floor(new Date(data.startTime).getTime() / 1000) : 0),
      durationSeconds: data.durationSeconds || (data.durationMinutes ? data.durationMinutes * 60 : 0),
      registrationStatus: data.registrationStatus,
      participated: data.participated,
      rank: data.rank,
      url: data.url,
      updatedAt: data.updatedAt
    };
  });

  const solvedProblems = solvesSnap.docs.map((d) => {
    const data = d.data() as SolvedProblemRecord;
    return {
      id: d.id,
      canonicalProblemId: data.canonicalProblemId,
      platformId: data.platformId,
      problemTitle: data.problemTitle,
      rating: data.rating,
      tags: data.tags,
      source: data.source,
      verified: data.verified,
      firstSolvedAt: data.firstSolvedAt,
      importedSubmissionsCount: data.importedSubmissionIds?.length || 0,
      manualLogsCount: data.manualPracticeLogIds?.length || 0
    };
  });

  const xpEntries = xpSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      eventType: data.eventType,
      canonicalSourceId: data.canonicalSourceId,
      xpAmount: data.xpAmount,
      provenance: data.provenance,
      activityTimestamp: data.activityTimestamp,
      awardedAt: data.awardedAt
    };
  });

  return {
    schemaVersion: '1.0.0',
    app: 'CP Pulse',
    exportedAt: new Date().toISOString(),
    user: sanitizedProfile,
    summary: summaryDoc.exists ? summaryDoc.data() : null,
    practiceLogs: logs,
    contests,
    solvedProblems,
    xpLedger: xpEntries
  };
}

/**
 * Generates an authenticated, paginated, human-readable PDF report using PDFKit.
 * Features:
 * - Proper %PDF magic header
 * - CP Pulse branding (#0A2540 navy / #00B4D8 teal)
 * - Complete summary (Level, Title, Total XP, Breakdown, Ranks, Streaks)
 * - Partial Codeforces history warning if truncated
 * - Contest participation history table
 * - Practice sessions history table
 * - Solved problems table with multi-page pagination (not limited to 10!)
 * - Page X of Y footers
 */
export async function generateUserPdfReport(userId: string): Promise<Buffer> {
  const backup = await generateUserJsonBackup(userId);
  const u = backup.user;
  const s = backup.summary || ({} as UserSummary);
  const ranks = u.ranks || {};

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `CP Pulse Progress Report - ${u.username}`,
        Author: 'CP Pulse',
        Subject: 'Competitive Programming Habit & Performance Report'
      }
    });

    const buffers: Buffer[] = [];
    doc.on('data', buffers.push.bind(buffers));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    let y = 40;

    const checkPageBreak = (neededHeight: number) => {
      if (y + neededHeight > 760) {
        doc.addPage();
        y = 40;
      }
    };

    // Header banner
    doc.rect(40, y, 515, 60).fill('#0A2540');
    doc.fillColor('#FFFFFF').fontSize(20).font('Helvetica-Bold').text('CP PULSE', 55, y + 14);
    doc.fillColor('#00B4D8').fontSize(9).font('Helvetica-Bold').text('COMPETITIVE PROGRAMMING HABIT TRACKER', 55, y + 38);

    doc.fillColor('#FFFFFF').fontSize(10).font('Helvetica').text(`User: @${u.username}`, 360, y + 16, { align: 'right', width: 180 });
    doc.fillColor('#94A3B8').fontSize(8).font('Helvetica').text(`Date: ${new Date().toISOString().slice(0, 10)}`, 360, y + 34, { align: 'right', width: 180 });
    y += 75;

    // Profile & Level Summary Card
    doc.rect(40, y, 515, 80).fill('#F8FAFC');
    doc.rect(40, y, 515, 80).stroke('#E2E8F0');

    doc.fillColor('#0F172A').fontSize(14).font('Helvetica-Bold').text(u.displayName || u.username, 55, y + 12);
    doc.fillColor('#64748B').fontSize(9).font('Helvetica').text(`@${u.username}  •  Timezone: ${u.timezone || 'Asia/Dhaka'}`, 55, y + 30);
    if (u.university) {
      doc.text(`University: ${u.university} ${u.department ? `(${u.department})` : ''}`, 55, y + 44);
    }

    const isCfVerified = u.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified';
    doc.fillColor(isCfVerified ? '#059669' : '#D97706').fontSize(9).font('Helvetica-Bold');
    doc.text(
      `Codeforces: ${u.codeforcesHandle || 'None'} (${isCfVerified ? 'Verified Owner' : 'Unverified Public'})`,
      55,
      y + 60
    );

    // Level Badge (Right side of summary)
    doc.rect(420, y + 10, 120, 60).fill('#0A2540');
    doc.fillColor('#00B4D8').fontSize(10).font('Helvetica-Bold').text(`LEVEL ${u.level ?? 0}`, 420, y + 20, { align: 'center', width: 120 });
    doc.fillColor('#FFFFFF').fontSize(12).font('Helvetica-Bold').text(u.title || 'Newcomer', 420, y + 35, { align: 'center', width: 120 });
    doc.fillColor('#94A3B8').fontSize(8).font('Helvetica').text(`${(u.totalXp || 0).toLocaleString()} Total XP`, 420, y + 52, { align: 'center', width: 120 });
    y += 95;

    // Partial History Warning if truncated
    const isPartialHistory = u.linkedAccounts?.codeforces?.historyCoverage === 'partial_truncated' || ranks.solvingRankStatus === 'partial_history';
    if (isPartialHistory) {
      doc.rect(40, y, 515, 28).fill('#FEF3C7');
      doc.rect(40, y, 515, 28).stroke('#FCD34D');
      doc.fillColor('#92400E').fontSize(8).font('Helvetica-Bold').text(
        'NOTICE: Your Codeforces history is incomplete (>5,000 submissions), so lifetime solving rank is temporarily unavailable.',
        50,
        y + 8,
        { width: 495 }
      );
      y += 36;
    }

    // Four Competitive Ranks Grid
    checkPageBreak(75);
    doc.fillColor('#0A2540').fontSize(12).font('Helvetica-Bold').text('Platform Competition Ranks', 40, y);
    doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(40, y + 15).lineTo(555, y + 15).stroke();
    y += 22;

    const rankCards = [
      { label: 'GLOBAL RANK', val: ranks.overall !== 'Unranked' && ranks.overall ? `#${ranks.overall}` : 'Unranked', sub: 'Competitive XP' },
      { label: 'FRIENDS RANK', val: ranks.friends !== 'Unranked' && ranks.friends ? `#${ranks.friends}` : 'Unranked', sub: 'Mutual Cohort' },
      { label: 'SOLVING RANK', val: ranks.solving !== 'Unranked' && ranks.solving ? `#${ranks.solving}` : 'Unranked', sub: isPartialHistory ? 'Partial History' : 'Verified Solves' },
      { label: 'CONTEST RANK', val: ranks.contest !== 'Unranked' && ranks.contest ? `#${ranks.contest}` : 'Unranked', sub: 'Rated Contests' }
    ];

    rankCards.forEach((rc, i) => {
      const rx = 40 + i * 132;
      doc.rect(rx, y, 122, 45).fill('#F8FAFC');
      doc.rect(rx, y, 122, 45).stroke('#E2E8F0');
      doc.fillColor('#64748B').fontSize(7).font('Helvetica-Bold').text(rc.label, rx + 8, y + 6);
      doc.fillColor('#0A2540').fontSize(13).font('Helvetica-Bold').text(rc.val, rx + 8, y + 17);
      doc.fillColor('#94A3B8').fontSize(7).font('Helvetica').text(rc.sub, rx + 8, y + 33);
    });
    y += 55;

    // XP Breakdown & Habit Consistency
    checkPageBreak(85);
    doc.fillColor('#0A2540').fontSize(12).font('Helvetica-Bold').text('XP Ledger & Habit Rhythm', 40, y);
    doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(40, y + 15).lineTo(555, y + 15).stroke();
    y += 22;

    const xpB = u.xpBreakdown || { solvesXp: 0, practiceHabitXp: 0, contestXp: 0 };
    doc.fillColor('#1E293B').fontSize(9).font('Helvetica');
    doc.text(`• Verified Solves XP: ${(xpB.solvesXp || 0).toLocaleString()} XP (Verified unique problem solves)`, 45, y);
    doc.text(`• Consistency Habit XP: ${(xpB.practiceHabitXp || 0).toLocaleString()} XP (20 XP / qualifying practice day; Personal Level)`, 45, y + 14);
    doc.text(`• Rated Contests XP: ${(xpB.contestXp || 0).toLocaleString()} XP (100 XP / authentic rated round)`, 45, y + 28);

    doc.text(`• Current Daily Streak: ${s.currentDailyStreak || 0} days  (Best: ${s.bestDailyStreak || 0} days)`, 320, y);
    doc.text(`• Current Weekly Streak: ${s.currentWeeklyStreak || 0} weeks`, 320, y + 14);
    doc.text(`• Weekly Target: ${s.thisWeekQualifyingDays || 0} of ${u.weeklyTarget || 4} qualifying days`, 320, y + 28);
    y += 50;

    // Contest Participation History (Full History, Paginated)
    if (backup.contests.length > 0) {
      checkPageBreak(60);
      doc.fillColor('#0A2540').fontSize(12).font('Helvetica-Bold').text(`Contest History (${backup.contests.length})`, 40, y);
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(40, y + 15).lineTo(555, y + 15).stroke();
      y += 22;

      const renderContestHeader = () => {
        doc.fillColor('#64748B').fontSize(8).font('Helvetica-Bold');
        doc.text('CONTEST NAME', 45, y);
        doc.text('PLATFORM', 360, y);
        doc.text('STATUS', 440, y);
        doc.text('RANK', 500, y);
        y += 14;
        doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(45, y).lineTo(550, y).stroke();
        y += 6;
      };

      renderContestHeader();

      for (const c of backup.contests) {
        if (y + 16 > 760) {
          doc.addPage();
          y = 40;
          doc.fillColor('#0A2540').fontSize(10).font('Helvetica-Bold').text('Contest History (Continued)', 40, y);
          y += 18;
          renderContestHeader();
        }
        doc.fillColor('#1E293B').fontSize(8).font('Helvetica');
        doc.text(String(c.name || 'Contest').slice(0, 52), 45, y);
        doc.text(String(c.platform || 'codeforces').toUpperCase(), 360, y);
        doc.text(c.participated ? 'PARTICIPATED' : 'REGISTERED', 440, y);
        doc.text(c.rank ? `#${c.rank}` : '—', 500, y);
        y += 14;
      }
      y += 10;
    }

    // Practice Sessions History (Full History, Paginated)
    if (backup.practiceLogs.length > 0) {
      checkPageBreak(60);
      doc.fillColor('#0A2540').fontSize(12).font('Helvetica-Bold').text(`Practice History (${backup.practiceLogs.length})`, 40, y);
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(40, y + 15).lineTo(555, y + 15).stroke();
      y += 22;

      const renderLogsHeader = () => {
        doc.fillColor('#64748B').fontSize(8).font('Helvetica-Bold');
        doc.text('DATE', 45, y);
        doc.text('PROBLEM', 115, y);
        doc.text('PLATFORM', 360, y);
        doc.text('MINUTES', 440, y);
        doc.text('STATUS', 500, y);
        y += 14;
        doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(45, y).lineTo(550, y).stroke();
        y += 6;
      };

      renderLogsHeader();

      for (const log of backup.practiceLogs) {
        if (y + 16 > 760) {
          doc.addPage();
          y = 40;
          doc.fillColor('#0A2540').fontSize(10).font('Helvetica-Bold').text('Practice History (Continued)', 40, y);
          y += 18;
          renderLogsHeader();
        }
        doc.fillColor('#1E293B').fontSize(8).font('Helvetica');
        doc.text(String(log.sessionDate || log.date || '').slice(0, 10), 45, y);
        doc.text(String(log.problemTitle || log.problemIdentifier || 'Practice Problem').slice(0, 42), 115, y);
        doc.text(String(log.platform || 'custom').toUpperCase(), 360, y);
        doc.text(`${log.activeMinutes || 0}m`, 440, y);
        doc.text(String(log.status || 'solved').toUpperCase(), 500, y);
        y += 14;
      }
      y += 10;
    }

    // Full Paginated Solved Problems Table
    const solves = backup.solvedProblems;
    checkPageBreak(70);
    doc.fillColor('#0A2540').fontSize(12).font('Helvetica-Bold').text(`Verified Unique Solved Problems (${solves.length})`, 40, y);
    doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(40, y + 15).lineTo(555, y + 15).stroke();
    y += 22;

    if (solves.length === 0) {
      doc.fillColor('#64748B').fontSize(9).font('Helvetica-Oblique').text('No verified problems logged or imported yet.', 45, y);
      y += 20;
    } else {
      const renderSolvedHeader = () => {
        doc.fillColor('#64748B').fontSize(8).font('Helvetica-Bold');
        doc.text('PROBLEM', 45, y);
        doc.text('PLATFORM', 320, y);
        doc.text('RATING', 400, y);
        doc.text('SOURCE', 460, y);
        doc.text('VERIFIED', 510, y);
        y += 14;
        doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(45, y).lineTo(550, y).stroke();
        y += 6;
      };

      renderSolvedHeader();

      for (let i = 0; i < solves.length; i++) {
        if (y + 16 > 760) {
          doc.addPage();
          y = 40;
          doc.fillColor('#0A2540').fontSize(10).font('Helvetica-Bold').text(`Verified Unique Solved Problems (Continued)`, 40, y);
          y += 18;
          renderSolvedHeader();
        }

        const item = solves[i];
        doc.fillColor('#1E293B').fontSize(8).font('Helvetica');
        doc.text(String(item.problemTitle || item.canonicalProblemId).slice(0, 48), 45, y);
        doc.text(String(item.platformId).toUpperCase(), 320, y);
        doc.text(item.rating ? String(item.rating) : '—', 400, y);
        doc.text(String(item.source).toUpperCase(), 460, y);
        doc.fillColor(item.verified ? '#059669' : '#64748B').text(item.verified ? 'YES' : 'NO', 510, y);
        y += 14;
      }
    }

    // Add Page X of Y footers before document finalization
    const totalPages = doc.bufferedPageRange().count;
    for (let i = 0; i < totalPages; i++) {
      doc.switchToPage(i);
      doc.fillColor('#94A3B8').fontSize(8).font('Helvetica');
      doc.text(
        `Page ${i + 1} of ${totalPages}  •  CP Pulse Competitive Programming Report  •  Generated on ${new Date().toISOString().slice(0, 10)}`,
        40,
        800,
        { align: 'center', width: 515 }
      );
    }
    doc.flushPages();

    doc.end();
  });
}
