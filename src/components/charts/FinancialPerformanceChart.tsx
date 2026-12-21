import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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

export const FinancialPerformanceChart: React.FC<ChartProps> = ({
  data,
  currency,
  isDark,
}) => {
  const theme = getChartTheme(isDark);
  const hasData = data.some(
    (d) => d.income > 0 || d.expenses > 0 || d.balance !== 0
  );

  if (!hasData) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        Monthly income, expenses, and remaining balance performance trends will appear here once transactions are added.
      </div>
    );
  }

  return (
    <ChartFrame className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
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
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line
            type="monotone"
            dataKey="income"
            name="Income"
            stroke={theme.incomeColor}
            strokeWidth={2.5}
            dot={{ r: 3, fill: theme.incomeColor }}
            activeDot={{ r: 6, strokeWidth: 2, stroke: isDark ? '#000' : '#fff' }}
            animationDuration={950}
            animationEasing="ease-out"
          />
          <Line
            type="monotone"
            dataKey="expenses"
            name="Expenses"
            stroke={theme.expenseColor}
            strokeWidth={2.2}
            strokeDasharray="5 4"
            dot={{ r: 3, fill: theme.expenseColor }}
            activeDot={{ r: 5.5, strokeWidth: 2, stroke: isDark ? '#000' : '#fff' }}
            animationDuration={1050}
            animationBegin={120}
            animationEasing="ease-out"
          />
          <Line
            type="monotone"
            dataKey="balance"
            name="Remaining Balance"
            stroke={theme.balanceColor}
            strokeWidth={2.4}
            dot={{ r: 3, fill: theme.balanceColor }}
            activeDot={{ r: 6, strokeWidth: 2, stroke: isDark ? '#000' : '#fff' }}
            animationDuration={1150}
            animationBegin={220}
            animationEasing="ease-out"
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};
