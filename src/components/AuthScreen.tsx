import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { WELCOME_HERO_IMAGE } from '../constants/banners';
import {
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  signInWithGoogle,
} from '../services/chatService';
import {
  normalizeUsername,
  validateLoginInput,
  validatePasswordResetEmail,
  validateSignupInput,
} from '../utils/validation';

interface AuthScreenProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ isDark, onToggleTheme }) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [resetSentEmail, setResetSentEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: 'login' | 'signup' | 'reset') => {
    setMode(nextMode);
    setFieldErrors({});
    setServerError('');
    setResetSentEmail('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    setResetSentEmail('');

    if (mode === 'reset') {
      const check = validatePasswordResetEmail(email);
      if (!check.valid) {
        setFieldErrors({ email: check.error || 'يرجى إدخال بريد إلكتروني صحيح' });
        return;
      }
      setFieldErrors({});
      setIsSubmitting(true);
      try {
        const sentTo = await requestPasswordReset(check.normalizedEmail);
        setResetSentEmail(sentTo);
      } catch (err) {
        setServerError(err instanceof Error ? err.message : 'تعذر إرسال رابط إعادة التعيين');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'login') {
      const check = validateLoginInput({ email, password });
      if (!check.valid) {
        setFieldErrors(check.errors);
        return;
      }
      setFieldErrors({});
      setIsSubmitting(true);
      try {
        await loginWithEmail({ email: check.normalizedEmail, password });
      } catch (err) {
        setServerError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const check = validateSignupInput({ displayName, username, email, password });
    if (!check.valid) {
      setFieldErrors(check.errors);
      return;
    }
    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await registerWithEmail({
        displayName,
        username: check.normalizedUsername,
        email: check.normalizedEmail,
        password,
      });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setServerError('');
    setIsSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google');
    } finally {
      setIsSubmitting(false);
    }
  };

  const normalizedPreview = normalizeUsername(username);

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0B141A] flex flex-col">
      {/* Minimal Header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
            <MessageSquare className="w-5 h-5" />
          </div>
          <span className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            تواصل
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#202C33] transition-colors"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Showcase Column */}
        <section className="order-2 lg:order-1 lg:col-span-6 flex flex-col justify-between bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden">
          <div className="p-8 space-y-5">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white leading-snug text-balance">
              مساحة تواصل فورية تجمع المحادثات، المجموعات، والمجتمعات في مكان واحد
            </h1>
            <p className="text-slate-600 dark:text-slate-300 text-base leading-relaxed">
              أنشئ حسابك الآمن ببيانات حقيقية، خصص ملفك الشخصي بالبانر والبايو، وأضف أصدقاءك مباشرة عبر اليوزر الشخصي.
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-slate-500 dark:text-slate-400 pt-1">
              <span>حسابات محمية وموثوقة</span>
              <span>بانر وبايو مخصص</span>
              <span>مجموعات ومجتمعات</span>
              <span>حالات يومية 24 ساعة</span>
            </div>
          </div>

          <div className="relative h-64 lg:h-80 w-full mt-auto overflow-hidden bg-slate-100 dark:bg-slate-900">
            <img
              src={WELCOME_HERO_IMAGE}
              alt="واجهة تطبيق تواصل"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-end p-6">
              <div className="flex items-center gap-3 text-white">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                <p className="text-sm font-medium">
                  مصادقة حقيقية تمنع تكرار البريد الإلكتروني وتحمي خصوصيتك وبياناتك
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Auth Form Column */}
        <section className="order-1 lg:order-2 lg:col-span-6 flex items-center">
          <div className="w-full bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
            {/* Segmented Mode Tabs or Password Reset Header */}
            {mode === 'reset' ? (
              <div className="space-y-2 pb-1 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>العودة لتسجيل الدخول</span>
                </button>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  استعادة كلمة المرور
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  أدخل بريدك الإلكتروني المسجّل وسنرسل لك رابطاً لإعادة تعيين كلمة المرور.
                </p>
              </div>
            ) : (
              <div
                role="tablist"
                aria-label="خيارات الدخول"
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#202C33] rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  إنشاء حساب جديد
                </button>
              </div>
            )}

            {resetSentEmail && (
              <div
                role="status"
                className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 text-sm leading-relaxed"
              >
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    تم إرسال رابط إعادة تعيين كلمة المرور
                  </p>
                  <p className="text-xs leading-relaxed">
                    تحقق من البريد الوارد أو الرسائل غير المرغوب فيها (Spam) على{' '}
                    <span dir="ltr" className="font-mono font-semibold">{resetSentEmail}</span>.
                  </p>
                </div>
              </div>
            )}

            {serverError && (
              <div
                role="alert"
                className="flex items-start gap-3 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm leading-relaxed"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p>{serverError}</p>
                  {serverError.includes('Firebase Console') && (
                    <a
                      href="https://console.firebase.google.com/project/zesty-imagery-lt8c4/authentication/providers"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs font-semibold underline hover:opacity-80"
                    >
                      فتح إعدادات Authentication في Firebase Console
                    </a>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-name"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                    >
                      الاسم الكامل
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثال: أحمد المنصور"
                        maxLength={60}
                        className="w-full h-11 pr-10 pl-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    {fieldErrors.displayName && (
                      <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.displayName}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="signup-username"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                      >
                        اليوزر الشخصي
                      </label>
                      {normalizedPreview && (
                        <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400" dir="ltr">
                          @{normalizedPreview}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <AtSign className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-username"
                        type="text"
                        dir="ltr"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="ahmed_dev"
                        maxLength={24}
                        className="w-full h-11 pr-10 pl-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      يستخدمه الآخرون للبحث عنك وإضافتك (أحرف إنجليزية صغيرة، أرقام، و _)
                    </p>
                    {fieldErrors.username && (
                      <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.username}</p>
                    )}
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    maxLength={120}
                    className="w-full h-11 pr-10 pl-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                {fieldErrors.email && (
                  <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.email}</p>
                )}
              </div>

              {mode !== 'reset' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                    >
                      كلمة المرور
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        هل نسيت كلمة المرور؟
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 pr-10 pl-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.password}</p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
              >
                {isSubmitting
                  ? 'جاري المعالجة...'
                  : mode === 'reset'
                    ? 'إرسال رابط إعادة التعيين'
                    : mode === 'login'
                      ? 'دخول إلى الحساب'
                      : 'إنشاء الحساب الآمن'}
              </button>
            </form>

            {mode !== 'reset' && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                  <span className="px-3 text-xs text-slate-400">أو</span>
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSubmitting}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#202C33] hover:bg-slate-50 dark:hover:bg-[#2A3942] text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.81-2.4 3.68l3.87 3c2.26-2.09 3.55-5.17 3.55-8.92z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c3.24 0 5.95-1.08 7.93-2.91l-3.87-3c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96L1.6 16.1C3.39 19.99 7.39 23 12 23z"
                    />
                  </svg>
                  <span>المتابعة بحساب Google</span>
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
