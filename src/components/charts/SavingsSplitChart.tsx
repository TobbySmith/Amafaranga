import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import { ChartFrame, CustomChartTooltip } from './ChartTooltip';

export interface SavingsSplitSlice {
  id: string;
  name: string;
  value: number;
  target: number;
}

interface SavingsSplitChartProps {
  slices: SavingsSplitSlice[];
  currency: CurrencyCode;
  isDark: boolean;
}

const SPLIT_COLORS_LIGHT = ['#D4AF37', '#111111', '#96771B'];
const SPLIT_COLORS_DARK = ['#D4AF37', '#FFFFFF', '#E8C966'];

export const SavingsSplitChart: React.FC<SavingsSplitChartProps> = ({
  slices,
  currency,
  isDark,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const palette = isDark ? SPLIT_COLORS_DARK : SPLIT_COLORS_LIGHT;
  const totalBalance = slices.reduce((sum, s) => sum + s.value, 0);

  if (totalBalance <= 0) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400 text-center px-4">
        Deposit into your unified savings account to see your live split across Personal, Emergency Fund, and Entertainment.
      </div>
    );
  }

  const activeSlice =
    activeIndex !== null && slices[activeIndex] ? slices[activeIndex] : null;

  return (
    <ChartFrame className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
      <div className="relative h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={62}
              outerRadius={92}
              paddingAngle={3}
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
                    key={entry.id}
                    fill={palette[idx % palette.length]}
                    fillOpacity={dimmed ? 0.38 : 1}
                    stroke="none"
                    style={{
                      transition: 'fill-opacity 180ms ease, transform 180ms ease',
                      cursor: 'pointer',
                    }}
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

        {/* Center Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate max-w-[120px]">
            {activeSlice ? activeSlice.name : 'Unified Total'}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-[#111111] dark:text-white mt-0.5">
            {formatCurrency(
              activeSlice ? activeSlice.value : totalBalance,
              currency,
              true
            )}
          </span>
          {activeSlice && (
            <span className="text-[11px] font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
              {((activeSlice.value / totalBalance) * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {slices.map((slice, idx) => {
          const pct = (slice.value / totalBalance) * 100;
          const color = palette[idx % palette.length];
          const isHovered = activeIndex === idx;
          return (
            <motion.div
              key={slice.id}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: 0.35,
                delay: idx * 0.08,
                ease: [0.16, 1, 0.3, 1],
              }}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              className={`rounded-xl px-3 py-2.5 border transition-colors cursor-pointer ${
                isHovered
                  ? 'border-[#D4AF37] bg-[#FFF8E1]/70 dark:bg-[#161308]'
                  : 'border-[#EAE4D3]/80 dark:border-[#242424] bg-[#FFFDF7] dark:bg-black/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0 border border-[#EAE4D3] dark:border-[#242424]"
                    style={{ backgroundColor: color }}
                  />
                  <span className="font-semibold text-[#111111] dark:text-white truncate">
                    {slice.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                  <span className="text-neutral-500 dark:text-neutral-400">
                    {pct.toFixed(1)}%
                  </span>
                  <span className="font-semibold text-[#111111] dark:text-white">
                    {formatCurrency(slice.value, currency)}
                  </span>
                </div>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#F5EFE0] dark:bg-[#1A1A1A] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, pct / 100) }}
                  transition={{
                    duration: 0.75,
                    delay: 0.1 + idx * 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  style={{ backgroundColor: color }}
                  className="h-full w-full origin-left rounded-full"
                />
              </div>
            </motion.div>
          );
        })}
      </div>
    </ChartFrame>
  );
};
