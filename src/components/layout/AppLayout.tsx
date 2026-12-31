import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  CreditCard,
  FileSpreadsheet,
  HandCoins,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  PiggyBank,
  Plus,
  Receipt,
  Settings,
  Sun,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { addMonths, format, parseISO, subMonths } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { NavRoute } from '../../types/finance';
import { formatMonthLabel } from '../../utils/formatters';
import { ExpenseFormModal } from '../forms/ExpenseFormModal';
import { DesktopUpdateBanner } from './DesktopUpdateBanner';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: NavRoute;
  label: string;
  group: 'overview' | 'wealth' | 'system';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'overview', icon: LayoutDashboard },
  { id: 'year-planner', label: 'Year Planner', group: 'overview', icon: CalendarRange },
  { id: 'expenses', label: 'Expenses', group: 'overview', icon: Receipt },
  { id: 'budget', label: 'Budget', group: 'overview', icon: Wallet },
  { id: 'transactions', label: 'Transactions', group: 'overview', icon: ArrowLeftRight },
  { id: 'salary', label: 'Salary', group: 'wealth', icon: Banknote },
  { id: 'income', label: 'Income', group: 'wealth', icon: CreditCard },
  { id: 'savings', label: 'Savings', group: 'wealth', icon: PiggyBank },
  { id: 'creditors', label: 'Creditors', group: 'wealth', icon: HandCoins },
  { id: 'reports', label: 'Reports', group: 'system', icon: FileSpreadsheet },
  { id: 'settings', label: 'Settings', group: 'system', icon: Settings },
];

