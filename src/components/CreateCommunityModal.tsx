import React, { useState } from 'react';
import { Globe, ImagePlus, Lock, Sparkles, X } from 'lucide-react';
import { PRESET_BANNERS } from '../constants/banners';
import { createCommunity } from '../services/chatService';
import type { UserProfile } from '../types/models';
import { compressImageFile } from '../utils/imageUtils';
import { VALIDATION_LIMITS } from '../utils/validation';

interface CreateCommunityModalProps {
  myProfile: UserProfile;
  onCommunityCreated: (communityId: string) => void;
  onClose: () => void;
}

export const CreateCommunityModal: React.FC<CreateCommunityModalProps> = ({
  myProfile,
  onCommunityCreated,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState(PRESET_BANNERS[2].url);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageFile(file, {
        maxWidth: 1200,
        maxHeight: 540,
        maxCharLength: VALIDATION_LIMITS.BANNER_URL_MAX - 5000,
      });
      setBannerUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل البانر');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const id = await createCommunity({
        owner: myProfile,
        name,
        description,
        bannerUrl,
        avatarUrl,
        isPublic,
      });
      onCommunityCreated(id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء المجتمع');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إنشاء مجتمع جديد"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              إنشاء مجتمع جديد
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة إنشاء مجتمع"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="relative h-32 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
            {bannerUrl && (
              <img
                src={bannerUrl}
                alt="بانر المجتمع"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
            <label className="absolute top-3 left-3 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-medium">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>رفع بانر للمجتمع</span>
              <input type="file" accept="image/*" onChange={handleBannerUpload} className="sr-only" />
            </label>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {PRESET_BANNERS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBannerUrl(b.url)}
                className={`h-12 rounded-xl overflow-hidden border-2 ${
                  bannerUrl === b.url ? 'border-emerald-600' : 'border-transparent'
                }`}
              >
                <img src={b.url} alt={b.label} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="community-name" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              اسم المجتمع
            </label>
            <input
              id="community-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: مجتمع مطوري الويب"
              maxLength={80}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="community-desc" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              وصف المجتمع ورسالته
            </label>
            <textarea
              id="community-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="اجمع المجموعات ذات الاهتمام المشترك وأرسل إعلانات للجميع..."
              maxLength={400}
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsPublic(true)}
              className={`p-3 rounded-xl border text-right flex items-start gap-2.5 transition-colors ${
                isPublic
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <Globe className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">مجتمع عام</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">يمكن للآخرين استكشافه والانضمام</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIsPublic(false)}
              className={`p-3 rounded-xl border text-right flex items-start gap-2.5 transition-colors ${
                !isPublic
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <Lock className="w-4 h-4 text-slate-600 dark:text-slate-300 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">مجتمع خاص</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">يظهر لك وللمجموعات المرتبطة به</p>
              </div>
            </button>
          </div>

          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || name.trim().length < 2}
              className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {submitting ? 'جاري الإنشاء...' : 'إنشاء المجتمع'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
