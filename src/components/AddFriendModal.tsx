import React, { useState } from 'react';
import { AtSign, MessageSquarePlus, Search, UserX, X } from 'lucide-react';
import { lookupUserByUsername, openOrCreateDirectChat } from '../services/chatService';
import type { UsernameRecord, UserProfile } from '../types/models';
import { Avatar } from './Avatar';

interface AddFriendModalProps {
  myProfile: UserProfile;
  onChatOpened: (chatId: string) => void;
  onClose: () => void;
}

export const AddFriendModal: React.FC<AddFriendModalProps> = ({
  myProfile,
  onChatOpened,
  onClose,
}) => {
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<UsernameRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotFound(false);
    setResult(null);
    setSearching(true);
    try {
      const found = await lookupUserByUsername(queryText);
      if (!found) {
        setNotFound(true);
      } else {
        setResult(found);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر البحث عن المستخدم');
    } finally {
      setSearching(false);
    }
  };

  const handleStartChat = async () => {
    if (!result) return;
    setError('');
    setStarting(true);
    try {
      const chatId = await openOrCreateDirectChat(myProfile, result);
      onChatOpened(chatId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر بدء المحادثة');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إضافة صديق باليوزر الشخصي"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            إضافة شخص باليوزر
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة إضافة صديق"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <form onSubmit={handleSearch} className="space-y-3">
            <label
              htmlFor="friend-username-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              اكتب اليوزر الشخصي للصديق
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <AtSign className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="friend-username-input"
                  type="text"
                  dir="ltr"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="sara_dev"
                  maxLength={25}
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !queryText.trim()}
                className="h-11 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                <span>{searching ? 'جاري البحث...' : 'بحث'}</span>
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              يوزرك الشخصي لمشاركته مع أصدقائك:{' '}
              <span className="font-mono text-emerald-700 dark:text-emerald-400" dir="ltr">
                @{myProfile.username}
              </span>
            </p>
          </form>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-3 rounded-xl">
              {error}
            </p>
          )}

          {notFound && (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#202C33] text-center space-y-2">
              <UserX className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                لم يتم العثور على هذا اليوزر
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تأكد من كتابة اليوزر بشكل صحيح (بدون مسافات)
              </p>
            </div>
          )}

          {result && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-[#202C33]">
              <div className="h-24 w-full bg-emerald-800 relative">
                {result.bannerUrl && (
                  <img
                    src={result.bannerUrl}
                    alt={`بانر ${result.displayName}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="p-4">
                <div className="flex items-end justify-between -mt-10 mb-3">
                  <Avatar src={result.avatarUrl} name={result.displayName} size="lg" />
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                    @{result.username}
                  </span>
                </div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  {result.displayName}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                  {result.bio || 'لا يوجد بايو'}
                </p>

                {result.uid === myProfile.uid ? (
                  <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                    هذا حسابك الشخصي الحالي.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartChat}
                    disabled={starting}
                    className="mt-4 w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    <span>{starting ? 'جاري فتح المحادثة...' : 'بدء محادثة الآن'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
