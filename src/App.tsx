import React from 'react';
import { AppLayout } from './components/layout/AppLayout';
import { PinLockScreen } from './components/layout/PinLockScreen';
import { AppProvider, useApp } from './hooks/useAppContext';
import { Budget } from './pages/Budget';
import { Creditors } from './pages/Creditors';
import { Dashboard } from './pages/Dashboard';
import { Expenses } from './pages/Expenses';
import { Income } from './pages/Income';
import { Reports } from './pages/Reports';
import { Salary } from './pages/Salary';
import { Savings } from './pages/Savings';
import { Settings } from './pages/Settings';
import { Transactions } from './pages/Transactions';
import { YearPlanner } from './pages/YearPlanner';

const ActiveRouteView: React.FC = () => {
  const { route, isLocked } = useApp();

  if (isLocked) {
    return <PinLockScreen />;
  }

  let page: React.ReactNode;
  switch (route) {
    case 'year-planner':
      page = <YearPlanner />;
      break;
    case 'salary':
      page = <Salary />;
      break;
    case 'budget':
      page = <Budget />;
      break;
    case 'expenses':
      page = <Expenses />;
      break;
    case 'income':
      page = <Income />;
      break;
    case 'savings':
      page = <Savings />;
      break;
    case 'creditors':
      page = <Creditors />;
      break;
    case 'reports':
      page = <Reports />;
      break;
    case 'transactions':
      page = <Transactions />;
      break;
    case 'settings':
      page = <Settings />;
      break;
    case 'dashboard':
    default:
      page = <Dashboard />;
      break;
  }

  return <AppLayout>{page}</AppLayout>;
};

export default function App() {
  return (
    <AppProvider>
      <ActiveRouteView />
    </AppProvider>
  );
}
