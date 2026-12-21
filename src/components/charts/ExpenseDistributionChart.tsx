import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import { ChartFrame, CustomChartTooltip } from './ChartTooltip';

export interface ExpensePieSlice {
  name: string;
  value: number;
  color: string;
}

interface ExpenseDistributionChartProps {
  slices: ExpensePieSlice[];
  currency: CurrencyCode;
  isDark: boolean;
}

const DARK_PALETTE = [
  '#D4AF37',
  '#FFFFFF',
  '#E8C966',
  '#A3A3A3',
  '#96771B',
  '#525252',
  '#F3D675',
  '#737373',
];

const LIGHT_PALETTE = [
  '#D4AF37',
  '#111111',
  '#96771B',
  '#E8C966',
  '#525252',
  '#B8962E',
  '#737373',
  '#DFBD52',
];

export const ExpenseDistributionChart: React.FC<ExpenseDistributionChartProps> = ({
  slices,
  currency,
  isDark,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;
  const total = slices.reduce((sum, s) => sum + s.value, 0);

  if (slices.length === 0 || total <= 0) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        No expenses recorded in this date range yet.
      </div>
    );
  }

  const activeSlice =
    activeIndex !== null && slices[activeIndex] ? slices[activeIndex] : null;

  return (
    <ChartFrame className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
      <div className="relative h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={88}
              paddingAngle={2.5}
              animationBegin={80}
              animationDuration={900}
              animationEasing="ease-out"
              onMouseEnter={(_, idx) => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              {slices.map((entry, idx) => {
                const dimmed = activeIndex !== null && activeIndex !== idx;
                return (
                  <Cell
                    key={entry.name}
                    fill={palette[idx % palette.length]}
                    fillOpacity={dimmed ? 0.35 : 1}
                    stroke="none"
                    style={{ transition: 'fill-opacity 180ms ease', cursor: 'pointer' }}
                  />
                );
              })}
            </Pie>
            <Tooltip
              content={({ active, payload }) => (
                <CustomChartTooltip
                  active={active}
                  payload={payload}
                  currency={currency}
                  isDark={isDark}
                />
              )}
            />
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate max-w-[105px]">
            {activeSlice ? activeSlice.name : 'Total Spent'}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-[#111111] dark:text-white mt-0.5">
            {formatCurrency(activeSlice ? activeSlice.value : total, currency, true)}
          </span>
          {activeSlice && (
            <span className="text-[11px] font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
              {((activeSlice.value / total) * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
        {slices.slice(0, 8).map((slice, idx) => {
          const pct = (slice.value / total) * 100;
          const swatch = palette[idx % palette.length];
          const isHovered = activeIndex === idx;
          return (
            <motion.div
              key={slice.name}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: 0.3,
                delay: idx * 0.04,
                ease: [0.16, 1, 0.3, 1],
              }}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              className={`rounded-lg px-2 py-1.5 transition-colors cursor-pointer ${
                isHovered
                  ? 'bg-[#FFF8E1] dark:bg-[#17140A]'
                  : 'border-b border-[#EAE4D3]/60 dark:border-[#242424] last:border-none'
              }`}
            >
              <div className="flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0 border border-[#EAE4D3] dark:border-[#242424]"
                    style={{ backgroundColor: swatch }}
                  />
                  <span className="text-neutral-700 dark:text-neutral-300 truncate font-medium">
                    {slice.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  <span className="text-neutral-500 dark:text-neutral-400">
                    {pct.toFixed(1)}%
                  </span>
                  <span className="font-semibold text-[#111111] dark:text-white">
                    {formatCurrency(slice.value, currency)}
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </ChartFrame>
  );
};
