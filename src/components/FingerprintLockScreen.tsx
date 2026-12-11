import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound, Lock, LogOut } from 'lucide-react';
import type { UserProfile } from '../types/models';
import {
  mapWebAuthnError,
  verifyDeviceFingerprint,
  verifyPin,
  type BiometricLockConfig,
} from '../utils/biometricLock';
import { Avatar } from './Avatar';

interface FingerprintLockScreenProps {
  profile: UserProfile;
  config: BiometricLockConfig;
  onUnlock: () => void;
  onLogout: () => void;
}

export const FingerprintLockScreen: React.FC<FingerprintLockScreenProps> = ({
  profile,
  config,
  onUnlock,
  onLogout,
}) => {
  const [verifyingBiometric, setVerifyingBiometric] = useState(false);
  const [showPinInput, setShowPinInput] = useState(!config.credentialId);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const activeAbortRef = useRef<AbortController | null>(null);
  const attemptedAutoPromptRef = useRef(false);

  const handleBiometricUnlock = useCallback(async () => {
    if (!config.credentialId) return;
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setError('');
    setVerifyingBiometric(true);
    try {
      const ok = await verifyDeviceFingerprint(config.credentialId, controller.signal);
      if (controller.signal.aborted) return;
      if (ok) {
        onUnlock();
      } else {
        setError('لم يتم التحقق من البصمة، حاول مجدداً.');
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const mapped = mapWebAuthnError(err);
      setError(mapped.message);
      if (config.pinHash) {
        setShowPinInput(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setVerifyingBiometric(false);
      }
    }
  }, [config.credentialId, config.pinHash, onUnlock]);

  useEffect(() => {
    if (config.credentialId && !attemptedAutoPromptRef.current) {
      attemptedAutoPromptRef.current = true;
      void handleBiometricUnlock();
    }
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [config.credentialId, handleBiometricUnlock]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const ok = await verifyPin(pin, profile.uid, config.pinHash);
    if (ok) {
      activeAbortRef.current?.abort();
      setPin('');
      onUnlock();
    } else {
      setError('الرمز الاحتياطي غير صحيح، يرجى المحاولة مجدداً.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تطبيق تواصل مقفل بالبصمة"
      className="fixed inset-0 z-[70] bg-[#F7F8FA] dark:bg-[#0B141A] flex flex-col items-center justify-center p-6"
    >
      <div className="w-full max-w-sm bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl p-7 text-center space-y-6 shadow-xl">
        <div className="flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-900">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              تواصل مقفل
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تحقق بالبصمة أو الرمز لفتح محادثاتك
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-[#202C33] border border-slate-200/70 dark:border-slate-700/70">
          <Avatar src={profile.avatarUrl} name={profile.displayName} size="md" />
          <div className="text-right min-w-0">
            <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
              {profile.displayName}
            </p>
            <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 truncate" dir="ltr">
              @{profile.username}
            </p>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 p-3 rounded-xl leading-relaxed"
          >
            {error}
          </p>
        )}

        {config.credentialId && (
          <button
            type="button"
            onClick={() => void handleBiometricUnlock()}
            disabled={verifyingBiometric}
            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2.5 transition-colors"
          >
            <Fingerprint className="w-5 h-5" />
            <span>{verifyingBiometric ? 'جاري التحقق من البصمة...' : 'فتح بالبصمة'}</span>
          </button>
        )}

        {config.pinHash && (
          <>
            {!showPinInput ? (
              <button
                type="button"
                onClick={() => setShowPinInput(true)}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>استخدام الرمز الاحتياطي</span>
              </button>
            ) : (
              <form onSubmit={handlePinSubmit} className="space-y-3 pt-1">
                <label
                  htmlFor="unlock-pin-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  أدخل الرمز الاحتياطي (4–6 أرقام)
                </label>
                <input
                  id="unlock-pin-input"
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-center font-mono text-lg tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={pin.length < 4}
                  className="w-full h-11 rounded-xl border border-emerald-700 text-emerald-700 dark:text-emerald-400 dark:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 text-sm font-semibold transition-colors"
                >
                  فتح بالرمز
                </button>
              </form>
            )}
          </>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج من الحساب</span>
          </button>
        </div>
      </div>
    </div>
  );
};
