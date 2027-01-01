import React, { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  ArrowRightToLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Plus,
  X,
} from 'lucide-react';
import {
  YearCashflowChart,
  type YearPlannerChartPoint,
} from '../components/charts/YearCashflowChart';
import {
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  UNIFIED_SAVINGS_BUCKETS,
} from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import {
  createBudgetCategory,
  setMonthlyCategoryLimit,
} from '../services/budgetService';
import { calculateCreditorMetrics } from '../services/calculations';
import {
  addIncome,
  updateSavingsGoal,
  upsertSalaryConfig,
} from '../services/transactionService';
import type { IncomeCategory, PaymentMethod } from '../types/finance';
import {
  formatCurrency,
  getCurrentMonthKey,
  getTodayDateString,
} from '../utils/formatters';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const PRESET_COLORS = [
  '#D4AF37',
  '#96771B',
  '#E8C966',
  '#111111',
  '#525252',
  '#B8962E',
];

function getMonthKeysForYear(year: number): string[] {
  return Array.from(
    { length: 12 },
    (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`
  );
}

function parseDraftNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '') return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function downloadCsvFile(csvContent: string, filename: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getAdditionalIncomeStorageKey(year: number): string {
  return `amafaranga_year_additional_income_v1_${year}`;
}

function readAdditionalIncomeMap(year: number): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(getAdditionalIncomeStorageKey(year));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeAdditionalIncomeMap(year: number, data: Record<string, number>): void {
  try {
    window.localStorage.setItem(getAdditionalIncomeStorageKey(year), JSON.stringify(data));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const YearPlanner: React.FC = () => {
  const { finance, preferences, updatePreferences, setRoute, notify, authUser, syncStatus } =
    useApp();

  const initialYear = useMemo(() => {
    const parsed = Number(preferences.selectedMonth.slice(0, 4));
    return Number.isFinite(parsed) && parsed >= 2000 && parsed <= 2100
      ? parsed
      : new Date().getFullYear();
  }, [preferences.selectedMonth]);

  const [year, setYear] = useState<number>(initialYear);
  const [incomeBasis, setIncomeBasis] = useState<'earned' | 'salary' | 'auto'>('auto');
  const [fixedSalaryDraft, setFixedSalaryDraft] = useState<string | null>(null);
  const [savingFixed, setSavingFixed] = useState<boolean>(false);
  const [additionalIncomeMap, setAdditionalIncomeMap] = useState<Record<string, number>>(() =>
    readAdditionalIncomeMap(initialYear)
  );
  const [additionalDrafts, setAdditionalDrafts] = useState<Record<string, string>>({});
  const [chartMode, setChartMode] = useState<'flow' | 'cumulative'>('flow');
  const [categoriesExpanded, setCategoriesExpanded] = useState<boolean>(true);
  const [showNotesRow, setShowNotesRow] = useState<boolean>(true);

  // Local live drafts keyed by cell ID so typing updates KPIs & chart immediately
  const [payDayDrafts, setPayDayDrafts] = useState<Record<string, string>>({});
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [savingsDrafts, setSavingsDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingLabel, setSavingLabel] = useState<string>('');
  const savingTimerRef = useRef<number | null>(null);

  // Baseline copy modal state
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [baselineSourceMonth, setBaselineSourceMonth] = useState<string>(() => {
    return preferences.selectedMonth.startsWith(`${initialYear}-`)
      ? preferences.selectedMonth
      : `${initialYear}-01`;
  });
  const [baselineScope, setBaselineScope] = useState<'remaining' | 'all'>('remaining');
  const [baselineCopySalary, setBaselineCopySalary] = useState(true);
  const [baselineCopyBudgets, setBaselineCopyBudgets] = useState(true);
  const [applyingBaseline, setApplyingBaseline] = useState(false);

  // New Category modal state
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatLimit, setNewCatLimit] = useState('');
  const [newCatColor, setNewCatColor] = useState('#D4AF37');
  const [creatingCat, setCreatingCat] = useState(false);

  // Quick Record Additional Income modal state (saves directly to Income Ledger)
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [extraDesc, setExtraDesc] = useState('');
  const [extraAmount, setExtraAmount] = useState('');
  const [extraCategory, setExtraCategory] = useState<IncomeCategory>('Additional Income');
  const [extraDate, setExtraDate] = useState(getTodayDateString());
  const [extraMethod, setExtraMethod] = useState<PaymentMethod>('Bank');
  const [extraNotes, setExtraNotes] = useState('');
  const [savingExtra, setSavingExtra] = useState(false);

  const monthKeys = useMemo(() => getMonthKeysForYear(year), [year]);
  const currentMonthKey = getCurrentMonthKey();
  const isDark = preferences.theme === 'dark';

  const flashSaved = (label = 'Saved') => {
    setSavingLabel(label);
    if (savingTimerRef.current !== null) {
      window.clearTimeout(savingTimerRef.current);
    }
    savingTimerRef.current = window.setTimeout(() => {
      setSavingLabel('');
    }, 2200);
  };

  // Lookup maps for O(1) cell reads
  const salaryConfigByMonth = useMemo(() => {
    const map = new Map<string, (typeof finance.salaryConfigs)[number]>();
    for (const cfg of finance.salaryConfigs) {
      map.set(cfg.monthKey, cfg);
    }
    return map;
  }, [finance.salaryConfigs]);

  const overrideMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const ov of finance.monthlyBudgets) {
      map.set(`${ov.monthKey}::${ov.categoryId}`, ov.limitAmount);
    }
    return map;
  }, [finance.monthlyBudgets]);

  const sortedCategories = useMemo(
    () => finance.budgetCategories.slice().sort((a, b) => a.sortOrder - b.sortOrder),
    [finance.budgetCategories]
  );

  // Actuals aggregated by month & category
  const actuals = useMemo(() => {
    const incomeByMonth = new Map<string, number>();
    const additionalIncomeActualByMonth = new Map<string, number>();
    const expenseByMonth = new Map<string, number>();
    const expenseByMonthCat = new Map<string, number>();
    const savingsNetByMonth = new Map<string, number>();
    const savingsNetByMonthGoal = new Map<string, number>();

    const yearPrefix = `${year}-`;

    for (const inc of finance.incomeTransactions) {
      if (!inc.date.startsWith(yearPrefix)) continue;
      const mk = inc.date.slice(0, 7);
      incomeByMonth.set(mk, (incomeByMonth.get(mk) ?? 0) + inc.amount);
      if (inc.category !== 'Salary') {
        additionalIncomeActualByMonth.set(
          mk,
          (additionalIncomeActualByMonth.get(mk) ?? 0) + inc.amount
        );
      }
    }

    for (const exp of finance.expenseTransactions) {
      if (!exp.date.startsWith(yearPrefix)) continue;
      const mk = exp.date.slice(0, 7);
      expenseByMonth.set(mk, (expenseByMonth.get(mk) ?? 0) + exp.amount);
      const catKey = `${mk}::${exp.category.toLowerCase()}`;
      expenseByMonthCat.set(catKey, (expenseByMonthCat.get(catKey) ?? 0) + exp.amount);
    }

    for (const sav of finance.savingsTransactions) {
      if (!sav.date.startsWith(yearPrefix)) continue;
      const mk = sav.date.slice(0, 7);
      const delta = sav.type === 'contribution' ? sav.amount : -sav.amount;
      savingsNetByMonth.set(mk, (savingsNetByMonth.get(mk) ?? 0) + delta);
      const goalKey = `${mk}::${sav.goalId}`;
      savingsNetByMonthGoal.set(goalKey, (savingsNetByMonthGoal.get(goalKey) ?? 0) + delta);
    }

    return {
      incomeByMonth,
      additionalIncomeActualByMonth,
      expenseByMonth,
      expenseByMonthCat,
      savingsNetByMonth,
      savingsNetByMonthGoal,
    };
  }, [
    year,
    finance.incomeTransactions,
    finance.expenseTransactions,
    finance.savingsTransactions,
  ]);

  // Debt metrics for the selected year
  const debtSummary = useMemo(() => {
    const metrics = calculateCreditorMetrics(
      finance.creditors,
      finance.creditorTransactions,
      getTodayDateString()
    );
    const yearPrefix = `${year}-`;
    const dueThisYear = metrics
      .filter((m) => m.status !== 'paid' && m.creditor.dueDate?.startsWith(yearPrefix))
      .reduce((sum, m) => sum + m.remainingBalance, 0);
    const repaymentsLogged = finance.creditorTransactions
      .filter((t) => t.type === 'repayment' && t.date.startsWith(yearPrefix))
      .reduce((sum, t) => sum + t.amount, 0);
    return {
      dueThisYear,
      repaymentsLogged,
      dueCount: metrics.filter(
        (m) => m.status !== 'paid' && m.creditor.dueDate?.startsWith(yearPrefix)
      ).length,
    };
  }, [year, finance.creditors, finance.creditorTransactions]);

  // Base monthly fixed salary derived from configured months in this year
  const fixedBaseSalary = useMemo(() => {
    const preferredMk = preferences.selectedMonth.startsWith(`${year}-`)
      ? preferences.selectedMonth
      : '';
    if (preferredMk) {
      const preferredVal = salaryConfigByMonth.get(preferredMk)?.expectedSalary ?? 0;
      if (preferredVal > 0) return preferredVal;
    }
    for (const mk of monthKeys) {
      const val = salaryConfigByMonth.get(mk)?.expectedSalary ?? 0;
      if (val > 0) return val;
    }
    return 0;
  }, [monthKeys, preferences.selectedMonth, salaryConfigByMonth, year]);

  // Helpers reading live draft first, then stored DB/local value
  // Salary is always fixed across all 12 months
  const getEffectiveSalary = (_mk?: string): number => {
    if (fixedSalaryDraft !== null) {
      const parsed = parseDraftNumber(fixedSalaryDraft);
      if (parsed !== null) return parsed;
    }
    return fixedBaseSalary;
  };

  // Additional income is optional / not fixed — immediately includes recorded Income Ledger entries
  const getEffectiveAdditionalIncome = (mk: string): number => {
    const ledgerExtra = actuals.additionalIncomeActualByMonth.get(mk) ?? 0;
    if (additionalDrafts[mk] !== undefined) {
      const parsed = parseDraftNumber(additionalDrafts[mk]);
      if (parsed !== null) return Math.max(ledgerExtra, parsed);
    }
    const plannedExtra = additionalIncomeMap[mk] ?? 0;
    return Math.max(ledgerExtra, plannedExtra);
  };

  const getEffectivePayDay = (mk: string): number => {
    if (payDayDrafts[mk] !== undefined) {
      const num = Number(payDayDrafts[mk]);
      if (Number.isFinite(num) && num >= 1 && num <= 31) return Math.round(num);
    }
    return salaryConfigByMonth.get(mk)?.payDay ?? 25;
  };

  const getEffectiveNote = (mk: string): string => {
    if (noteDrafts[mk] !== undefined) return noteDrafts[mk];
    return salaryConfigByMonth.get(mk)?.notes ?? '';
  };

  const getEffectiveCategoryLimit = (categoryId: string, mk: string, fallback: number): number => {
    const key = `${mk}::${categoryId}`;
    if (budgetDrafts[key] !== undefined) {
      const parsed = parseDraftNumber(budgetDrafts[key]);
      if (parsed !== null) return parsed;
    }
    return overrideMap.has(key) ? overrideMap.get(key)! : fallback;
  };

  const getEffectiveGoalMonthly = (goalId: string, fallback: number): number => {
    if (savingsDrafts[goalId] !== undefined) {
      const parsed = parseDraftNumber(savingsDrafts[goalId]);
      if (parsed !== null) return parsed;
    }
    return fallback;
  };

  const orderedSavingsGoals = useMemo(() => {
    const order = new Map<string, number>(
      UNIFIED_SAVINGS_BUCKETS.map((b, idx) => [b.id, idx])
    );
    return finance.savingsGoals
      .slice()
      .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }, [finance.savingsGoals]);

  // Monthly planned savings sum across the 3 unified buckets (fallback for months with no deposits yet)
  const monthlyPlannedSavings = useMemo(() => {
    return orderedSavingsGoals.reduce((sum, goal) => {
      const val =
        savingsDrafts[goal.id] !== undefined
          ? parseDraftNumber(savingsDrafts[goal.id]) ?? goal.plannedMonthlyContribution
          : goal.plannedMonthlyContribution;
      return sum + val;
    }, 0);
  }, [orderedSavingsGoals, savingsDrafts]);

  // Earned income run-rate across months with logged income in this year
  const earnedStats = useMemo(() => {
    const monthsWithEarned = monthKeys.filter(
      (mk) => (actuals.incomeByMonth.get(mk) ?? 0) > 0
    );
    const totalEarned = monthsWithEarned.reduce(
      (sum, mk) => sum + (actuals.incomeByMonth.get(mk) ?? 0),
      0
    );
    const count = monthsWithEarned.length;
    const avgMonthlyEarned = count > 0 ? totalEarned / count : 0;
    const annualizedFromEarned = avgMonthlyEarned * 12;
    return {
      totalEarned,
      monthsWithEarned: count,
      avgMonthlyEarned,
      annualizedFromEarned,
    };
  }, [monthKeys, actuals.incomeByMonth]);

  // Baseline monthly budget directly from Budget categories default limits
  const baselineMonthlyBudget = useMemo(
    () => sortedCategories.reduce((sum, cat) => sum + cat.monthlyLimit, 0),
    [sortedCategories]
  );

  // Auto-select 'earned' when the user has logged income, otherwise 'salary'
  const activeIncomeBasis: 'earned' | 'salary' =
    incomeBasis === 'auto'
      ? earnedStats.totalEarned > 0
        ? 'earned'
        : 'salary'
      : incomeBasis;

  // Real-time 12-month rollups & chart series
  const monthlyData: YearPlannerChartPoint[] = useMemo(() => {
    let cumulative = 0;
    return monthKeys.map((mk, idx) => {
      const salaryPlan = getEffectiveSalary(mk);
      const additionalPlan = getEffectiveAdditionalIncome(mk);
      const combinedPlan = salaryPlan + additionalPlan;
      const actualIncome = actuals.incomeByMonth.get(mk) ?? 0;
      const plannedIncome =
        activeIncomeBasis === 'earned'
          ? actualIncome > 0
            ? actualIncome
            : earnedStats.avgMonthlyEarned > 0
            ? earnedStats.avgMonthlyEarned
            : combinedPlan
          : combinedPlan;
      const plannedBudget = sortedCategories.reduce(
        (sum, cat) => sum + getEffectiveCategoryLimit(cat.id, mk, cat.monthlyLimit),
        0
      );
      const actualSpent = actuals.expenseByMonth.get(mk) ?? 0;
      // Use real-time total savings recorded in Savings for the month when present; otherwise use monthly plan
      const actualMonthSavings = actuals.savingsNetByMonth.get(mk) ?? 0;
      const plannedSavings =
        actualMonthSavings !== 0 ? actualMonthSavings : monthlyPlannedSavings;
      const projectedNet = plannedIncome - plannedBudget - plannedSavings;
      cumulative += projectedNet;

      return {
        monthKey: mk,
        label: MONTH_SHORT[idx],
        plannedIncome,
        actualIncome,
        plannedBudget,
        actualSpent,
        plannedSavings,
        projectedNet,
        cumulativeProjected: cumulative,
      };
    });
  }, [
    monthKeys,
    sortedCategories,
    actuals,
    monthlyPlannedSavings,
    overrideMap,
    fixedSalaryDraft,
    fixedBaseSalary,
    additionalIncomeMap,
    additionalDrafts,
    budgetDrafts,
    activeIncomeBasis,
    earnedStats.avgMonthlyEarned,
  ]);

  const annualTotals = useMemo(() => {
    const fixedMonthly = getEffectiveSalary();
    const plannedSalaryIncome = fixedMonthly * 12;
    const plannedAdditionalIncome = monthKeys.reduce(
      (s, mk) => s + getEffectiveAdditionalIncome(mk),
      0
    );
    const actualAdditionalIncome = monthKeys.reduce(
      (s, mk) => s + (actuals.additionalIncomeActualByMonth.get(mk) ?? 0),
      0
    );
    const manualAdditionalIncomeTotal = monthKeys.reduce(
      (s, mk) => s + (additionalIncomeMap[mk] ?? 0),
      0
    );
    const plannedTotalIncome = plannedSalaryIncome + plannedAdditionalIncome;
    const plannedIncome = monthlyData.reduce((s, m) => s + m.plannedIncome, 0);
    const actualIncome = monthlyData.reduce((s, m) => s + m.actualIncome, 0);
    const plannedBudget = monthlyData.reduce((s, m) => s + m.plannedBudget, 0);
    const avgMonthlyBudget = plannedBudget / 12;
    const actualSpent = monthlyData.reduce((s, m) => s + m.actualSpent, 0);
    const plannedSavings = monthlyData.reduce((s, m) => s + m.plannedSavings, 0);
    const actualSavings = monthKeys.reduce(
      (s, mk) => s + (actuals.savingsNetByMonth.get(mk) ?? 0),
      0
    );
    const projectedNet = plannedIncome - plannedBudget - plannedSavings;
    const savingsRate =
      plannedIncome > 0
        ? ((plannedSavings + Math.max(0, projectedNet)) / plannedIncome) * 100
        : 0;
    const utilizationPct = plannedBudget > 0 ? (actualSpent / plannedBudget) * 100 : 0;

    return {
      fixedMonthly,
      plannedSalaryIncome,
      plannedAdditionalIncome,
      actualAdditionalIncome,
      manualAdditionalIncomeTotal,
      plannedTotalIncome,
      plannedIncome,
      actualIncome,
      plannedBudget,
      avgMonthlyBudget,
      actualSpent,
      plannedSavings,
      actualSavings,
      projectedNet,
      savingsRate,
      utilizationPct,
    };
  }, [
    monthlyData,
    monthKeys,
    actuals,
    fixedSalaryDraft,
    fixedBaseSalary,
    additionalIncomeMap,
    additionalDrafts,
  ]);

  // Persistence handlers
  const commitFixedSalary = async (overrideRaw?: string) => {
    const raw = overrideRaw !== undefined ? overrideRaw : fixedSalaryDraft;
    if (raw === null) return;
    const parsed = parseDraftNumber(raw);
    if (parsed === null) {
      notify('error', 'Fixed monthly salary must be a non-negative number.');
      setFixedSalaryDraft(null);
      return;
    }
    const allMatch = monthKeys.every((mk) => {
      const existing = salaryConfigByMonth.get(mk);
      return existing && existing.expectedSalary === parsed;
    });
    if (allMatch) {
      setFixedSalaryDraft(null);
      return;
    }
    setSavingFixed(true);
    try {
      await Promise.all(
        monthKeys.map((mk) => {
          const existing = salaryConfigByMonth.get(mk);
          return upsertSalaryConfig({
            monthKey: mk,
            expectedSalary: parsed,
            payDay: existing?.payDay ?? 25,
            notes: existing?.notes ?? '',
          });
        })
      );
      setFixedSalaryDraft(null);
      setIncomeBasis('salary');
      flashSaved(`Saved fixed salary (${year})`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save fixed salary.');
    } finally {
      setSavingFixed(false);
    }
  };

  const commitAdditionalIncome = (mk: string) => {
    const draft = additionalDrafts[mk];
    if (draft === undefined) return;
    const parsed = parseDraftNumber(draft);
    if (parsed === null) {
      notify('error', 'Additional income must be a non-negative number.');
      setAdditionalDrafts((prev) => {
        const next = { ...prev };
        delete next[mk];
        return next;
      });
      return;
    }
    const prevVal = additionalIncomeMap[mk] ?? 0;
    const ledgerExtra = actuals.additionalIncomeActualByMonth.get(mk) ?? 0;
    setAdditionalDrafts((prev) => {
      const next = { ...prev };
      delete next[mk];
      return next;
    });
    const nextManual = parsed > ledgerExtra ? parsed : 0;
    if (nextManual === prevVal) return;

    const nextMap = { ...additionalIncomeMap };
    if (nextManual > 0) {
      nextMap[mk] = nextManual;
    } else {
      delete nextMap[mk];
    }
    setAdditionalIncomeMap(nextMap);
    writeAdditionalIncomeMap(year, nextMap);
    setIncomeBasis('salary');
    flashSaved(`Saved ${MONTH_SHORT[Number(mk.slice(5, 7)) - 1]} extra income`);
  };

  const handleClearAdditionalIncome = () => {
    setAdditionalDrafts({});
    setAdditionalIncomeMap({});
    writeAdditionalIncomeMap(year, {});
    flashSaved('Cleared extra estimates');
    notify(
      'info',
      `Cleared manual additional income estimates for ${year}. Recorded Income Ledger entries remain intact.`
    );
  };

  const openRecordExtraModal = (mk?: string) => {
    const today = getTodayDateString();
    const targetMk = mk ?? getReferenceMonthInYear();
    const defaultDate = today.startsWith(`${targetMk}-`) ? today : `${targetMk}-01`;
    setExtraDesc('');
    setExtraAmount('');
    setExtraCategory('Additional Income');
    setExtraDate(defaultDate);
    setExtraMethod('Bank');
    setExtraNotes('');
    setExtraModalOpen(true);
  };

  const handleSaveExtraIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(extraAmount);
    if (!extraDesc.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      notify('error', 'Enter a valid description and positive amount.');
      return;
    }
    setSavingExtra(true);
    try {
      await addIncome({
        description: extraDesc.trim(),
        amount: numeric,
        category: extraCategory,
        date: extraDate,
        paymentMethod: extraMethod,
        notes: extraNotes.trim(),
      });
      setExtraModalOpen(false);
      setIncomeBasis('salary');
      const savedYear = Number(extraDate.slice(0, 4));
      if (Number.isFinite(savedYear) && savedYear !== year) {
        setYear(savedYear);
        setAdditionalIncomeMap(readAdditionalIncomeMap(savedYear));
        setAdditionalDrafts({});
      }
      flashSaved('Added to Ledger & Planner');
      notify('success', 'Additional income recorded in Income Ledger and Year Planner.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to record additional income.');
    } finally {
      setSavingExtra(false);
    }
  };

  const commitPayDay = async (mk: string) => {
    const draft = payDayDrafts[mk];
    if (draft === undefined) return;
    const num = Math.min(31, Math.max(1, Math.round(Number(draft) || 25)));
    const existing = salaryConfigByMonth.get(mk);
    setPayDayDrafts((prev) => {
      const next = { ...prev };
      delete next[mk];
      return next;
    });
    if (existing && existing.payDay === num) return;
    try {
      await upsertSalaryConfig({
        monthKey: mk,
        expectedSalary: existing?.expectedSalary ?? 0,
        payDay: num,
        notes: existing?.notes ?? '',
      });
      flashSaved('Saved pay day');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save pay day.');
    }
  };

  const commitNote = async (mk: string) => {
    const draft = noteDrafts[mk];
    if (draft === undefined) return;
    const existing = salaryConfigByMonth.get(mk);
    const cleaned = draft.trim();
    setNoteDrafts((prev) => {
      const next = { ...prev };
      delete next[mk];
      return next;
    });
    if ((existing?.notes ?? '') === cleaned) return;
    try {
      await upsertSalaryConfig({
        monthKey: mk,
        expectedSalary: existing?.expectedSalary ?? 0,
        payDay: existing?.payDay ?? 25,
        notes: cleaned,
      });
      flashSaved('Saved note');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save note.');
    }
  };

  const commitBudgetCell = async (categoryId: string, mk: string, fallback: number) => {
    const key = `${mk}::${categoryId}`;
    const draft = budgetDrafts[key];
    if (draft === undefined) return;
    const parsed = parseDraftNumber(draft);
    if (parsed === null) {
      notify('error', 'Budget limit must be a non-negative number.');
      setBudgetDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    const existing = overrideMap.has(key) ? overrideMap.get(key)! : fallback;
    const hasOverride = overrideMap.has(key);
    setBudgetDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (hasOverride && parsed === existing) return;
    if (!hasOverride && parsed === fallback) return;
    try {
      await setMonthlyCategoryLimit({
        categoryId,
        monthKey: mk,
        limitAmount: parsed,
        applyAsDefault: false,
      });
      flashSaved('Saved budget limit');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save budget limit.');
    }
  };

  const commitSavingsGoal = async (goalId: string, fallback: number) => {
    const draft = savingsDrafts[goalId];
    if (draft === undefined) return;
    const parsed = parseDraftNumber(draft);
    if (parsed === null) {
      notify('error', 'Planned monthly savings cannot be negative.');
      setSavingsDrafts((prev) => {
        const next = { ...prev };
        delete next[goalId];
        return next;
      });
      return;
    }
    setSavingsDrafts((prev) => {
      const next = { ...prev };
      delete next[goalId];
      return next;
    });
    if (parsed === fallback) return;
    try {
      await updateSavingsGoal(goalId, { plannedMonthlyContribution: parsed });
      flashSaved('Saved savings plan');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update savings plan.');
    }
  };

  // Fill a single category across all 12 months from the active month in this year (or Jan)
  const getReferenceMonthInYear = (): string => {
    if (preferences.selectedMonth.startsWith(`${year}-`)) {
      return preferences.selectedMonth;
    }
    return monthKeys[0];
  };

  const handleCopyCategoryAcrossYear = async (
    categoryId: string,
    categoryName: string,
    fallback: number
  ) => {
    const srcMk = getReferenceMonthInYear();
    const limit = getEffectiveCategoryLimit(categoryId, srcMk, fallback);
    try {
      await Promise.all(
        monthKeys.map((mk) =>
          setMonthlyCategoryLimit({
            categoryId,
            monthKey: mk,
            limitAmount: limit,
            applyAsDefault: mk === monthKeys[11],
          })
        )
      );
      flashSaved(`Copied ${categoryName}`);
      notify(
        'success',
        `Applied ${formatCurrency(limit, preferences.currency)} for ${categoryName} across all of ${year}.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not copy category budget.');
    }
  };

  const handleApplyBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baselineCopySalary && !baselineCopyBudgets) {
      notify('error', 'Choose at least salary or budget categories to apply.');
      return;
    }
    setApplyingBaseline(true);
    try {
      const srcIdx = Math.max(0, monthKeys.indexOf(baselineSourceMonth));
      const targetMonths =
        baselineScope === 'all' ? monthKeys : monthKeys.slice(srcIdx);

      if (baselineCopySalary) {
        const salaryVal = getEffectiveSalary(baselineSourceMonth);
        const payDayVal = getEffectivePayDay(baselineSourceMonth);
        await Promise.all(
          targetMonths.map((mk) =>
            upsertSalaryConfig({
              monthKey: mk,
              expectedSalary: salaryVal,
              payDay: payDayVal,
              notes: salaryConfigByMonth.get(mk)?.notes ?? '',
            })
          )
        );
      }

      if (baselineCopyBudgets && sortedCategories.length > 0) {
        for (const cat of sortedCategories) {
          const limit = getEffectiveCategoryLimit(
            cat.id,
            baselineSourceMonth,
            cat.monthlyLimit
          );
          await Promise.all(
            targetMonths.map((mk) =>
              setMonthlyCategoryLimit({
                categoryId: cat.id,
                monthKey: mk,
                limitAmount: limit,
                applyAsDefault: baselineScope === 'all' && mk === targetMonths[0],
              })
            )
          );
        }
      }

      setBaselineOpen(false);
      flashSaved(`Baseline applied (${targetMonths.length} mo)`);
      notify(
        'success',
        `Applied ${MONTH_FULL[srcIdx]} plan to ${targetMonths.length} month${
          targetMonths.length === 1 ? '' : 's'
        } of ${year}.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to apply baseline.');
    } finally {
      setApplyingBaseline(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) {
      notify('error', 'Category name is required.');
      return;
    }
    const limit = parseDraftNumber(newCatLimit);
    if (limit === null) {
      notify('error', 'Monthly limit cannot be negative.');
      return;
    }
    setCreatingCat(true);
    try {
      await createBudgetCategory({
        name: newCatName.trim(),
        monthlyLimit: limit,
        color: newCatColor,
      });
      setNewCatName('');
      setNewCatLimit('');
      setNewCatOpen(false);
      notify('success', 'Budget category added to Year Planner.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create category.');
    } finally {
      setCreatingCat(false);
    }
  };

  const handleExportCsv = () => {
    const rows: Record<string, string | number>[] = [];

    const makeRow = (
      label: string,
      values: number[],
      extraNotes?: string
    ): Record<string, string | number> => {
      const row: Record<string, string | number> = { Line: label };
      let total = 0;
      monthKeys.forEach((_, idx) => {
        row[MONTH_SHORT[idx]] = Math.round(values[idx] * 100) / 100;
        total += values[idx];
      });
      row['Year Total'] = Math.round(total * 100) / 100;
      if (extraNotes !== undefined) row.Notes = extraNotes;
      return row;
    };

    rows.push(
      makeRow(
        `Fixed Salary (${preferences.currency})`,
        monthKeys.map((mk) => getEffectiveSalary(mk))
      )
    );
    rows.push(
      makeRow(
        `Additional Income — Optional (${preferences.currency})`,
        monthKeys.map((mk) => getEffectiveAdditionalIncome(mk))
      )
    );
    rows.push(
      makeRow(
        `Total Planned Income — Fixed + Extra (${preferences.currency})`,
        monthKeys.map((mk) => getEffectiveSalary(mk) + getEffectiveAdditionalIncome(mk))
      )
    );
    rows.push(
      makeRow(
        `Projected Income — ${activeIncomeBasis === 'earned' ? 'Earned Basis' : 'Fixed + Extra Basis'} (${preferences.currency})`,
        monthlyData.map((m) => m.plannedIncome)
      )
    );
    rows.push(
      makeRow(
        `Actual Income Earned (${preferences.currency})`,
        monthlyData.map((m) => m.actualIncome)
      )
    );
    rows.push(
      makeRow(
        `Actual Additional Income (${preferences.currency})`,
        monthKeys.map((mk) => actuals.additionalIncomeActualByMonth.get(mk) ?? 0)
      )
    );

    for (const cat of sortedCategories) {
      rows.push(
        makeRow(
          `Budget — ${cat.name}`,
          monthKeys.map((mk) => getEffectiveCategoryLimit(cat.id, mk, cat.monthlyLimit))
        )
      );
      rows.push(
        makeRow(
          `Actual — ${cat.name}`,
          monthKeys.map((mk) => actuals.expenseByMonthCat.get(`${mk}::${cat.name.toLowerCase()}`) ?? 0)
        )
      );
    }

    rows.push(
      makeRow(
        'Total Planned Budget',
        monthlyData.map((m) => m.plannedBudget)
      )
    );
    rows.push(
      makeRow(
        'Total Actual Spent',
        monthlyData.map((m) => m.actualSpent)
      )
    );
    rows.push(
      makeRow(
        'Savings in Year Plan (Actual Month Total or Plan)',
        monthlyData.map((m) => m.plannedSavings)
      )
    );
    rows.push(
      makeRow(
        'Actual Total Savings (from Savings page)',
        monthKeys.map((mk) => actuals.savingsNetByMonth.get(mk) ?? 0)
      )
    );
    rows.push(
      makeRow(
        'Projected Monthly Net',
        monthlyData.map((m) => m.projectedNet)
      )
    );

    const cumRow: Record<string, string | number> = { Line: 'Cumulative Projected Cashflow' };
    monthlyData.forEach((m, idx) => {
      cumRow[MONTH_SHORT[idx]] = Math.round(m.cumulativeProjected * 100) / 100;
    });
    cumRow['Year Total'] = Math.round((monthlyData[11]?.cumulativeProjected ?? 0) * 100) / 100;
    rows.push(cumRow);

    const noteRow: Record<string, string | number> = { Line: 'Notes / Milestones' };
    monthKeys.forEach((mk, idx) => {
      noteRow[MONTH_SHORT[idx]] = getEffectiveNote(mk);
    });
    noteRow['Year Total'] = '';
    rows.push(noteRow);

    const csv = Papa.unparse(rows, {
      columns: ['Line', ...MONTH_SHORT, 'Year Total'],
    });
    downloadCsvFile(csv, `Amafaranga_Year_Planner_${year}.csv`);
    notify('success', `Exported ${year} annual plan CSV.`);
  };

  const shiftYear = (delta: number) => {
    const next = year + delta;
    setYear(next);
    setFixedSalaryDraft(null);
    setAdditionalIncomeMap(readAdditionalIncomeMap(next));
    setAdditionalDrafts({});
    setBaselineSourceMonth(`${next}-01`);
  };

  const activeMonthIndex = preferences.selectedMonth.startsWith(`${year}-`)
    ? Number(preferences.selectedMonth.slice(5, 7)) - 1
    : -1;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Year </span>
            <span className="text-[#D4AF37]">Planner</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            Annual income and budget projections for {year} — edits save locally
            {authUser
              ? syncStatus === 'error'
                ? ' (sync paused — check Settings).'
                : '. Use Settings → Sync Now anytime.'
              : ' to this device.'}
            {savingLabel ? (
              <span className="ml-2 font-medium text-[#96771B] dark:text-[#D4AF37]">
                {savingLabel}
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Year Switcher */}
          <div className="inline-flex items-center rounded-xl border border-[#EAE4D3] dark:border-[#2A2A2A] bg-white dark:bg-[#0D0B06] px-1 py-0.5">
            <button
              type="button"
              onClick={() => shiftYear(-1)}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer transition-colors"
              aria-label="Previous year"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-sm font-bold font-mono tabular-nums text-[#111111] dark:text-white whitespace-nowrap">
              {year}
            </span>
            <button
              type="button"
              onClick={() => shiftYear(1)}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer transition-colors"
              aria-label="Next year"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setBaselineSourceMonth(getReferenceMonthInYear());
              setBaselineOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#D4AF37]/30 bg-white dark:bg-[#0D0B06] text-xs md:text-sm font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
          >
            <Copy className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Apply Baseline</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Fixed Salary & Income Basis Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0D0B06] px-4 py-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <label
              htmlFor="fixed-monthly-salary-input"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111111] dark:text-white whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-[#D4AF37]" />
              Fixed monthly salary ({preferences.currency}):
            </label>
            <div className="flex items-center gap-2 max-w-xs w-full">
              <input
                id="fixed-monthly-salary-input"
                type="number"
                min="0"
                step="any"
                placeholder="0"
                value={
                  fixedSalaryDraft !== null
                    ? fixedSalaryDraft
                    : fixedBaseSalary > 0
                    ? String(fixedBaseSalary)
                    : ''
                }
                onChange={(e) => setFixedSalaryDraft(e.target.value)}
                onBlur={() => void commitFixedSalary()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitFixedSalary();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#2A2A2A] focus:border-[#D4AF37] px-3 py-1.5 text-sm font-mono tabular-nums font-semibold text-[#111111] dark:text-white focus:outline-none"
              />
              <button
                type="button"
                disabled={savingFixed}
                onClick={() =>
                  void commitFixedSalary(
                    fixedSalaryDraft !== null ? fixedSalaryDraft : String(fixedBaseSalary)
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] disabled:opacity-50 text-black text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                {savingFixed ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          {/* Income Earned vs Fixed + Extra Basis Toggle */}
          <div
            className="inline-flex items-center rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-black p-0.5 self-start lg:self-auto"
            role="group"
            aria-label="Annual income calculation basis"
          >
            <button
              type="button"
              onClick={() => setIncomeBasis('earned')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeIncomeBasis === 'earned'
                  ? 'bg-[#D4AF37] text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111111] dark:hover:text-white'
              }`}
            >
              Income Earned
            </button>
            <button
              type="button"
              onClick={() => setIncomeBasis('salary')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeIncomeBasis === 'salary'
                  ? 'bg-[#D4AF37] text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111111] dark:hover:text-white'
              }`}
            >
              Fixed + Extra
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAE4D3]/80 dark:border-[#242424] text-[11px] text-neutral-500 dark:text-neutral-400">
          <span>
            Salary stays fixed across all 12 months. Additional income is optional per month below.
          </span>
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
            <span>
              Fixed:{' '}
              <strong className="text-[#111111] dark:text-white">
                {formatCurrency(annualTotals.plannedSalaryIncome, preferences.currency)}
              </strong>
            </span>
            <span>
              Extra:{' '}
              <strong className="text-[#96771B] dark:text-[#D4AF37]">
                {formatCurrency(annualTotals.plannedAdditionalIncome, preferences.currency)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Annual KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 p-5 text-white">
          <p className="text-xs font-medium text-[#D4AF37]">
            {activeIncomeBasis === 'earned'
              ? 'Planned Annual Income (Earned)'
              : 'Planned Annual Income (Fixed + Extra)'}
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-white">
            {formatCurrency(annualTotals.plannedIncome, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] font-mono tabular-nums text-neutral-300">
            {activeIncomeBasis === 'earned' && earnedStats.monthsWithEarned > 0
              ? `Avg ${formatCurrency(earnedStats.avgMonthlyEarned, preferences.currency)}/mo · Earned YTD: ${formatCurrency(earnedStats.totalEarned, preferences.currency)}`
              : `Fixed ${formatCurrency(annualTotals.plannedSalaryIncome, preferences.currency)} · Extra ${formatCurrency(annualTotals.plannedAdditionalIncome, preferences.currency)}`}
          </p>
          {activeIncomeBasis === 'salary' && (
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#F3D675]">
              Earned YTD: {formatCurrency(annualTotals.actualIncome, preferences.currency)}
              {annualTotals.actualAdditionalIncome > 0
                ? ` (${formatCurrency(annualTotals.actualAdditionalIncome, preferences.currency)} extra)`
                : ''}
            </p>
          )}
          {activeIncomeBasis === 'earned' && annualTotals.plannedTotalIncome > 0 && (
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-neutral-400">
              Plan: {formatCurrency(annualTotals.plannedTotalIncome, preferences.currency)}/yr
              {annualTotals.plannedAdditionalIncome > 0
                ? ` (incl. ${formatCurrency(annualTotals.plannedAdditionalIncome, preferences.currency)} extra)`
                : ' (fixed only)'}
            </p>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Planned Annual Budget
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(annualTotals.plannedBudget, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            {formatCurrency(annualTotals.avgMonthlyBudget, preferences.currency)}/mo avg
            {baselineMonthlyBudget > 0 &&
            Math.abs(baselineMonthlyBudget - annualTotals.avgMonthlyBudget) > 1
              ? ` (base ${formatCurrency(baselineMonthlyBudget, preferences.currency)})`
              : ' from budget plan'}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            Spent YTD: {formatCurrency(annualTotals.actualSpent, preferences.currency)}
            {annualTotals.plannedBudget > 0
              ? ` (${annualTotals.utilizationPct.toFixed(1)}%)`
              : ''}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Projected Annual Balance
          </p>
          <p
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              annualTotals.projectedNet >= 0
                ? 'text-[#96771B] dark:text-[#D4AF37]'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {annualTotals.projectedNet > 0 ? '+' : ''}
            {formatCurrency(annualTotals.projectedNet, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            {annualTotals.plannedIncome > 0
              ? `Savings & surplus rate: ${annualTotals.savingsRate.toFixed(1)}%`
              : 'After planned budget & savings'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Debt Due in {year}
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(debtSummary.dueThisYear, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            {debtSummary.repaymentsLogged > 0
              ? `Repaid in ${year}: ${formatCurrency(debtSummary.repaymentsLogged, preferences.currency)}`
              : `${debtSummary.dueCount} active obligation${debtSummary.dueCount === 1 ? '' : 's'} due`}
          </p>
        </div>
      </div>

      {/* Interactive 12-Month Chart */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#111111] dark:text-white">
              {year} Cashflow Projection
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Updates immediately as you adjust any month below
            </p>
          </div>

          <div className="inline-flex items-center rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-black p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setChartMode('flow')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                chartMode === 'flow'
                  ? 'bg-[#D4AF37] text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111111] dark:hover:text-white'
              }`}
            >
              Monthly Flow
            </button>
            <button
              type="button"
              onClick={() => setChartMode('cumulative')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                chartMode === 'cumulative'
                  ? 'bg-[#D4AF37] text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111111] dark:hover:text-white'
              }`}
            >
              Cumulative Cash
            </button>
          </div>
        </div>

        <YearCashflowChart
          data={monthlyData}
          currency={preferences.currency}
          isDark={isDark}
          mode={chartMode}
        />
      </section>

      {/* Annual Savings Summary & Bucket Breakdown (live from Savings page) */}
      {orderedSavingsGoals.length > 0 && (() => {
        const refMk = getReferenceMonthInYear();
        const refIdx = Math.max(0, monthKeys.indexOf(refMk));
        const refMonthTotalSavings = actuals.savingsNetByMonth.get(refMk) ?? 0;
        return (
          <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#111111] dark:text-white">
                  Total Savings ({preferences.currency}) — Personal + Emergency + Entertainment
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {MONTH_FULL[refIdx]} {year} sum of all 3:{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37]">
                    {formatCurrency(refMonthTotalSavings, preferences.currency)}
                  </span>{' '}
                  · {year} Year Planner total:{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#111111] dark:text-white">
                    {formatCurrency(annualTotals.plannedSavings, preferences.currency)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('savings')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer self-start sm:self-auto"
              >
                <span>Open Savings</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {orderedSavingsGoals.map((goal) => {
                const displayValue =
                  savingsDrafts[goal.id] !== undefined
                    ? savingsDrafts[goal.id]
                    : String(goal.plannedMonthlyContribution || '');
                const refBucketActual =
                  actuals.savingsNetByMonthGoal.get(`${refMk}::${goal.id}`) ?? 0;
                const effectiveMonthly = getEffectiveGoalMonthly(
                  goal.id,
                  goal.plannedMonthlyContribution
                );
                return (
                  <div
                    key={goal.id}
                    className="flex flex-col gap-1.5 pb-2 border-b border-[#EAE4D3] dark:border-[#242424] md:border-b-0 md:pb-0 md:border-r md:last:border-r-0 md:pr-4 md:last:pr-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111111] dark:text-white truncate">
                        {goal.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37] shrink-0">
                        {MONTH_SHORT[refIdx]}:{' '}
                        {formatCurrency(refBucketActual, preferences.currency)}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={displayValue}
                      placeholder="0"
                      aria-label={`Monthly planned savings fallback for ${goal.name}`}
                      onChange={(e) =>
                        setSavingsDrafts((prev) => ({
                          ...prev,
                          [goal.id]: e.target.value,
                        }))
                      }
                      onBlur={() =>
                        void commitSavingsGoal(goal.id, goal.plannedMonthlyContribution)
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                    />
                    <span className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                      Plan fallback: {formatCurrency(effectiveMonthly, preferences.currency)}/mo
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* 12-Month Real-Time Planning Matrix */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EAE4D3] dark:border-[#242424] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#111111] dark:text-white">
              12-Month Plan vs Actuals ({year})
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Click any cell to edit · Press Enter or click away to save · Click a month header to switch active month
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNotesRow((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#D4AF37] cursor-pointer whitespace-nowrap"
            >
              {showNotesRow ? 'Hide Notes' : 'Show Notes'}
            </button>
            <button
              type="button"
              onClick={() => setNewCatOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black text-[#D4AF37] dark:bg-[#D4AF37] dark:text-black text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Category</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#FFFBF0] dark:bg-[#111111] border-b border-[#EAE4D3] dark:border-[#242424]">
                <th className="sticky left-0 z-20 bg-[#FFFBF0] dark:bg-[#111111] text-left px-4 py-3 font-semibold text-neutral-700 dark:text-neutral-200 min-w-[205px] border-r border-[#EAE4D3] dark:border-[#242424]">
                  Plan Line ({preferences.currency})
                </th>
                {monthKeys.map((mk, idx) => {
                  const isCurrent = mk === currentMonthKey;
                  const isSelected = idx === activeMonthIndex;
                  return (
                    <th
                      key={mk}
                      className={`px-2 py-2.5 text-right min-w-[112px] font-semibold transition-colors ${
                        isSelected
                          ? 'bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37] border-b-2 border-b-[#D4AF37]'
                          : isCurrent
                          ? 'text-[#111111] dark:text-white'
                          : 'text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updatePreferences({ selectedMonth: mk })}
                        className="w-full flex items-center justify-end gap-1 cursor-pointer hover:text-[#96771B] dark:hover:text-[#D4AF37]"
                        title={`Set active month to ${MONTH_FULL[idx]} ${year}`}
                      >
                        <span>{MONTH_SHORT[idx]}</span>
                        {isCurrent && (
                          <span className="text-[10px] font-medium text-[#96771B] dark:text-[#D4AF37]">
                            Now
                          </span>
                        )}
                      </button>
                    </th>
                  );
                })}
                <th className="sticky right-0 z-20 bg-[#FFFBF0] dark:bg-[#111111] text-right px-4 py-3 font-bold text-[#111111] dark:text-[#D4AF37] min-w-[132px] border-l border-[#EAE4D3] dark:border-[#242424]">
                  Year Total
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#EAE4D3]/70 dark:divide-[#1F1F1F]">
              {/* Section: Income */}
              <tr className="bg-[#FFFDF7] dark:bg-[#090909]">
                <td
                  colSpan={14}
                  className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37]"
                >
                  Income
                </td>
              </tr>

              {/* Fixed Salary Row (always synced across all 12 months) */}
              <tr className="hover:bg-[#FFFBF0]/60 dark:hover:bg-[#141414]/60">
                <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 border-r border-[#EAE4D3] dark:border-[#242424]">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#111111] dark:text-white leading-tight">
                      <Lock className="w-3 h-3 text-[#D4AF37]" />
                      <span>Fixed Salary</span>
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37]/80">
                      Fixed · all 12 mo
                    </div>
                  </div>
                </td>
                {monthKeys.map((mk, idx) => {
                  const rawVal =
                    fixedSalaryDraft !== null
                      ? fixedSalaryDraft
                      : fixedBaseSalary > 0
                      ? String(fixedBaseSalary)
                      : '';
                  return (
                    <td
                      key={mk}
                      className={`px-1.5 py-1.5 align-top ${
                        idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                      }`}
                    >
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={rawVal}
                        placeholder="0"
                        aria-label={`Fixed salary for ${MONTH_FULL[idx]} ${year} (updates all 12 months)`}
                        onChange={(e) => setFixedSalaryDraft(e.target.value)}
                        onBlur={() => void commitFixedSalary()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="w-full text-right rounded-lg bg-transparent hover:bg-[#FFFBF0] dark:hover:bg-[#161616] focus:bg-white dark:focus:bg-black border border-transparent hover:border-[#EAE4D3] dark:hover:border-[#2A2A2A] focus:border-[#D4AF37] px-2 py-1 font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none"
                      />
                    </td>
                  );
                })}
                <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 text-right font-mono tabular-nums font-bold text-[#111111] dark:text-white border-l border-[#EAE4D3] dark:border-[#242424]">
                  {formatCurrency(annualTotals.plannedSalaryIncome, preferences.currency)}
                </td>
              </tr>

              {/* Additional Income Row (optional / not fixed — live from Income Ledger + optional estimate) */}
              <tr className="hover:bg-[#FFFBF0]/60 dark:hover:bg-[#141414]/60">
                <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 border-r border-[#EAE4D3] dark:border-[#242424]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#111111] dark:text-white leading-tight">
                        Additional Income
                      </div>
                      <div className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                        Optional · synced w/ Ledger
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openRecordExtraModal()}
                        className="p-1 rounded text-[#96771B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                        title="Record additional income to Income Ledger"
                        aria-label="Record additional income"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      {annualTotals.manualAdditionalIncomeTotal > 0 && (
                        <button
                          type="button"
                          onClick={handleClearAdditionalIncome}
                          className="p-1 rounded text-neutral-400 hover:text-red-500 cursor-pointer"
                          title="Clear manual additional income estimates for this year"
                          aria-label="Clear additional income estimates"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </td>
                {monthKeys.map((mk, idx) => {
                  const storedVal = additionalIncomeMap[mk] ?? 0;
                  const actualExtra = actuals.additionalIncomeActualByMonth.get(mk) ?? 0;
                  const effectiveVal = getEffectiveAdditionalIncome(mk);
                  const rawVal =
                    additionalDrafts[mk] !== undefined
                      ? additionalDrafts[mk]
                      : effectiveVal > 0
                      ? String(effectiveVal)
                      : '';
                  const showingLedgerValue =
                    additionalDrafts[mk] === undefined &&
                    actualExtra > 0 &&
                    actualExtra >= storedVal;
                  return (
                    <td
                      key={mk}
                      className={`px-1.5 py-1.5 align-top ${
                        idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                      }`}
                    >
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={rawVal}
                        placeholder="0"
                        aria-label={`Optional additional income for ${MONTH_FULL[idx]} ${year}`}
                        onChange={(e) =>
                          setAdditionalDrafts((prev) => ({
                            ...prev,
                            [mk]: e.target.value,
                          }))
                        }
                        onBlur={() => commitAdditionalIncome(mk)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className={`w-full text-right rounded-lg bg-transparent hover:bg-[#FFFBF0] dark:hover:bg-[#161616] focus:bg-white dark:focus:bg-black border ${
                          showingLedgerValue
                            ? 'border-[#D4AF37]/40 font-semibold'
                            : 'border-dashed border-[#EAE4D3] dark:border-[#2A2A2A]'
                        } focus:border-[#D4AF37] px-2 py-1 font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37] placeholder:text-neutral-400/70 focus:outline-none`}
                      />
                      {actualExtra > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            updatePreferences({ selectedMonth: mk });
                            setRoute('income');
                          }}
                          className="block w-full text-right pr-2 text-[10px] font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                          title={`View ${MONTH_FULL[idx]} additional income in Income Ledger`}
                        >
                          Ledger: {formatCurrency(actualExtra, preferences.currency, true).replace(`${preferences.currency} `, '')}
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 text-right font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37] border-l border-[#EAE4D3] dark:border-[#242424]">
                  <div>
                    {formatCurrency(annualTotals.plannedAdditionalIncome, preferences.currency)}
                  </div>
                  {annualTotals.actualAdditionalIncome > 0 && (
                    <div className="text-[10px] font-normal text-neutral-500 dark:text-neutral-400">
                      Ledger: {formatCurrency(annualTotals.actualAdditionalIncome, preferences.currency)}
                    </div>
                  )}
                </td>
              </tr>

              {/* Total Planned Income Row (Fixed Salary + Optional Additional Income) */}
              <tr className="bg-[#FFFBF0]/50 dark:bg-[#12100B]/60">
                <td className="sticky left-0 z-10 bg-[#FFFBF0] dark:bg-[#12100B] px-4 py-2 border-r border-[#EAE4D3] dark:border-[#242424]">
                  <span className="font-semibold text-[#96771B] dark:text-[#D4AF37]">
                    {activeIncomeBasis === 'earned'
                      ? 'Annual Income (Earned)'
                      : 'Total Planned Income'}
                  </span>
                </td>
                {monthlyData.map((m, idx) => {
                  const hasEarned = m.actualIncome > 0;
                  const value = m.plannedIncome;
                  return (
                    <td
                      key={m.monthKey}
                      className={`px-3.5 py-2 text-right font-mono tabular-nums ${
                        idx === activeMonthIndex ? 'bg-[#D4AF37]/10' : ''
                      } font-semibold text-[#111111] dark:text-white`}
                    >
                      {value > 0
                        ? formatCurrency(value, preferences.currency).replace(
                            `${preferences.currency} `,
                            ''
                          )
                        : '—'}
                      {activeIncomeBasis === 'earned' && !hasEarned && value > 0 && (
                        <div className="text-[10px] font-normal text-neutral-400">
                          Est.
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className="sticky right-0 z-10 bg-[#FFFBF0] dark:bg-[#12100B] px-4 py-2 text-right font-mono tabular-nums font-bold text-[#96771B] dark:text-[#D4AF37] border-l border-[#EAE4D3] dark:border-[#242424]">
                  {formatCurrency(annualTotals.plannedIncome, preferences.currency)}
                </td>
              </tr>

              {/* Actual Income Logged Row (reference when planning Fixed + Extra) */}
              {activeIncomeBasis === 'salary' && annualTotals.actualIncome > 0 && (
                <tr className="bg-white/60 dark:bg-[#0D0B06]/60">
                  <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-1.5 border-r border-[#EAE4D3] dark:border-[#242424] text-neutral-500 dark:text-neutral-400">
                    Actual Income Logged
                  </td>
                  {monthlyData.map((m, idx) => (
                    <td
                      key={m.monthKey}
                      className={`px-3.5 py-1.5 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400 ${
                        idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                      }`}
                    >
                      {m.actualIncome > 0
                        ? formatCurrency(m.actualIncome, preferences.currency).replace(
                            `${preferences.currency} `,
                            ''
                          )
                        : '—'}
                    </td>
                  ))}
                  <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-1.5 text-right font-mono tabular-nums font-semibold text-neutral-600 dark:text-neutral-300 border-l border-[#EAE4D3] dark:border-[#242424]">
                    {formatCurrency(annualTotals.actualIncome, preferences.currency)}
                  </td>
                </tr>
              )}

              {/* Pay Day Row */}
              <tr className="hover:bg-[#FFFBF0]/60 dark:hover:bg-[#141414]/60">
                <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-1.5 border-r border-[#EAE4D3] dark:border-[#242424] text-neutral-500 dark:text-neutral-400">
                  Pay Day (1–31)
                </td>
                {monthKeys.map((mk, idx) => {
                  const rawPayDay =
                    payDayDrafts[mk] !== undefined
                      ? payDayDrafts[mk]
                      : String(salaryConfigByMonth.get(mk)?.payDay ?? 25);
                  return (
                    <td
                      key={mk}
                      className={`px-1.5 py-1 ${
                        idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                      }`}
                    >
                      <input
                        type="number"
                        min="1"
                        max="31"
                        step="1"
                        value={rawPayDay}
                        aria-label={`Pay day for ${MONTH_FULL[idx]} ${year}`}
                        onChange={(e) =>
                          setPayDayDrafts((prev) => ({
                            ...prev,
                            [mk]: e.target.value,
                          }))
                        }
                        onBlur={() => void commitPayDay(mk)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="w-full text-right rounded-lg bg-transparent hover:bg-[#FFFBF0] dark:hover:bg-[#161616] focus:bg-white dark:focus:bg-black border border-transparent hover:border-[#EAE4D3] dark:hover:border-[#2A2A2A] focus:border-[#D4AF37] px-2 py-1 font-mono tabular-nums text-neutral-600 dark:text-neutral-300 focus:outline-none"
                      />
                    </td>
                  );
                })}
                <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-1.5 text-right text-[11px] text-neutral-400 border-l border-[#EAE4D3] dark:border-[#242424]">
                  Monthly
                </td>
              </tr>

              {/* Section: Budget Categories */}
              <tr className="bg-[#FFFDF7] dark:bg-[#090909]">
                <td
                  colSpan={14}
                  className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37]"
                >
                  <button
                    type="button"
                    onClick={() => setCategoriesExpanded((v) => !v)}
                    className="inline-flex items-center gap-1.5 cursor-pointer hover:underline"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        categoriesExpanded ? '' : '-rotate-90'
                      }`}
                    />
                    <span>Budget Categories ({sortedCategories.length})</span>
                  </button>
                </td>
              </tr>

              {categoriesExpanded && sortedCategories.length === 0 && (
                <tr>
                  <td
                    colSpan={14}
                    className="px-4 py-6 text-center text-sm text-neutral-500 dark:text-neutral-400"
                  >
                    <span>No budget categories yet. </span>
                    <button
                      type="button"
                      onClick={() => setNewCatOpen(true)}
                      className="font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      Add your first category
                    </button>
                  </td>
                </tr>
              )}

              {categoriesExpanded &&
                sortedCategories.map((cat) => {
                  const rowPlannedTotal = monthKeys.reduce(
                    (sum, mk) =>
                      sum + getEffectiveCategoryLimit(cat.id, mk, cat.monthlyLimit),
                    0
                  );
                  const rowActualTotal = monthKeys.reduce(
                    (sum, mk) =>
                      sum +
                      (actuals.expenseByMonthCat.get(
                        `${mk}::${cat.name.toLowerCase()}`
                      ) ?? 0),
                    0
                  );
                  return (
                    <tr
                      key={cat.id}
                      className="hover:bg-[#FFFBF0]/60 dark:hover:bg-[#141414]/60"
                    >
                      <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-1.5 border-r border-[#EAE4D3] dark:border-[#242424]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color || '#D4AF37' }}
                            />
                            <span className="font-medium text-[#111111] dark:text-white truncate">
                              {cat.name}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyCategoryAcrossYear(
                                cat.id,
                                cat.name,
                                cat.monthlyLimit
                              )
                            }
                            className="p-1 rounded text-neutral-400 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer shrink-0"
                            title={`Copy ${MONTH_SHORT[Math.max(0, activeMonthIndex)]} limit for ${cat.name} across all 12 months`}
                            aria-label={`Copy ${cat.name} across year`}
                          >
                            <ArrowRightToLine className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      {monthKeys.map((mk, idx) => {
                        const key = `${mk}::${cat.id}`;
                        const storedLimit = overrideMap.has(key)
                          ? overrideMap.get(key)!
                          : cat.monthlyLimit;
                        const displayVal =
                          budgetDrafts[key] !== undefined
                            ? budgetDrafts[key]
                            : storedLimit > 0
                            ? String(storedLimit)
                            : '';
                        const spent =
                          actuals.expenseByMonthCat.get(
                            `${mk}::${cat.name.toLowerCase()}`
                          ) ?? 0;
                        const effectiveLimit = getEffectiveCategoryLimit(
                          cat.id,
                          mk,
                          cat.monthlyLimit
                        );
                        const over = effectiveLimit > 0 && spent > effectiveLimit;

                        return (
                          <td
                            key={mk}
                            className={`px-1.5 py-1 align-top ${
                              idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                            }`}
                          >
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={displayVal}
                              placeholder="0"
                              aria-label={`${cat.name} budget for ${MONTH_FULL[idx]} ${year}`}
                              onChange={(e) =>
                                setBudgetDrafts((prev) => ({
                                  ...prev,
                                  [key]: e.target.value,
                                }))
                              }
                              onBlur={() =>
                                void commitBudgetCell(cat.id, mk, cat.monthlyLimit)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className="w-full text-right rounded-lg bg-transparent hover:bg-[#FFFBF0] dark:hover:bg-[#161616] focus:bg-white dark:focus:bg-black border border-transparent hover:border-[#EAE4D3] dark:hover:border-[#2A2A2A] focus:border-[#D4AF37] px-2 py-1 font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none"
                            />
                            {spent > 0 && (
                              <div
                                className={`text-right pr-2 text-[10px] font-mono tabular-nums ${
                                  over
                                    ? 'text-red-600 dark:text-red-400 font-semibold'
                                    : 'text-neutral-500 dark:text-neutral-400'
                                }`}
                              >
                                {formatCurrency(spent, preferences.currency, true).replace(
                                  `${preferences.currency} `,
                                  ''
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-1.5 text-right font-mono tabular-nums font-semibold text-[#111111] dark:text-white border-l border-[#EAE4D3] dark:border-[#242424]">
                        <div>{formatCurrency(rowPlannedTotal, preferences.currency)}</div>
                        {rowActualTotal > 0 && (
                          <div
                            className={`text-[10px] font-normal ${
                              rowPlannedTotal > 0 && rowActualTotal > rowPlannedTotal
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            Act: {formatCurrency(rowActualTotal, preferences.currency)}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}

              {/* Total Budgeted Summary Row */}
              <tr className="bg-[#FFFBF0] dark:bg-[#12100B] font-semibold">
                <td className="sticky left-0 z-10 bg-[#FFFBF0] dark:bg-[#12100B] px-4 py-2.5 text-[#111111] dark:text-white border-r border-[#EAE4D3] dark:border-[#242424]">
                  Total Planned Budget
                </td>
                {monthlyData.map((m, idx) => (
                  <td
                    key={m.monthKey}
                    className={`px-3.5 py-2.5 text-right font-mono tabular-nums text-[#111111] dark:text-white ${
                      idx === activeMonthIndex ? 'bg-[#D4AF37]/10' : ''
                    }`}
                  >
                    <div>
                      {formatCurrency(m.plannedBudget, preferences.currency).replace(
                        `${preferences.currency} `,
                        ''
                      )}
                    </div>
                    {m.actualSpent > 0 && (
                      <div
                        className={`text-[10px] font-normal ${
                          m.plannedBudget > 0 && m.actualSpent > m.plannedBudget
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        Act:{' '}
                        {formatCurrency(m.actualSpent, preferences.currency, true).replace(
                          `${preferences.currency} `,
                          ''
                        )}
                      </div>
                    )}
                  </td>
                ))}
                <td className="sticky right-0 z-10 bg-[#FFFBF0] dark:bg-[#12100B] px-4 py-2.5 text-right font-mono tabular-nums font-bold text-[#111111] dark:text-white border-l border-[#EAE4D3] dark:border-[#242424]">
                  <div>{formatCurrency(annualTotals.plannedBudget, preferences.currency)}</div>
                  {annualTotals.actualSpent > 0 && (
                    <div className="text-[10px] font-normal text-neutral-500 dark:text-neutral-400">
                      Act: {formatCurrency(annualTotals.actualSpent, preferences.currency)}
                    </div>
                  )}
                </td>
              </tr>

              {/* Section: Savings & Cashflow Projection */}
              <tr className="bg-[#FFFDF7] dark:bg-[#090909]">
                <td
                  colSpan={14}
                  className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37]"
                >
                  Savings & Cashflow Projection
                </td>
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 border-r border-[#EAE4D3] dark:border-[#242424]">
                  <div className="font-semibold text-[#111111] dark:text-white leading-tight">
                    Total Savings
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-[#96771B] dark:text-[#D4AF37]/80">
                    Live from Savings · or plan
                  </div>
                </td>
                {monthlyData.map((m, idx) => {
                  const actSav = actuals.savingsNetByMonth.get(m.monthKey) ?? 0;
                  const fromLedger = actSav !== 0;
                  return (
                    <td
                      key={m.monthKey}
                      className={`px-3.5 py-2 text-right font-mono tabular-nums ${
                        idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                      } ${
                        fromLedger
                          ? 'font-semibold text-[#96771B] dark:text-[#D4AF37]'
                          : 'text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      <div>
                        {m.plannedSavings !== 0
                          ? formatCurrency(m.plannedSavings, preferences.currency).replace(
                              `${preferences.currency} `,
                              ''
                            )
                          : '—'}
                      </div>
                      {fromLedger ? (
                        <button
                          type="button"
                          onClick={() => {
                            updatePreferences({ selectedMonth: m.monthKey });
                            setRoute('savings');
                          }}
                          className="block w-full text-right text-[10px] font-normal text-[#96771B] dark:text-[#D4AF37]/85 hover:underline cursor-pointer"
                          title="Open this month's savings splits"
                        >
                          Savings
                        </button>
                      ) : m.plannedSavings > 0 ? (
                        <div className="text-[10px] font-normal text-neutral-400">
                          Plan
                        </div>
                      ) : null}
                    </td>
                  );
                })}
                <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 text-right font-mono tabular-nums font-bold text-[#96771B] dark:text-[#D4AF37] border-l border-[#EAE4D3] dark:border-[#242424]">
                  <div>{formatCurrency(annualTotals.plannedSavings, preferences.currency)}</div>
                  {annualTotals.actualSavings !== 0 && (
                    <div className="text-[10px] font-normal text-neutral-500 dark:text-neutral-400">
                      Logged: {formatCurrency(annualTotals.actualSavings, preferences.currency)}
                    </div>
                  )}
                </td>
              </tr>

              <tr className="bg-black text-white dark:bg-[#171308]">
                <td className="sticky left-0 z-10 bg-black dark:bg-[#171308] px-4 py-2.5 font-semibold text-[#D4AF37] border-r border-[#2A2A2A]">
                  Monthly Projected Net
                </td>
                {monthlyData.map((m, idx) => (
                  <td
                    key={m.monthKey}
                    className={`px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold ${
                      m.projectedNet > 0
                        ? 'text-[#F3D675]'
                        : m.projectedNet < 0
                        ? 'text-red-400'
                        : 'text-neutral-400'
                    } ${idx === activeMonthIndex ? 'bg-[#D4AF37]/15' : ''}`}
                  >
                    {m.projectedNet > 0 ? '+' : ''}
                    {formatCurrency(m.projectedNet, preferences.currency).replace(
                      `${preferences.currency} `,
                      ''
                    )}
                  </td>
                ))}
                <td
                  className={`sticky right-0 z-10 bg-black dark:bg-[#171308] px-4 py-2.5 text-right font-mono tabular-nums font-bold border-l border-[#2A2A2A] ${
                    annualTotals.projectedNet >= 0 ? 'text-[#D4AF37]' : 'text-red-400'
                  }`}
                >
                  {annualTotals.projectedNet > 0 ? '+' : ''}
                  {formatCurrency(annualTotals.projectedNet, preferences.currency)}
                </td>
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 font-medium text-neutral-700 dark:text-neutral-300 border-r border-[#EAE4D3] dark:border-[#242424]">
                  Cumulative Cashflow
                </td>
                {monthlyData.map((m, idx) => (
                  <td
                    key={m.monthKey}
                    className={`px-3.5 py-2 text-right font-mono tabular-nums font-medium ${
                      m.cumulativeProjected >= 0
                        ? 'text-[#96771B] dark:text-[#D4AF37]'
                        : 'text-red-600 dark:text-red-400'
                    } ${idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''}`}
                  >
                    {formatCurrency(m.cumulativeProjected, preferences.currency, true).replace(
                      `${preferences.currency} `,
                      ''
                    )}
                  </td>
                ))}
                <td
                  className={`sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 text-right font-mono tabular-nums font-bold border-l border-[#EAE4D3] dark:border-[#242424] ${
                    (monthlyData[11]?.cumulativeProjected ?? 0) >= 0
                      ? 'text-[#96771B] dark:text-[#D4AF37]'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatCurrency(
                    monthlyData[11]?.cumulativeProjected ?? 0,
                    preferences.currency
                  )}
                </td>
              </tr>

              {/* Optional Monthly Notes / Milestones */}
              {showNotesRow && (
                <tr>
                  <td className="sticky left-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 font-medium text-neutral-600 dark:text-neutral-400 border-r border-[#EAE4D3] dark:border-[#242424]">
                    Milestones & Notes
                  </td>
                  {monthKeys.map((mk, idx) => {
                    const noteVal =
                      noteDrafts[mk] !== undefined
                        ? noteDrafts[mk]
                        : salaryConfigByMonth.get(mk)?.notes ?? '';
                    return (
                      <td
                        key={mk}
                        className={`px-1.5 py-1.5 ${
                          idx === activeMonthIndex ? 'bg-[#D4AF37]/5' : ''
                        }`}
                      >
                        <input
                          type="text"
                          value={noteVal}
                          placeholder="Add note..."
                          aria-label={`Notes for ${MONTH_FULL[idx]} ${year}`}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [mk]: e.target.value,
                            }))
                          }
                          onBlur={() => void commitNote(mk)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          className="w-full rounded-lg bg-transparent hover:bg-[#FFFBF0] dark:hover:bg-[#161616] focus:bg-white dark:focus:bg-black border border-transparent hover:border-[#EAE4D3] dark:hover:border-[#2A2A2A] focus:border-[#D4AF37] px-2 py-1 text-[11px] text-neutral-700 dark:text-neutral-300 focus:outline-none"
                        />
                      </td>
                    );
                  })}
                  <td className="sticky right-0 z-10 bg-white dark:bg-[#0D0B06] px-4 py-2 text-right text-[11px] text-neutral-400 border-l border-[#EAE4D3] dark:border-[#242424]">
                    Synced
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Apply Baseline Modal */}
      {baselineOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                Apply Monthly Baseline
              </h2>
              <button
                type="button"
                onClick={() => setBaselineOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApplyBaseline} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Copy plan from
                </label>
                <select
                  value={baselineSourceMonth}
                  onChange={(e) => setBaselineSourceMonth(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                >
                  {monthKeys.map((mk, idx) => (
                    <option key={mk} value={mk}>
                      {MONTH_FULL[idx]} {year}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2">
                  Apply to
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBaselineScope('remaining')}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      baselineScope === 'remaining'
                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37]'
                        : 'border-[#EAE4D3] dark:border-[#242424] text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    This & remaining months
                  </button>
                  <button
                    type="button"
                    onClick={() => setBaselineScope('all')}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      baselineScope === 'all'
                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37]'
                        : 'border-[#EAE4D3] dark:border-[#242424] text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    All 12 months
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-[#111111] dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={baselineCopySalary}
                    onChange={(e) => setBaselineCopySalary(e.target.checked)}
                    className="accent-[#D4AF37] w-4 h-4"
                  />
                  <span>Expected salary & pay day</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#111111] dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={baselineCopyBudgets}
                    onChange={(e) => setBaselineCopyBudgets(e.target.checked)}
                    className="accent-[#D4AF37] w-4 h-4"
                  />
                  <span>All {sortedCategories.length} budget category limits</span>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setBaselineOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={applyingBaseline}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {applyingBaseline ? 'Applying...' : 'Apply Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Category Modal */}
      {newCatOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                New Budget Category
              </h2>
              <button
                type="button"
                onClick={() => setNewCatOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g., School Fees or Insurance"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Default Monthly Limit ({preferences.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={newCatLimit}
                  onChange={(e) => setNewCatLimit(e.target.value)}
                  placeholder="50000"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2">
                  Category Accent
                </label>
                <div className="flex items-center gap-2.5">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCatColor(c)}
                      className={`w-7 h-7 rounded-full cursor-pointer transition-transform border border-[#EAE4D3] dark:border-[#242424] ${
                        newCatColor === c
                          ? 'ring-2 ring-offset-2 ring-[#D4AF37] scale-110'
                          : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewCatOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCat}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {creatingCat ? 'Adding...' : 'Add Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Record Additional Income Modal (writes directly to Income Ledger) */}
      {extraModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <div>
                <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                  Record Additional Income
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Saves to your Income Ledger and updates this Year Planner immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtraModalOpen(false)}
                className="p-2 rounded-lg text-neutral-500 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveExtraIncome} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Description *
                </label>
                <input
                  type="text"
                  required
                  value={extraDesc}
                  onChange={(e) => setExtraDesc(e.target.value)}
                  placeholder="e.g., Freelance project, bonus, side hustle"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Amount ({preferences.currency}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={extraAmount}
                    onChange={(e) => setExtraAmount(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={extraDate}
                    onChange={(e) => setExtraDate(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Category
                  </label>
                  <select
                    value={extraCategory}
                    onChange={(e) => setExtraCategory(e.target.value as IncomeCategory)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  >
                    {INCOME_CATEGORIES.filter((c) => c !== 'Salary').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={extraMethod}
                    onChange={(e) => setExtraMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={extraNotes}
                  onChange={(e) => setExtraNotes(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setExtraModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExtra}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] disabled:opacity-50 text-black text-sm font-semibold cursor-pointer"
                >
                  {savingExtra ? 'Saving...' : 'Save Additional Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
