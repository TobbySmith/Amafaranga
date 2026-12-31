import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getChartTheme } from '../../styles/chartTheme';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import { ChartFrame, CustomChartTooltip } from './ChartTooltip';

export interface YearPlannerChartPoint {
  monthKey: string;
  label: string;
  plannedIncome: number;
  actualIncome: number;
  plannedBudget: number;
  actualSpent: number;
  plannedSavings: number;
  projectedNet: number;
  cumulativeProjected: number;
}

interface YearCashflowChartProps {
  data: YearPlannerChartPoint[];
  currency: CurrencyCode;
  isDark: boolean;
  mode: 'flow' | 'cumulative';
}

export const YearCashflowChart: React.FC<YearCashflowChartProps> = ({
  data,
  currency,
  isDark,
  mode,
}) => {
  const theme = getChartTheme(isDark);
  const hasAnyValues = data.some(
    (d) =>
      d.plannedIncome > 0 ||
      d.actualIncome > 0 ||
      d.plannedBudget > 0 ||
      d.actualSpent > 0 ||
      d.plannedSavings > 0
  );

  if (!hasAnyValues) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-6">
        Enter expected salary or monthly budget limits in the planner below to see your live 12-month cashflow projection.
      </div>
    );
  }

  if (mode === 'cumulative') {
    return (
      <ChartFrame className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="yearCumGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#D4AF37" stopOpacity={0.38} />
                <stop offset="100%" stopColor="#D4AF37" stopOpacity={0.02} />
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
              width={78}
            />
            <ReferenceLine
              y={0}
              stroke={isDark ? '#525252' : '#A3A3A3'}
              strokeDasharray="4 4"
            />
            <Tooltip
              content={({ active, payload, label }) => (
                <CustomChartTooltip
                  active={active}
                  payload={payload}
                  label={label}
                  currency={currency}
                  isDark={isDark}
                  extraNote={(items) => {
                    const cum = Number(
                      items.find((i) => i.dataKey === 'cumulativeProjected')?.value ?? 0
                    );
                    return `Projected year-to-date: ${cum >= 0 ? '+' : ''}${formatCurrency(cum, currency)}`;
                  }}
                />
              )}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Area
              type="monotone"
              dataKey="cumulativeProjected"
              name="Cumulative Cashflow"
              stroke="#D4AF37"
              strokeWidth={2.5}
              fill="url(#yearCumGrad)"
              dot={{ r: 3, fill: '#D4AF37', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#F3D675', stroke: '#111111', strokeWidth: 1.5 }}
              animationDuration={550}
            />
            <Area
              type="monotone"
              dataKey="projectedNet"
              name="Monthly Projected Net"
              stroke={isDark ? '#A3A3A3' : '#3F3F46'}
              strokeWidth={1.5}
              strokeDasharray="4 3"
              fill="transparent"
              dot={false}
              animationDuration={600}
            />
          </AreaChart>
        </ResponsiveContainer>
      </ChartFrame>
    );
  }

  return (
    <ChartFrame className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="yrPlanIncGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F3D675" />
              <stop offset="60%" stopColor="#D4AF37" />
              <stop offset="100%" stopColor="#96771B" />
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
            width={78}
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
                  const inc = Number(
                    items.find((i) => i.dataKey === 'plannedIncome')?.value ?? 0
                  );
                  const bud = Number(
                    items.find((i) => i.dataKey === 'plannedBudget')?.value ?? 0
                  );
                  const net = inc - bud;
                  return `Income minus budget: ${net >= 0 ? '+' : ''}${formatCurrency(net, currency)}`;
                }}
              />
            )}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            dataKey="plannedIncome"
            name="Planned Income"
            fill="url(#yrPlanIncGrad)"
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
            animationDuration={500}
          />
          <Bar
            dataKey="plannedBudget"
            name="Planned Budget"
            fill={isDark ? '#525252' : '#B59B56'}
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
            animationDuration={550}
          />
          <Bar
            dataKey="actualSpent"
            name="Actual Spent"
            fill={isDark ? '#E5E5E5' : '#171717'}
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
            animationDuration={600}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};
