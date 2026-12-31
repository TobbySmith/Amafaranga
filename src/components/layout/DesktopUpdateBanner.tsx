import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { getDesktopBridge, type DesktopUpdateStatus } from '../../types/desktop';

export const DesktopUpdateBanner: React.FC = () => {
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string>('');

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge?.onUpdateStatus) return;
    return bridge.onUpdateStatus((next) => {
      setStatus(next);
    });
  }, []);

  if (!status || status.state !== 'downloaded') {
    return null;
  }

  const versionKey = status.version || 'latest';
  if (dismissedVersion === versionKey) {
    return null;
  }

  const bridge = getDesktopBridge();

  return (
    <div
      className="fixed bottom-4 left-4 lg:left-6 z-50 max-w-sm rounded-2xl bg-black text-white border border-[#D4AF37]/60 px-4 py-3 shadow-2xl flex items-start gap-3"
      role="status"
      aria-live="polite"
    >
      <div className="p-2 rounded-xl bg-[#D4AF37]/15 text-[#D4AF37] shrink-0">
        <Download className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#D4AF37]">
          Update ready{status.version ? ` (v${status.version})` : ''}
        </p>
        <p className="text-xs text-neutral-300 mt-0.5 leading-relaxed">
          Restart now to apply the latest GitHub changes. Your login and data stay saved.
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => bridge?.installUpdate?.()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Restart &amp; Update</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissedVersion(versionKey)}
            className="px-2.5 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white cursor-pointer"
          >
            Later
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setDismissedVersion(versionKey)}
        className="text-neutral-400 hover:text-white cursor-pointer shrink-0"
        aria-label="Dismiss update notification"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
