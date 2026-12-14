import React, { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Camera,
  Check,
  Fingerprint,
  HardDrive,
  ImagePlus,
  Lock,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BANNER_COLORS, PRESET_BANNERS } from '../constants/banners';
import { auth } from '../firebase';
import {
  fetchPrivateEmail,
  logoutUser,
  sendVerificationEmailToCurrentUser,
  updateUserProfile,
} from '../services/chatService';
import type { UserProfile } from '../types/models';
import {
  clearBiometricConfig,
  hashPin,
  isPlatformBiometricAvailable,
  mapWebAuthnError,
  registerDeviceFingerprint,
  saveBiometricConfig,
  validatePinFormat,
  type AutoLockMinutes,
  type BiometricLockConfig,
} from '../utils/biometricLock';
import {
  getBrowserNotificationStatus,
  playNotificationChime,
  requestBrowserNotificationPermission,
  type BrowserNotificationState,
  type NotificationAndSavePrefs,
} from '../utils/notificationsAndBackup';
import { compressImageFile } from '../utils/imageUtils';
import { VALIDATION_LIMITS } from '../utils/validation';
import { Avatar } from './Avatar';

interface ProfileModalProps {
  profile: UserProfile;
  isDark: boolean;
  biometricConfig: BiometricLockConfig | null;
  notifPrefs: NotificationAndSavePrefs;
  onUpdateNotifPrefs: (
    updater: (prev: NotificationAndSavePrefs) => NotificationAndSavePrefs
  ) => void;
  onBiometricConfigChange: (config: BiometricLockConfig | null) => void;
  onLockNow: () => void;
  onToggleTheme: () => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  isDark,
  biometricConfig,
  notifPrefs,
  onUpdateNotifPrefs,
  onBiometricConfigChange,
  onLockNow,
  onToggleTheme,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [statusText, setStatusText] = useState(profile.statusText);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState(profile.bannerUrl);
  const [bannerColor, setBannerColor] = useState(profile.bannerColor || '#0F766E');
  const [privateEmail, setPrivateEmail] = useState<string | null>(null);
  const [verifySent, setVerifySent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  // Biometric / Fingerprint Lock state
  const [biometricSupported, setBiometricSupported] = useState<boolean | null>(null);
  const [backupPin, setBackupPin] = useState('');
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricNotice, setBiometricNotice] = useState('');
  const [biometricError, setBiometricError] = useState('');
  const [browserNotifStatus, setBrowserNotifStatus] = useState<BrowserNotificationState>(() =>
    getBrowserNotificationStatus()
  );

  useEffect(() => {
    void fetchPrivateEmail(profile.uid).then(setPrivateEmail);
    void isPlatformBiometricAvailable().then(setBiometricSupported);
  }, [profile.uid]);

  const handleEnableBrowserNotifications = async () => {
    const status = await requestBrowserNotificationPermission();
    setBrowserNotifStatus(status);
    if (status === 'granted') {
      onUpdateNotifPrefs((prev) => ({
        ...prev,
        alertsEnabled: true,
        browserNotificationsEnabled: true,
      }));
    } else if (status === 'denied') {
      onUpdateNotifPrefs((prev) => ({
        ...prev,
        browserNotificationsEnabled: false,
      }));
    }
  };

