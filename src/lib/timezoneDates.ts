/**
 * Timezone-aware date boundary and formatting utilities for CP Pulse.
 * Consistently operates in requested IANA timezones (e.g. Asia/Dhaka).
 */

export function formatDateInTimezone(dateOrMs: Date | number, timezone: string = 'Asia/Dhaka'): string {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

export function getTodayInTimezone(timezone: string = 'Asia/Dhaka'): string {
  return formatDateInTimezone(Date.now(), timezone);
}

export function getCurrentMonthInTimezone(timezone: string = 'Asia/Dhaka'): string {
  const today = formatDateInTimezone(Date.now(), timezone);
  return today.substring(0, 7); // e.g. "2026-10"
}

export function getRelativeDateInTimezone(daysOffset: number, timezone: string = 'Asia/Dhaka'): string {
  const now = new Date();
  // Format today's year, month, day in target timezone
  const todayStr = formatDateInTimezone(now, timezone);
  const [y, m, d] = todayStr.split('-').map(Number);
  // Construct date in UTC using local year/month/day
  const target = new Date(Date.UTC(y, m - 1, d + daysOffset));
  return target.toISOString().split('T')[0];
}

export function getMondayOfWeekInTimezone(dateStr: string, timezone: string = 'Asia/Dhaka'): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0 is Sunday, 1 is Monday
  const diff = (day === 0 ? -6 : 1) - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().split('T')[0];
}

export function getPresetDateBounds(
  preset: '30d' | '90d' | '365d' | 'month' | 'week',
  timezone: string = 'Asia/Dhaka'
): { startDate: string; endDate: string } {
  const todayStr = getTodayInTimezone(timezone);
  const [y, m, d] = todayStr.split('-').map(Number);

  if (preset === '30d') {
    return { startDate: getRelativeDateInTimezone(-30, timezone), endDate: todayStr };
  }
  if (preset === '90d') {
    return { startDate: getRelativeDateInTimezone(-90, timezone), endDate: todayStr };
  }
  if (preset === '365d') {
    return { startDate: getRelativeDateInTimezone(-365, timezone), endDate: todayStr };
  }
  if (preset === 'month') {
    const startStr = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const endStr = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { startDate: startStr, endDate: endStr };
  }
  if (preset === 'week') {
    const mondayStr = getMondayOfWeekInTimezone(todayStr, timezone);
    const [my, mm, md] = mondayStr.split('-').map(Number);
    const sun = new Date(Date.UTC(my, mm - 1, md + 6));
    const sundayStr = sun.toISOString().split('T')[0];
    return { startDate: mondayStr, endDate: sundayStr };
  }

  return { startDate: getRelativeDateInTimezone(-365, timezone), endDate: todayStr };
}

export function parseDatePartsInTimezone(dateOrMs: Date | number, timezone: string = 'Asia/Dhaka'): { year: number; month: number; day: number } {
  const str = formatDateInTimezone(dateOrMs, timezone);
  const [y, m, d] = str.split('-').map(Number);
  return { year: y, month: m, day: d };
}
