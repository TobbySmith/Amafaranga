import {
  format,
  isValid,
  parseISO,
  startOfMonth,
  endOfMonth,
  subMonths,
  startOfYear,
  endOfYear,
} from 'date-fns';
import type { CurrencyCode, DateFilterPreset } from '../types/finance';

export function formatCurrency(
  amount: number,
  currency: CurrencyCode = 'RWF',
  compact = false
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const isNegative = safeAmount < 0;
  const abs = Math.abs(safeAmount);

  if (compact && abs >= 1_000_000) {
    const millions = (abs / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${isNegative ? '-' : ''}${currency} ${millions}M`;
  }

  if (currency === 'RWF') {
    const formatted = Math.round(abs).toLocaleString('en-US');
    return `${isNegative ? '-' : ''}RWF ${formatted}`;
  }

  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isNegative ? '-' : ''}${currency} ${formatted}`;
}

export function formatSignedCurrency(
  amount: number,
  currency: CurrencyCode = 'RWF'
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe > 0) return `+${formatCurrency(safe, currency)}`;
  if (safe < 0) return formatCurrency(safe, currency);
  return formatCurrency(0, currency);
}

export function formatNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return '—';
  const parsed = parseISO(dateStr);
  if (!isValid(parsed)) return dateStr;
  return format(parsed, 'dd MMM yyyy');
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const parsed = parseISO(`${monthKey}-01`);
  if (!isValid(parsed)) return monthKey;
  return format(parsed, 'MMMM yyyy');
}

export function formatMonthShort(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const parsed = parseISO(`${monthKey}-01`);
  if (!isValid(parsed)) return monthKey;
  return format(parsed, 'MMM yy');
}

export function getCurrentMonthKey(): string {
  return format(new Date(), 'yyyy-MM');
}

export function getTodayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = parseISO(dateStr);
  return isValid(parsed) && format(parsed, 'yyyy-MM-dd') === dateStr;
}

export function getMonthDateBounds(monthKey: string): { start: string; end: string } {
  const base = /^\d{4}-\d{2}$/.test(monthKey)
    ? parseISO(`${monthKey}-01`)
    : new Date();
  return {
    start: format(startOfMonth(base), 'yyyy-MM-dd'),
    end: format(endOfMonth(base), 'yyyy-MM-dd'),
  };
}

export function getPreviousMonthKey(monthKey: string): string {
  const base = /^\d{4}-\d{2}$/.test(monthKey)
    ? parseISO(`${monthKey}-01`)
    : new Date();
  return format(subMonths(base, 1), 'yyyy-MM');
}

export function getDateRangeFromPreset(
  preset: DateFilterPreset,
  selectedMonth: string,
  customStart?: string,
  customEnd?: string
): { start: string; end: string; label: string } {
  const anchor = /^\d{4}-\d{2}$/.test(selectedMonth)
    ? parseISO(`${selectedMonth}-01`)
    : new Date();

  switch (preset) {
    case 'this_month': {
      return {
        start: format(startOfMonth(anchor), 'yyyy-MM-dd'),
        end: format(endOfMonth(anchor), 'yyyy-MM-dd'),
        label: format(anchor, 'MMMM yyyy'),
      };
    }
    case 'last_month': {
      const prev = subMonths(anchor, 1);
      return {
        start: format(startOfMonth(prev), 'yyyy-MM-dd'),
        end: format(endOfMonth(prev), 'yyyy-MM-dd'),
        label: format(prev, 'MMMM yyyy'),
      };
    }
    case 'last_3_months': {
      const start = startOfMonth(subMonths(anchor, 2));
      const end = endOfMonth(anchor);
      return {
        start: format(start, 'yyyy-MM-dd'),
        end: format(end, 'yyyy-MM-dd'),
        label: `${format(start, 'MMM yyyy')} – ${format(end, 'MMM yyyy')}`,
      };
    }
    case 'last_6_months': {
      const start = startOfMonth(subMonths(anchor, 5));
      const end = endOfMonth(anchor);
      return {
        start: format(start, 'yyyy-MM-dd'),
        end: format(end, 'yyyy-MM-dd'),
        label: `${format(start, 'MMM yyyy')} – ${format(end, 'MMM yyyy')}`,
      };
    }
    case 'this_year': {
      const start = startOfYear(anchor);
      const end = endOfYear(anchor);
      return {
        start: format(start, 'yyyy-MM-dd'),
        end: format(end, 'yyyy-MM-dd'),
        label: format(anchor, 'yyyy'),
      };
    }
    case 'custom': {
      const fallbackStart = format(startOfMonth(anchor), 'yyyy-MM-dd');
      const fallbackEnd = format(endOfMonth(anchor), 'yyyy-MM-dd');
      const start = customStart && isValidDateString(customStart) ? customStart : fallbackStart;
      const end = customEnd && isValidDateString(customEnd) ? customEnd : fallbackEnd;
      return {
        start: start <= end ? start : end,
        end: start <= end ? end : start,
        label: `${formatDateDisplay(start <= end ? start : end)} – ${formatDateDisplay(start <= end ? end : start)}`,
      };
    }
  }
}

export function generateId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${random}`;
}

export function generateTransactionCode(
  prefix: 'EXP' | 'INC' | 'SAV' | 'CRD' | 'CRP'
): string {
  const stamp = format(new Date(), 'yyyyMMdd');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}-${suffix}`;
}
