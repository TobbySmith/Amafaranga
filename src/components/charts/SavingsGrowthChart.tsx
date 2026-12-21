import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonthlyChartPoint } from '../../services/calculations';
import { getChartTheme } from '../../styles/chartTheme';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import { ChartFrame, CustomChartTooltip } from './ChartTooltip';

interface ChartProps {
  data: MonthlyChartPoint[];
  currency: CurrencyCode;
  isDark: boolean;
}

export const SavingsGrowthChart: React.FC<ChartProps> = ({
  data,
  currency,
  isDark,
}) => {
  const theme = getChartTheme(isDark);
  const hasData = data.some((d) => d.cumulativeSavings > 0 || d.savings !== 0);
  const strokeColor = '#D4AF37';

  if (!hasData) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        Add confirmed savings contributions to visualize cumulative savings growth over time.
      </div>
    );
  }

  return (
    <ChartFrame className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="savingsAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F3D675" stopOpacity={0.38} />
              <stop offset="55%" stopColor="#D4AF37" stopOpacity={0.18} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={theme.gridStroke} vertical={false} />
          <XAxis
            dataKey="label"
            stroke={theme.axisStroke}
            tick={{ fill: theme.tickFill, fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            stroke={theme.axisStroke}
            tick={{ fill: theme.tickFill, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCurrency(Number(v), currency, true)}
            width={76}
          />
          <Tooltip
            content={({ active, payload, label }) => (
              <CustomChartTooltip
                active={active}
                payload={payload}
                label={label}
                currency={currency}
                isDark={isDark}
              />
            )}
          />
          <Area
            type="monotone"
            dataKey="cumulativeSavings"
            name="Cumulative Savings"
            stroke={strokeColor}
            strokeWidth={2.75}
            fillOpacity={1}
            fill="url(#savingsAreaGrad)"
            dot={{ r: 3, fill: strokeColor, strokeWidth: 0 }}
            activeDot={{
              r: 6,
              fill: '#F3D675',
              stroke: isDark ? '#000000' : '#FFFFFF',
              strokeWidth: 2,
            }}
            animationDuration={1050}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};
