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
import type { CreditorMetrics } from '../../services/calculations';
import { getChartTheme } from '../../styles/chartTheme';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import { ChartFrame, CustomChartTooltip } from './ChartTooltip';

interface CreditorsBalanceChartProps {
  metrics: CreditorMetrics[];
  currency: CurrencyCode;
  isDark: boolean;
}

export const CreditorsBalanceChart: React.FC<CreditorsBalanceChartProps> = ({
  metrics,
  currency,
  isDark,
}) => {
  const theme = getChartTheme(isDark);

  const chartData = metrics
    .slice()
    .sort((a, b) => b.remainingBalance - a.remainingBalance)
    .slice(0, 8)
    .map((m) => ({
      name:
        m.creditor.name.length > 16
          ? `${m.creditor.name.slice(0, 14)}…`
          : m.creditor.name,
      fullName: m.creditor.name,
      repaid: m.totalRepaid,
      remaining: m.remainingBalance,
    }));

  if (chartData.length === 0) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        Add your creditors to visualize repaid vs remaining balances across lenders.
      </div>
    );
  }

  return (
    <ChartFrame className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={theme.gridStroke}
            vertical={false}
          />
          <XAxis
            dataKey="name"
            stroke={theme.axisStroke}
            tick={{ fill: theme.tickFill, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            stroke={theme.axisStroke}
            tick={{ fill: theme.tickFill, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCurrency(Number(v), currency, true)}
            width={74}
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
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            dataKey="repaid"
            name="Repaid"
            stackId="debt"
            fill="#D4AF37"
            radius={[0, 0, 4, 4]}
            animationDuration={850}
            animationEasing="ease-out"
          />
          <Bar
            dataKey="remaining"
            name="Remaining Owed"
            stackId="debt"
            fill={isDark ? '#404040' : '#111111'}
            radius={[4, 4, 0, 0]}
            animationDuration={950}
            animationBegin={100}
            animationEasing="ease-out"
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};
