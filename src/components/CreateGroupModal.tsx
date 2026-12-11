import React, { useState } from 'react';
import { AtSign, Camera, ImagePlus, Plus, Trash2, Users, X } from 'lucide-react';
import { PRESET_BANNERS } from '../constants/banners';
import { createGroupChat, lookupUserByUsername } from '../services/chatService';
import type { UsernameRecord, UserProfile } from '../types/models';
import { compressImageFile } from '../utils/imageUtils';
import { VALIDATION_LIMITS } from '../utils/validation';
import { Avatar } from './Avatar';

interface CreateGroupModalProps {
  myProfile: UserProfile;
  communityId?: string;
  onGroupCreated: (chatId: string) => void;
  onClose: () => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  myProfile,
  communityId = '',
  onGroupCreated,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState(PRESET_BANNERS[1].url);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [memberInput, setMemberInput] = useState('');
  const [addedMembers, setAddedMembers] = useState<UsernameRecord[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleAddMember = async () => {
    if (!memberInput.trim()) return;
    setError('');
    setLookingUp(true);
    try {
      const found = await lookupUserByUsername(memberInput);
      if (!found) {
        setError('لم يتم العثور على مستخدم بهذا اليوزر');
        return;
      }
      if (found.uid === myProfile.uid) {
        setError('أنت مضاف تلقائياً كمشرف في المجموعة');
        return;
      }
      if (addedMembers.some((m) => m.uid === found.uid)) {
        setError('هذا العضو مضاف بالفعل');
        return;
      }
      setAddedMembers((prev) => [...prev, found]);
      setMemberInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر البحث عن العضو');
    } finally {
      setLookingUp(false);
    }
  };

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

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageFile(file, {
        maxWidth: 400,
        maxHeight: 400,
        maxCharLength: VALIDATION_LIMITS.AVATAR_URL_MAX - 5000,
      });
      setAvatarUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الصورة');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const chatId = await createGroupChat({
        creator: myProfile,
        name,
        description,
        bannerUrl,
        avatarUrl,
        memberUsernames: addedMembers.map((m) => m.username),
        communityId,
      });
      onGroupCreated(chatId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء المجموعة');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إنشاء مجموعة جديدة"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {communityId ? 'إضافة مجموعة للمجتمع' : 'إنشاء مجموعة جديدة'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة إنشاء مجموعة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Group Banner + Avatar Preview */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-[#202C33]">
            <div className="relative h-28 bg-slate-800">
              {bannerUrl && (
                <img
                  src={bannerUrl}
                  alt="بانر المجموعة"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <label className="absolute top-2.5 left-2.5 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-medium">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>بانر المجموعة</span>
                <input type="file" accept="image/*" onChange={handleBannerUpload} className="sr-only" />
              </label>
            </div>
            <div className="px-4 pb-4 flex items-center gap-3 -mt-7 relative z-10">
              <div className="relative">
                <Avatar src={avatarUrl} name={name || 'مجموعة'} size="lg" isGroup />
                <label
                  aria-label="رفع أيقونة المجموعة"
                  className="absolute bottom-0 left-0 w-6 h-6 rounded-full bg-emerald-700 text-white flex items-center justify-center cursor-pointer ring-2 ring-white dark:ring-[#202C33]"
                >
                  <Camera className="w-3 h-3" />
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="sr-only" />
                </label>
              </div>
              <div className="pt-7 min-w-0">
                <p className="font-display font-semibold text-sm text-slate-900 dark:text-white truncate">
                  {name || 'اسم المجموعة سيظهر هنا'}
                </p>
              </div>
            </div>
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
            <label htmlFor="group-name" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              اسم المجموعة
            </label>
            <input
              id="group-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: فريق التصميم والتطوير"
              maxLength={80}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="group-desc" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              وصف المجموعة (بايو)
            </label>
            <textarea
              id="group-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="نبذة عن هدف المجموعة وقوانينها..."
              maxLength={300}
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {/* Add Members by Username */}
          <div className="space-y-2.5">
            <label htmlFor="group-add-member" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              إضافة أعضاء باليوزر الشخصي
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <AtSign className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="group-add-member"
                  type="text"
                  dir="ltr"
                  value={memberInput}
                  onChange={(e) => setMemberInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddMember();
                    }
                  }}
                  placeholder="username"
                  className="w-full h-10 pr-9 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleAddMember()}
                disabled={lookingUp || !memberInput.trim()}
                className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{lookingUp ? '...' : 'إضافة'}</span>
              </button>
            </div>

            {addedMembers.length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {addedMembers.map((m) => (
                  <div key={m.uid} className="px-3 py-2 flex items-center justify-between bg-slate-50 dark:bg-[#202C33]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={m.avatarUrl} name={m.displayName} size="xs" />
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                        {m.displayName}
                      </span>
                      <span className="text-xs font-mono text-slate-500" dir="ltr">
                        @{m.username}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAddedMembers((prev) => prev.filter((item) => item.uid !== m.uid))}
                      aria-label={`إزالة ${m.displayName}`}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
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
              disabled={submitting || !name.trim()}
              className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? 'جاري الإنشاء...' : 'إنشاء المجموعة'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
