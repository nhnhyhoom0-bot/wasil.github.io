import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CircleDot,
  Globe,
  Lock,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import { AddFriendModal } from './components/AddFriendModal';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CommunitiesPanel } from './components/CommunitiesPanel';
import { CreateCommunityModal } from './components/CreateCommunityModal';
import { CreateGroupModal } from './components/CreateGroupModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FingerprintLockScreen } from './components/FingerprintLockScreen';
import { ProfileModal } from './components/ProfileModal';
import { CreateStatusModal, StatusesPanel, StatusViewerModal } from './components/StatusViews';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { fetchUserProfile, logoutUser } from './services/chatService';
import type { ChatRoom, Community, NavTab, StatusStory, UserProfile } from './types/models';
import {
  getLastActive,
  loadBiometricConfig,
  recordLastActive,
  shouldAutoLock,
  type BiometricLockConfig,
} from './utils/biometricLock';
import { formatArabicTime, timestampToMillis } from './utils/validation';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('wasil_theme');
    return saved === 'dark';
  });

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState<NavTab>('chats');
  const [chatFilter, setChatFilter] = useState<'all' | 'direct' | 'group'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);

  // Realtime collections
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [peerProfiles, setPeerProfiles] = useState<Record<string, UserProfile>>({});
  const [statuses, setStatuses] = useState<StatusStory[]>([]);
  const [publicCommunities, setPublicCommunities] = useState<Community[]>([]);
  const [ownedCommunities, setOwnedCommunities] = useState<Community[]>([]);

  // Biometric / Fingerprint App Lock
  const [biometricConfig, setBiometricConfig] = useState<BiometricLockConfig | null>(null);
  const [isAppLocked, setIsAppLocked] = useState(false);

  // Modals
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAddFriendModal, setShowAddFriendModal] = useState(false);
  const [createGroupCommunityId, setCreateGroupCommunityId] = useState<string | null>(null);
  const [showCreateCommunityModal, setShowCreateCommunityModal] = useState(false);
  const [showCreateStatusModal, setShowCreateStatusModal] = useState(false);
  const [viewingStatusIndex, setViewingStatusIndex] = useState<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('wasil_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('wasil_theme', 'light');
    }
  }, [isDark]);

  // 1. Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setUid(user?.uid || null);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileLoaded(false);
        setChats([]);
        setStatuses([]);
        setPublicCommunities([]);
        setOwnedCommunities([]);
        setSelectedChatId(null);
        setBiometricConfig(null);
        setIsAppLocked(false);
      } else {
        const cfg = loadBiometricConfig(user.uid);
        setBiometricConfig(cfg);
        if (cfg && shouldAutoLock(cfg, getLastActive(user.uid), Date.now())) {
          setIsAppLocked(true);
        }
      }
    });
    return unsub;
  }, []);

  // Auto-lock when tab returns from background
  useEffect(() => {
    if (!uid || !biometricConfig?.enabled) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        recordLastActive(uid, Date.now());
      } else if (document.visibilityState === 'visible') {
        if (shouldAutoLock(biometricConfig, getLastActive(uid), Date.now())) {
          setIsAppLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [uid, biometricConfig]);

  // 2. Live User Profile listener
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as UserProfile) : null);
        setProfileLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    );
    return unsub;
  }, [authReady, uid]);

  // 3. Live Chats listener
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatRoom);
        list.sort((a, b) => timestampToMillis(b.lastMessageAt) - timestampToMillis(a.lastMessageAt));
        setChats(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Cache direct chat peer profiles cleanly
  useEffect(() => {
    if (!uid || chats.length === 0) return;
    const missingPeerIds = new Set<string>();
    for (const c of chats) {
      if (c.type === 'direct') {
        const peerId = c.participantIds.find((p) => p !== uid);
        if (peerId && !peerProfiles[peerId]) {
          missingPeerIds.add(peerId);
        }
      }
    }
    if (missingPeerIds.size === 0) return;

    missingPeerIds.forEach((peerId) => {
      void fetchUserProfile(peerId).then((peer) => {
        if (peer) {
          setPeerProfiles((prev) => ({ ...prev, [peerId]: peer }));
        }
      });
    });
  }, [chats, uid, peerProfiles]);

  // 4. Live Statuses listener
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'statuses'),
      where('visibility', '==', 'public'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const active = snap.docs
          .map((d) => d.data() as StatusStory)
          .filter((s) => timestampToMillis(s.expiresAt) > now);
        active.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setStatuses(active);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'statuses');
      }
    );
    return unsub;
  }, [authReady, uid]);

  // 5. Live Communities listeners (Public + Owned)
  useEffect(() => {
    if (!authReady || !uid) return;
    const qPublic = query(
      collection(db, 'communities'),
      where('isPublic', '==', true),
      limit(30)
    );
    const qOwned = query(
      collection(db, 'communities'),
      where('ownerId', '==', uid),
      limit(20)
    );

    const unsubPublic = onSnapshot(
      qPublic,
      (snap) => setPublicCommunities(snap.docs.map((d) => d.data() as Community)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'communities')
    );
    const unsubOwned = onSnapshot(
      qOwned,
      (snap) => setOwnedCommunities(snap.docs.map((d) => d.data() as Community)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'communities')
    );
    return () => {
      unsubPublic();
      unsubOwned();
    };
  }, [authReady, uid]);

  const communities = useMemo(() => {
    const map = new Map<string, Community>();
    [...ownedCommunities, ...publicCommunities].forEach((c) => map.set(c.id, c));
    return Array.from(map.values()).sort(
      (a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt)
    );
  }, [ownedCommunities, publicCommunities]);

  const visibleChats = useMemo(() => {
    const effectiveFilter = activeTab === 'groups' ? 'group' : chatFilter;
    return chats.filter((c) => {
      if (effectiveFilter !== 'all' && c.type !== effectiveFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      if (c.type === 'group') {
        return c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
      }
      const peerId = c.participantIds.find((p) => p !== uid) || '';
      const peer = peerProfiles[peerId];
      return (
        peer?.displayName.toLowerCase().includes(q) ||
        peer?.username.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [chats, activeTab, chatFilter, searchQuery, uid, peerProfiles]);

  const activeChat = chats.find((c) => c.id === selectedChatId) || null;
  const activePeerProfile =
    activeChat && activeChat.type === 'direct'
      ? peerProfiles[activeChat.participantIds.find((p) => p !== uid) || ''] || null
      : null;

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0B141A]">
        <div className="w-10 h-10 rounded-full border-3 border-emerald-700 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!uid) {
    return <AuthScreen isDark={isDark} onToggleTheme={() => setIsDark((v) => !v)} />;
  }

  if (!profileLoaded || !profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F7F8FA] dark:bg-[#0B141A] p-6 text-center">
        <div className="w-10 h-10 rounded-full border-3 border-emerald-700 border-t-transparent animate-spin" />
        <p className="text-sm text-slate-600 dark:text-slate-300">جاري تجهيز حسابك...</p>
      </div>
    );
  }

  if (isAppLocked && biometricConfig?.enabled) {
    return (
      <FingerprintLockScreen
        profile={profile}
        config={biometricConfig}
        onUnlock={() => {
          recordLastActive(profile.uid, Date.now());
          setIsAppLocked(false);
        }}
        onLogout={() => {
          setIsAppLocked(false);
          void logoutUser(profile.uid);
        }}
      />
    );
  }

  const openChatAndFocus = (chatId: string) => {
    setSelectedChatId(chatId);
    setActiveTab('chats');
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col lg:flex-row bg-[#F7F8FA] dark:bg-[#0B141A]">
      {/* Desktop Left Navigation Rail */}
      <nav
        aria-label="التنقل الرئيسي"
        className="hidden lg:flex w-[72px] bg-[#F0F2F5] dark:bg-[#202C33] border-l border-slate-200 dark:border-slate-800 flex-col items-center justify-between py-4 shrink-0"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-700 text-white flex items-center justify-center font-display font-bold text-lg mb-2">
            ت
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            aria-label="المحادثات"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
              activeTab === 'chats'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('statuses');
              setSelectedChatId(null);
            }}
            aria-label="الحالات"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
              activeTab === 'statuses'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
            }`}
          >
            <CircleDot className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            aria-label="المجموعات"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
              activeTab === 'groups'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
            }`}
          >
            <Users className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('communities');
              setSelectedChatId(null);
            }}
            aria-label="المجتمعات"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
              activeTab === 'communities'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
            }`}
          >
            <Globe className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3">
          {biometricConfig?.enabled && (
            <button
              type="button"
              onClick={() => setIsAppLocked(true)}
              aria-label="قفل التطبيق بالبصمة"
              className="w-11 h-11 rounded-2xl text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-center"
            >
              <Lock className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAddFriendModal(true)}
            aria-label="إضافة صديق باليوزر"
            className="w-11 h-11 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B21] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-center"
          >
            <UserPlus className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setIsDark((v) => !v)}
            aria-label={isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}
            className="w-11 h-11 rounded-2xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60 flex items-center justify-center"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            aria-label="تعديل الملف الشخصي والبانر"
            className="rounded-full ring-2 ring-emerald-700/30 hover:ring-emerald-600 transition-all"
          >
            <Avatar src={profile.avatarUrl} name={profile.displayName} size="sm" />
          </button>
        </div>
      </nav>

      {/* Mobile Top Bar (hidden when chat is open on small screen) */}
      {!activeChat && (
        <header className="lg:hidden h-14 px-4 bg-white dark:bg-[#111B21] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-display font-bold text-sm">
              ت
            </div>
            <span className="font-display font-bold text-lg text-slate-900 dark:text-white">
              تواصل
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {biometricConfig?.enabled && (
              <button
                type="button"
                onClick={() => setIsAppLocked(true)}
                aria-label="قفل التطبيق بالبصمة"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-emerald-700 dark:text-emerald-400"
              >
                <Lock className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddFriendModal(true)}
              aria-label="إضافة صديق باليوزر"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-emerald-700 dark:text-emerald-400"
            >
              <UserPlus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setCreateGroupCommunityId('')}
              aria-label="إنشاء مجموعة"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200"
            >
              <Plus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              aria-label="الملف الشخصي والبانر"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              <Avatar src={profile.avatarUrl} name={profile.displayName} size="sm" />
            </button>
          </div>
        </header>
      )}

      {/* Conversations / Groups Sidebar List (shown in chats & groups tabs) */}
      {(activeTab === 'chats' || activeTab === 'groups') && (
        <aside
          className={`${
            activeChat ? 'hidden lg:flex' : 'flex'
          } w-full lg:w-84 xl:w-96 bg-white dark:bg-[#111B21] border-l border-slate-200 dark:border-slate-800 flex-col min-h-0 flex-1 lg:flex-initial shrink-0`}
        >
          {/* User Mini Banner Header */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="font-display font-bold text-xl text-slate-900 dark:text-white">
                  {activeTab === 'groups' ? 'المجموعات' : 'المحادثات'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                  @{profile.username}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddFriendModal(true)}
                  aria-label="إضافة باليوزر"
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-[#202C33] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>باليوزر</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateGroupCommunityId('')}
                  aria-label="مجموعة جديدة"
                  className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>مجموعة</span>
                </button>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بالاسم أو @اليوزر..."
                aria-label="بحث في المحادثات"
                className="w-full h-10 pr-10 pl-3 rounded-xl bg-slate-100 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {activeTab === 'chats' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#202C33] rounded-xl">
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'direct', label: 'مباشر' },
                  { id: 'group', label: 'المجموعات' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChatFilter(tab.id as 'all' | 'direct' | 'group')}
                    className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      chatFilter === tab.id
                        ? 'bg-white dark:bg-[#111B21] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Horizontal Status Strip */}
          {activeTab === 'chats' && (
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateStatusModal(true)}
                className="flex flex-col items-center gap-1 shrink-0 w-14"
              >
                <div className="relative">
                  <Avatar src={profile.avatarUrl} name={profile.displayName} size="md" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#111B21]">
                    <Plus className="w-3 h-3" />
                  </span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate w-full text-center">
                  حالتك
                </span>
              </button>

              {statuses.slice(0, 10).map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setViewingStatusIndex(idx)}
                  className="flex flex-col items-center gap-1 shrink-0 w-14"
                >
                  <div className="p-0.5 rounded-full ring-2 ring-emerald-600">
                    <Avatar src={st.authorAvatarUrl} name={st.authorName} size="md" />
                  </div>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate w-full text-center">
                    {st.authorName.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Chat Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {visibleChats.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {activeTab === 'groups' ? 'لا توجد مجموعات بعد' : 'لا توجد محادثات حالياً'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  أضف صديقاً عبر اليوزر الشخصي أو أنشئ مجموعة جديدة للبدء.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddFriendModal(true)}
                    className="h-9 px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold"
                  >
                    إضافة باليوزر
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateGroupCommunityId('')}
                    className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    إنشاء مجموعة
                  </button>
                </div>
              </div>
            ) : (
              visibleChats.map((chat) => {
                const peerId =
                  chat.type === 'direct'
                    ? chat.participantIds.find((p) => p !== uid) || ''
                    : '';
                const peer = peerId ? peerProfiles[peerId] : undefined;
                const rowTitle =
                  chat.type === 'group' ? chat.name : peer?.displayName || 'مستخدم';
                const rowAvatar = chat.type === 'group' ? chat.avatarUrl : peer?.avatarUrl;
                const isSelected = selectedChatId === chat.id;

                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => setSelectedChatId(chat.id)}
                    className={`w-full px-4 py-3.5 flex items-center gap-3 text-right transition-colors ${
                      isSelected
                        ? 'bg-emerald-50/80 dark:bg-[#202C33]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#202C33]/50'
                    }`}
                  >
                    <Avatar
                      src={rowAvatar}
                      name={rowTitle}
                      size="md"
                      isGroup={chat.type === 'group'}
                      isOnline={chat.type === 'direct' && Boolean(peer?.isOnline)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {rowTitle}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {formatArabicTime(chat.lastMessageAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {chat.lastMessageText
                          ? chat.type === 'group' && chat.lastMessageSenderName
                            ? `${chat.lastMessageSenderName}: ${chat.lastMessageText}`
                            : chat.lastMessageText
                          : peer
                            ? `@${peer.username}`
                            : 'ابدأ المحادثة الآن'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {activeTab === 'statuses' ? (
          <StatusesPanel
            myProfile={profile}
            statuses={statuses}
            onCreateStatus={() => setShowCreateStatusModal(true)}
            onOpenStatus={(idx) => setViewingStatusIndex(idx)}
          />
        ) : activeTab === 'communities' ? (
          <CommunitiesPanel
            myProfile={profile}
            communities={communities}
            selectedCommunityId={selectedCommunityId}
            myGroupChats={chats.filter((c) => c.type === 'group')}
            onSelectCommunity={setSelectedCommunityId}
            onCreateCommunity={() => setShowCreateCommunityModal(true)}
            onCreateLinkedGroup={(commId) => setCreateGroupCommunityId(commId)}
            onOpenChat={openChatAndFocus}
          />
        ) : activeChat ? (
          <ChatWorkspace
            myProfile={profile}
            chat={activeChat}
            peerProfile={activePeerProfile}
            onBackMobile={() => setSelectedChatId(null)}
          />
        ) : (
          /* Desktop Empty State */
          <div className="hidden lg:flex flex-1 flex-col items-center justify-center p-8 text-center bg-[#F7F8FA] dark:bg-[#0B141A]">
            <div className="max-w-md w-full bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden">
              <div
                className="h-32 w-full bg-cover bg-center relative"
                style={{ backgroundColor: profile.bannerColor || '#0F766E' }}
              >
                {profile.bannerUrl && (
                  <img
                    src={profile.bannerUrl}
                    alt="بانر حسابك"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="px-6 pb-6">
                <div className="flex justify-center -mt-10 mb-3 relative z-10">
                  <Avatar src={profile.avatarUrl} name={profile.displayName} size="xl" />
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  أهلاً بك، {profile.displayName}
                </h2>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mt-1" dir="ltr">
                  @{profile.username}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                  {profile.bio}
                </p>

                <div className="mt-6 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAddFriendModal(true)}
                    className="h-11 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>إضافة صديق باليوزر</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowProfileModal(true)}
                    className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-[#202C33] text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>تعديل البانر والبايو</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (hidden when inside an active chat) */}
      {!activeChat && (
        <nav
          aria-label="التنقل السفلي"
          className="lg:hidden h-16 bg-white dark:bg-[#111B21] border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center shrink-0"
        >
          {[
            { id: 'chats', label: 'المحادثات', icon: MessageSquare },
            { id: 'statuses', label: 'الحالات', icon: CircleDot },
            { id: 'groups', label: 'المجموعات', icon: Users },
            { id: 'communities', label: 'المجتمعات', icon: Globe },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as NavTab)}
                className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Modals */}
      {showProfileModal && (
        <ProfileModal
          profile={profile}
          isDark={isDark}
          biometricConfig={biometricConfig}
          onBiometricConfigChange={setBiometricConfig}
          onLockNow={() => setIsAppLocked(true)}
          onToggleTheme={() => setIsDark((v) => !v)}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showAddFriendModal && (
        <AddFriendModal
          myProfile={profile}
          onChatOpened={openChatAndFocus}
          onClose={() => setShowAddFriendModal(false)}
        />
      )}

      {createGroupCommunityId !== null && (
        <CreateGroupModal
          myProfile={profile}
          communityId={createGroupCommunityId}
          onGroupCreated={openChatAndFocus}
          onClose={() => setCreateGroupCommunityId(null)}
        />
      )}

      {showCreateCommunityModal && (
        <CreateCommunityModal
          myProfile={profile}
          onCommunityCreated={(id) => {
            setSelectedCommunityId(id);
            setActiveTab('communities');
          }}
          onClose={() => setShowCreateCommunityModal(false)}
        />
      )}

      {showCreateStatusModal && (
        <CreateStatusModal
          myProfile={profile}
          onClose={() => setShowCreateStatusModal(false)}
        />
      )}

      {viewingStatusIndex !== null && (
        <StatusViewerModal
          stories={statuses}
          initialIndex={viewingStatusIndex}
          myProfile={profile}
          onReplySent={openChatAndFocus}
          onClose={() => setViewingStatusIndex(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
