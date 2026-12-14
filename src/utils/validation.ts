// Blueprint-synchronized validation constants and pure helpers

export const VALIDATION_LIMITS = {
  ID_MAX: 128,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 60,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  EMAIL_MIN: 3,
  EMAIL_MAX: 120,
  PASSWORD_MIN: 6,
  BIO_MAX: 220,
  STATUS_TEXT_MAX: 100,
  AVATAR_URL_MAX: 200000,
  BANNER_URL_MAX: 300000,
  MEDIA_URL_MAX: 500000,
  BANNER_COLOR_MAX: 32,
  CHAT_NAME_MAX: 80,
  CHAT_DESC_MAX: 300,
  MAX_PARTICIPANTS: 50,
  MESSAGE_TEXT_MAX: 2000,
  COMMUNITY_NAME_MIN: 2,
  COMMUNITY_NAME_MAX: 80,
  COMMUNITY_DESC_MAX: 400,
  ANNOUNCEMENT_TITLE_MAX: 100,
  ANNOUNCEMENT_BODY_MAX: 1200,
  STATUS_STORY_TEXT_MAX: 400,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_\-]+$/,
  USERNAME: /^[a-z0-9_]+$/,
  EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
} as const;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsernameFormat(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeUsername(raw);
  if (normalized.length < VALIDATION_LIMITS.USERNAME_MIN) {
    return { valid: false, normalized, error: 'اليوزر يجب أن يكون 3 أحرف على الأقل' };
  }
  if (normalized.length > VALIDATION_LIMITS.USERNAME_MAX) {
    return { valid: false, normalized, error: 'اليوزر يجب أن لا يتجاوز 24 حرفاً' };
  }
  if (!PATTERNS.USERNAME.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'اليوزر يقبل أحرف إنجليزية صغيرة وأرقام وشرطة سفلية (_) فقط',
    };
  }
  return { valid: true, normalized };
}

export function validateSignupInput(input: {
  displayName: string;
  username: string;
  email: string;
  password: string;
}): { valid: boolean; errors: Record<string, string>; normalizedUsername: string; normalizedEmail: string } {
  const errors: Record<string, string> = {};
  const displayName = input.displayName.trim();
  const normalizedEmail = input.email.trim().toLowerCase();
  const usernameCheck = validateUsernameFormat(input.username);

  if (displayName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN) {
    errors.displayName = 'الاسم مطلوب';
  } else if (displayName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
    errors.displayName = 'الاسم طويل جداً (الحد الأقصى 60 حرفاً)';
  }

  if (!usernameCheck.valid && usernameCheck.error) {
    errors.username = usernameCheck.error;
  }

  if (!normalizedEmail || !PATTERNS.EMAIL.test(normalizedEmail) || normalizedEmail.length > VALIDATION_LIMITS.EMAIL_MAX) {
    errors.email = 'يرجى إدخال بريد إلكتروني صحيح';
  }

  if (!input.password || input.password.length < VALIDATION_LIMITS.PASSWORD_MIN) {
    errors.password = 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedUsername: usernameCheck.normalized,
    normalizedEmail,
  };
}

export function validateLoginInput(input: {
  email: string;
  password: string;
}): { valid: boolean; errors: Record<string, string>; normalizedEmail: string } {
  const errors: Record<string, string> = {};
  const normalizedEmail = input.email.trim().toLowerCase();

  if (!normalizedEmail || !PATTERNS.EMAIL.test(normalizedEmail)) {
    errors.email = 'يرجى إدخال بريد إلكتروني صحيح';
  }
  if (!input.password) {
    errors.password = 'يرجى إدخال كلمة المرور';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedEmail,
  };
}

