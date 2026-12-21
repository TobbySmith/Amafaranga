import React, { useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { useApp } from '../../hooks/useAppContext';
import { verifyBiometricCredential } from '../../utils/biometrics';
import { hashPin } from '../../utils/preferences';

export const PinLockScreen: React.FC = () => {
  const { preferences, unlockApp } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [bioBusy, setBioBusy] = useState(false);

  const hasBio =
    preferences.biometricEnabled && Boolean(preferences.biometricCredentialId);
  const hasPin = preferences.pinEnabled && Boolean(preferences.pinHash);

  const handleBiometricUnlock = async () => {
    if (!hasBio) return;
    setError('');
    setBioBusy(true);
    try {
      const ok = await verifyBiometricCredential(
        preferences.biometricCredentialId
      );
      if (ok) {
        unlockApp();
      } else {
        setError('Biometric verification did not complete. Please try again.');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Biometric unlock failed.'
      );
    } finally {
      setBioBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPin) {
      await handleBiometricUnlock();
      return;
    }
    if (!pin.trim()) {
      setError('Enter your PIN to unlock.');
      return;
    }
    const candidate = await hashPin(pin.trim());
    if (candidate === preferences.pinHash) {
      setError('');
      setPin('');
      unlockApp();
    } else {
      setError('Incorrect PIN. Please try again.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FFFDF7] dark:bg-black p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-xl"
      >
        <div className="w-12 h-12 rounded-xl bg-[#FFF4C3] dark:bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37] flex items-center justify-center mb-4 border border-[#D4AF37]/30">
          {hasBio ? (
            <Fingerprint className="w-6 h-6" />
          ) : (
            <Lock className="w-6 h-6" />
          )}
        </div>
        <h1 className="text-xl font-bold text-[#111111] dark:text-white">
          Amafaranga Locked
        </h1>
        <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
          {hasBio && hasPin
            ? 'Verify with Fingerprint / Face ID or enter your PIN to view your financial records.'
            : hasBio
            ? 'Use your device Fingerprint, Face ID, or Screen Lock to unlock Amafaranga.'
            : 'Enter your local application PIN to view your financial records.'}
        </p>

        {hasBio && (
          <button
            type="button"
            disabled={bioBusy}
            onClick={handleBiometricUnlock}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            <Fingerprint className="w-4 h-4 shrink-0" />
            <span>
              {bioBusy
                ? 'Verifying Biometrics...'
                : 'Unlock with Fingerprint / Face ID'}
            </span>
          </button>
        )}

        {hasPin && (
          <div className="mt-5">
            {hasBio && (
              <div className="relative flex items-center justify-center mb-4">
                <div className="border-t border-[#EAE4D3] dark:border-[#242424] w-full" />
                <span className="px-2.5 text-[11px] uppercase tracking-wider text-neutral-400 bg-white dark:bg-[#0B0B0B] shrink-0">
                  Or use PIN
                </span>
                <div className="border-t border-[#EAE4D3] dark:border-[#242424] w-full" />
              </div>
            )}
            <label
              htmlFor="unlock-pin"
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
            >
              Application PIN
            </label>
            <input
              id="unlock-pin"
              type="password"
              inputMode="numeric"
              autoFocus={!hasBio}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError('');
              }}
              placeholder="••••"
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-base font-mono tracking-widest text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>
        )}

        {error && (
          <p className="mt-3 text-xs font-medium text-[#96771B] dark:text-[#F3D675]">
            {error}
          </p>
        )}

        {hasPin && (
          <button
            type="submit"
            className={`mt-4 w-full rounded-xl font-semibold py-2.5 text-sm transition-colors cursor-pointer ${
              hasBio
                ? 'border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#111111] text-[#111111] dark:text-white hover:border-[#D4AF37]'
                : 'bg-[#D4AF37] hover:bg-[#C19F33] text-black'
            }`}
          >
            Unlock with PIN
          </button>
        )}
      </form>
    </div>
  );
};
