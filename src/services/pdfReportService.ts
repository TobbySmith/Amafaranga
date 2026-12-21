import { format, parseISO } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { UNIFIED_SAVINGS_BUCKETS } from '../database/schema';
import type {
  CurrencyCode,
  ExpenseRecord,
  IncomeRecord,
  SavingsGoal,
  SavingsTransaction,
} from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
} from '../utils/formatters';
import type {
  CategorySpendItem,
  MonthlyChartPoint,
  PeriodSummary,
} from './calculations';

export type PdfReportTab =
  | 'summary'
  | 'income'
  | 'expenses'
  | 'savings'
  | 'budget'
  | 'annual';

interface AutoTableDoc extends jsPDF {
  lastAutoTable?: { finalY: number };
}

const COLORS = {
  black: [0, 0, 0] as [number, number, number],
  charcoal: [17, 17, 17] as [number, number, number],
  gold: [212, 175, 55] as [number, number, number],
  darkGold: [150, 119, 27] as [number, number, number],
  warmCream: [255, 248, 225] as [number, number, number],
  warmPaper: [255, 253, 247] as [number, number, number],
  border: [234, 228, 211] as [number, number, number],
  muted: [110, 110, 110] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

function sanitizePdfText(input: string): string {
  // Built-in Helvetica font in jsPDF expects Latin-1; normalize dashes/symbols cleanly
  return input
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\xFF]/g, '');
}

function formatMonthForFilename(monthKey: string): string {
  const parsed = parseISO(`${monthKey}-01`);
  return format(parsed, 'MMMM_yyyy');
}

function createBrandedPdf(title: string, subtitle: string, currency: CurrencyCode): AutoTableDoc {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as AutoTableDoc;

  const pageWidth = doc.internal.pageSize.getWidth();

  // Signature Pure-Black Top Banner
  doc.setFillColor(...COLORS.black);
  doc.rect(0, 0, pageWidth, 32, 'F');

  // Gold accent strip under header
  doc.setFillColor(...COLORS.gold);
  doc.rect(0, 32, pageWidth, 1.4, 'F');

  // Brand title
  doc.setTextColor(...COLORS.gold);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('AMAFARANGA', 14, 11);

  // Report title
  doc.setTextColor(...COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(sanitizePdfText(title), 14, 20);

  // Subtitle & metadata
  doc.setTextColor(210, 210, 210);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(sanitizePdfText(subtitle), 14, 27);

  // Right-aligned Currency & Generated Date
  doc.setTextColor(...COLORS.gold);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Currency: ${currency}`, pageWidth - 14, 15, { align: 'right' });

  doc.setTextColor(200, 200, 200);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Generated: ${format(new Date(), 'dd MMM yyyy, HH:mm')}`,
    pageWidth - 14,
    22,
    { align: 'right' }
  );

  return doc;
}

function addSectionHeading(doc: AutoTableDoc, text: string, y: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  let startY = y;
  if (startY > pageHeight - 36) {
    doc.addPage();
    startY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.charcoal);
  doc.text(sanitizePdfText(text), 14, startY);

  doc.setDrawColor(...COLORS.gold);
  doc.setLineWidth(0.5);
  doc.line(14, startY + 1.8, 52, startY + 1.8);

  return startY + 5;
}

function nextY(doc: AutoTableDoc, fallback = 42, gap = 9): number {
  const last = doc.lastAutoTable?.finalY;
  return typeof last === 'number' ? last + gap : fallback;
}

function finalizeFootersAndSave(doc: AutoTableDoc, filename: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      'Amafaranga Personal Salary, Budget & Savings Manager',
      14,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    });
  }

  doc.save(filename);
}

function getBaseTableStyles() {
  return {
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 2.6, right: 3, bottom: 2.6, left: 3 },
      textColor: COLORS.charcoal,
      lineColor: COLORS.border,
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: COLORS.black,
      textColor: COLORS.gold,
      fontStyle: 'bold' as const,
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: COLORS.warmPaper,
    },
    margin: { left: 14, right: 14, bottom: 18 },
  };
}

