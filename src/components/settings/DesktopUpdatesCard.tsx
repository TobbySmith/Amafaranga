import React, { useEffect, useState } from 'react';
import { Download, Monitor, RefreshCw } from 'lucide-react';
import { getDesktopBridge, type DesktopUpdateStatus } from '../../types/desktop';

export const DesktopUpdatesCard: React.FC = () => {
  const bridge = getDesktopBridge();
  const [version, setVersion] = useState<string>('');
  const [status, setStatus] = useState<DesktopUpdateStatus>({ state: 'idle' });
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge.getVersion?.().then((v) => {
      if (active && v) setVersion(v);
    });
    const unsubscribe = bridge.onUpdateStatus?.((next) => {
      setStatus(next);
      if (next.currentVersion) setVersion(next.currentVersion);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [bridge]);

  if (!bridge) return null;

  const handleCheck = async () => {
    if (!bridge.checkForUpdates) return;
    setChecking(true);
    try {
      const res = await bridge.checkForUpdates();
      setStatus(res);
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Monitor className="w-5 h-5 text-[#96771B] dark:text-[#D4AF37]" />
          <div>
            <h2 className="text-base font-semibold text-[#111111] dark:text-white">
              Windows Desktop Auto-Updates
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Checks GitHub Releases automatically on launch and every 30 minutes.
            </p>
          </div>
        </div>
        {version && (
          <span className="text-xs font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37]">
            v{version}
          </span>
        )}
      </div>

      <div className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-xs text-neutral-700 dark:text-neutral-300">
          {status.state === 'downloaded'
            ? `Update v${status.version || 'latest'} is downloaded and ready to install.`
            : status.state === 'downloading'
            ? `Downloading update${status.percent !== undefined ? ` (${status.percent}%)` : ''}...`
            : status.state === 'checking'
            ? 'Checking GitHub Releases for a newer version...'
            : status.state === 'up-to-date'
            ? `You are on the latest version${version ? ` (v${version})` : ''}.`
            : status.message || 'Automatic updates are active.'}
        </p>

        <div className="flex items-center gap-2 shrink-0">
          {status.state === 'downloaded' ? (
            <button
              type="button"
              onClick={() => bridge.installUpdate?.()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Restart to Install</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={checking || status.state === 'checking' || status.state === 'downloading'}
              onClick={() => void handleCheck()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-semibold hover:border-[#D4AF37] cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  checking || status.state === 'checking' ? 'animate-spin' : ''
                }`}
              />
              <span>Check for Updates</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
