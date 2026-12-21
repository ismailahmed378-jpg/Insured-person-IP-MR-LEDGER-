import { useEffect, useMemo, useState } from 'react';
import {
  formatDdMmYyyy,
  formatIsoDate,
  formatSlashDate,
  getDcFinancialYearShort,
  getFinancialYear,
} from '../types/claims';

export interface LiveCalendarState {
  todayIso: string; // yyyy-mm-dd (local time)
  todayDdMmYyyy: string; // dd-mm-yyyy (local time)
  todaySlash: string; // dd/mm/yyyy (local time)
  currentMonthStr: string; // yyyy-mm
  currentCalendarYear: string; // yyyy
  currentFyLong: string; // e.g. 2026-2027 (matches stored Claim.financialYear)
  currentFyShort: string; // e.g. 2026-27 (display format)
}

function buildSnapshot(date = new Date()): LiveCalendarState {
  const todayIso = formatIsoDate(date);
  return {
    todayIso,
    todayDdMmYyyy: formatDdMmYyyy(date),
    todaySlash: formatSlashDate(date),
    currentMonthStr: todayIso.slice(0, 7),
    currentCalendarYear: todayIso.slice(0, 4),
    currentFyLong: getFinancialYear(date),
    currentFyShort: getDcFinancialYearShort(date),
  };
}

function msUntilNextLocalMidnight(now = new Date()): number {
  const next = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    150
  );
  const diff = next.getTime() - now.getTime();
  // Guard against negative/weird system clocks; max 24h + 10s
  if (!Number.isFinite(diff) || diff <= 0) return 60_000;
  return Math.min(diff, 86_410_000);
}

/**
 * Tracks the local calendar date and Financial Year automatically.
 * Fires immediately at local midnight (including 31-03 -> 01-04 FY rollover
 * and 31-12 -> 01-01 calendar year rollover), on tab focus/visibility restore,
 * and on a lightweight minute check to survive laptop sleep or clock jumps.
 * Only triggers a re-render when the local YYYY-MM-DD date actually changes.
 */
export function useLiveCalendar(): LiveCalendarState {
  const [dateKey, setDateKey] = useState<string>(() => formatIsoDate(new Date()));

  useEffect(() => {
    let midnightTimer: number | undefined;

    const syncNow = () => {
      const nextKey = formatIsoDate(new Date());
      setDateKey((prev) => (prev === nextKey ? prev : nextKey));
    };

    const scheduleMidnight = () => {
      if (midnightTimer !== undefined) {
        window.clearTimeout(midnightTimer);
      }
      midnightTimer = window.setTimeout(() => {
        syncNow();
        scheduleMidnight();
      }, msUntilNextLocalMidnight(new Date()));
    };

    scheduleMidnight();

    const intervalId = window.setInterval(syncNow, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
        scheduleMidnight();
      }
    };
    const onFocus = () => {
      syncNow();
      scheduleMidnight();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (midnightTimer !== undefined) window.clearTimeout(midnightTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return useMemo(() => {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
    return buildSnapshot(dateObj);
  }, [dateKey]);
}
