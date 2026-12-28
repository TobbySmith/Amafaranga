import crypto from 'crypto';
import express, { type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const NISR_BASE = 'https://statistics.gov.rw';
const BNR_BASE = 'https://www.bnr.rw';
const IMF_API_URL = 'https://www.imf.org/external/datamapper/api/v1/PCPIPCH';

// Continuous live monitoring intervals
const BNR_POLL_INTERVAL_MS = 30 * 1000; // Check BNR policy & FX every 30 seconds
const NISR_POLL_INTERVAL_MS = 2 * 60 * 1000; // Check NISR CPI & IMF every 2 minutes
const SSE_HEARTBEAT_MS = 20 * 1000;
const MAX_SSE_CLIENTS = 200;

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

interface NisrSnapshot {
  source: string;
  sourceUrl: string;
  periodLabel: string;
  lastUpdated: string;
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
  series: CpiSeriesPoint[];
  drivers: InflationDriverItem[];
  imfAnnual: ImfAnnualPoint[];
}

interface BnrSnapshot {
  centralBankRate: number | null;
  centralBankMonth: string | null;
  bnrInflationRate: number | null;
  bnrInflationMonth: string | null;
  fxRates: BnrFxRate[];
}

let cachedNisr: NisrSnapshot | null = null;
let cachedNisrAtMs = 0;
let cachedBnr: BnrSnapshot | null = null;
let cachedPayload: RwandaInflationPayload | null = null;
let lastFingerprint = '';
let revisionCounter = 0;
let changeLog: RwandaChangeEvent[] = [];
let activeSyncPromise: Promise<RwandaInflationPayload> | null = null;

const sseClients = new Set<Response>();

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\u0027/g, "'")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

function stripHtmlToText(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutScripts).replace(/\s+/g, ' ').trim();
}

function parseDriver(
  text: string,
  pattern: RegExp,
  label: string
): InflationDriverItem | null {
  const match = text.match(pattern);
  if (!match) return null;

  const annualVerb = match[1]?.toLowerCase() ?? 'increased';
  const annualVal = Number(match[2]);
  if (!Number.isFinite(annualVal)) return null;
  const annualPct = annualVerb === 'decreased' ? -annualVal : annualVal;

  const monthlyPhrase = match[3]?.toLowerCase() ?? 'stable';
  const monthlyRaw = match[4] ? Number(match[4]) : null;
  let monthlyDirection: 'up' | 'down' | 'stable' = 'stable';
  let monthlyPct: number | null = 0;

  if (
    monthlyPhrase.includes('increased') &&
    monthlyRaw !== null &&
    Number.isFinite(monthlyRaw)
  ) {
    monthlyDirection = 'up';
    monthlyPct = monthlyRaw;
  } else if (
    monthlyPhrase.includes('decreased') &&
    monthlyRaw !== null &&
    Number.isFinite(monthlyRaw)
  ) {
    monthlyDirection = 'down';
    monthlyPct = -monthlyRaw;
  } else if (monthlyPhrase.includes('stable')) {
    monthlyDirection = 'stable';
    monthlyPct = 0;
  } else {
    monthlyPct = null;
  }

  return {
    label,
    annualPct: Number(annualPct.toFixed(1)),
    monthlyPct: monthlyPct !== null ? Number(monthlyPct.toFixed(1)) : null,
    monthlyDirection,
  };
}

function computeYoYFromSeries(values: Array<number | null>): number | null {
  if (values.length < 13) return null;
  const latest = values[values.length - 1];
  const prevYear = values[values.length - 13];
  if (latest === null || prevYear === null || prevYear <= 0) return null;
  return Number((((latest - prevYear) / prevYear) * 100).toFixed(1));
}