export function validatePasswordResetEmail(email: string): {
  valid: boolean;
  normalizedEmail: string;
  error?: string;
} {
  const normalizedEmail = email.trim().toLowerCase();
  if (
    !normalizedEmail ||
    !PATTERNS.EMAIL.test(normalizedEmail) ||
    normalizedEmail.length > VALIDATION_LIMITS.EMAIL_MAX
  ) {
    return {
      valid: false,
      normalizedEmail,
      error: 'يرجى إدخال بريد إلكتروني صحيح لاستعادة كلمة المرور',
    };
  }
  return { valid: true, normalizedEmail };
}

export function validateProfileUpdate(input: {
  displayName: string;
  bio: string;
  statusText: string;
  avatarUrl: string;
  bannerUrl: string;
}): { valid: boolean; error?: string } {
  const name = input.displayName.trim();
  if (name.length < 1 || name.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
    return { valid: false, error: 'الاسم يجب أن يكون بين 1 و 60 حرفاً' };
  }
  if (input.bio.length > VALIDATION_LIMITS.BIO_MAX) {
    return { valid: false, error: 'البايو يجب أن لا يتجاوز 220 حرفاً' };
  }
  if (input.statusText.length > VALIDATION_LIMITS.STATUS_TEXT_MAX) {
    return { valid: false, error: 'الحالة النصية يجب أن لا تتجاوز 100 حرف' };
  }
  if (input.avatarUrl.length > VALIDATION_LIMITS.AVATAR_URL_MAX) {
    return { valid: false, error: 'حجم الصورة الشخصية كبير جداً' };
  }
  if (input.bannerUrl.length > VALIDATION_LIMITS.BANNER_URL_MAX) {
    return { valid: false, error: 'حجم صورة البانر كبير جداً' };
  }
  return { valid: true };
}

export function validateGroupInput(input: {
  name: string;
  description: string;
  participantIds: string[];
}): { valid: boolean; error?: string } {
  const name = input.name.trim();
  if (name.length < 1 || name.length > VALIDATION_LIMITS.CHAT_NAME_MAX) {
    return { valid: false, error: 'اسم المجموعة مطلوب (الحد الأقصى 80 حرفاً)' };
  }
  if (input.description.length > VALIDATION_LIMITS.CHAT_DESC_MAX) {
    return { valid: false, error: 'وصف المجموعة يجب أن لا يتجاوز 300 حرف' };
  }
  if (input.participantIds.length < 1 || input.participantIds.length > VALIDATION_LIMITS.MAX_PARTICIPANTS) {
    return { valid: false, error: 'عدد أعضاء المجموعة يجب أن يكون بين 1 و 50' };
  }
  return { valid: true };
}

export function validateCommunityInput(input: {
  name: string;
  description: string;
}): { valid: boolean; error?: string } {
  const name = input.name.trim();
  if (name.length < VALIDATION_LIMITS.COMMUNITY_NAME_MIN || name.length > VALIDATION_LIMITS.COMMUNITY_NAME_MAX) {
    return { valid: false, error: 'اسم المجتمع يجب أن يكون بين 2 و 80 حرفاً' };
  }
  if (input.description.length > VALIDATION_LIMITS.COMMUNITY_DESC_MAX) {
    return { valid: false, error: 'وصف المجتمع يجب أن لا يتجاوز 400 حرف' };
  }
  return { valid: true };
}

export function validateStatusInput(input: {
  type: 'text' | 'image';
  text: string;
  mediaUrl: string;
}): { valid: boolean; error?: string } {
  if (input.text.length > VALIDATION_LIMITS.STATUS_STORY_TEXT_MAX) {
    return { valid: false, error: 'نص الحالة يجب أن لا يتجاوز 400 حرف' };
  }
  if (input.mediaUrl.length > VALIDATION_LIMITS.BANNER_URL_MAX) {
    return { valid: false, error: 'حجم صورة الحالة كبير جداً' };
  }
  if (input.text.trim().length === 0 && input.mediaUrl.trim().length === 0) {
    return { valid: false, error: 'يرجى كتابة نص للحالة أو اختيار صورة' };
  }
  return { valid: true };
}

