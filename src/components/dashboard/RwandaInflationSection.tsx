import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Flame,
  Globe2,
  Landmark,
  Minus,
  Radio,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  useRwandaInflation,
  type StreamStatus,
} from '../../hooks/useRwandaInflation';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import { RwandaInflationChart } from '../charts/RwandaInflationChart';

interface RwandaInflationSectionProps {
  monthlyExpenses: number;
  currency: CurrencyCode;
  isDark: boolean;
}

function getSafeNisrUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return 'https://statistics.gov.rw/';
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'statistics.gov.rw'
    ) {
      return parsed.toString();
    }
  } catch {
    // Fall back to canonical root
  }
  return 'https://statistics.gov.rw/';
}

function formatTimeWithSeconds(iso: string | null | undefined): string {
  if (!iso) return 'Just now';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  return dt.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getStreamLabel(status: StreamStatus): {
  text: string;
  pulse: boolean;
} {
  switch (status) {
    case 'live':
      return { text: 'Live Stream · Always On', pulse: true };
    case 'reconnecting':
      return { text: 'Reconnecting Stream…', pulse: true };
    case 'offline':
      return { text: 'Offline Cache', pulse: false };
    default:
      return { text: 'Connecting Stream…', pulse: true };
  }
}

export const RwandaInflationSection: React.FC<RwandaInflationSectionProps> = ({
  monthlyExpenses,
  currency,
  isDark,
}) => {
  const {
    data,
    loading,
    refreshing,
    streamStatus,
    lastPulseAt,
    error,
    refresh,
  } = useRwandaInflation();

  const headlineDelta =
    data && data.previousMonthYoY !== null
      ? Number((data.headlineYoY - data.previousMonthYoY).toFixed(1))
      : null;

  const hasUserExpenses = monthlyExpenses > 0;
  const referenceMonthlySpend = hasUserExpenses ? monthlyExpenses : 100000;
  const estimatedAnnualErosion = data
    ? Math.round(referenceMonthlySpend * 12 * (data.headlineYoY / 100))
    : 0;
  const estimatedMonthlyImpact = data
    ? Math.round(referenceMonthlySpend * (data.headlineYoY / 100))
    : 0;

  const realPolicyRate =
    data && data.centralBankRate !== null
      ? Number((data.centralBankRate - data.headlineYoY).toFixed(1))
      : null;

  const maxDriverAbs = data?.drivers.length
    ? Math.max(...data.drivers.map((d) => Math.abs(d.annualPct)), 1)
    : 1;

  const safeSourceUrl = getSafeNisrUrl(data?.sourceUrl);
  const streamBadge = getStreamLabel(streamStatus);

  return (
    <section
      aria-labelledby="rwanda-inflation-heading"
      className="rounded-3xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/30 p-5 sm:p-6 space-y-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)]"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37]">
              <span className="relative flex h-2 w-2">
                {streamBadge.pulse && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D4AF37] opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    streamStatus === 'offline' ? 'bg-neutral-400' : 'bg-[#D4AF37]'
                  }`}
                />
              </span>
              {streamBadge.text}
            </span>
            {data?.periodLabel && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#FFF4C3] dark:bg-[#D4AF37]/15 text-[#96771B] dark:text-[#F3D675] border border-[#D4AF37]/30">
                {data.periodLabel}
              </span>
            )}
            {data?.revision ? (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-[#17140A] text-neutral-600 dark:text-neutral-300 border border-[#EAE4D3] dark:border-[#242424]">
                Rev #{data.revision}
              </span>
            ) : null}
          </div>
          <h2
            id="rwanda-inflation-heading"
            className="text-lg font-bold tracking-tight text-[#111111] dark:text-white"
          >
            Rwanda Inflation & Macro Pulse{' '}
            <span className="text-[#D4AF37]">(NISR & BNR Live)</span>
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Continuously following NISR CPI & National Bank of Rwanda policy/FX updates
            {data?.lastUpdated ? ` · Bulletin ${data.lastUpdated}` : ''}
            {lastPulseAt ? ` · Verified ${formatTimeWithSeconds(lastPulseAt)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={safeSourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-[#FFF8E1] dark:hover:bg-[#161616] transition-colors"
          >
            <Globe2 className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
            <span>NISR Release</span>
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black hover:bg-neutral-800 dark:bg-[#D4AF37] dark:hover:bg-[#C19F33] text-white dark:text-black text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>{refreshing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </div>
      </div>

      {/* Loading State */}
      {loading && !data && (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-2xl bg-[#F5EFE0] dark:bg-[#17140A]"
              />
            ))}
          </div>
          <div className="h-[260px] rounded-2xl bg-[#F5EFE0] dark:bg-[#17140A]" />
        </div>
      )}

      {/* Error State (only when no cached payload is available) */}
      {!loading && error && !data && (
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FFF8E1] dark:bg-[#141105] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#111111] dark:text-white">
              Unable to reach Rwanda CPI live stream
            </p>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              {error}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-black text-xs font-semibold cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Main Live Data Content */}
      {data && (
        <>
          {/* 4 Headline KPI Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Tile 1: Headline Urban YoY */}
            <motion.div
              key={`headline-${data.headlineYoY}-${data.periodLabel}`}
              initial={{ opacity: 0.75, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl bg-black dark:bg-[#120F07] border border-[#D4AF37]/50 p-4 text-white flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#D4AF37]">
                  Urban Inflation (YoY)
                </span>
                <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
              </div>
              <div>
                <p className="text-3xl font-bold font-mono tabular-nums tracking-tight">
                  {data.headlineYoY.toFixed(1)}%
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-neutral-300">
                  {data.previousMonthYoY !== null && (
                    <span>
                      Prev{data.previousMonthLabel ? ` (${data.previousMonthLabel})` : ''}:{' '}
                      <strong className="font-mono text-white">
                        {data.previousMonthYoY.toFixed(1)}%
                      </strong>
                    </span>
                  )}
                  {headlineDelta !== null && headlineDelta !== 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#F3D675] font-mono">
                      {headlineDelta > 0 ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      {headlineDelta > 0 ? '+' : ''}
                      {headlineDelta.toFixed(1)} pts
                    </span>
                  )}
                </div>
              </div>
            </motion.div>

            {/* Tile 2: National & Rural CPI */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl bg-[#FFFDF7] dark:bg-[#111111] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                  National & Rural CPI
                </span>
                <Activity className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              </div>
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                  {data.nationalYoY !== null ? `${data.nationalYoY.toFixed(1)}%` : '—'}
                  <span className="ml-1.5 text-xs font-normal text-neutral-500 dark:text-neutral-400">
                    National YoY
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                  Rural YoY:{' '}
                  <span className="font-semibold text-[#111111] dark:text-neutral-200">
                    {data.ruralYoY !== null ? `${data.ruralYoY.toFixed(1)}%` : '—'}
                  </span>
                  {data.monthlyChangePct !== null && (
                    <>
                      {' · '}MoM:{' '}
                      <span className="font-semibold text-[#96771B] dark:text-[#D4AF37]">
                        {data.monthlyChangePct > 0 ? '+' : ''}
                        {data.monthlyChangePct.toFixed(1)}%
                      </span>
                    </>
                  )}
                </p>
              </div>
            </motion.div>

            {/* Tile 3: Core Inflation & BNR Policy Rate */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl bg-[#FFFDF7] dark:bg-[#111111] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                  Core CPI & BNR Rate
                </span>
                <ShieldCheck className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              </div>
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                  {data.coreInflationYoY !== null
                    ? `${data.coreInflationYoY.toFixed(1)}%`
                    : data.latestUrbanIndex !== null
                    ? `${data.latestUrbanIndex.toFixed(1)} pts`
                    : '—'}
                  <span className="ml-1.5 text-xs font-normal text-neutral-500 dark:text-neutral-400">
                    Core
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                  {data.centralBankRate !== null ? (
                    <>
                      BNR CBR:{' '}
                      <span className="font-semibold text-[#96771B] dark:text-[#D4AF37]">
                        {data.centralBankRate.toFixed(2)}%
                      </span>
                      {realPolicyRate !== null && (
                        <> · Real {realPolicyRate > 0 ? '+' : ''}{realPolicyRate.toFixed(1)}%</>
                      )}
                    </>
                  ) : (
                    'Excl. fresh food & energy'
                  )}
                </p>
              </div>
            </motion.div>

            {/* Tile 4: Personal Budget Inflation Impact */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl bg-[#FFF8E1]/70 dark:bg-[#17140A] border border-[#D4AF37]/40 p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#96771B] dark:text-[#D4AF37]">
                  Purchasing Power Impact
                </span>
                <Flame className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white truncate">
                  +{formatCurrency(estimatedMonthlyImpact, currency)}
                  <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
                    /mo
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] text-neutral-600 dark:text-neutral-400 leading-snug">
                  {hasUserExpenses
                    ? `~${formatCurrency(estimatedAnnualErosion, currency)}/yr cost pressure on your current spending`
                    : `Benchmark per ${formatCurrency(referenceMonthlySpend, currency)}/mo (~${formatCurrency(estimatedAnnualErosion, currency)}/yr)`}
                </p>
              </div>
            </motion.div>
          </div>

          {/* Live BNR FX & Central Bank Watch Strip */}
          {(data.fxRates.length > 0 || data.centralBankRate !== null) && (
            <div className="rounded-2xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-[#0B0B0B] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#111111] dark:text-neutral-200">
                <Landmark className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37] shrink-0" />
                <span>
                  BNR Live Exchange Watch{' '}
                  <span className="text-neutral-500 dark:text-neutral-400 font-normal">
                    (Imported inflation driver)
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {data.fxRates.map((fx) => (
                  <div
                    key={fx.currency}
                    className="rounded-lg px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-[#EAE4D3] dark:border-[#242424] flex items-center gap-2 text-xs font-mono tabular-nums"
                  >
                    <span className="font-semibold text-[#96771B] dark:text-[#D4AF37]">
                      {fx.currency}/RWF
                    </span>
                    <span className="font-bold text-[#111111] dark:text-white">
                      {fx.average.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className="hidden sm:inline text-[10px] text-neutral-500 dark:text-neutral-400">
                      B {fx.buying.toFixed(1)} · S {fx.selling.toFixed(1)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Chart + Price Drivers Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 13-Month CPI Trend Chart */}
            <div className="lg:col-span-7 rounded-2xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-[#0B0B0B] p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#111111] dark:text-white">
                    13-Month Rwanda CPI Trajectory
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Official NISR index level (Urban, National & Rural baskets)
                  </p>
                </div>
                {data.latestUrbanIndex !== null && (
                  <span className="text-[11px] font-mono tabular-nums px-2.5 py-1 rounded-lg bg-[#FFF4C3] dark:bg-[#D4AF37]/15 text-[#96771B] dark:text-[#F3D675] border border-[#D4AF37]/25">
                    Urban {data.latestUrbanIndex.toFixed(1)} · National{' '}
                    {data.latestNationalIndex?.toFixed(1) ?? '—'}
                  </span>
                )}
              </div>

              <RwandaInflationChart series={data.series} isDark={isDark} />
            </div>

            {/* Category Drivers + IMF Annual Outlook + Live Change Feed */}
            <div className="lg:col-span-5 rounded-2xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-[#0B0B0B] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#111111] dark:text-white">
                    Key Inflation Drivers (YoY)
                  </h3>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Annual & Monthly
                  </span>
                </div>

                {data.drivers.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 py-4">
                    Category breakdown was not included in this bulletin summary.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.drivers.slice(0, 6).map((driver, idx) => {
                      const barWidth = Math.min(
                        100,
                        Math.max(8, (Math.abs(driver.annualPct) / maxDriverAbs) * 100)
                      );
                      const isNegative = driver.annualPct < 0;
                      return (
                        <div key={driver.label} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#111111] dark:text-neutral-200 font-medium truncate">
                              {driver.label}
                            </span>
                            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                              <span
                                className={`font-semibold ${
                                  isNegative
                                    ? 'text-neutral-500 dark:text-neutral-400'
                                    : 'text-[#96771B] dark:text-[#D4AF37]'
                                }`}
                              >
                                {driver.annualPct > 0 ? '+' : ''}
                                {driver.annualPct.toFixed(1)}%
                              </span>
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-neutral-500 dark:text-neutral-400 min-w-[50px] justify-end">
                                {driver.monthlyDirection === 'up' && (
                                  <ArrowUpRight className="w-3 h-3 text-[#D4AF37]" />
                                )}
                                {driver.monthlyDirection === 'down' && (
                                  <ArrowDownRight className="w-3 h-3 text-neutral-400" />
                                )}
                                {driver.monthlyDirection === 'stable' && (
                                  <Minus className="w-3 h-3 text-neutral-400" />
                                )}
                                {driver.monthlyPct !== null
                                  ? `${driver.monthlyPct > 0 ? '+' : ''}${driver.monthlyPct.toFixed(1)}% m/m`
                                  : 'stable'}
                              </span>
                            </div>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#EFE9D8] dark:bg-[#1C1C1C] overflow-hidden">
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{
                                duration: 0.65,
                                delay: idx * 0.05,
                                ease: [0.16, 1, 0.3, 1],
                              }}
                              className={`h-full rounded-full origin-left ${
                                isNegative
                                  ? 'bg-neutral-500'
                                  : idx === 0
                                  ? 'bg-[#D4AF37]'
                                  : 'bg-[#111111] dark:bg-[#E7C65B]'
                              }`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* IMF Annual CPI Reference Strip */}
              {data.imfAnnual.length > 0 && (
                <div className="pt-3 border-t border-[#EAE4D3] dark:border-[#242424] space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>IMF Annual Avg Inflation (Rwanda)</span>
                    <span className="font-mono">PCPIPCH</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {data.imfAnnual.map((pt) => {
                      const isCurrentYear =
                        Number(pt.year) === new Date().getFullYear();
                      return (
                        <div
                          key={pt.year}
                          className={`rounded-lg px-2 py-1.5 text-center border ${
                            isCurrentYear
                              ? 'bg-[#FFF4C3] dark:bg-[#D4AF37]/15 border-[#D4AF37]/45'
                              : 'bg-white dark:bg-[#121212] border-[#EAE4D3] dark:border-[#242424]'
                          }`}
                        >
                          <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-mono">
                            {pt.year}
                          </div>
                          <div className="text-xs font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                            {pt.rate.toFixed(1)}%
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Watcher Change Log */}
          {data.changeLog && data.changeLog.length > 0 && (
            <div className="rounded-2xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-[#0B0B0B] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Radio className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span className="font-medium text-[#111111] dark:text-neutral-200 truncate">
                  {data.changeLog[0].summary}
                </span>
              </div>
              <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 shrink-0">
                Updated {formatTimeWithSeconds(data.changeLog[0].timestamp)} · Watching every 30s
              </span>
            </div>
          )}
        </>
      )}
    </section>
  );
};
