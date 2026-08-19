import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { TideLoadResult, TideLocation } from '../../shared/types/tide';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(isoDate: string, amount: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const next = new Date(year, month - 1, day + amount);
  return toIsoDate(next);
}

interface TideState {
  startDate: string;
  endDate: string;
  setStartDate: (value: string) => void;
  setEndDate: (value: string) => void;
  location: TideLocation | null;
  result: TideLoadResult | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
  loadPeriod: (start: string, end: string, mode?: 'cache-first' | 'refresh') => Promise<TideLoadResult | null>;
  ensureDates: (dates: string[]) => Promise<TideLoadResult | null>;
}

const TideStateContext = createContext<TideState | null>(null);

export function TideStateProvider({ children }: { children: ReactNode }) {
  const today = toIsoDate(new Date());
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDays(today, 6));
  const [location, setLocation] = useState<TideLocation | null>(null);
  const [result, setResult] = useState<TideLoadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadFromApi = useCallback(
    async (mode: 'cache-first' | 'refresh', periodStart: string, periodEnd: string) => {
      const locationResponse = await window.desktopApi.tides.getLocation();
      if (!locationResponse.ok) {
        setLocation(null);
        setResult(null);
        setError(locationResponse.error.message);
        setLoading(false);
        return null;
      }

      setLocation(locationResponse.data);

      const periodResponse =
        mode === 'refresh'
          ? await window.desktopApi.tides.refreshPeriod({
              startDate: periodStart,
              endDate: periodEnd,
            })
          : await window.desktopApi.tides.getPeriod({ startDate: periodStart, endDate: periodEnd });

      if (!periodResponse.ok) {
        setResult(null);
        setError(periodResponse.error.message);
        setLoading(false);
        return null;
      }

      setStartDate(periodStart);
      setEndDate(periodEnd);
      setResult(periodResponse.data);
      setError(null);
      setLoading(false);
      return periodResponse.data;
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const locationResponse = await window.desktopApi.tides.getLocation();
      if (cancelled) {
        return;
      }

      if (!locationResponse.ok) {
        setLocation(null);
        setError(locationResponse.error.message);
        setLoading(false);
        return;
      }

      setLocation(locationResponse.data);

      const periodResponse = await window.desktopApi.tides.getPeriod({
        startDate,
        endDate,
      });
      if (cancelled) {
        return;
      }

      if (!periodResponse.ok) {
        setResult(null);
        setError(periodResponse.error.message);
        setLoading(false);
        return;
      }

      setResult(periodResponse.data);
      setError(null);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
    // A primeira carga usa o período inicial compartilhado entre Dados e Editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    void loadFromApi('refresh', startDate, endDate);
  }, [endDate, loadFromApi, startDate]);

  const loadPeriod = useCallback(
    async (start: string, end: string, mode: 'cache-first' | 'refresh' = 'refresh') => {
      setLoading(true);
      setError(null);
      return loadFromApi(mode, start, end);
    },
    [loadFromApi],
  );

  const ensureDates = useCallback(
    async (dates: string[]) => {
      const valid = dates.filter(Boolean);
      if (valid.length === 0) {
        return result;
      }

      const min = valid.reduce((left, right) => (left < right ? left : right));
      const max = valid.reduce((left, right) => (left > right ? left : right));
      const nextStart = startDate <= min ? startDate : min;
      const nextEnd = endDate >= max ? endDate : max;
      const missing = valid.some((date) => !result?.period.days.some((day) => day.date === date));
      if (!missing && nextStart === startDate && nextEnd === endDate) {
        return result;
      }

      return loadPeriod(nextStart, nextEnd, 'refresh');
    },
    [endDate, loadPeriod, result, startDate],
  );

  const value = useMemo(
    () => ({
      startDate,
      endDate,
      setStartDate,
      setEndDate,
      location,
      result,
      error,
      loading,
      refresh,
      loadPeriod,
      ensureDates,
    }),
    [endDate, ensureDates, error, loadPeriod, loading, location, refresh, result, startDate],
  );

  return createElement(TideStateContext.Provider, { value }, children);
}

export function useTides(): TideState {
  const context = useContext(TideStateContext);
  if (!context) {
    throw new Error('useTides precisa do TideStateProvider.');
  }

  return context;
}
