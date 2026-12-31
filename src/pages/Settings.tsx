import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Fingerprint,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { PWAInstallButton } from '../components/layout/PWAInstallButton';
import { DesktopUpdatesCard } from '../components/settings/DesktopUpdatesCard';
import {
  clearAllFinancialData,
  exportBackupJson,
  restoreBackupPayload,
  validateBackupPayload,
} from '../database/backup';
import { useApp } from '../hooks/useAppContext';
import { exportAllFinancialDataCsv } from '../services/exportService';
import type { CurrencyCode } from '../types/finance';
import {
  isBiometricHardwareAvailable,
  registerBiometricCredential,
} from '../utils/biometrics';
import { hashPin } from '../utils/preferences';

export const Settings: React.FC = () => {
  const {
    finance,
    preferences,
    updatePreferences,
    notify,
    confirmAction,
    isSupabaseConfigured,
    authUser,
    authLoading,
    syncStatus,
    syncError,
    lastSyncedAt,
    signInWithSupabase,
    signUpWithSupabase,
    signOutSupabase,
    syncNow,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [verificationNote, setVerificationNote] = useState<string | null>(null);

  const [bioSupport, setBioSupport] = useState<{
    checked: boolean;
    supported: boolean;
    reason?: string;
  }>({ checked: false, supported: false });
  const [bioBusy, setBioBusy] = useState(false);

  useEffect(() => {
    let active = true;
    isBiometricHardwareAvailable().then((res) => {
      if (active) {
        setBioSupport({ checked: true, ...res });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleEnableBiometrics = async () => {
    setBioBusy(true);
    try {
      const credentialId = await registerBiometricCredential(
        authUser?.email || 'Amafaranga Owner'
      );
      updatePreferences({
        biometricEnabled: true,
        biometricCredentialId: credentialId,
      });
      notify(
        'success',
        'Biometric unlock (Fingerprint / Face ID) enabled on this device.'
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not enable biometric unlock.'
      );
    } finally {
      setBioBusy(false);
    }
  };

  const handleDisableBiometrics = () => {
    confirmAction({
      title: 'Disable Biometric Unlock',
      message:
        'Fingerprint / Face ID unlock will be removed on this device. Your local records remain intact.',
      confirmLabel: 'Disable Biometrics',
      danger: true,
      onConfirm: () => {
        updatePreferences({
          biometricEnabled: false,
          biometricCredentialId: '',
        });
        notify('info', 'Biometric unlock disabled.');
      },
    });
  };

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim().length < 4) {
      notify('error', 'PIN must be at least 4 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      notify('error', 'PINs do not match.');
      return;
    }
    const hashed = await hashPin(newPin.trim());
    updatePreferences({ pinEnabled: true, pinHash: hashed });
    setNewPin('');
    setConfirmPin('');
    notify('success', 'Application PIN lock enabled.');
  };

  const handleDisablePin = () => {
    confirmAction({
      title: 'Disable Application PIN',
      message: 'Anyone with access to this browser will be able to open the app without entering a PIN.',
      confirmLabel: 'Disable PIN',
      danger: true,
      onConfirm: () => {
        updatePreferences({ pinEnabled: false, pinHash: '' });
        notify('info', 'Application PIN disabled.');
      },
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateBackupPayload(parsed);

      const proceed = async () => {
        const res = await restoreBackupPayload(validated, restoreMode);
        notify(
          'success',
          `Backup restored: ${res.importedCount} record(s) imported${
            res.skippedDuplicates > 0
              ? `, ${res.skippedDuplicates} duplicate(s) skipped`
              : ''
          }.`
        );
      };

      if (restoreMode === 'replace') {
        confirmAction({
          title: 'Replace All Existing Data?',
          message:
            'Replace mode will erase your current local records and replace them with the contents of this backup file.',
          confirmLabel: 'Replace Data',
          danger: true,
          onConfirm: proceed,
        });
      } else {
        await proceed();
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Invalid backup JSON file.'
      );
    }
  };

  const handleClearAll = () => {
    confirmAction({
      title: 'Clear All Financial Data',
      message:
        'This will permanently delete all salary, income, expense, budget, and savings records from this device. Export a JSON backup first if you want to keep a copy.',
      confirmLabel: 'Clear Everything',
      danger: true,
      onConfirm: async () => {
        await clearAllFinancialData();
        notify('success', 'All local financial records cleared.');
      },
    });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerificationNote(null);
    setAuthBusy(true);
    try {
      if (authMode === 'signin') {
        await signInWithSupabase(email, password);
        setPassword('');
        notify('success', 'Signed in. Syncing your devices...');
      } else {
        const res = await signUpWithSupabase(email, password);
        setPassword('');
        if (res.needsEmailVerification) {
          setVerificationNote(
            'Account created! Please check your email inbox to confirm your address before signing in.'
          );
          notify('info', 'Confirmation email sent. Please verify your email.');
        } else {
          notify('success', 'Account created and cloud sync connected.');
        }
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    confirmAction({
      title: 'Sign Out of Cloud Sync',
      message:
        'Your existing local records stay on this device, and changes will remain local until you sign back in.',
      confirmLabel: 'Sign Out',
      onConfirm: async () => {
        await signOutSupabase();
        notify('info', 'Signed out of cloud sync.');
      },
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          <span className="text-[#111111] dark:text-white">Settings &amp; </span>
          <span className="text-[#D4AF37]">Cloud Sync</span>
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
          Sync your data across devices with Supabase, configure currency, alerts, backups, and PIN security.
        </p>
      </div>

      {/* Supabase Cloud Sync & Account */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isSupabaseConfigured ? (
              <Cloud className="w-5 h-5 text-[#96771B] dark:text-[#D4AF37]" />
            ) : (
              <CloudOff className="w-5 h-5 text-neutral-500" />
            )}
            <div>
              <h2 className="text-base font-semibold text-[#111111] dark:text-white">
                Cross-Device Cloud Sync (Supabase)
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Real-time PostgreSQL sync across your computer and installed phone PWA.
              </p>
            </div>
          </div>

          {isSupabaseConfigured && authUser && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                syncStatus === 'error'
                  ? 'bg-[#FFF8E1] dark:bg-[#1E1405] text-[#96771B] dark:text-[#F3D675] border-[#D4AF37]/50'
                  : 'bg-[#FFF8E1] dark:bg-[#141105] text-[#96771B] dark:text-[#D4AF37] border-[#D4AF37]/40'
              }`}
            >
              {syncStatus === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {syncStatus === 'syncing'
                  ? 'Syncing...'
                  : syncStatus === 'error'
                  ? 'Sync paused'
                  : 'Live Sync Active'}
              </span>
            </span>
          )}
        </div>

        {!isSupabaseConfigured ? (
          <div className="rounded-xl bg-[#FFF8E1] dark:bg-[#141105] border border-[#D4AF37]/40 p-4 space-y-2.5 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
            <p className="font-semibold text-[#111111] dark:text-white">
              Connect your Supabase project to enable cross-device sync
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Run <code className="font-mono text-[#96771B] dark:text-[#D4AF37]">supabase/schema.sql</code> inside your Supabase SQL Editor to create the tables, Row Level Security policies, and Realtime replication.
              </li>
              <li>
                Open your project&apos;s <strong>Secrets</strong> (or <code className="font-mono">.env</code>) and set <code className="font-mono text-[#96771B] dark:text-[#D4AF37]">VITE_SUPABASE_URL</code> and <code className="font-mono text-[#96771B] dark:text-[#D4AF37]">VITE_SUPABASE_ANON_KEY</code>.
              </li>
              <li>
                Reload the app and sign in with the same email on both your computer and phone.
              </li>
            </ol>
          </div>
        ) : authLoading ? (
          <p className="text-xs text-neutral-500">Checking cloud session...</p>
        ) : authUser ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs text-neutral-500">Signed in as</p>
                <p className="text-sm font-semibold text-[#111111] dark:text-white">
                  {authUser.email}
                </p>
                {lastSyncedAt && (
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Last synced: {new Date(lastSyncedAt).toLocaleTimeString()}
                  </p>
                )}
                {syncError && (
                  <p className="text-xs text-[#96771B] dark:text-[#F3D675] mt-1">
                    {syncError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={async () => {
                    const ok = await syncNow();
                    if (ok) {
                      notify('success', 'Cloud sync completed.');
                    } else {
                      notify(
                        'error',
                        syncError || 'Cloud sync failed. Check your connection and try again.'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      syncStatus === 'syncing' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="inline-flex rounded-xl border border-[#EAE4D3] dark:border-[#242424] p-1 bg-[#FFFDF7] dark:bg-black">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setVerificationNote(null);
                }}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-[#D4AF37] text-black'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setVerificationNote(null);
                }}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-[#D4AF37] text-black'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Create Account
              </button>
            </div>

            {verificationNote && (
              <div className="rounded-xl bg-[#FFF8E1] dark:bg-[#141105] border border-[#D4AF37]/40 p-3 text-xs text-[#96771B] dark:text-[#F3D675]">
                {verificationNote}
              </div>
            )}

            <form
              onSubmit={handleAuthSubmit}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold min-h-[38px] cursor-pointer transition-colors disabled:opacity-60"
              >
                {authBusy
                  ? 'Connecting...'
                  : authMode === 'signin'
                  ? 'Sign In & Sync'
                  : 'Create Sync Account'}
              </button>
            </form>
            <p className="text-xs text-neutral-500">
              Sign in with the same account on your Windows desktop and mobile PWA to sync Personal, Emergency Fund, and Entertainment savings plus all expenses in real time.
            </p>
          </div>
        )}
      </section>

      {/* Windows Desktop Auto-Updates (shown inside Desktop EXE only) */}
      <DesktopUpdatesCard />

      {/* Appearance & Currency */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-5">
        <h2 className="text-base font-semibold text-[#111111] dark:text-white">
          Display &amp; Currency Preferences
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">
              Theme Mode
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updatePreferences({ theme: 'dark' })}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm transition-colors cursor-pointer ${
                  preferences.theme === 'dark'
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-black font-semibold'
                    : 'border-[#EAE4D3] dark:border-[#242424] text-neutral-700 dark:text-neutral-400 hover:border-[#D4AF37] font-medium'
                }`}
              >
                <Moon className="w-4 h-4" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => updatePreferences({ theme: 'light' })}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm transition-colors cursor-pointer ${
                  preferences.theme === 'light'
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-black font-semibold'
                    : 'border-[#EAE4D3] dark:border-[#242424] text-neutral-700 dark:text-neutral-400 hover:border-[#D4AF37] font-medium'
                }`}
              >
                <Sun className="w-4 h-4" />
                <span>Light</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">
              Display Currency
            </label>
            <select
              value={preferences.currency}
              onChange={(e) =>
                updatePreferences({ currency: e.target.value as CurrencyCode })
              }
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            >
              <option value="RWF">RWF — Rwandan Franc (Default)</option>
              <option value="USD">USD — US Dollar</option>
              <option value="EUR">EUR — Euro</option>
            </select>
          </div>
        </div>
      </section>

      {/* Budget & Alert Preferences */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#111111] dark:text-white">
          Monthly Budget &amp; Alert Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
              Approaching Limit Warning Threshold ({preferences.budgetWarningThreshold}%)
            </label>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={preferences.budgetWarningThreshold}
              onChange={(e) =>
                updatePreferences({
                  budgetWarningThreshold: Number(e.target.value),
                })
              }
              className="w-full accent-[#D4AF37]"
            />
          </div>

          <div className="space-y-2.5 text-sm">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.budgetAlertsEnabled}
                onChange={(e) =>
                  updatePreferences({ budgetAlertsEnabled: e.target.checked })
                }
                className="rounded border-[#E5DEC9] accent-[#D4AF37]"
              />
              <span className="text-neutral-700 dark:text-neutral-300">
                Show approaching budget warnings
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.budgetExceedAlertsEnabled}
                onChange={(e) =>
                  updatePreferences({
                    budgetExceedAlertsEnabled: e.target.checked,
                  })
                }
                className="rounded border-[#E5DEC9] accent-[#D4AF37]"
              />
              <span className="text-neutral-700 dark:text-neutral-300">
                Show exceeded budget alerts
              </span>
            </label>
          </div>
        </div>
      </section>

      {/* Backup, Restore & Export */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            Local Backup, Restoration &amp; CSV Export
          </h2>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
            {authUser
              ? 'Your records are stored locally in IndexedDB for instant offline speed and automatically synced to your Supabase account across devices. You can also download a JSON or CSV snapshot anytime.'
              : 'When signed out, data is stored locally in this browser’s IndexedDB. Sign in to Supabase above for real-time cross-device sync, or export a JSON backup to transfer manually.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              await exportBackupJson();
              notify('success', 'Full JSON backup downloaded.');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportAllFinancialDataCsv({
                income: finance.incomeTransactions,
                expenses: finance.expenseTransactions,
                savings: finance.savingsTransactions,
                savingsGoals: finance.savingsGoals,
                currency: preferences.currency,
              });
              notify('success', `Exported ${n} total records to CSV.`);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-sm font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Export All Data (CSV)</span>
          </button>
        </div>

        <div className="pt-4 border-t border-[#EAE4D3] dark:border-[#242424] space-y-3">
          <h3 className="text-sm font-medium text-[#111111] dark:text-white">
            Restore from JSON Backup
          </h3>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="restoreMode"
                checked={restoreMode === 'merge'}
                onChange={() => setRestoreMode('merge')}
                className="accent-[#D4AF37]"
              />
              <span className="text-neutral-700 dark:text-neutral-300">
                Merge &amp; skip duplicates (Recommended)
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="restoreMode"
                checked={restoreMode === 'replace'}
                onChange={() => setRestoreMode('replace')}
                className="accent-[#D4AF37]"
              />
              <span className="text-neutral-700 dark:text-neutral-300">
                Replace all current local records
              </span>
            </label>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-sm font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Select JSON Backup File</span>
            </button>
          </div>
        </div>
      </section>

      {/* Biometric & PIN Security */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Lock className="w-5 h-5 text-[#96771B] dark:text-[#D4AF37]" />
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            Biometrics, PIN Protection &amp; Privacy
          </h2>
        </div>

        {/* Biometric Unlock Card */}
        <div className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF4C3] dark:bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37] flex items-center justify-center shrink-0">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#111111] dark:text-white">
                Biometric Unlock (Fingerprint / Face ID / Windows Hello)
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-relaxed">
                {preferences.biometricEnabled
                  ? 'Biometric lock is active on this device. Your device hardware keychain protects access to your ledger.'
                  : bioSupport.checked && !bioSupport.supported
                  ? bioSupport.reason
                  : 'Use your phone fingerprint sensor, Face ID, or device screen lock to unlock Amafaranga.'}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {preferences.biometricEnabled ? (
              <button
                type="button"
                onClick={handleDisableBiometrics}
                className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
              >
                Disable Biometrics
              </button>
            ) : (
              <button
                type="button"
                disabled={bioBusy || (bioSupport.checked && !bioSupport.supported)}
                onClick={handleEnableBiometrics}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Fingerprint className="w-4 h-4" />
                <span>
                  {bioBusy ? 'Verify on Device...' : 'Enable Biometrics'}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[#FFF8E1] dark:bg-[#141105] border border-[#D4AF37]/40 p-4 flex items-start gap-3 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
          <ShieldAlert className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37] shrink-0 mt-0.5" />
          <p>
            {authUser
              ? 'Local browser storage works offline and syncs exclusively to your authenticated Supabase account protected by PostgreSQL Row Level Security. Enabling Biometrics or a PIN adds a quick device lock screen.'
              : 'All data stays strictly on your device while signed out. Note that browser LocalStorage and IndexedDB are not encrypted at rest by default; enabling Biometrics or a PIN adds an app-level lock screen on this browser.'}
          </p>
        </div>

        {preferences.pinEnabled ? (
          <div className="flex items-center justify-between gap-4 pt-1">
            <span className="text-sm text-[#111111] dark:text-white font-medium">
              Backup PIN lock is currently enabled.
            </span>
            <button
              type="button"
              onClick={handleDisablePin}
              className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              Disable PIN
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSetPin}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                New PIN (4+ digits)
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="••••"
                className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                Confirm PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="••••"
                className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold min-h-[38px] cursor-pointer transition-colors"
            >
              Enable PIN Lock
            </button>
          </form>
        )}
      </section>

      {/* PWA Installation & App Info */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-[#96771B] dark:text-[#D4AF37]" />
            <h2 className="text-base font-semibold text-[#111111] dark:text-white">
              Installable Offline App (PWA)
            </h2>
          </div>
          <PWAInstallButton alwaysShow />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-neutral-600 dark:text-neutral-400">
          <div className="space-y-1">
            <p className="font-semibold text-[#111111] dark:text-white">
              Windows &amp; macOS
            </p>
            <p>
              Click Install App above or use the install icon in Chrome/Edge&apos;s address bar to run in a standalone window.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-[#111111] dark:text-white">
              Android
            </p>
            <p>
              Open Chrome menu and choose Install App or Add to Home Screen for full offline access.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-[#111111] dark:text-white">
              iPhone &amp; iPad (Safari)
            </p>
            <p>
              Tap Safari&apos;s Share button, then select Add to Home Screen to launch without browser chrome.
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-[#EAE4D3] dark:border-[#242424] flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500">
          <span>
            Amafaranga Personal Salary &amp; Monthly Budget Manager · Offline IndexedDB Engine
          </span>
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 text-[#111111] dark:text-white hover:text-[#96771B] dark:hover:text-[#D4AF37] hover:underline font-medium cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All Financial Data</span>
          </button>
        </div>
      </section>

      {/* Danger Notice */}
      <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
        <AlertTriangle className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37] shrink-0" />
        <span>
          Always download a JSON backup before clearing browser site data or switching devices.
        </span>
      </div>
    </div>
  );
};