const MOBILE_PRIMARY_TABS: NavRoute[] = [
  'dashboard',
  'expenses',
  'budget',
  'savings',
];

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const {
    route,
    setRoute,
    preferences,
    updatePreferences,
    lockApp,
    quickAddExpenseOpen,
    setQuickAddExpenseOpen,
    authUser,
    syncStatus,
  } = useApp();
  const isOnline = useOnlineStatus();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const collapsed = preferences.sidebarCollapsed;
  const hasAppLock =
    (preferences.pinEnabled && Boolean(preferences.pinHash)) ||
    (preferences.biometricEnabled && Boolean(preferences.biometricCredentialId));
  const activeNav = NAV_ITEMS.find((item) => item.id === route) || NAV_ITEMS[0];

  const shiftMonth = (delta: number) => {
    const base = parseISO(`${preferences.selectedMonth}-01`);
    const next = delta > 0 ? addMonths(base, 1) : subMonths(base, 1);
    updatePreferences({ selectedMonth: format(next, 'yyyy-MM') });
  };

  const renderNavGroup = (group: NavItem['group'], title?: string) => {
    const items = NAV_ITEMS.filter((i) => i.group === group);
    return (
      <div className="space-y-0.5">
        {!collapsed && title && (
          <p className="px-3 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#96771B]/80 dark:text-[#D4AF37]/65">
            {title}
          </p>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap cursor-pointer min-h-[40px] ${
                active
                  ? 'bg-black text-[#D4AF37] dark:bg-[#D4AF37] dark:text-black font-semibold shadow-xs'
                  : 'text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-[#D4AF37] hover:bg-[#FFF4C3]/65 dark:hover:bg-[#D4AF37]/10'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon
                className={`w-[17px] h-[17px] shrink-0 ${
                  active ? 'opacity-100' : 'opacity-80'
                }`}
              />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#FFFDF7] bg-[radial-gradient(ellipse_at_top_left,rgba(212,175,55,0.11),transparent_55%)] text-[#111111] dark:bg-black dark:bg-[radial-gradient(ellipse_at_top_left,rgba(212,175,55,0.12),transparent_50%)] dark:text-white">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-[#EAE4D3] dark:border-[#D4AF37]/20 bg-[#FFFBF0] dark:bg-[#080808] transition-[width] duration-200 ${
          collapsed ? 'w-[74px]' : 'w-[232px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#EAE4D3] dark:border-[#D4AF37]/20 bg-black text-white">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setRoute('dashboard')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
            >
              <img
                src="/icon.svg"
                alt="Amafaranga"
                className="w-7 h-7 rounded-lg shrink-0 border border-[#D4AF37]/50"
              />
              <span className="font-display font-bold text-[15px] tracking-tight text-white">
                Amafaranga
              </span>
            </button>
          )}
          {collapsed && (
            <button
              type="button"
              onClick={() => setRoute('dashboard')}
              className="mx-auto cursor-pointer"
              aria-label="Amafaranga Home"
            >
              <img
                src="/icon.svg"
                alt="Amafaranga"
                className="w-8 h-8 rounded-lg border border-[#D4AF37]/50"
              />
            </button>
          )}
          {!collapsed && (
            <button
              type="button"
              onClick={() => updatePreferences({ sidebarCollapsed: true })}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-[#D4AF37] hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="px-2 pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => updatePreferences({ sidebarCollapsed: false })}
              className="p-2 rounded-lg text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] hover:bg-[#FFF4C3]/60 dark:hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
              aria-label="Expand sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <nav
          className="flex-1 px-3 py-3 space-y-2 overflow-y-auto"
          aria-label="Primary Navigation"
        >
          {renderNavGroup('overview')}
          {renderNavGroup('wealth', 'Income & Savings')}
          {renderNavGroup('system', 'Tools')}
        </nav>

        <div className="p-3 border-t border-[#EAE4D3] dark:border-[#D4AF37]/20 space-y-2">
          <button
            type="button"
            onClick={() => setRoute('settings')}
            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-[#FFF4C3]/65 dark:hover:bg-[#D4AF37]/10 transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-0' : ''
            }`}
            title={
              authUser
                ? `Cloud Sync (${
                    syncStatus === 'syncing'
                      ? 'Syncing'
                      : syncStatus === 'error'
                      ? 'Issue — Open Settings'
                      : 'Connected'
                  })`
                : 'Cloud Sync Settings'
            }
          >
            {authUser ? (
              syncStatus === 'error' ? (
                <CloudOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <Cloud className="w-4 h-4 shrink-0 text-[#96771B] dark:text-[#D4AF37]" />
              )
            ) : (
              <CloudOff className="w-4 h-4 shrink-0 text-neutral-500" />
            )}
            {!collapsed && (
              <span
                className={`truncate ${
                  authUser && syncStatus === 'error'
                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                    : ''
                }`}
              >
                {authUser
                  ? syncStatus === 'syncing'
                    ? 'Syncing Cloud...'
                    : syncStatus === 'error'
                    ? 'Sync Issue — Retry'
                    : 'Cloud Sync Active'
                  : 'Connect Cloud Sync'}
              </span>
            )}
          </button>
          {!collapsed && (
            <div className="flex justify-center">
              <PWAInstallButton compact />
            </div>
          )}
          {hasAppLock && (
            <button
              type="button"
              onClick={lockApp}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-[#FFF4C3]/65 dark:hover:bg-[#D4AF37]/10 transition-colors cursor-pointer ${
                collapsed ? 'justify-center px-0' : ''
              }`}
              title="Lock App"
            >
              <Lock className="w-4 h-4 shrink-0 text-[#96771B] dark:text-[#D4AF37]" />
              {!collapsed && <span>Lock App</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Signature Pure-Black Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 md:px-8 border-b border-[#D4AF37]/30 bg-black text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt="Amafaranga"
              className="lg:hidden w-7 h-7 rounded-lg shrink-0 border border-[#D4AF37]/50"
            />
            <span className="lg:hidden font-display font-bold text-base text-white whitespace-nowrap">
              Amafaranga
            </span>
            <span className="hidden lg:inline-block font-display font-semibold text-base text-[#D4AF37] border-b-2 border-[#D4AF37] pb-0.5 truncate">
              {activeNav.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Month Switcher */}
            <div className="hidden sm:flex items-center rounded-xl border border-[#2A2A2A] bg-[#111111] px-1 py-0.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1.5 rounded-lg text-neutral-300 hover:text-[#D4AF37] cursor-pointer transition-colors"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={preferences.selectedMonth}
                onChange={(e) => {
                  if (e.target.value) {
                    updatePreferences({ selectedMonth: e.target.value });
                  }
                }}
                aria-label="Select active month"
                className="bg-transparent text-xs font-medium text-white px-1.5 py-1 focus:outline-none cursor-pointer [color-scheme:dark]"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1.5 rounded-lg text-neutral-300 hover:text-[#D4AF37] cursor-pointer transition-colors"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() =>
                updatePreferences({
                  theme: preferences.theme === 'dark' ? 'light' : 'dark',
                })
              }
              className="p-2 rounded-xl border border-[#2A2A2A] bg-[#111111] text-white hover:text-[#D4AF37] hover:border-[#D4AF37]/50 transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer"
              aria-label={`Switch to ${preferences.theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${preferences.theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {preferences.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#D4AF37]" />
              ) : (
                <Moon className="w-4 h-4 text-[#D4AF37]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setQuickAddExpenseOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black px-3.5 py-2 text-xs md:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Add Expense</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </header>

        {/* Compact Mobile Month Strip */}
        <div className="sm:hidden px-4 py-2 border-b border-[#EAE4D3] dark:border-[#D4AF37]/20 bg-[#FFFBF0]/95 dark:bg-[#080808]/95 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#96771B] dark:text-[#D4AF37]">
            {activeNav.label}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg text-neutral-600 dark:text-neutral-400"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-[#111111] dark:text-white">
              {formatMonthLabel(preferences.selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg text-neutral-600 dark:text-neutral-400"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Spacious Content Canvas */}
        <main className="flex-1 px-4 py-6 md:px-8 md:py-8 pb-24 lg:pb-12 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FFFBF0]/95 dark:bg-[#080808]/95 backdrop-blur-xl border-t border-[#EAE4D3] dark:border-[#D4AF37]/20 h-16 pb-safe grid grid-cols-5 items-center"
        aria-label="Mobile Navigation"
      >
        {MOBILE_PRIMARY_TABS.map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setRoute(item.id);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center h-full min-h-[44px] transition-colors cursor-pointer ${
                active
                  ? 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium mt-1 whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`flex flex-col items-center justify-center h-full min-h-[44px] transition-colors cursor-pointer ${
            !MOBILE_PRIMARY_TABS.includes(route)
              ? 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
              : 'text-neutral-500 dark:text-neutral-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-1 whitespace-nowrap">
            More
          </span>
        </button>
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white dark:bg-[#0B0B0B] border-t border-[#EAE4D3] dark:border-[#242424] p-5 pb-8 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[#EAE4D3] dark:bg-neutral-700 rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-[#111111] dark:text-white">
                All Modules
              </h2>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="p-2 rounded-lg text-neutral-500"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRoute(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex items-center gap-3 p-3.5 rounded-xl border text-sm font-medium min-h-[48px] transition-colors ${
                      active
                        ? 'border-[#D4AF37] bg-[#D4AF37] text-black font-semibold'
                        : 'border-[#EAE4D3] dark:border-[#242424] text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 pt-4 border-t border-[#EAE4D3] dark:border-[#242424] flex items-center justify-between gap-3">
              <PWAInstallButton alwaysShow />
              {hasAppLock && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    lockApp();
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium"
                >
                  <Lock className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
                  <span>Lock</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Offline Status Notice */}
      {!isOnline && (
        <div className="fixed bottom-20 left-4 lg:bottom-6 lg:left-6 z-40 flex items-center gap-2 rounded-xl bg-black text-[#D4AF37] border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-medium shadow-lg">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode</span>
        </div>
      )}

      <DesktopUpdateBanner />

      <ExpenseFormModal
        open={quickAddExpenseOpen}
        onClose={() => setQuickAddExpenseOpen(false)}
      />
    </div>
  );
};
