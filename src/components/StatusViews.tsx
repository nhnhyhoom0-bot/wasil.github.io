import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  ImagePlus,
  Plus,
  Send,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { STATUS_THEMES } from '../constants/banners';
import {
  createStatusStory,
  deleteStatusStory,
  markStatusViewed,
  openOrCreateDirectChat,
  sendChatMessage,
} from '../services/chatService';
import type { StatusStory, UserProfile } from '../types/models';
import { compressImageFile } from '../utils/imageUtils';
import { formatArabicTime, VALIDATION_LIMITS } from '../utils/validation';
import { Avatar } from './Avatar';

interface CreateStatusModalProps {
  myProfile: UserProfile;
  onClose: () => void;
}

export const CreateStatusModal: React.FC<CreateStatusModalProps> = ({ myProfile, onClose }) => {
  const [type, setType] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_THEMES[0].bg);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1080,
        maxHeight: 1440,
        maxCharLength: VALIDATION_LIMITS.BANNER_URL_MAX - 5000,
      });
      setMediaUrl(compressed);
      setType('image');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الصورة');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await createStatusStory({
        author: myProfile,
        type,
        text,
        mediaUrl: type === 'image' ? mediaUrl : '',
        bgColor,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر نشر الحالة');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إضافة حالة جديدة"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            نشر حالة يومية (24 ساعة)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحالة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#202C33] rounded-xl">
            <button
              type="button"
              onClick={() => setType('text')}
              className={`h-10 rounded-lg text-sm font-medium flex items-center justify-center gap-2 ${
                type === 'text'
                  ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Type className="w-4 h-4" />
              <span>حالة نصية</span>
            </button>
            <button
              type="button"
              onClick={() => setType('image')}
              className={`h-10 rounded-lg text-sm font-medium flex items-center justify-center gap-2 ${
                type === 'image'
                  ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ImagePlus className="w-4 h-4" />
              <span>صورة</span>
            </button>
          </div>

          {type === 'text' ? (
            <>
              <div
                className="h-56 rounded-2xl p-6 flex items-center justify-center text-center transition-colors"
                style={{ backgroundColor: bgColor }}
              >
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="اكتب ما تود مشاركته في حالتك..."
                  maxLength={400}
                  rows={4}
                  aria-label="نص الحالة"
                  className="w-full bg-transparent text-white placeholder:text-white/60 text-xl font-display font-semibold text-center resize-none focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-center gap-2.5">
                {STATUS_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    aria-label={theme.label}
                    onClick={() => setBgColor(theme.bg)}
                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                      bgColor === theme.bg
                        ? 'border-slate-900 dark:border-white scale-110'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: theme.bg }}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {mediaUrl ? (
                <div className="relative h-60 rounded-2xl overflow-hidden bg-black">
                  <img src={mediaUrl} alt="معاينة الصورة" className="w-full h-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setMediaUrl('')}
                    aria-label="إزالة الصورة"
                    className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="h-48 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-emerald-600 transition-colors">
                  <ImagePlus className="w-8 h-8 text-slate-400" />
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    اختر صورة من جهازك
                  </span>
                  <input type="file" accept="image/*" onChange={handleImageSelect} className="sr-only" />
                </label>
              )}
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="أضف تعليقاً على الصورة (اختياري)..."
                maxLength={400}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          )}

          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={submitting || (type === 'text' ? !text.trim() : !mediaUrl)}
            className="w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'جاري النشر...' : 'نشر الحالة'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};

interface StatusViewerModalProps {
  stories: StatusStory[];
  initialIndex: number;
  myProfile: UserProfile;
  onReplySent: (chatId: string) => void;
  onClose: () => void;
}

export const StatusViewerModal: React.FC<StatusViewerModalProps> = ({
  stories,
  initialIndex,
  myProfile,
  onReplySent,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const current = stories[index];

  useEffect(() => {
    if (!current) {
      onClose();
      return;
    }
    void markStatusViewed(current, myProfile);
  }, [current, myProfile, onClose]);

  if (!current) return null;

  const handleNext = () => {
    if (index < stories.length - 1) setIndex((i) => i + 1);
    else onClose();
  };

  const handlePrev = () => {
    if (index > 0) setIndex((i) => i - 1);
  };

  const handleDelete = async () => {
    await deleteStatusStory(current.id);
    if (stories.length <= 1) onClose();
    else setIndex((i) => Math.max(0, i - 1));
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || current.authorId === myProfile.uid) return;
    setSendingReply(true);
    try {
      const chatId = await openOrCreateDirectChat(myProfile, {
        uid: current.authorId,
        username: current.authorUsername,
        displayName: current.authorName,
        avatarUrl: current.authorAvatarUrl,
        bannerUrl: '',
        bio: '',
        createdAt: null,
        updatedAt: null,
      });
      await sendChatMessage({
        chatId,
        sender: myProfile,
        text: replyText,
        type: 'status_reply',
        replyTo: {
          id: current.id,
          text: current.text || 'حالة مصورة',
          senderName: current.authorName,
        },
      });
      setReplyText('');
      onReplySent(chatId);
      onClose();
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="عارض الحالات"
      className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
    >
      <div className="relative w-full max-w-md h-[85vh] max-h-[720px] rounded-3xl overflow-hidden flex flex-col bg-slate-900 border border-white/10">
        {/* Progress Bars */}
        <div className="absolute top-3 inset-x-4 z-20 flex items-center gap-1.5">
          {stories.map((st, idx) => (
            <div key={st.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
              <div
                className={`h-full bg-white transition-all duration-300 ${
                  idx < index ? 'w-full' : idx === index ? 'w-full' : 'w-0'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Author Top Bar */}
        <div className="absolute top-7 inset-x-4 z-20 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <Avatar src={current.authorAvatarUrl} name={current.authorName} size="sm" />
            <div>
              <p className="text-sm font-semibold">{current.authorName}</p>
              <p className="text-xs text-white/70">
                @{current.authorUsername} · {formatArabicTime(current.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {current.authorId === myProfile.uid && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                aria-label="حذف الحالة"
                className="w-9 h-9 rounded-full bg-black/40 hover:bg-red-600/80 flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الحالة"
              className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/70 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Story Canvas */}
        <div
          className="flex-1 flex flex-col items-center justify-center p-8 text-center relative"
          style={{ backgroundColor: current.type === 'text' ? current.bgColor || '#065F46' : '#000' }}
        >
          {current.type === 'image' && current.mediaUrl && (
            <img
              src={current.mediaUrl}
              alt={current.text || current.authorName}
              className="max-h-full max-w-full object-contain"
            />
          )}
          {current.text && (
            <p
              className={`${
                current.type === 'image'
                  ? 'absolute bottom-20 inset-x-6 bg-black/60 backdrop-blur-xs rounded-2xl p-3 text-sm'
                  : 'font-display text-2xl font-bold leading-relaxed'
              } text-white`}
            >
              {current.text}
            </p>
          )}

          {/* Prev / Next Navigation Buttons */}
          {index > 0 && (
            <button
              type="button"
              onClick={handlePrev}
              aria-label="الحالة السابقة"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/35 hover:bg-black/60 text-white flex items-center justify-center"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleNext}
            aria-label="الحالة التالية"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/35 hover:bg-black/60 text-white flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {/* Footer: View Count or Reply */}
        <div className="p-4 bg-black/80 border-t border-white/10">
          {current.authorId === myProfile.uid ? (
            <div className="flex items-center justify-center gap-2 text-white/80 text-sm">
              <Eye className="w-4 h-4" />
              <span className="tabular-nums">{current.viewCount} مشاهدة</span>
            </div>
          ) : (
            <form onSubmit={handleReply} className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`رد على حالة ${current.authorName}...`}
                className="flex-1 h-10 px-4 rounded-full bg-white/15 text-white placeholder:text-white/60 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={sendingReply || !replyText.trim()}
                aria-label="إرسال رد على الحالة"
                className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

interface StatusesPanelProps {
  myProfile: UserProfile;
  statuses: StatusStory[];
  onCreateStatus: () => void;
  onOpenStatus: (index: number) => void;
}

export const StatusesPanel: React.FC<StatusesPanelProps> = ({
  myProfile,
  statuses,
  onCreateStatus,
  onOpenStatus,
}) => {
  const myStatuses = statuses.filter((s) => s.authorId === myProfile.uid);
  const othersStatuses = statuses.filter((s) => s.authorId !== myProfile.uid);

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#F7F8FA] dark:bg-[#0B141A]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              الحالات اليومية
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              تختفي الحالات تلقائياً بعد 24 ساعة من نشرها
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateStatus}
            className="h-11 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة حالة جديدة</span>
          </button>
        </div>

        {/* My Statuses */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">حالتي</h3>
          {myStatuses.length === 0 ? (
            <button
              type="button"
              onClick={onCreateStatus}
              className="w-full p-5 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B21] flex items-center gap-4 hover:border-emerald-600 transition-colors text-right"
            >
              <Avatar src={myProfile.avatarUrl} name={myProfile.displayName} size="lg" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">شارك لحظتك اليوم</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  انقر لإضافة حالة نصية ملونة أو صورة
                </p>
              </div>
            </button>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {myStatuses.map((st) => {
                const globalIndex = statuses.findIndex((item) => item.id === st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onOpenStatus(globalIndex)}
                    className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] text-right hover:border-emerald-600 transition-colors"
                  >
                    <div
                      className="h-36 p-4 flex items-center justify-center text-white relative"
                      style={{ backgroundColor: st.type === 'text' ? st.bgColor : '#0F172A' }}
                    >
                      {st.type === 'image' && st.mediaUrl ? (
                        <img src={st.mediaUrl} alt={st.text || 'حالة'} className="w-full h-full object-cover absolute inset-0" />
                      ) : (
                        <p className="font-display font-semibold text-base line-clamp-3">{st.text}</p>
                      )}
                    </div>
                    <div className="p-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>{formatArabicTime(st.createdAt)}</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Eye className="w-3.5 h-3.5" />
                        {st.viewCount}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Others Statuses */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            حالات الآخرين
          </h3>
          {othersStatuses.length === 0 ? (
            <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد حالات نشطة من مستخدمين آخرين حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {othersStatuses.map((st) => {
                const globalIndex = statuses.findIndex((item) => item.id === st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onOpenStatus(globalIndex)}
                    className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] text-right hover:border-emerald-600 transition-colors"
                  >
                    <div
                      className="h-36 p-4 flex items-center justify-center text-white relative"
                      style={{ backgroundColor: st.type === 'text' ? st.bgColor : '#0F172A' }}
                    >
                      {st.type === 'image' && st.mediaUrl ? (
                        <img src={st.mediaUrl} alt={st.text || st.authorName} className="w-full h-full object-cover absolute inset-0" />
                      ) : (
                        <p className="font-display font-semibold text-base line-clamp-3">{st.text}</p>
                      )}
                    </div>
                    <div className="p-3 flex items-center gap-2.5">
                      <Avatar src={st.authorAvatarUrl} name={st.authorName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {st.authorName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          @{st.authorUsername} · {formatArabicTime(st.createdAt)}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
