import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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

export const SavingsVsExpensesChart: React.FC<ChartProps> = ({
  data,
  currency,
  isDark,
}) => {
  const theme = getChartTheme(isDark);
  const hasData = data.some((d) => d.savings !== 0 || d.expenses > 0);

  if (!hasData) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        Track both savings contributions and monthly expenses to compare how your money is allocated.
      </div>
    );
  }

  return (
    <ChartFrame className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="savVsExpGold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F3D675" />
              <stop offset="100%" stopColor="#D4AF37" />
            </linearGradient>
            <linearGradient id="savVsExpDark" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isDark ? '#737373' : '#333333'} />
              <stop offset="100%" stopColor={isDark ? '#3A3A3A' : '#111111'} />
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
            cursor={{ fill: isDark ? 'rgba(212,175,55,0.08)' : 'rgba(212,175,55,0.1)' }}
            content={({ active, payload, label }) => (
              <CustomChartTooltip
                active={active}
                payload={payload}
                label={label}
                currency={currency}
                isDark={isDark}
                extraNote={(items) => {
                  const sav = Number(items.find((i) => i.dataKey === 'savings')?.value ?? 0);
                  const exp = Number(items.find((i) => i.dataKey === 'expenses')?.value ?? 0);
                  const total = Math.max(0, sav) + Math.max(0, exp);
                  if (total <= 0) return null;
                  return `Savings share: ${((Math.max(0, sav) / total) * 100).toFixed(1)}%`;
                }}
              />
            )}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            dataKey="savings"
            name="Net Savings"
            fill="url(#savVsExpGold)"
            radius={[8, 8, 0, 0]}
            maxBarSize={36}
            animationDuration={850}
            animationEasing="ease-out"
          />
          <Bar
            dataKey="expenses"
            name="Expenses"
            fill="url(#savVsExpDark)"
            radius={[8, 8, 0, 0]}
            maxBarSize={36}
            animationDuration={950}
            animationBegin={120}
            animationEasing="ease-out"
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};
