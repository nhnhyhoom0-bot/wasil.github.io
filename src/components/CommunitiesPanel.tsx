import React, { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Globe,
  Lock,
  Megaphone,
  Plus,
  Send,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  fetchCommunityMembers,
  joinCommunity,
  leaveCommunity,
  postCommunityAnnouncement,
} from '../services/chatService';
import type {
  ChatRoom,
  Community,
  CommunityAnnouncement,
  CommunityMember,
  UserProfile,
} from '../types/models';
import { formatArabicTime } from '../utils/validation';
import { Avatar } from './Avatar';

interface CommunitiesPanelProps {
  myProfile: UserProfile;
  communities: Community[];
  selectedCommunityId: string | null;
  myGroupChats: ChatRoom[];
  onSelectCommunity: (id: string) => void;
  onCreateCommunity: () => void;
  onCreateLinkedGroup: (communityId: string) => void;
  onOpenChat: (chatId: string) => void;
}

export const CommunitiesPanel: React.FC<CommunitiesPanelProps> = ({
  myProfile,
  communities,
  selectedCommunityId,
  myGroupChats,
  onSelectCommunity,
  onCreateCommunity,
  onCreateLinkedGroup,
  onOpenChat,
}) => {
  const activeCommunity =
    communities.find((c) => c.id === selectedCommunityId) || communities[0] || null;

  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [announcements, setAnnouncements] = useState<CommunityAnnouncement[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [postingAnn, setPostingAnn] = useState(false);
  const [joining, setJoining] = useState(false);

  const activeId = activeCommunity?.id || null;
  const isSyncedOnServer = Boolean(activeCommunity?.createdAt);

  useEffect(() => {
    if (!activeId || !isSyncedOnServer) {
      setMembers([]);
      setAnnouncements([]);
      return;
    }

    void fetchCommunityMembers(activeId).then(setMembers);

    const annPath = `communities/${activeId}/announcements`;
    const q = query(collection(db, annPath), orderBy('createdAt', 'desc'), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAnnouncements(snap.docs.map((d) => d.data() as CommunityAnnouncement));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, annPath);
      }
    );
    return unsub;
  }, [activeId, isSyncedOnServer]);

  const isOwner = activeCommunity?.ownerId === myProfile.uid;
  const isMember = isOwner || members.some((m) => m.uid === myProfile.uid);

  const linkedGroups = activeCommunity
    ? myGroupChats.filter(
        (g) => g.communityId === activeCommunity.id || activeCommunity.linkedChatIds.includes(g.id)
      )
    : [];

  const handleJoinToggle = async () => {
    if (!activeCommunity) return;
    setJoining(true);
    try {
      if (isMember) {
        await leaveCommunity(activeCommunity, myProfile.uid);
      } else {
        await joinCommunity(activeCommunity, myProfile);
      }
      const updatedMembers = await fetchCommunityMembers(activeCommunity.id);
      setMembers(updatedMembers);
    } finally {
      setJoining(false);
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommunity || !annTitle.trim() || !annBody.trim()) return;
    setPostingAnn(true);
    try {
      await postCommunityAnnouncement({
        communityId: activeCommunity.id,
        author: myProfile,
        title: annTitle,
        body: annBody,
      });
      setAnnTitle('');
      setAnnBody('');
    } finally {
      setPostingAnn(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-[#F7F8FA] dark:bg-[#0B141A]">
      {/* Communities List Column */}
      <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">
            المجتمعات
          </h2>
          <button
            type="button"
            onClick={onCreateCommunity}
            className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>مجتمع جديد</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 max-h-64 lg:max-h-none">
          {communities.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد مجتمعات بعد. أنشئ أول مجتمع يجمع مجموعاتك وإعلاناتك.
            </div>
          ) : (
            communities.map((comm) => {
              const selected = activeCommunity?.id === comm.id;
              return (
                <button
                  key={comm.id}
                  type="button"
                  onClick={() => onSelectCommunity(comm.id)}
                  className={`w-full p-3.5 flex items-center gap-3 text-right transition-colors ${
                    selected
                      ? 'bg-emerald-50/80 dark:bg-[#202C33]'
                      : 'hover:bg-slate-50 dark:hover:bg-[#202C33]/60'
                  }`}
                >
                  <Avatar src={comm.avatarUrl} name={comm.name} size="md" isGroup />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {comm.name}
                      </p>
                      {comm.isPublic ? (
                        <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                      {comm.memberCount} عضو · {comm.linkedChatIds.length} مجموعات
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Community Detail */}
      <section className="flex-1 overflow-y-auto">
        {!activeCommunity ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <Users className="w-8 h-8" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              أنشئ مجتمعاً يجمع فرقك وأصدقاءك
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md">
              المجتمع يتيح لك إرسال إعلانات موحدة وربط عدة مجموعات نقاش تحت سقف واحد مع بانر مخصص.
            </p>
            <button
              type="button"
              onClick={onCreateCommunity}
              className="h-11 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء مجتمع الآن</span>
            </button>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
            {/* Banner Hero */}
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#111B21]">
              <div className="h-44 sm:h-52 w-full bg-emerald-900 relative">
                {activeCommunity.bannerUrl && (
                  <img
                    src={activeCommunity.bannerUrl}
                    alt={activeCommunity.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 relative z-10 mb-3">
                  <Avatar src={activeCommunity.avatarUrl} name={activeCommunity.name} size="xl" isGroup />
                  <div className="flex items-center gap-2 pt-8">
                    {isOwner ? (
                      <button
                        type="button"
                        onClick={() => onCreateLinkedGroup(activeCommunity.id)}
                        className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>إضافة مجموعة للمجتمع</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleJoinToggle()}
                        disabled={joining}
                        className={`h-10 px-5 rounded-xl text-sm font-semibold transition-colors ${
                          isMember
                            ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#202C33]'
                            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                        }`}
                      >
                        {joining ? '...' : isMember ? 'مغادرة المجتمع' : 'انضمام للمجتمع'}
                      </button>
                    )}
                  </div>
                </div>

                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {activeCommunity.name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  {activeCommunity.description || 'لا يوجد وصف لهذا المجتمع.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{activeCommunity.isPublic ? 'مجتمع عام' : 'مجتمع خاص'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCommunity.memberCount} عضو</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCommunity.linkedChatIds.length} مجموعات مرتبطة</span>
                </div>
              </div>
            </div>

            {/* Linked Groups */}
            <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  مجموعات المجتمع
                </h3>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => onCreateLinkedGroup(activeCommunity.id)}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    + إنشاء مجموعة مرتبطة
                  </button>
                )}
              </div>

              {linkedGroups.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-2">
                  لا توجد مجموعات مرتبطة حتى الآن.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {linkedGroups.map((grp) => (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => onOpenChat(grp.id)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-[#202C33]/50 px-2 rounded-xl transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={grp.avatarUrl} name={grp.name} size="md" isGroup />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {grp.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {grp.lastMessageText || grp.description || 'انقر لفتح المحادثة'}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                        فتح
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Announcements */}
            <div className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  إعلانات المجتمع
                </h3>
              </div>

              {isOwner && (
                <form onSubmit={handlePostAnnouncement} className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <input
                    type="text"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="عنوان الإعلان..."
                    maxLength={100}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      placeholder="تفاصيل الإعلان لأعضاء المجتمع..."
                      maxLength={1200}
                      className="flex-1 h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="submit"
                      disabled={postingAnn || !annTitle.trim() || !annBody.trim()}
                      className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Send className="w-4 h-4" />
                      <span>نشر</span>
                    </button>
                  </div>
                </form>
              )}

              {announcements.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  لا توجد إعلانات منشورة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {announcements.map((ann) => (
                    <article key={ann.id} className="py-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                          {ann.title}
                        </h4>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {formatArabicTime(ann.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ann.body}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