function computeMoMFromSeries(values: Array<number | null>): number | null {
  if (values.length < 2) return null;
  const latest = values[values.length - 1];
  const prev = values[values.length - 2];
  if (latest === null || prev === null || prev <= 0) return null;
  return Number((((latest - prev) / prev) * 100).toFixed(1));
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 9000
): Promise<string> {
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    (parsed.origin !== NISR_BASE &&
      parsed.origin !== BNR_BASE &&
      parsed.origin !== 'https://www.imf.org')
  ) {
    throw new Error('Blocked untrusted upstream origin.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Amafaranga-Finance-Monitor/1.0',
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${parsed.hostname}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 7000): Promise<T> {
  const raw = await fetchTextWithTimeout(url, timeoutMs);
  return JSON.parse(raw) as T;
}

async function fetchImfAnnualRwanda(): Promise<ImfAnnualPoint[]> {
  try {
    const parsed = await fetchJsonWithTimeout<{
      values?: { PCPIPCH?: { RWA?: Record<string, number> } };
    }>(IMF_API_URL, 7000);
    const rwa = parsed.values?.PCPIPCH?.RWA;
    if (!rwa || typeof rwa !== 'object') return [];
    const currentYear = new Date().getFullYear();
    return Object.entries(rwa)
      .filter(([year, val]) => {
        const y = Number(year);
        return (
          Number.isFinite(y) &&
          y >= currentYear - 4 &&
          y <= currentYear + 1 &&
          Number.isFinite(Number(val))
        );
      })
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([year, val]) => ({ year, rate: Number(Number(val).toFixed(1)) }));
  } catch {
    return [];
  }
}

