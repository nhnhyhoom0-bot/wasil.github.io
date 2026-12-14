export const MAX_VOICE_SECONDS = 120;

export function formatAudioDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const rounded = Math.floor(totalSeconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة الملف الصوتي'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر معالجة التسجيل الصوتي'));
    reader.readAsDataURL(blob);
  });
}

export function mapMicrophoneError(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name: string }).name)
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'تم رفض إذن الميكروفون. يرجى السماح بالوصول للميكروفون من إعدادات المتصفح.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'لم يتم العثور على ميكروفون متصل بهذا الجهاز.';
  }
  if (name === 'NotReadableError') {
    return 'الميكروفون مستخدم حالياً من تطبيق آخر.';
  }
  if (name === 'SecurityError' || msg.includes('Permissions Policy')) {
    return 'الوصول إلى الميكروفون مقيد في هذا الإطار، جرّب فتح التطبيق في نافذة مستقلة.';
  }
  return 'تعذر بدء التسجيل الصوتي. يرجى التحقق من الميكروفون والمحاولة مجدداً.';
}

export function buildWaveformSeedBars(seed: string, count = 20): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    hash ^= (i + 1) * 374761393;
    hash = Math.imul(hash, 668265263);
    const normalized = ((hash >>> 0) % 75) / 100 + 0.25; // 0.25 .. 0.99
    bars.push(Number(normalized.toFixed(2)));
  }
  return bars;
}
