import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Service Worker for offline PWA caching and automatic installed-app updates
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const checkUpdate = () => {
      registration.update().catch(() => {
        // Ignore offline update check failures
      });
    };
    window.addEventListener('focus', checkUpdate);
    window.addEventListener('online', checkUpdate);
    window.setInterval(checkUpdate, 60 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