async function fetchLiveNisrAndImf(): Promise<NisrSnapshot> {
  const homeHtml = await fetchTextWithTimeout(`${NISR_BASE}/`, 10000);

  const linkMatch = homeHtml.match(
    /href="(\/statistical-publications\/price-indices-cpi-ppi\/consumer-price-index-cpi-[a-z0-9-]+)"/i
  );

  let pubUrl = `${NISR_BASE}/`;
  if (linkMatch?.[1]) {
    const candidate = new URL(linkMatch[1], NISR_BASE);
    if (candidate.origin === NISR_BASE) {
      pubUrl = candidate.toString();
    }
  }

  const pubHtml =
    pubUrl !== `${NISR_BASE}/`
      ? await fetchTextWithTimeout(pubUrl, 10000)
      : homeHtml;

  const chartSourceHtml = pubHtml.includes('data-chart=') ? pubHtml : homeHtml;
  const chartMatch = chartSourceHtml.match(/data-chart="([^"]+)"/);

  let series: CpiSeriesPoint[] = [];
  if (chartMatch?.[1]) {
    try {
      const decodedJson = decodeHtmlEntities(chartMatch[1]);
      const chartObj = JSON.parse(decodedJson) as {
        xAxis?: Array<{ categories?: string[] }>;
        series?: Array<{ name?: string; data?: Array<number | string> }>;
      };
      const categories = chartObj.xAxis?.[0]?.categories ?? [];
      const findSeries = (needle: string) =>
        chartObj.series?.find((s) =>
          (s.name ?? '').toLowerCase().includes(needle.toLowerCase())
        )?.data ?? [];

      const urbanArr = findSeries('urban');
      const ruralArr = findSeries('rural');
      const rwandaArr = findSeries('rwanda');

      series = categories.map((period, idx) => {
        const toNum = (v: unknown): number | null => {
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        };
        return {
          period: String(period),
          urbanCpi: toNum(urbanArr[idx]),
          ruralCpi: toNum(ruralArr[idx]),
          rwandaCpi: toNum(rwandaArr[idx]),
        };
      });
    } catch {
      series = [];
    }
  }

  const text = stripHtmlToText(pubHtml);

  const headlineMatch = text.match(
    /Consumer Price Index \(CPI\).*?(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent year on year in ([A-Za-z]+ \d{4})(?:.*?(?:up|down) from ([0-9]+(?:\.[0-9]+)?) percent in ([A-Za-z]+ \d{4}))?/i
  );

  const titlePeriodMatch = text.match(
    /Consumer Price Index \(CPI\)\s*-\s*([A-Za-z]+ \d{4})/i
  );
  const updatedMatch = text.match(
    /LAST UPDATED:\s*([0-9]{1,2}\s+[A-Za-z]+\s+\d{4})/i
  );

  const urbanValues = series.map((p) => p.urbanCpi);
  const ruralValues = series.map((p) => p.ruralCpi);
  const rwandaValues = series.map((p) => p.rwandaCpi);

  let headlineYoY = computeYoYFromSeries(urbanValues) ?? 0;
  if (headlineMatch?.[2]) {
    const parsedHeadline = Number(headlineMatch[2]);
    if (Number.isFinite(parsedHeadline)) {
      headlineYoY =
        headlineMatch[1]?.toLowerCase() === 'decreased'
          ? -parsedHeadline
          : parsedHeadline;
    }
  }

  const periodLabel =
    headlineMatch?.[3] ||
    titlePeriodMatch?.[1] ||
    (series.length > 0 ? series[series.length - 1].period : 'Latest Release');

  const previousMonthYoY =
    headlineMatch?.[4] && Number.isFinite(Number(headlineMatch[4]))
      ? Number(headlineMatch[4])
      : null;

  const previousMonthLabel = headlineMatch?.[5] || null;
  const lastUpdated = updatedMatch?.[1] || 'Official NISR Release';

  const drivers: InflationDriverItem[] = [];
  const driverConfigs: Array<{ label: string; regex: RegExp }> = [
    {
      label: 'Fresh Products',
      regex:
        /fresh products["'\u201D\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Food & Non-Alcoholic Beverages',
      regex:
        /Food and non-alcoholic beverages["'\u2019\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Energy',
      regex:
        /energy["'\u201D\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Local Products',
      regex:
        /local products["'\u201D\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Restaurants & Hotels',
      regex:
        /Restaurants and Hotels["'\u2019\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Transport',
      regex:
        /Transport\s+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Housing, Water & Electricity',
      regex:
        /Housing, water, electricity, gas and other fuels["'\u2019\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
    {
      label: 'Imported Products',
      regex:
        /imported products["'\u201D\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    },
  ];

  for (const cfg of driverConfigs) {
    const parsed = parseDriver(text, cfg.regex, cfg.label);
    if (parsed) drivers.push(parsed);
  }

  const coreDriver = parseDriver(
    text,
    /general Index excluding fresh products and energy["'\u201D\s]+(increased|decreased) by ([0-9]+(?:\.[0-9]+)?) percent on annual (?:basis|change) and it (increased by|decreased by|was stable)(?: ([0-9]+(?:\.[0-9]+)?) percent)? on monthly basis/i,
    'Core (Excl. Fresh & Energy)'
  );

  const imfAnnual = await fetchImfAnnualRwanda();

  return {
    source: 'National Institute of Statistics of Rwanda (NISR)',
    sourceUrl: pubUrl,
    periodLabel,
    lastUpdated,
    headlineYoY,
    previousMonthYoY,
    previousMonthLabel,
    monthlyChangePct: computeMoMFromSeries(urbanValues),
    ruralYoY: computeYoYFromSeries(ruralValues),
    nationalYoY: computeYoYFromSeries(rwandaValues),
    coreInflationYoY: coreDriver ? coreDriver.annualPct : null,
    latestUrbanIndex:
      urbanValues.length > 0 ? urbanValues[urbanValues.length - 1] : null,
    latestRuralIndex:
      ruralValues.length > 0 ? ruralValues[ruralValues.length - 1] : null,
    latestNationalIndex:
      rwandaValues.length > 0 ? rwandaValues[rwandaValues.length - 1] : null,
    series,
    drivers,
    imfAnnual,
  };
}

interface BnrUpdateRow {
  central_bank_rate?: string | number;
  inflation_rate?: string | number;
  central_bank_month?: string;
  inflation_month?: string;
}

interface BnrFxRow {
  currency_name?: string;
  average_rate?: string | number;
  buying_rate?: string | number;
  selling_rate?: string | number;
  post_date?: string;
}

async function fetchLiveBnrSnapshot(): Promise<BnrSnapshot> {
  const [updatesRes, usdRes, eurRes, kesRes] = await Promise.allSettled([
    fetchJsonWithTimeout<BnrUpdateRow[]>(`${BNR_BASE}/updates`, 6000),
    fetchJsonWithTimeout<BnrFxRow[]>(`${BNR_BASE}/usd`, 6000),
    fetchJsonWithTimeout<BnrFxRow[]>(`${BNR_BASE}/eur`, 6000),
    fetchJsonWithTimeout<BnrFxRow[]>(`${BNR_BASE}/kes`, 6000),
  ]);

  let centralBankRate: number | null = cachedBnr?.centralBankRate ?? null;
  let centralBankMonth: string | null = cachedBnr?.centralBankMonth ?? null;
  let bnrInflationRate: number | null = cachedBnr?.bnrInflationRate ?? null;
  let bnrInflationMonth: string | null = cachedBnr?.bnrInflationMonth ?? null;

  if (updatesRes.status === 'fulfilled' && Array.isArray(updatesRes.value)) {
    const row = updatesRes.value[0];
    if (row) {
      const cbr = Number(row.central_bank_rate);
      const inf = Number(row.inflation_rate);
      if (Number.isFinite(cbr)) centralBankRate = Number(cbr.toFixed(2));
      if (Number.isFinite(inf)) bnrInflationRate = Number(inf.toFixed(1));
      if (row.central_bank_month) {
        centralBankMonth = String(row.central_bank_month).replace(/-/g, ' ');
      }
      if (row.inflation_month) {
        bnrInflationMonth = String(row.inflation_month).replace(/-/g, ' ');
      }
    }
  }

  const parseFx = (
    res: PromiseSettledResult<BnrFxRow[]>,
    fallbackCode: string
  ): BnrFxRate | null => {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value) || !res.value[0]) {
      return (
        cachedBnr?.fxRates.find((f) => f.currency === fallbackCode) ?? null
      );
    }
    const row = res.value[0];
    const avg = Number(row.average_rate);
    const buy = Number(row.buying_rate);
    const sell = Number(row.selling_rate);
    if (!Number.isFinite(avg)) return null;
    return {
      currency: String(row.currency_name || fallbackCode),
      average: Number(avg.toFixed(2)),
      buying: Number.isFinite(buy) ? Number(buy.toFixed(2)) : Number(avg.toFixed(2)),
      selling: Number.isFinite(sell) ? Number(sell.toFixed(2)) : Number(avg.toFixed(2)),
      postDate: row.post_date ? String(row.post_date) : new Date().toISOString(),
    };
  };

  const fxRates = [
    parseFx(usdRes, 'USD'),
    parseFx(eurRes, 'EUR'),
    parseFx(kesRes, 'KES'),
  ].filter((x): x is BnrFxRate => x !== null);

  return {
    centralBankRate,
    centralBankMonth,
    bnrInflationRate,
    bnrInflationMonth,
    fxRates,
  };
}

function buildFingerprint(nisr: NisrSnapshot, bnr: BnrSnapshot): string {
  const core = {
    periodLabel: nisr.periodLabel,
    headlineYoY: nisr.headlineYoY,
    nationalYoY: nisr.nationalYoY,
    ruralYoY: nisr.ruralYoY,
    coreInflationYoY: nisr.coreInflationYoY,
    latestUrbanIndex: nisr.latestUrbanIndex,
    centralBankRate: bnr.centralBankRate,
    bnrInflationRate: bnr.bnrInflationRate,
    bnrInflationMonth: bnr.bnrInflationMonth,
    fxRates: bnr.fxRates.map((f) => `${f.currency}:${f.average}`),
  };
  return crypto.createHash('sha1').update(JSON.stringify(core)).digest('hex');
}

function recordChangeEvents(
  prev: RwandaInflationPayload | null,
  nisr: NisrSnapshot,
  bnr: BnrSnapshot,
  nowIso: string
) {
  const events: RwandaChangeEvent[] = [];

  if (!prev) {
    events.push({
      id: `${Date.now()}-init`,
      timestamp: nowIso,
      category: 'init',
      summary: `Live monitor active · ${nisr.periodLabel} CPI ${nisr.headlineYoY.toFixed(1)}%${
        bnr.centralBankRate !== null
          ? ` · BNR CBR ${bnr.centralBankRate.toFixed(2)}%`
          : ''
      }`,
    });
  } else {
    if (
      prev.headlineYoY !== nisr.headlineYoY ||
      prev.periodLabel !== nisr.periodLabel
    ) {
      events.push({
        id: `${Date.now()}-cpi`,
        timestamp: nowIso,
        category: 'cpi',
        summary: `NISR CPI updated (${nisr.periodLabel}): ${prev.headlineYoY.toFixed(1)}% → ${nisr.headlineYoY.toFixed(1)}%`,
      });
    }
    if (
      bnr.centralBankRate !== null &&
      prev.centralBankRate !== null &&
      bnr.centralBankRate !== prev.centralBankRate
    ) {
      events.push({
        id: `${Date.now()}-cbr`,
        timestamp: nowIso,
        category: 'policy',
        summary: `BNR Central Bank Rate changed: ${prev.centralBankRate.toFixed(2)}% → ${bnr.centralBankRate.toFixed(2)}%`,
      });
    }
    for (const fx of bnr.fxRates) {
      const oldFx = prev.fxRates.find((x) => x.currency === fx.currency);
      if (oldFx && oldFx.average !== fx.average) {
        events.push({
          id: `${Date.now()}-fx-${fx.currency}`,
          timestamp: nowIso,
          category: 'fx',
          summary: `BNR ${fx.currency}/RWF updated: ${oldFx.average.toFixed(2)} → ${fx.average.toFixed(2)}`,
        });
      }
    }
  }

  if (events.length > 0) {
    changeLog = [...events, ...changeLog].slice(0, 12);
  }
}

function broadcastSse(eventName: string, data: unknown) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    if (client.writableEnded || client.destroyed) {
      sseClients.delete(client);
      continue;
    }
    client.write(frame);
  }
}

async function runSyncCycle(options: {
  forceNisr?: boolean;
  broadcastTick?: boolean;
} = {}): Promise<RwandaInflationPayload> {
  if (activeSyncPromise && !options.forceNisr) {
    return activeSyncPromise;
  }

  const work = (async () => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const bnr = await fetchLiveBnrSnapshot();
    cachedBnr = bnr;

    const bnrSignalsNewCpi =
      cachedNisr !== null &&
      bnr.bnrInflationMonth !== null &&
      bnr.bnrInflationRate !== null &&
      (cachedNisr.periodLabel.toLowerCase() !==
        bnr.bnrInflationMonth.toLowerCase() ||
        Math.abs(cachedNisr.headlineYoY - bnr.bnrInflationRate) >= 0.05);

    const nisrStale =
      !cachedNisr ||
      options.forceNisr ||
      bnrSignalsNewCpi ||
      nowMs - cachedNisrAtMs >= NISR_POLL_INTERVAL_MS;

    if (nisrStale) {
      try {
        cachedNisr = await fetchLiveNisrAndImf();
        cachedNisrAtMs = nowMs;
      } catch (err) {
        if (!cachedNisr) throw err;
      }
    }

    if (!cachedNisr) {
      throw new Error('Official NISR CPI data temporarily unavailable.');
    }

    const nextFingerprint = buildFingerprint(cachedNisr, bnr);
    const dataChanged = nextFingerprint !== lastFingerprint;

    if (dataChanged) {
      revisionCounter += 1;
      recordChangeEvents(cachedPayload, cachedNisr, bnr, nowIso);
      lastFingerprint = nextFingerprint;
    }

    const fetchedAt = dataChanged
      ? nowIso
      : cachedPayload?.fetchedAt ?? nowIso;

    const merged: RwandaInflationPayload = {
      ...cachedNisr,
      centralBankRate: bnr.centralBankRate,
      centralBankMonth: bnr.centralBankMonth,
      bnrInflationRate: bnr.bnrInflationRate,
      bnrInflationMonth: bnr.bnrInflationMonth,
      fxRates: bnr.fxRates,
      fetchedAt,
      lastCheckedAt: nowIso,
      revision: revisionCounter,
      changeLog,
    };

    cachedPayload = merged;

    if (dataChanged) {
      broadcastSse('update', merged);
    } else if (options.broadcastTick) {
      broadcastSse('sync-tick', {
        lastCheckedAt: nowIso,
        revision: revisionCounter,
      });
    }

    return merged;
  })();

  activeSyncPromise = work;
  try {
    return await work;
  } finally {
    if (activeSyncPromise === work) {
      activeSyncPromise = null;
    }
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Warm the live feed immediately at startup and keep watching Rwanda sources continuously
  void runSyncCycle({ forceNisr: true }).catch(() => {
    // Will retry automatically on scheduled interval
  });

  const pollTimer = setInterval(() => {
    void runSyncCycle({ broadcastTick: true }).catch(() => {
      // Keep last known good snapshot on transient upstream hiccups
    });
  }, BNR_POLL_INTERVAL_MS);

  const heartbeatTimer = setInterval(() => {
    if (sseClients.size > 0 && cachedPayload) {
      broadcastSse('heartbeat', {
        lastCheckedAt: cachedPayload.lastCheckedAt,
        revision: cachedPayload.revision,
      });
    }
  }, SSE_HEARTBEAT_MS);

  pollTimer.unref?.();
  heartbeatTimer.unref?.();

  app.get('/api/rwanda-inflation', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';

    if (!forceRefresh && cachedPayload) {
      res.setHeader('Cache-Control', 'no-store');
      res.json(cachedPayload);
      return;
    }

    try {
      const fresh = await runSyncCycle({
        forceNisr: forceRefresh,
        broadcastTick: true,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(fresh);
    } catch (err) {
      if (cachedPayload) {
        res.setHeader('Cache-Control', 'no-store');
        res.json(cachedPayload);
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach NISR/BNR inflation services.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/rwanda-inflation/stream', (req, res) => {
    if (sseClients.size >= MAX_SSE_CLIENTS) {
      res.status(503).json({ error: 'Too many active live stream clients.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write('retry: 4000\n\n');

    if (cachedPayload) {
      res.write(`event: init\ndata: ${JSON.stringify(cachedPayload)}\n\n`);
    } else {
      void runSyncCycle({ forceNisr: true })
        .then((payload) => {
          if (!res.writableEnded && !res.destroyed) {
            res.write(`event: init\ndata: ${JSON.stringify(payload)}\n\n`);
          }
        })
        .catch((err) => {
          if (!res.writableEnded && !res.destroyed) {
            const msg =
              err instanceof Error ? err.message : 'Upstream fetch error';
            res.write(`event: stream-error\ndata: ${JSON.stringify({ error: msg })}\n\n`);
          }
        });
    }

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    // HMR is disabled behind the HTTPS preview proxy; serve a no-WebSocket
    // client shim so Vite 8 never attempts a dead ws://...:24678 connection.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.STATIC_DIST_DIR
      ? path.resolve(process.env.STATIC_DIST_DIR)
      : path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith(`${path.sep}index.html`) ||
            filePath.endsWith(`${path.sep}sw.js`) ||
            filePath.endsWith(`${path.sep}manifest.webmanifest`)
          ) {
            res.setHeader('Cache-Control', 'no-store');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Amafaranga server listening on http://${HOST}:${PORT}`);
  });
}

void createServer();
