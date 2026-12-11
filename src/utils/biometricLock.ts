// WebAuthn Platform Biometric (Fingerprint / Face ID / Windows Hello) & SHA-256 PIN Lock

export type AutoLockMinutes = 0 | 1 | 5 | 15;

export interface BiometricLockConfig {
  enabled: boolean;
  uid: string;
  credentialId: string;
  pinHash: string;
  autoLockMinutes: AutoLockMinutes;
  updatedAt: number;
}

const STORAGE_PREFIX = 'wasil_biometric_lock_';
const LAST_ACTIVE_PREFIX = 'wasil_last_active_';

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(base64url: string): Uint8Array {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function validatePinFormat(pin: string): { valid: boolean; error?: string } {
  const trimmed = pin.trim();
  if (!/^\d{4,6}$/.test(trimmed)) {
    return { valid: false, error: 'الرمز الاحتياطي يجب أن يكون من 4 إلى 6 أرقام' };
  }
  return { valid: true };
}

export async function hashPin(pin: string, uid: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`wasil_lock_v1:${uid}:${pin.trim()}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPin(pin: string, uid: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return false;
  const check = validatePinFormat(pin);
  if (!check.valid) return false;
  const computed = await hashPin(pin, uid);
  return computed === expectedHash;
}

export function shouldAutoLock(
  config: BiometricLockConfig | null,
  lastActiveAt: number,
  now: number
): boolean {
  if (!config || !config.enabled) return false;
  if (config.autoLockMinutes === 0) return true;
  if (!lastActiveAt || lastActiveAt <= 0) return true;
  const elapsedMs = now - lastActiveAt;
  return elapsedMs >= config.autoLockMinutes * 60 * 1000;
}

export function loadBiometricConfig(uid: string): BiometricLockConfig | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BiometricLockConfig>;
    if (!parsed || typeof parsed.enabled !== 'boolean' || parsed.uid !== uid) {
      return null;
    }
    const allowedMinutes: AutoLockMinutes[] = [0, 1, 5, 15];
    const autoLockMinutes = allowedMinutes.includes(parsed.autoLockMinutes as AutoLockMinutes)
      ? (parsed.autoLockMinutes as AutoLockMinutes)
      : 0;
    return {
      enabled: parsed.enabled,
      uid,
      credentialId: typeof parsed.credentialId === 'string' ? parsed.credentialId : '',
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : '',
      autoLockMinutes,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveBiometricConfig(config: BiometricLockConfig): void {
  localStorage.setItem(`${STORAGE_PREFIX}${config.uid}`, JSON.stringify(config));
}

export function clearBiometricConfig(uid: string): void {
  localStorage.removeItem(`${STORAGE_PREFIX}${uid}`);
  localStorage.removeItem(`${LAST_ACTIVE_PREFIX}${uid}`);
}

export function recordLastActive(uid: string, timestamp: number = Date.now()): void {
  try {
    localStorage.setItem(`${LAST_ACTIVE_PREFIX}${uid}`, String(timestamp));
  } catch {
    // Ignore storage quota issues
  }
}

export function getLastActive(uid: string): number {
  try {
    const raw = localStorage.getItem(`${LAST_ACTIVE_PREFIX}${uid}`);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof PublicKeyCredential === 'undefined') {
    return false;
  }
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export function mapWebAuthnError(error: unknown): { code: string; message: string; blockedOrUnavailable: boolean } {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name: string }).name)
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (name === 'SecurityError' || msg.includes('Permissions Policy') || msg.includes('not enabled in this document')) {
    return {
      code: 'BLOCKED_IN_FRAME',
      message: 'مستشعر البصمة محظور داخل الإطار المدمج. يمكنك فتح التطبيق في نافذة مستقلة للبصمة أو استخدام الرمز الاحتياطي.',
      blockedOrUnavailable: true,
    };
  }
  if (name === 'NotSupportedError') {
    return {
      code: 'NOT_SUPPORTED',
      message: 'هذا المتصفح أو الجهاز لا يدعم مستشعر البصمة، يمكنك الاعتماد على الرمز الاحتياطي.',
      blockedOrUnavailable: true,
    };
  }
  if (name === 'NotAllowedError') {
    return {
      code: 'NOT_ALLOWED',
      message: 'تم إلغاء التحقق بالبصمة أو انتهت المهلة. يرجى المحاولة مرة أخرى.',
      blockedOrUnavailable: false,
    };
  }
  if (name === 'InvalidStateError') {
    return {
      code: 'ALREADY_REGISTERED',
      message: 'البصمة مسجلة مسبقاً على هذا الجهاز.',
      blockedOrUnavailable: false,
    };
  }
  return {
    code: 'UNKNOWN',
    message: 'تعذر التحقق بالبصمة حالياً. حاول مجدداً أو استخدم الرمز الاحتياطي.',
    blockedOrUnavailable: true,
  };
}

export async function registerDeviceFingerprint(params: {
  uid: string;
  username: string;
  displayName: string;
}): Promise<string> {
  if (typeof window === 'undefined' || !navigator.credentials || typeof PublicKeyCredential === 'undefined') {
    throw new Error('المتصفح لا يدعم ميزة البصمة.');
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(params.uid).slice(0, 64);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'تواصل — Wasil',
        id: window.location.hostname,
      },
      user: {
        id: userIdBytes,
        name: params.username,
        displayName: params.displayName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('لم يتم إنشاء بيانات البصمة.');
  }

  return bytesToBase64Url(new Uint8Array(credential.rawId));
}

export async function verifyDeviceFingerprint(
  credentialId: string,
  signal?: AbortSignal
): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.credentials || typeof PublicKeyCredential === 'undefined') {
    throw new Error('المتصفح لا يدعم ميزة البصمة.');
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);

  const assertion = (await navigator.credentials.get({
    signal,
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: credentialId
        ? [
            {
              type: 'public-key',
              id: new Uint8Array(base64UrlToBytes(credentialId)).buffer,
              transports: ['internal'],
            },
          ]
        : [],
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  return Boolean(assertion && assertion.rawId.byteLength > 0);
}
