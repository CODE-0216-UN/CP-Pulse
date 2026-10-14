let verifiedCachedContests: any[] = [];
let lastFetchTimestamp: number | null = null;
let lastFetchError: string | null = null;

export async function fetchVerifiedContests(): Promise<{
  success: boolean;
  contests: any[];
  cached: boolean;
  timestamp: string | null;
  error?: string;
}> {
  const now = Date.now();

  // If cached within the last 15 minutes, return verified cached data
  if (verifiedCachedContests.length > 0 && lastFetchTimestamp && now - lastFetchTimestamp < 15 * 60 * 1000) {
    return {
      success: true,
      contests: verifiedCachedContests,
      cached: true,
      timestamp: new Date(lastFetchTimestamp).toISOString()
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch('https://codeforces.com/api/contest.list?gym=false', {
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`Codeforces API responded with HTTP ${res.status}`);
    }

    const data = (await res.json()) as any;
    if (data.status !== 'OK' || !Array.isArray(data.result)) {
      throw new Error("Invalid response format from Codeforces API");
    }

    const upcoming = data.result
      .filter((c: any) => c.phase === 'BEFORE' || c.phase === 'CODING')
      .slice(0, 15)
      .map((c: any) => {
        const startSec = c.startTimeSeconds;
        let division = 'Div. 2';
        if (c.name.includes('Div. 1 + Div. 2')) division = 'Div. 1 + Div. 2';
        else if (c.name.includes('Div. 3')) division = 'Div. 3';
        else if (c.name.includes('Div. 4')) division = 'Div. 4';
        else if (c.name.includes('Div. 1')) division = 'Div. 1';
        else if (c.name.includes('Educational')) division = 'Educational';

        return {
          id: `cf-${c.id}`,
          name: c.name,
          platform: 'Codeforces',
          division,
          url: `https://codeforces.com/contest/${c.id}`,
          startTime: new Date(startSec * 1000).toISOString(),
          durationMinutes: Math.round((c.durationSeconds || 7200) / 60),
          phase: c.phase
        };
      });

    verifiedCachedContests = upcoming;
    lastFetchTimestamp = now;
    lastFetchError = null;

    return {
      success: true,
      contests: upcoming,
      cached: false,
      timestamp: new Date(now).toISOString()
    };
  } catch (err: any) {
    lastFetchError = err.message || 'External Codeforces API unreachable';

    // If we have an existing verified cache, return it with warning
    if (verifiedCachedContests.length > 0 && lastFetchTimestamp) {
      return {
        success: true,
        contests: verifiedCachedContests,
        cached: true,
        timestamp: new Date(lastFetchTimestamp).toISOString(),
        error: `Showing cached contests from ${new Date(lastFetchTimestamp).toLocaleTimeString()}: ${lastFetchError}`
      };
    }

    // No fabricated fake rounds! Honest error with manual fallback
    return {
      success: false,
      contests: [],
      cached: false,
      timestamp: null,
      error: `Could not fetch official rounds from Codeforces API (${lastFetchError}). Please add your contest manually.`
    };
  }
}
