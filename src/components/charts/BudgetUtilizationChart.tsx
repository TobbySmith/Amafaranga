import React from 'react';
import { motion } from 'motion/react';
import type { CategorySpendItem } from '../../services/calculations';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';

interface BudgetUtilizationChartProps {
  items: CategorySpendItem[];
  currency: CurrencyCode;
  onNavigateBudget?: () => void;
}

export const BudgetUtilizationChart: React.FC<BudgetUtilizationChartProps> = ({
  items,
  currency,
  onNavigateBudget,
}) => {
  const activeItems = items
    .filter((i) => i.limit > 0 || i.spent > 0)
    .sort((a, b) => b.utilizationPct - a.utilizationPct || b.spent - a.spent)
    .slice(0, 7);

  if (activeItems.length === 0) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Set monthly spending limits in Budget to monitor category utilization in real time.
        </p>
        {onNavigateBudget && (
          <button
            type="button"
            onClick={onNavigateBudget}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#D4AF37] hover:bg-[#C19F33] text-black transition-colors cursor-pointer"
          >
            Configure Monthly Budget
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {activeItems.map((item, idx) => {
        const clampedPct = Math.min(100, item.utilizationPct);
        const barColor =
          item.status === 'exceeded'
            ? 'bg-black dark:bg-white'
            : item.status === 'warning'
            ? 'bg-[#96771B] dark:bg-[#E8C966]'
            : 'bg-[#D4AF37]';

        const statusLabel =
          item.status === 'exceeded'
            ? 'Exceeded'
            : item.status === 'warning'
            ? 'Near limit'
            : item.limit > 0
            ? 'On track'
            : 'No limit';

        return (
          <motion.div
            key={item.categoryId}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.32,
              delay: idx * 0.05,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
                  {item.name}
                </span>
                <span className="text-neutral-400" aria-hidden="true">
                  ·
                </span>
                <span
                  className={
                    item.status === 'exceeded'
                      ? 'text-black dark:text-white font-semibold'
                      : item.status === 'warning'
                      ? 'text-[#96771B] dark:text-[#D4AF37] font-medium'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }
                >
                  {statusLabel}
                </span>
              </div>
              <div className="font-mono tabular-nums text-neutral-700 dark:text-neutral-300 shrink-0">
                {formatCurrency(item.spent, currency)}
                {item.limit > 0 ? ` / ${formatCurrency(item.limit, currency)}` : ''}
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-[#F5EFE0] dark:bg-[#1A1A1A] overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: item.limit > 0 ? clampedPct / 100 : 1 }}
                transition={{
                  duration: 0.75,
                  delay: 0.08 + idx * 0.05,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={`h-full w-full origin-left rounded-full ${barColor}`}
              />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};
