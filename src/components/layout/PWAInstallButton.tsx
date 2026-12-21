import React, { useState } from 'react';
import { Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  alwaysShow?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  alwaysShow = false,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isMobile,
    isInIframe,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-[#FFF8E1] text-black border border-[#EAE4D3] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact
            ? 'px-2.5 sm:px-3 py-2 text-xs min-h-[38px]'
            : 'px-4 py-2.5 text-sm min-h-[42px]'
        }`}
        title="Install Amafaranga App"
      >
        <Download className="w-4 h-4 shrink-0 text-[#96771B]" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
    );
  }

  if (!isIOS && !isMobile && !alwaysShow) {
    return null;
  }

  const buttonLabel = isIOS
    ? 'Install on iPhone'
    : isAndroid || isMobile
    ? 'Install Mobile'
    : 'Install Guide';

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`flex items-center justify-center gap-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#111111] text-[#111111] dark:text-white hover:border-[#D4AF37] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact
            ? 'px-2.5 sm:px-3 py-2 text-xs min-h-[38px]'
            : 'px-4 py-2 text-sm min-h-[42px]'
        }`}
        title={buttonLabel}
      >
        <Smartphone className="w-4 h-4 shrink-0 text-[#96771B] dark:text-[#D4AF37]" />
        <span className={compact ? 'hidden sm:inline' : ''}>{buttonLabel}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold text-[#111111] dark:text-white">
                {isIOS
                  ? 'Install on iPhone or iPad'
                  : 'Install on Mobile Device'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && typeof window !== 'undefined' && (
              <div className="rounded-xl bg-[#FFF8E1] dark:bg-[#141105] border border-[#D4AF37]/40 p-3.5 space-y-2">
                <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                  Mobile browsers only allow installing PWAs from a full browser tab (not inside a preview frame).
                </p>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black font-semibold py-2 px-3 text-xs transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Full Browser Tab</span>
                </a>
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-neutral-600 dark:text-neutral-300 list-decimal list-inside">
                <li>
                  Open this page in <strong>Safari</strong> and tap the{' '}
                  <strong>Share</strong> button.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to install Amafaranga with Face ID / Touch ID support.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-neutral-600 dark:text-neutral-300 list-decimal list-inside">
                <li>
                  Open in <strong>Chrome</strong>, <strong>Edge</strong>, or{' '}
                  <strong>Samsung Internet</strong> on your phone.
                </li>
                <li>
                  Tap the browser menu (<strong>⋮</strong>) and choose{' '}
                  <strong>Install App</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </li>
                <li>
                  Launch Amafaranga from your home screen for offline access and Fingerprint / Face Unlock.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl border border-[#EAE4D3] dark:border-[#242424] py-2.5 text-sm font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
