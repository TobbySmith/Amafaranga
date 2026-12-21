import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CpiSeriesPoint } from '../../hooks/useRwandaInflation';
import { getChartTheme } from '../../styles/chartTheme';
import { ChartFrame, type TooltipPayloadItem } from './ChartTooltip';

interface RwandaInflationChartProps {
  series: CpiSeriesPoint[];
  isDark: boolean;
}

const CpiTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
  label?: string | number;
  isDark: boolean;
}> = ({ active, payload, label, isDark }) => {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 shadow-xl backdrop-blur-md text-xs min-w-[185px] ${
        isDark
          ? 'bg-[#0B0B0B]/95 border-[#D4AF37]/40 text-white'
          : 'bg-white/95 border-[#E7DEC3] text-[#111111]'
      }`}
    >
      {label !== undefined && label !== '' && (
        <p className="font-semibold text-[11px] uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37] mb-1.5">
          {String(label)} · CPI Index
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div
            key={`${String(entry.dataKey || entry.name || idx)}`}
            className="flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#D4AF37' }}
              />
              <span>{String(entry.name ?? '')}</span>
            </span>
            <span className="font-mono tabular-nums font-semibold">
              {Number(entry.value ?? 0).toFixed(1)} pts
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const RwandaInflationChart: React.FC<RwandaInflationChartProps> = ({
  series,
  isDark,
}) => {
  const theme = getChartTheme(isDark);

  const validPoints = series.filter(
    (pt) => pt.urbanCpi !== null || pt.rwandaCpi !== null || pt.ruralCpi !== null
  );

  if (validPoints.length === 0) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        Monthly NISR Consumer Price Index trend points will appear once data loads.
      </div>
    );
  }

  return (
    <ChartFrame className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={validPoints}
          margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="urbanCpiGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.34} />
              <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={theme.gridStroke}
            vertical={false}
          />
          <XAxis
            dataKey="period"
            stroke={theme.axisStroke}
            tick={{ fill: theme.tickFill, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            minTickGap={18}
          />
          <YAxis
            stroke={theme.axisStroke}
            tick={{ fill: theme.tickFill, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            domain={['auto', 'auto']}
            tickFormatter={(v) => `${Number(v).toFixed(0)}`}
            width={48}
          />
          <Tooltip
            content={({ active, payload, label }) => (
              <CpiTooltip
                active={active}
                payload={payload}
                label={label}
                isDark={isDark}
              />
            )}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Area
            type="monotone"
            dataKey="urbanCpi"
            name="Urban CPI (Headline)"
            stroke="#D4AF37"
            strokeWidth={2.6}
            fill="url(#urbanCpiGrad)"
            dot={{ r: 2.5, fill: '#D4AF37' }}
            activeDot={{ r: 6, strokeWidth: 2, stroke: isDark ? '#000' : '#fff' }}
            animationDuration={950}
            animationEasing="ease-out"
          />
          <Area
            type="monotone"
            dataKey="rwandaCpi"
            name="National CPI (Rwanda)"
            stroke={isDark ? '#F5F5F5' : '#111111'}
            strokeWidth={2}
            fill="transparent"
            dot={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#000' : '#fff' }}
            animationDuration={1050}
            animationBegin={120}
            animationEasing="ease-out"
          />
          <Area
            type="monotone"
            dataKey="ruralCpi"
            name="Rural CPI"
            stroke={isDark ? '#A3A3A3' : '#96771B'}
            strokeWidth={1.8}
            strokeDasharray="5 4"
            fill="transparent"
            dot={false}
            activeDot={{ r: 4.5, strokeWidth: 2, stroke: isDark ? '#000' : '#fff' }}
            animationDuration={1150}
            animationBegin={220}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};