  const handleEnableFingerprintLock = async () => {
    setBiometricError('');
    setBiometricNotice('');
    const pinCheck = validatePinFormat(backupPin);
    if (!pinCheck.valid) {
      setBiometricError(pinCheck.error || 'أدخل رمزاً احتياطياً من 4 إلى 6 أرقام');
      return;
    }

    setBiometricBusy(true);
    try {
      const pinHash = await hashPin(backupPin, profile.uid);
      let credentialId = '';
      try {
        credentialId = await registerDeviceFingerprint({
          uid: profile.uid,
          username: profile.username,
          displayName: profile.displayName,
        });
        setBiometricNotice('تم تسجيل بصمة الجهاز وتفعيل القفل بنجاح.');
      } catch (webAuthnErr) {
        const mapped = mapWebAuthnError(webAuthnErr);
        if (!mapped.blockedOrUnavailable) {
          setBiometricError(mapped.message);
          return;
        }
        setBiometricNotice(
          'تم تفعيل القفل برمز الحماية الاحتياطي. يمكنك ربط بصمة الجهاز الحقيقية لاحقاً عند فتح التطبيق في نافذة متصفح مستقلة.'
        );
      }

      const nextConfig: BiometricLockConfig = {
        enabled: true,
        uid: profile.uid,
        credentialId,
        pinHash,
        autoLockMinutes: biometricConfig?.autoLockMinutes ?? 0,
        updatedAt: Date.now(),
      };
      saveBiometricConfig(nextConfig);
      onBiometricConfigChange(nextConfig);
      setBackupPin('');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleLinkHardwareFingerprint = async () => {
    if (!biometricConfig) return;
    setBiometricError('');
    setBiometricNotice('');
    setBiometricBusy(true);
    try {
      const credentialId = await registerDeviceFingerprint({
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
      });
      const nextConfig: BiometricLockConfig = {
        ...biometricConfig,
        credentialId,
        updatedAt: Date.now(),
      };
      saveBiometricConfig(nextConfig);
      onBiometricConfigChange(nextConfig);
      setBiometricNotice('تم ربط بصمة هذا الجهاز بنجاح.');
    } catch (err) {
      const mapped = mapWebAuthnError(err);
      setBiometricError(mapped.message);
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleAutoLockChange = (minutes: AutoLockMinutes) => {
    if (!biometricConfig) return;
    const nextConfig: BiometricLockConfig = {
      ...biometricConfig,
      autoLockMinutes: minutes,
      updatedAt: Date.now(),
    };
    saveBiometricConfig(nextConfig);
    onBiometricConfigChange(nextConfig);
  };

  const handleDisableFingerprintLock = () => {
    clearBiometricConfig(profile.uid);
    onBiometricConfigChange(null);
    setBiometricNotice('');
    setBiometricError('');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 420,
        maxHeight: 420,
        maxCharLength: VALIDATION_LIMITS.AVATAR_URL_MAX - 5000,
      });
      setAvatarUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الصورة الشخصية');
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1200,
        maxHeight: 540,
        maxCharLength: VALIDATION_LIMITS.BANNER_URL_MAX - 5000,
      });
      setBannerUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل صورة البانر');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await updateUserProfile(profile, {
        displayName,
        bio,
        statusText,
        avatarUrl,
        bannerUrl,
        bannerColor,
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ التغييرات');
    } finally {
      setSaving(false);
    }
  };

  const isEmailVerified = auth.currentUser?.emailVerified ?? false;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تعديل الملف الشخصي والبانر"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            الملف الشخصي والبانر
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة الملف الشخصي"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Live Banner + Avatar Preview */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-[#202C33]">
            <div
              className="relative h-36 w-full bg-cover bg-center"
              style={{
                backgroundColor: bannerColor,
              }}
            >
              {bannerUrl && (
                <img
                  src={bannerUrl}
                  alt="معاينة البانر"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              <label className="absolute top-3 left-3 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-medium backdrop-blur-xs transition-colors">
                <ImagePlus className="w-4 h-4" />
                <span>رفع بانر مخصص</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBannerUpload}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="px-5 pb-5">
              <div className="flex items-end justify-between gap-4 -mt-10 relative z-10">
                <div className="relative">
                  <Avatar src={avatarUrl} name={displayName || profile.username} size="xl" />
                  <label
                    aria-label="تغيير الصورة الشخصية"
                    className="absolute bottom-0 left-0 w-7 h-7 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center cursor-pointer ring-2 ring-white dark:ring-[#202C33]"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                <div className="text-left pb-1">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                    @{profile.username}
                  </span>
                </div>
              </div>

              <div className="mt-3 space-y-1">
                <p className="font-display font-bold text-base text-slate-900 dark:text-white">
                  {displayName || profile.displayName}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {bio || 'لا يوجد بايو حالياً'}
                </p>
              </div>
            </div>
          </div>

          {/* Curated Banners Selection */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                اختر بانراً جاهزاً أو لوناً للخلفية
              </span>
              {bannerUrl && (
                <button
                  type="button"
                  onClick={() => setBannerUrl('')}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  استخدام لون فقط
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PRESET_BANNERS.map((preset) => {
                const selected = bannerUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBannerUrl(preset.url);
                      setBannerColor(preset.accentColor);
                    }}
                    className={`relative h-16 rounded-xl overflow-hidden border-2 transition-all ${
                      selected
                        ? 'border-emerald-600 ring-2 ring-emerald-600/30'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[11px] py-0.5 px-1.5 truncate">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {BANNER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`لون بانر ${c}`}
                  onClick={() => {
                    setBannerColor(c);
                    setBannerUrl('');
                  }}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    !bannerUrl && bannerColor === c
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {/* Profile Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-display-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                الاسم الظاهر
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-status-text"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                الحالة النصية القصيرة
              </label>
              <input
                id="profile-status-text"
                type="text"
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                placeholder="مثال: متاح، في اجتماع، مسافر"
                maxLength={100}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="profile-bio"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                البايو (نبذة تعريفية)
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {bio.length}/{VALIDATION_LIMITS.BIO_MAX}
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="اكتب نبذة قصيرة عنك تظهر لأصدقائك..."
              maxLength={VALIDATION_LIMITS.BIO_MAX}
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {/* Account Info (Isolated PII) */}
          {privateEmail && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#202C33] border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                <Mail className="w-4 h-4 text-slate-400" />
                <span dir="ltr" className="font-mono text-xs sm:text-sm">
                  {privateEmail}
                </span>
              </div>
              {isEmailVerified ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>بريد موثّق</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await sendVerificationEmailToCurrentUser();
                      setVerifySent(true);
                    } catch {
                      setError('تعذر إرسال رابط التوثيق حالياً');
                    }
                  }}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  {verifySent ? 'تم إرسال رابط التوثيق إلى بريدك' : 'توثيق البريد الإلكتروني'}
                </button>
              )}
            </div>
          )}

          {/* Biometric / Fingerprint App Lock Section */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#202C33] border border-slate-200 dark:border-slate-700 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Fingerprint className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    قفل التطبيق بالبصمة
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {biometricConfig?.enabled
                      ? biometricConfig.credentialId
                        ? 'مفعّل — محمي ببصمة الجهاز والرمز الاحتياطي'
                        : 'مفعّل — محمي بالرمز الاحتياطي على هذا الجهاز'
                      : biometricSupported === false
                        ? 'احمِ محادثاتك بقفل الجهاز (مع رمز احتياطي 4–6 أرقام)'
                        : 'استخدم بصمة الإصبع أو الوجه لفتح محادثاتك على هذا الجهاز'}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
                  biometricConfig?.enabled
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {biometricConfig?.enabled ? 'مفعّل' : 'متوقف'}
              </span>
            </div>

            {biometricError && (
              <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-2.5 rounded-xl">
                {biometricError}
              </p>
            )}

            {biometricNotice && (
              <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-2.5 rounded-xl">
                {biometricNotice}
              </p>
            )}

            {!biometricConfig?.enabled ? (
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="biometric-backup-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    الرمز الاحتياطي عند تعذر البصمة (4 إلى 6 أرقام)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="biometric-backup-pin"
                      type="password"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={6}
                      value={backupPin}
                      onChange={(e) => setBackupPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="w-36 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111B21] text-slate-900 dark:text-white text-center font-mono tracking-[0.3em] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={biometricBusy || backupPin.length < 4}
                      onClick={() => void handleEnableFingerprintLock()}
                      className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Fingerprint className="w-4 h-4" />
                      <span>{biometricBusy ? 'جاري التفعيل...' : 'تفعيل قفل البصمة'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="autolock-interval"
                    className="text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    القفل التلقائي:
                  </label>
                  <select
                    id="autolock-interval"
                    value={biometricConfig.autoLockMinutes}
                    onChange={(e) => handleAutoLockChange(Number(e.target.value) as AutoLockMinutes)}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111B21] text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value={0}>فوراً عند فتح التطبيق</option>
                    <option value={1}>بعد دقيقة واحدة</option>
                    <option value={5}>بعد 5 دقائق</option>
                    <option value={15}>بعد 15 دقيقة</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onLockNow();
                      onClose();
                    }}
                    className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>قفل التطبيق الآن</span>
                  </button>

                  {!biometricConfig.credentialId && (
                    <button
                      type="button"
                      disabled={biometricBusy}
                      onClick={() => void handleLinkHardwareFingerprint()}
                      className="h-9 px-3.5 rounded-xl border border-emerald-700 text-emerald-700 dark:text-emerald-400 dark:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Fingerprint className="w-3.5 h-3.5" />
                      <span>ربط بصمة الجهاز</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDisableFingerprintLock}
                    className="h-9 px-3.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold"
                  >
                    إيقاف القفل
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Notifications & Chat Saving Section */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#202C33] border border-slate-200 dark:border-slate-700 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    الإشعارات وحفظ المحادثات
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    تنبيهات فورية للرسائل الجديدة مع حفظ تلقائي سحابي ومحلي للمحادثات.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
                  notifPrefs.alertsEnabled
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {notifPrefs.alertsEnabled ? 'مفعّلة' : 'موقفة'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateNotifPrefs((prev) => ({ ...prev, alertsEnabled: !prev.alertsEnabled }))
                }
                className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${
                  notifPrefs.alertsEnabled
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111B21] text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Bell className="w-4 h-4" />
                  <span>تنبيهات الرسائل الجديدة</span>
                </span>
                <span>{notifPrefs.alertsEnabled ? 'مفعّل' : 'متوقف'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextSound = !notifPrefs.soundEnabled;
                  onUpdateNotifPrefs((prev) => ({ ...prev, soundEnabled: nextSound }));
                  if (nextSound) playNotificationChime();
                }}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${
                  notifPrefs.soundEnabled
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111B21] text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {notifPrefs.soundEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4" />
                  )}
                  <span>نغمة الإشعارات</span>
                </span>
                <span>{notifPrefs.soundEnabled ? 'مفعّل' : 'صامت'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                إشعارات المتصفح:{' '}
                <span className="font-semibold">
                  {browserNotifStatus === 'granted' && notifPrefs.browserNotificationsEnabled
                    ? 'مفعّلة'
                    : browserNotifStatus === 'denied'
                      ? 'محظورة من المتصفح'
                      : browserNotifStatus === 'unsupported'
                        ? 'غير مدعومة هنا'
                        : 'تحتاج إذن'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {browserNotifStatus === 'granted' ? (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateNotifPrefs((prev) => ({
                        ...prev,
                        browserNotificationsEnabled: !prev.browserNotificationsEnabled,
                      }))
                    }
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111B21] text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {notifPrefs.browserNotificationsEnabled
                      ? 'إيقاف إشعارات المتصفح'
                      : 'تفعيل إشعارات المتصفح'}
                  </button>
                ) : (
                  browserNotifStatus !== 'unsupported' &&
                  browserNotifStatus !== 'denied' && (
                    <button
                      type="button"
                      onClick={() => void handleEnableBrowserNotifications()}
                      className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      السماح بإشعارات المتصفح
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>الحفظ التلقائي مفعّل (سحابي + محلي)</span>
              </span>
              <span className="inline-flex items-center gap-2 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                <Bookmark className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>
                  {notifPrefs.savedChatIds.length} محادثة محفوظة · {notifPrefs.starredMessages.length}{' '}
                  رسالة
                </span>
              </span>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => void logoutUser(profile.uid)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>

            <div className="flex items-center gap-3">
              {savedToast && (
                <span className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400 font-medium">
                  <Check className="w-4 h-4" />
                  <span>تم الحفظ</span>
                </span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
