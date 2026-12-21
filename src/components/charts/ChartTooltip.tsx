import React from 'react';
import { motion } from 'motion/react';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';

interface ChartFrameProps {
  children: React.ReactNode;
  className?: string;
}

export const ChartFrame: React.FC<ChartFrameProps> = ({
  children,
  className = '',
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export interface TooltipPayloadItem {
  name?: string | number;
  value?: number | string | readonly (string | number)[];
  color?: string;
  dataKey?: string | number | ((obj: any) => any);
}

interface CustomChartTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
  label?: string | number;
  currency: CurrencyCode;
  isDark: boolean;
  extraNote?: (payload: ReadonlyArray<TooltipPayloadItem>) => string | null;
}

export const CustomChartTooltip: React.FC<CustomChartTooltipProps> = ({
  active,
  payload,
  label,
  currency,
  isDark,
  extraNote,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const note = extraNote ? extraNote(payload) : null;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 shadow-xl backdrop-blur-md text-xs min-w-[170px] ${
        isDark
          ? 'bg-[#0B0B0B]/95 border-[#D4AF37]/40 text-white'
          : 'bg-white/95 border-[#E7DEC3] text-[#111111]'
      }`}
    >
      {label !== undefined && label !== '' && (
        <p className="font-semibold text-[11px] uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37] mb-1.5">
          {String(label)}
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
              {formatCurrency(Number(entry.value ?? 0), currency)}
            </span>
          </div>
        ))}
      </div>
      {note && (
        <p className="mt-2 pt-1.5 border-t border-[#EAE4D3] dark:border-[#242424] text-[11px] font-mono tabular-nums text-[#96771B] dark:text-[#F3D675]">
          {note}
        </p>
      )}
    </div>
  );
};
