/**
 * Compresses an uploaded image File into a bounded JPEG data URL safe for Firestore storage.
 */
export async function compressImageFile(
  file: File,
  options: { maxWidth: number; maxHeight: number; maxCharLength: number }
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('صيغة الصورة غير مدعومة'));
    image.src = dataUrl;
  });

  const ratio = Math.min(options.maxWidth / img.width, options.maxHeight / img.height, 1);
  const targetWidth = Math.max(1, Math.round(img.width * ratio));
  const targetHeight = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر معالجة الصورة');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let quality = 0.84;
  let output = canvas.toDataURL('image/jpeg', quality);
  while (output.length > options.maxCharLength && quality > 0.25) {
    quality -= 0.12;
    output = canvas.toDataURL('image/jpeg', quality);
  }

  if (output.length > options.maxCharLength) {
    throw new Error('حجم الصورة كبير جداً حتى بعد الضغط، يرجى اختيار صورة أصغر.');
  }
  return output;
}