function computeUnifiedSplitRows(
  allSavings: SavingsTransaction[],
  monthSavings: SavingsTransaction[],
  goals: SavingsGoal[],
  currency: CurrencyCode
) {
  const goalMap = new Map(goals.map((g) => [g.id, g]));
  return UNIFIED_SAVINGS_BUCKETS.map((bucket) => {
    const goal = goalMap.get(bucket.id);
    const totalBalance = allSavings
      .filter((s) => s.goalId === bucket.id)
      .reduce(
        (sum, s) => sum + (s.type === 'contribution' ? s.amount : -s.amount),
        0
      );
    const monthNet = monthSavings
      .filter((s) => s.goalId === bucket.id)
      .reduce(
        (sum, s) => sum + (s.type === 'contribution' ? s.amount : -s.amount),
        0
      );
    const target = goal?.targetAmount ?? 0;
    const progress =
      target > 0 ? `${Math.min(100, (totalBalance / target) * 100).toFixed(1)}%` : '-';
    return [
      bucket.name,
      `${bucket.defaultSplitPct}% default`,
      formatCurrency(monthNet, currency),
      formatCurrency(totalBalance, currency),
      target > 0 ? formatCurrency(target, currency) : '-',
      progress,
    ];
  });
}

export function exportFullMonthlyReportPdf(params: {
  monthKey: string;
  currency: CurrencyCode;
  summary: PeriodSummary;
  monthIncome: IncomeRecord[];
  monthExpenses: ExpenseRecord[];
  monthSavings: SavingsTransaction[];
  allSavings: SavingsTransaction[];
  savingsGoals: SavingsGoal[];
  budgetRows: CategorySpendItem[];
}): void {
  const monthLabel = formatMonthLabel(params.monthKey);
  const doc = createBrandedPdf(
    `Monthly Financial Statement - ${monthLabel}`,
    'Complete Summary, Unified 3-Split Savings, Budget Utilization & Ledgers',
    params.currency
  );

  const base = getBaseTableStyles();
  let y = addSectionHeading(doc, `1. Monthly Summary (${monthLabel})`, 42);

  autoTable(doc, {
    ...base,
    startY: y,
    head: [['Metric', 'Amount']],
    body: [
      ['Expected Monthly Salary', formatCurrency(params.summary.expectedSalary, params.currency)],
      ['Actual Salary Received', formatCurrency(params.summary.monthlySalary, params.currency)],
      ['Total Monthly Income', formatCurrency(params.summary.totalIncome, params.currency)],
      ['Total Monthly Expenses', formatCurrency(params.summary.totalExpenses, params.currency)],
      ['Savings Contributions', formatCurrency(params.summary.savingsContributions, params.currency)],
      ['Savings Withdrawals', formatCurrency(params.summary.savingsWithdrawals, params.currency)],
      ['Net Savings Allocations', formatCurrency(params.summary.netSavings, params.currency)],
      ['Remaining Monthly Balance', formatCurrency(params.summary.remainingBalance, params.currency)],
    ],
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // 2. Unified 3-Split Savings Pool
  y = addSectionHeading(
    doc,
    '2. Unified Savings Pool (Personal, Emergency Fund & Entertainment)',
    nextY(doc)
  );
  const totalUnifiedBalance = params.allSavings.reduce(
    (sum, s) => sum + (s.type === 'contribution' ? s.amount : -s.amount),
    0
  );
  const splitRows = computeUnifiedSplitRows(
    params.allSavings,
    params.monthSavings,
    params.savingsGoals,
    params.currency
  );

  autoTable(doc, {
    ...base,
    startY: y,
    head: [['Split Bucket', 'Default Share', 'Month Net', 'Current Balance', 'Target', 'Progress']],
    body: [
      ...splitRows,
      [
        'Total Unified Savings Pool',
        '100%',
        formatCurrency(params.summary.netSavings, params.currency),
        formatCurrency(totalUnifiedBalance, params.currency),
        '-',
        '-',
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === splitRows.length) {
        data.cell.styles.fillColor = COLORS.warmCream;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // 3. Budget Performance
  y = addSectionHeading(doc, '3. Monthly Budget Performance', nextY(doc));
  const activeBudgets = params.budgetRows.filter((b) => b.limit > 0 || b.spent > 0);
  const budgetSource = activeBudgets.length > 0 ? activeBudgets : params.budgetRows;

  autoTable(doc, {
    ...base,
    startY: y,
    head: [['Category', 'Budget Limit', 'Actual Spent', 'Remaining', 'Utilization']],
    body: budgetSource.map((b) => [
      sanitizePdfText(b.name),
      formatCurrency(b.limit, params.currency),
      formatCurrency(b.spent, params.currency),
      formatCurrency(b.remaining, params.currency),
      b.limit > 0 ? `${b.utilizationPct.toFixed(1)}%` : '-',
    ]),
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  // 4. Income Transactions
  if (params.monthIncome.length > 0) {
    y = addSectionHeading(doc, `4. Income Ledger (${params.monthIncome.length})`, nextY(doc));
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Date', 'Description', 'Category', 'Method', 'Amount']],
      body: params.monthIncome.map((i) => [
        formatDateDisplay(i.date),
        sanitizePdfText(i.description),
        sanitizePdfText(i.category),
        sanitizePdfText(i.paymentMethod),
        `+${formatCurrency(i.amount, params.currency)}`,
      ]),
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  // 5. Expense Transactions
  if (params.monthExpenses.length > 0) {
    y = addSectionHeading(doc, `5. Expense Ledger (${params.monthExpenses.length})`, nextY(doc));
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Date', 'Description', 'Category', 'Method', 'Amount']],
      body: params.monthExpenses.map((e) => [
        formatDateDisplay(e.date),
        sanitizePdfText(e.description),
        sanitizePdfText(e.category),
        sanitizePdfText(e.paymentMethod),
        `-${formatCurrency(e.amount, params.currency)}`,
      ]),
      columnStyles: { 4: { halign: 'right' } },
    });
  }

  // 6. Savings Transactions
  if (params.monthSavings.length > 0) {
    const goalMap = new Map(params.savingsGoals.map((g) => [g.id, g.name]));
    y = addSectionHeading(doc, `6. Savings Activity (${params.monthSavings.length})`, nextY(doc));
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Date', 'Savings Split', 'Type', 'Method', 'Amount']],
      body: params.monthSavings.map((s) => [
        formatDateDisplay(s.date),
        sanitizePdfText(goalMap.get(s.goalId) || 'Savings'),
        s.type === 'contribution' ? 'Contribution' : 'Withdrawal',
        sanitizePdfText(s.paymentMethod),
        `${s.type === 'contribution' ? '+' : '-'}${formatCurrency(s.amount, params.currency)}`,
      ]),
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  finalizeFootersAndSave(
    doc,
    `Amafaranga_Financial_Report_${formatMonthForFilename(params.monthKey)}.pdf`
  );
}

export function exportActiveTabReportPdf(params: {
  tab: PdfReportTab;
  monthKey: string;
  selectedYear: string;
  currency: CurrencyCode;
  summary: PeriodSummary;
  monthIncome: IncomeRecord[];
  monthExpenses: ExpenseRecord[];
  monthSavings: SavingsTransaction[];
  allSavings: SavingsTransaction[];
  savingsGoals: SavingsGoal[];
  budgetRows: CategorySpendItem[];
  annualSeries: MonthlyChartPoint[];
  annualTotals: {
    income: number;
    expenses: number;
    savings: number;
    balance: number;
  };
}): void {
  const monthLabel = formatMonthLabel(params.monthKey);
  const base = getBaseTableStyles();
  const goalMap = new Map(params.savingsGoals.map((g) => [g.id, g.name]));

  if (params.tab === 'summary') {
    const doc = createBrandedPdf(
      `Monthly Summary - ${monthLabel}`,
      'Salary, Income, Expenses, Net Savings & Remaining Balance',
      params.currency
    );
    const y = addSectionHeading(doc, 'Monthly Financial Summary', 42);
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Financial Item', 'Amount']],
      body: [
        ['Expected Monthly Salary', formatCurrency(params.summary.expectedSalary, params.currency)],
        ['Actual Salary Received', formatCurrency(params.summary.monthlySalary, params.currency)],
        ['Total Monthly Income', formatCurrency(params.summary.totalIncome, params.currency)],
        ['Total Monthly Expenses', formatCurrency(params.summary.totalExpenses, params.currency)],
        ['Savings Contributions', formatCurrency(params.summary.savingsContributions, params.currency)],
        ['Savings Withdrawals', formatCurrency(params.summary.savingsWithdrawals, params.currency)],
        ['Net Savings Allocations', formatCurrency(params.summary.netSavings, params.currency)],
        ['Remaining Monthly Balance', formatCurrency(params.summary.remainingBalance, params.currency)],
      ],
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right', fontStyle: 'bold' },
      },
    });
    finalizeFootersAndSave(
      doc,
      `Monthly_Summary_${formatMonthForFilename(params.monthKey)}.pdf`
    );
    return;
  }

  if (params.tab === 'income') {
    const doc = createBrandedPdf(
      `Income Report - ${monthLabel}`,
      `${params.monthIncome.length} recorded income entries`,
      params.currency
    );
    const y = addSectionHeading(doc, `Income Transactions (${monthLabel})`, 42);
    const total = params.monthIncome.reduce((s, i) => s + i.amount, 0);
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Date', 'Description', 'Category', 'Method', 'Amount']],
      body:
        params.monthIncome.length > 0
          ? [
              ...params.monthIncome.map((i) => [
                formatDateDisplay(i.date),
                sanitizePdfText(i.description),
                sanitizePdfText(i.category),
                sanitizePdfText(i.paymentMethod),
                `+${formatCurrency(i.amount, params.currency)}`,
              ]),
              ['', 'Total Monthly Income', '', '', formatCurrency(total, params.currency)],
            ]
          : [['-', `No income recorded in ${monthLabel}`, '-', '-', formatCurrency(0, params.currency)]],
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
      didParseCell(data) {
        if (
          params.monthIncome.length > 0 &&
          data.section === 'body' &&
          data.row.index === params.monthIncome.length
        ) {
          data.cell.styles.fillColor = COLORS.warmCream;
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    finalizeFootersAndSave(
      doc,
      `Monthly_Income_${formatMonthForFilename(params.monthKey)}.pdf`
    );
    return;
  }

  if (params.tab === 'expenses') {
    const doc = createBrandedPdf(
      `Expense Report - ${monthLabel}`,
      `${params.monthExpenses.length} recorded expense entries`,
      params.currency
    );
    const y = addSectionHeading(doc, `Expenses (${monthLabel})`, 42);
    const total = params.monthExpenses.reduce((s, e) => s + e.amount, 0);
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Date', 'Description', 'Category', 'Method', 'Amount']],
      body:
        params.monthExpenses.length > 0
          ? [
              ...params.monthExpenses.map((e) => [
                formatDateDisplay(e.date),
                sanitizePdfText(e.description),
                sanitizePdfText(e.category),
                sanitizePdfText(e.paymentMethod),
                `-${formatCurrency(e.amount, params.currency)}`,
              ]),
              ['', 'Total Monthly Expenses', '', '', formatCurrency(total, params.currency)],
            ]
          : [['-', `No expenses recorded in ${monthLabel}`, '-', '-', formatCurrency(0, params.currency)]],
      columnStyles: { 4: { halign: 'right' } },
      didParseCell(data) {
        if (
          params.monthExpenses.length > 0 &&
          data.section === 'body' &&
          data.row.index === params.monthExpenses.length
        ) {
          data.cell.styles.fillColor = COLORS.warmCream;
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    finalizeFootersAndSave(
      doc,
      `Monthly_Expenses_${formatMonthForFilename(params.monthKey)}.pdf`
    );
    return;
  }

  if (params.tab === 'savings') {
    const doc = createBrandedPdf(
      `Unified Savings Report - ${monthLabel}`,
      'Personal, Emergency Fund & Entertainment Split Breakdown',
      params.currency
    );
    let y = addSectionHeading(doc, 'Unified Savings 3-Split Balances', 42);
    const totalUnified = params.allSavings.reduce(
      (sum, s) => sum + (s.type === 'contribution' ? s.amount : -s.amount),
      0
    );
    const splitRows = computeUnifiedSplitRows(
      params.allSavings,
      params.monthSavings,
      params.savingsGoals,
      params.currency
    );

    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Split Bucket', 'Default Share', 'Month Net', 'Current Balance', 'Target', 'Progress']],
      body: [
        ...splitRows,
        [
          'Total Unified Pool',
          '100%',
          formatCurrency(params.summary.netSavings, params.currency),
          formatCurrency(totalUnified, params.currency),
          '-',
          '-',
        ],
      ],
      columnStyles: {
        0: { fontStyle: 'bold' },
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
        4: { halign: 'right' },
        5: { halign: 'right' },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.row.index === splitRows.length) {
          data.cell.styles.fillColor = COLORS.warmCream;
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    y = addSectionHeading(doc, `Savings Transactions (${monthLabel})`, nextY(doc));
    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Date', 'Savings Split', 'Type', 'Method', 'Amount']],
      body:
        params.monthSavings.length > 0
          ? params.monthSavings.map((s) => [
              formatDateDisplay(s.date),
              sanitizePdfText(goalMap.get(s.goalId) || 'Savings'),
              s.type === 'contribution' ? 'Contribution' : 'Withdrawal',
              sanitizePdfText(s.paymentMethod),
              `${s.type === 'contribution' ? '+' : '-'}${formatCurrency(s.amount, params.currency)}`,
            ])
          : [['-', `No savings entries in ${monthLabel}`, '-', '-', formatCurrency(0, params.currency)]],
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
    });

    finalizeFootersAndSave(
      doc,
      `Monthly_Savings_${formatMonthForFilename(params.monthKey)}.pdf`
    );
    return;
  }

  if (params.tab === 'budget') {
    const doc = createBrandedPdf(
      `Budget Performance - ${monthLabel}`,
      'Category Limits, Actual Spend & Remaining Allocations',
      params.currency
    );
    const y = addSectionHeading(doc, `Budget Categories (${monthLabel})`, 42);
    const totalLimit = params.budgetRows.reduce((s, b) => s + b.limit, 0);
    const totalSpent = params.budgetRows.reduce((s, b) => s + b.spent, 0);
    const totalRem = totalLimit - totalSpent;

    autoTable(doc, {
      ...base,
      startY: y,
      head: [['Category', 'Limit', 'Actual Spent', 'Remaining', 'Utilization']],
      body: [
        ...params.budgetRows.map((b) => [
          sanitizePdfText(b.name),
          formatCurrency(b.limit, params.currency),
          formatCurrency(b.spent, params.currency),
          formatCurrency(b.remaining, params.currency),
          b.limit > 0 ? `${b.utilizationPct.toFixed(1)}%` : '-',
        ]),
        [
          'Total Budget',
          formatCurrency(totalLimit, params.currency),
          formatCurrency(totalSpent, params.currency),
          formatCurrency(totalRem, params.currency),
          totalLimit > 0 ? `${((totalSpent / totalLimit) * 100).toFixed(1)}%` : '-',
        ],
      ],
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.row.index === params.budgetRows.length) {
          data.cell.styles.fillColor = COLORS.warmCream;
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    finalizeFootersAndSave(
      doc,
      `Monthly_Budget_${formatMonthForFilename(params.monthKey)}.pdf`
    );
    return;
  }

  // Annual Report
  const doc = createBrandedPdf(
    `Annual Financial Summary - ${params.selectedYear}`,
    'Month-by-Month Income, Expenses, Net Savings & Cash Flow',
    params.currency
  );
  const y = addSectionHeading(doc, `${params.selectedYear} Monthly Breakdown`, 42);

  autoTable(doc, {
    ...base,
    startY: y,
    head: [['Month', 'Income', 'Expenses', 'Net Savings', 'Net Balance']],
    body: [
      ...params.annualSeries.map((m) => [
        sanitizePdfText(formatMonthLabel(m.monthKey)),
        formatCurrency(m.income, params.currency),
        formatCurrency(m.expenses, params.currency),
        formatCurrency(m.savings, params.currency),
        formatCurrency(m.balance, params.currency),
      ]),
      [
        `Total (${params.selectedYear})`,
        formatCurrency(params.annualTotals.income, params.currency),
        formatCurrency(params.annualTotals.expenses, params.currency),
        formatCurrency(params.annualTotals.savings, params.currency),
        formatCurrency(params.annualTotals.balance, params.currency),
      ],
    ],
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === params.annualSeries.length) {
        data.cell.styles.fillColor = COLORS.warmCream;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  finalizeFootersAndSave(doc, `Annual_Financial_Report_${params.selectedYear}.pdf`);
}
