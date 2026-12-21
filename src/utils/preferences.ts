import type { AppPreferences, CurrencyCode, DateFilterPreset } from '../types/finance';
import { getCurrentMonthKey, getMonthDateBounds } from './formatters';

const KEYS = {
  theme: 'amafaranga_theme_v2',
  currency: 'amafaranga_currency',
  selectedMonth: 'amafaranga_selected_month',
  datePreset: 'amafaranga_date_preset',
  customStartDate: 'amafaranga_custom_start',
  customEndDate: 'amafaranga_custom_end',
  warningThreshold: 'amafaranga_budget_warning_threshold',
  alertsEnabled: 'amafaranga_budget_alerts',
  exceedAlertsEnabled: 'amafaranga_budget_exceed_alerts',
  sidebarCollapsed: 'amafaranga_sidebar_collapsed',
  pinEnabled: 'amafaranga_pin_enabled',
  pinHash: 'amafaranga_pin_hash',
  biometricEnabled: 'amafaranga_biometric_enabled',
  biometricCredentialId: 'amafaranga_biometric_cred_id',
} as const;

export function getDefaultPreferences(): AppPreferences {
  const monthKey = getCurrentMonthKey();
  const bounds = getMonthDateBounds(monthKey);
  return {
    theme: 'light',
    currency: 'RWF',
    selectedMonth: monthKey,
    datePreset: 'this_month',
    customStartDate: bounds.start,
    customEndDate: bounds.end,
    budgetWarningThreshold: 80,
    budgetAlertsEnabled: true,
    budgetExceedAlertsEnabled: true,
    sidebarCollapsed: false,
    pinEnabled: false,
    pinHash: '',
    biometricEnabled: false,
    biometricCredentialId: '',
  };
}

export function loadPreferences(): AppPreferences {
  const defaults = getDefaultPreferences();
  try {
    const themeRaw = localStorage.getItem(KEYS.theme);
    const currencyRaw = localStorage.getItem(KEYS.currency);
    const selectedMonth = localStorage.getItem(KEYS.selectedMonth) || defaults.selectedMonth;
    const datePreset = (localStorage.getItem(KEYS.datePreset) as DateFilterPreset) || defaults.datePreset;
    const customStartDate = localStorage.getItem(KEYS.customStartDate) || defaults.customStartDate;
    const customEndDate = localStorage.getItem(KEYS.customEndDate) || defaults.customEndDate;
    const thresholdRaw = Number(localStorage.getItem(KEYS.warningThreshold));
    const budgetWarningThreshold =
      Number.isFinite(thresholdRaw) && thresholdRaw >= 50 && thresholdRaw <= 99
        ? thresholdRaw
        : defaults.budgetWarningThreshold;
    const budgetAlertsEnabled =
      localStorage.getItem(KEYS.alertsEnabled) !== null
        ? localStorage.getItem(KEYS.alertsEnabled) === 'true'
        : defaults.budgetAlertsEnabled;
    const budgetExceedAlertsEnabled =
      localStorage.getItem(KEYS.exceedAlertsEnabled) !== null
        ? localStorage.getItem(KEYS.exceedAlertsEnabled) === 'true'
        : defaults.budgetExceedAlertsEnabled;
    const sidebarCollapsed = localStorage.getItem(KEYS.sidebarCollapsed) === 'true';
    const pinEnabled = localStorage.getItem(KEYS.pinEnabled) === 'true';
    const pinHash = localStorage.getItem(KEYS.pinHash) || '';
    const biometricEnabled = localStorage.getItem(KEYS.biometricEnabled) === 'true';
    const biometricCredentialId =
      localStorage.getItem(KEYS.biometricCredentialId) || '';

    return {
      theme: themeRaw === 'dark' ? 'dark' : 'light',
      currency:
        currencyRaw === 'USD' || currencyRaw === 'EUR' || currencyRaw === 'RWF'
          ? (currencyRaw as CurrencyCode)
          : 'RWF',
      selectedMonth,
      datePreset,
      customStartDate,
      customEndDate,
      budgetWarningThreshold,
      budgetAlertsEnabled,
      budgetExceedAlertsEnabled,
      sidebarCollapsed,
      pinEnabled,
      pinHash,
      biometricEnabled,
      biometricCredentialId,
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(KEYS.theme, prefs.theme);
    localStorage.setItem(KEYS.currency, prefs.currency);
    localStorage.setItem(KEYS.selectedMonth, prefs.selectedMonth);
    localStorage.setItem(KEYS.datePreset, prefs.datePreset);
    localStorage.setItem(KEYS.customStartDate, prefs.customStartDate);
    localStorage.setItem(KEYS.customEndDate, prefs.customEndDate);
    localStorage.setItem(KEYS.warningThreshold, String(prefs.budgetWarningThreshold));
    localStorage.setItem(KEYS.alertsEnabled, String(prefs.budgetAlertsEnabled));
    localStorage.setItem(KEYS.exceedAlertsEnabled, String(prefs.budgetExceedAlertsEnabled));
    localStorage.setItem(KEYS.sidebarCollapsed, String(prefs.sidebarCollapsed));
    localStorage.setItem(KEYS.pinEnabled, String(prefs.pinEnabled));
    localStorage.setItem(KEYS.pinHash, prefs.pinHash);
    localStorage.setItem(KEYS.biometricEnabled, String(prefs.biometricEnabled));
    localStorage.setItem(KEYS.biometricCredentialId, prefs.biometricCredentialId);
  } catch {
    // LocalStorage may be restricted in private mode
  }
}

export function applyThemeToDocument(theme: 'dark' | 'light'): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', '#000000');
  }
}

export async function hashPin(pin: string): Promise<string> {
  const input = `amafaranga_local_pin_v1:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for non-HTTPS contexts
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `fb_${Math.abs(hash).toString(16)}`;
}
