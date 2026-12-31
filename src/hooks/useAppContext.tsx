import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  pushPreferencesToCloud,
  subscribeCloudSyncStatus,
  subscribeSupabaseRealtime,
  syncAllWithSupabase,
} from '../services/supabaseSyncService';
import type { AppPreferences, NavRoute } from '../types/finance';
import {
  applyThemeToDocument,
  loadPreferences,
  savePreferences,
} from '../utils/preferences';
import { notifyLocalSync, subscribeLocalSync } from '../utils/syncChannel';
import { useFinanceData, type FinanceDataState } from './useFinanceData';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

export type CloudSyncStatus =
  | 'local_only'
  | 'unauthenticated'
  | 'syncing'
  | 'synced'
  | 'error';

export interface AuthUserSummary {
  id: string;
  email: string;
}

interface AppContextValue {
  route: NavRoute;
  setRoute: (route: NavRoute) => void;
  preferences: AppPreferences;
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  finance: FinanceDataState;
  notify: (type: ToastItem['type'], message: string) => void;
  confirmAction: (options: ConfirmOptions) => void;
  isLocked: boolean;
  unlockApp: () => void;
  lockApp: () => void;
  quickAddExpenseOpen: boolean;
  setQuickAddExpenseOpen: (open: boolean) => void;
  isSupabaseConfigured: boolean;
  authUser: AuthUserSummary | null;
  authLoading: boolean;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
  signInWithSupabase: (email: string, password: string) => Promise<void>;
  signUpWithSupabase: (
    email: string,
    password: string
  ) => Promise<{ needsEmailVerification: boolean }>;
  signOutSupabase: () => Promise<void>;
  syncNow: () => Promise<boolean>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [preferences, setPreferences] = useState<AppPreferences>(() =>
    loadPreferences()
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const hasPin = preferences.pinEnabled && Boolean(preferences.pinHash);
    const hasBio =
      preferences.biometricEnabled &&
      Boolean(preferences.biometricCredentialId);
    return hasPin || hasBio;
  });
  const [quickAddExpenseOpen, setQuickAddExpenseOpen] = useState(false);

  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(() =>
    isSupabaseConfigured ? 'unauthenticated' : 'local_only'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);

  const finance = useFinanceData();

  useEffect(() => {
    applyThemeToDocument(preferences.theme);
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    return subscribeLocalSync((topic) => {
      if (topic === 'preferences') {
        setPreferences(loadPreferences());
      }
    });
  }, []);

  useEffect(() => {
    if (!authUser) return;
    return subscribeCloudSyncStatus((event) => {
      if (event.state === 'syncing') {
        setSyncStatus('syncing');
      } else if (event.state === 'synced') {
        setSyncStatus('synced');
        setSyncError(null);
        setLastSyncedAt(event.at);
      } else {
        setSyncStatus('error');
        setSyncError(event.message);
      }
    });
  }, [authUser]);

  const runSyncForUser = useCallback(async (userId: string): Promise<boolean> => {
    if (!isSupabaseConfigured || !supabase) return false;
    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return true;
    }
    syncInFlightRef.current = true;
    setSyncStatus('syncing');
    setSyncError(null);
    let ok = false;
    try {
      await syncAllWithSupabase(userId);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      ok = true;
    } catch (err) {
      setSyncStatus('error');
      setSyncError(
        err instanceof Error ? err.message : 'Unable to sync with Supabase.'
      );
      ok = false;
    } finally {
      syncInFlightRef.current = false;
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false;
        void runSyncForUser(userId);
      }
    }
    return ok;
  }, []);

  // Auth session initialization & listener
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      setSyncStatus('local_only');
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const user = data.session?.user;
        if (user) {
          setAuthUser({ id: user.id, email: user.email || 'Connected Account' });
        } else {
          setAuthUser(null);
          setSyncStatus('unauthenticated');
        }
        setAuthLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setAuthLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token && supabase) {
        supabase.realtime.setAuth(session.access_token);
      }
      const user = session?.user;
      if (user) {
        setAuthUser({ id: user.id, email: user.email || 'Connected Account' });
      } else {
        setAuthUser(null);
        setSyncStatus('unauthenticated');
        setSyncError(null);
        setLastSyncedAt(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Automatic full merge, live Realtime subscription, auto-push on local edits, and focus/interval sync
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !authUser) return;

    let debounceTimer: number | null = null;
    const scheduleAutoSync = (delayMs = 450) => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (navigator.onLine) {
          void runSyncForUser(authUser.id);
        }
      }, delayMs);
    };

    void runSyncForUser(authUser.id);

    const unsubscribeRealtime = subscribeSupabaseRealtime(
      authUser.id,
      () => {
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        setSyncError(null);
      },
      () => {
        scheduleAutoSync(120);
      }
    );

    const unsubscribeLocalEdits = subscribeLocalSync((topic, source) => {
      if (source === 'local' && topic === 'finance') {
        scheduleAutoSync(150);
      }
    });

    const handleOnline = () => {
      void runSyncForUser(authUser.id);
    };
    const handleFocus = () => {
      if (navigator.onLine) {
        scheduleAutoSync(150);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        scheduleAutoSync(150);
      }
    };

    const periodicSync = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runSyncForUser(authUser.id);
      }
    }, 10000);

    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.clearInterval(periodicSync);
      unsubscribeRealtime();
      unsubscribeLocalEdits();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authUser, runSyncForUser]);

  const signInWithSupabase = useCallback(
    async (email: string, password: string) => {
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase is not configured yet.');
      }
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        throw new Error('Email and password are required.');
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) throw new Error(error.message);
    },
    []
  );

  const signUpWithSupabase = useCallback(
    async (email: string, password: string) => {
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase is not configured yet.');
      }
      const cleanEmail = email.trim();
      if (!cleanEmail) throw new Error('Email is required.');
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });
      if (error) throw new Error(error.message);
      return { needsEmailVerification: !data.session };
    },
    []
  );

  const signOutSupabase = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
  }, []);

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (!authUser) return false;
    return await runSyncForUser(authUser.id);
  }, [authUser, runSyncForUser]);

  const updatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      notifyLocalSync('preferences');
      const shouldPushCloud =
        patch.theme !== undefined ||
        patch.currency !== undefined ||
        patch.budgetWarningThreshold !== undefined ||
        patch.budgetAlertsEnabled !== undefined ||
        patch.budgetExceedAlertsEnabled !== undefined;
      if (shouldPushCloud) {
        void pushPreferencesToCloud(next).catch((err) =>
          console.warn('Cloud preferences sync skipped:', err)
        );
      }
      return next;
    });
  }, []);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const confirmAction = useCallback((options: ConfirmOptions) => {
    setConfirmState(options);
  }, []);

  const unlockApp = useCallback(() => setIsLocked(false), []);
  const lockApp = useCallback(() => {
    const hasPin = preferences.pinEnabled && Boolean(preferences.pinHash);
    const hasBio =
      preferences.biometricEnabled &&
      Boolean(preferences.biometricCredentialId);
    if (hasPin || hasBio) {
      setIsLocked(true);
    }
  }, [
    preferences.pinEnabled,
    preferences.pinHash,
    preferences.biometricEnabled,
    preferences.biometricCredentialId,
  ]);

  const handleConfirm = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Action could not be completed.'
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <AppContext.Provider
      value={{
        route,
        setRoute,
        preferences,
        updatePreferences,
        finance,
        notify,
        confirmAction,
        isLocked,
        unlockApp,
        lockApp,
        quickAddExpenseOpen,
        setQuickAddExpenseOpen,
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
      }}
    >
      {children}

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-4 py-3 rounded-xl border shadow-lg text-sm font-medium flex items-center justify-between gap-3 transition-all ${
                t.type === 'error'
                  ? 'bg-[#111111] text-[#F3D675] border-[#D4AF37]'
                  : 'bg-black text-white border-[#D4AF37]/40'
              }`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() =>
                  setToasts((prev) => prev.filter((item) => item.id !== t.id))
                }
                className="text-xs text-[#D4AF37] hover:text-[#F3D675] shrink-0 cursor-pointer font-semibold"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Confirmation dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-[#111111] dark:text-white">
              {confirmState.title}
            </h3>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {confirmState.message}
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium border border-[#EAE4D3] dark:border-[#242424] text-neutral-700 dark:text-neutral-300 hover:bg-[#FFF8E1] dark:hover:bg-[#161616] transition-colors min-h-[40px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={handleConfirm}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors min-h-[40px] cursor-pointer ${
                  confirmState.danger
                    ? 'bg-black text-[#D4AF37] hover:bg-neutral-900 border border-[#D4AF37]/40'
                    : 'bg-[#D4AF37] text-black hover:bg-[#C19F33]'
                }`}
              >
                {confirmBusy
                  ? 'Working...'
                  : confirmState.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