export function buildDirectChatId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort();
  return `direct_${sorted[0]}_${sorted[1]}`;
}

export function timestampToMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function formatArabicTime(ts: unknown): string {
  const ms = timestampToMillis(ts);
  if (!ms) return '';
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }
  const diffDays = Math.floor((now.getTime() - ms) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) return 'أمس';
  if (diffDays < 7) {
    return date.toLocaleDateString('ar-EG', { weekday: 'short' });
  }
  return date.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
}

export function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return '؟';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`;
}

export function deriveOAuthUsernameBase(params: {
  preferredHandle?: string | null;
  email?: string | null;
  displayName?: string | null;
  uid?: string;
}): string {
  const rawCandidates = [
    params.preferredHandle || '',
    params.email ? params.email.split('@')[0] : '',
    params.displayName || '',
  ];

  for (const raw of rawCandidates) {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 14);
    if (clean.length >= VALIDATION_LIMITS.USERNAME_MIN && /[a-z0-9]/.test(clean)) {
      return clean;
    }
  }

  const uidPart = (params.uid || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return `user_${uidPart || 'wasil'}`;
}

export function validateOAuthProviderId(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = raw.trim();
  if (!normalized || normalized.length < 3 || normalized.length > 64 || !/^[a-zA-Z0-9._-]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'يرجى إدخال معرف مزود صالح مثل oidc.discord',
    };
  }
  return { valid: true, normalized };
}

export function mapFirebaseAuthError(
  error: unknown,
  context: 'email' | 'google' | 'discord' = 'email'
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (code.includes('email-already-in-use') || msg.includes('email-already-in-use')) {
    return 'هذا البريد الإلكتروني مستخدم بالفعل بحساب آخر. يرجى تسجيل الدخول أو استخدام بريد آخر.';
  }
  if (code.includes('account-exists-with-different-credential') || msg.includes('account-exists-with-different-credential')) {
    return 'يوجد حساب مسجل مسبقاً بنفس البريد الإلكتروني بطريقة دخول مختلفة. يرجى تسجيل الدخول بالطريقة التي أنشأت بها الحساب أولاً.';
  }
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (code.includes('weak-password')) {
    return 'كلمة المرور ضعيفة جداً، يرجى اختيار 6 أحرف على الأقل.';
  }
  if (code.includes('invalid-email') || code.includes('missing-email')) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  if (code.includes('unauthorized-domain') || msg.includes('unauthorized-domain')) {
    return 'هذا النطاق غير مضاف في النطاقات المصرح بها (Authorized domains) داخل إعدادات Authentication في Firebase Console.';
  }
  if (
    code.includes('invalid-oauth-provider') ||
    code.includes('operation-not-allowed') ||
    msg.includes('operation-not-allowed')
  ) {
    if (context === 'discord') {
      return 'مزود تسجيل دخول Discord غير مفعّل أو معرف المزود غير مطابق في Firebase Console (Authentication -> Sign-in method). تأكد من مطابقة معرف المزود (مثل oidc.discord) وإضافة نطاق الموقع في Authorized domains.';
    }
    if (context === 'google') {
      return 'تسجيل الدخول بحساب Google غير مفعّل حالياً في Firebase Console.';
    }
    return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل بعد في Firebase Console (Authentication -> Sign-in method -> Email/Password). يرجى تفعيله أو المتابعة بحساب Google.';
  }
  if (code.includes('too-many-requests')) {
    return 'تمت محاولات كثيرة مؤقتاً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.';
  }
  if (code.includes('popup-blocked')) {
    return 'قام المتصفح بحظر نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.';
  }
  if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (code.includes('network-request-failed')) {
    return 'تعذر الاتصال بالخادم، يرجى التحقق من اتصال الإنترنت.';
  }
  return 'حدث خطأ أثناء المصادقة. يرجى التحقق من البيانات والمحاولة مجدداً.';
}
