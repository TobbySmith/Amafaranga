import { useCallback, useEffect, useRef, useState } from 'react';

export interface CpiSeriesPoint {
  period: string;
  urbanCpi: number | null;
  ruralCpi: number | null;
  rwandaCpi: number | null;
}

export interface InflationDriverItem {
  label: string;
  annualPct: number;
  monthlyPct: number | null;
  monthlyDirection: 'up' | 'down' | 'stable';
}

export interface ImfAnnualPoint {
  year: string;
  rate: number;
}

export interface BnrFxRate {
  currency: string;
  average: number;
  buying: number;
  selling: number;
  postDate: string;
}

export interface RwandaChangeEvent {
  id: string;
  timestamp: string;
  category: 'cpi' | 'policy' | 'fx' | 'init';
  summary: string;
}

export interface RwandaInflationPayload {
  source: string;
  sourceUrl: string;
  periodLabel: string;
  lastUpdated: string;
  fetchedAt: string;
  lastCheckedAt: string;
  revision: number;
  headlineYoY: number;
  previousMonthYoY: number | null;
  previousMonthLabel: string | null;
  monthlyChangePct: number | null;
  ruralYoY: number | null;
  nationalYoY: number | null;
  coreInflationYoY: number | null;
  latestUrbanIndex: number | null;
  latestRuralIndex: number | null;
  latestNationalIndex: number | null;
  centralBankRate: number | null;
  centralBankMonth: string | null;
  bnrInflationRate: number | null;
  bnrInflationMonth: string | null;
  fxRates: BnrFxRate[];
  series: CpiSeriesPoint[];
  drivers: InflationDriverItem[];
  imfAnnual: ImfAnnualPoint[];
  changeLog: RwandaChangeEvent[];
}

export type StreamStatus = 'live' | 'connecting' | 'reconnecting' | 'offline';

const STORAGE_KEY = 'amafaranga_rwanda_inflation_cache_v2';

function readCachedInflation(): RwandaInflationPayload | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RwandaInflationPayload>;
    if (
      typeof parsed?.headlineYoY !== 'number' ||
      !Array.isArray(parsed?.series)
    ) {
      return null;
    }
    return parsed as RwandaInflationPayload;
  } catch {
    return null;
  }
}

function writeCachedInflation(payload: RwandaInflationPayload): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function isValidPayload(val: unknown): val is RwandaInflationPayload {
  if (!val || typeof val !== 'object') return false;
  const p = val as Partial<RwandaInflationPayload>;
  return typeof p.headlineYoY === 'number' && Array.isArray(p.series);
}

export function useRwandaInflation() {
  const [data, setData] = useState<RwandaInflationPayload | null>(() =>
    readCachedInflation()
  );
  const [loading, setLoading] = useState<boolean>(() => !readCachedInflation());
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine
      ? 'offline'
      : 'connecting'
  );
  const [lastPulseAt, setLastPulseAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef<boolean>(true);
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const applyPayload = useCallback((payload: RwandaInflationPayload) => {
    if (!mountedRef.current || !isValidPayload(payload)) return;
    setData(payload);
    writeCachedInflation(payload);
    setLastPulseAt(payload.lastCheckedAt || new Date().toISOString());
    setLoading(false);
    setError(null);
  }, []);

  const fetchSnapshot = useCallback(
    async (force = false) => {
      if (force) {
        setRefreshing(true);
      } else if (!readCachedInflation()) {
        setLoading(true);
      }

      try {
        const endpoint = force
          ? '/api/rwanda-inflation?refresh=1'
          : '/api/rwanda-inflation';
        const res = await fetch(endpoint, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });

        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errBody?.error || `Inflation service returned HTTP ${res.status}`
          );
        }

        const payload = (await res.json()) as unknown;
        if (!isValidPayload(payload)) {
          throw new Error('Unexpected response format from inflation endpoint.');
        }

        applyPayload(payload);
      } catch (err) {
        if (!mountedRef.current) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to fetch live Rwanda CPI data.';
        if (!readCachedInflation()) {
          setError(msg);
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [applyPayload]
  );

  const connectStream = useCallback(() => {
    if (!mountedRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStreamStatus('offline');
      return;
    }

    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    setStreamStatus((prev) => (prev === 'live' ? 'live' : 'connecting'));

    const es = new EventSource('/api/rwanda-inflation/stream');
    eventSourceRef.current = es;

    es.onopen = () => {
      if (!mountedRef.current) return;
      setStreamStatus('live');
      setError(null);
    };

    const handleSnapshotEvent = (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as unknown;
        if (isValidPayload(parsed)) {
          applyPayload(parsed);
          setStreamStatus('live');
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const handleTickEvent = (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as {
          lastCheckedAt?: string;
          revision?: number;
        };
        if (!mountedRef.current) return;
        if (parsed.lastCheckedAt) {
          setLastPulseAt(parsed.lastCheckedAt);
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  lastCheckedAt: parsed.lastCheckedAt ?? prev.lastCheckedAt,
                  revision: parsed.revision ?? prev.revision,
                }
              : prev
          );
        }
        setStreamStatus('live');
      } catch {
        // Ignore malformed tick
      }
    };

    es.addEventListener('init', handleSnapshotEvent);
    es.addEventListener('update', handleSnapshotEvent);
    es.addEventListener('sync-tick', handleTickEvent);
    es.addEventListener('heartbeat', handleTickEvent);

    es.addEventListener('stream-error', () => {
      if (!mountedRef.current) return;
      void fetchSnapshot(false);
    });

    es.onerror = () => {
      if (!mountedRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStreamStatus('offline');
        es.close();
        eventSourceRef.current = null;
        return;
      }
      setStreamStatus('reconnecting');
      // Fallback snapshot if stream drops early before initial data
      if (!readCachedInflation()) {
        void fetchSnapshot(false);
      }
    };
  }, [applyPayload, fetchSnapshot]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchSnapshot(false);
    connectStream();

    const handleOnline = () => {
      setStreamStatus('connecting');
      void fetchSnapshot(true);
      connectStream();
    };

    const handleOffline = () => {
      setStreamStatus('offline');
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        if (
          !eventSourceRef.current ||
          eventSourceRef.current.readyState === EventSource.CLOSED
        ) {
          connectStream();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [connectStream, fetchSnapshot]);

  const refresh = useCallback(() => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      (!eventSourceRef.current ||
        eventSourceRef.current.readyState === EventSource.CLOSED)
    ) {
      connectStream();
    }
    return fetchSnapshot(true);
  }, [connectStream, fetchSnapshot]);

  return {
    data,
    loading,
    refreshing,
    streamStatus,
    lastPulseAt: lastPulseAt || data?.lastCheckedAt || data?.fetchedAt || null,
    isCachedFallback: streamStatus === 'offline',
    error,
    refresh,
  };
}
