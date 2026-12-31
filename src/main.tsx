import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const isDesktopApp = Boolean(
  (window as Window & { amafarangaDesktop?: { isDesktopApp?: boolean } })
    .amafarangaDesktop?.isDesktopApp
);

if (isDesktopApp) {
  // Desktop EXE already serves bundled files from disk; clear any stale SW/caches
  // without touching localStorage or IndexedDB so Supabase logins stay intact.
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => void reg.unregister());
    });
  }
  if ('caches' in window) {
    void caches.keys().then((keys) => {
      keys.forEach((key) => void caches.delete(key));
    });
  }
} else {
  // Register Service Worker for offline PWA caching and automatic installed-app updates
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkUpdate = () => {
        registration.update().catch(() => {
          // Ignore offline update check failures
        });
      };
      window.addEventListener('focus', checkUpdate);
      window.addEventListener('online', checkUpdate);
      window.setInterval(checkUpdate, 15 * 60 * 1000);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
