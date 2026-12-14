import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Bell,
  BellOff,
  Bookmark,
  CircleDot,
  Globe,
  HardDrive,
  Lock,
  MessageSquare,
  Moon,
  Phone,
  Plus,
  Search,
  Sparkles,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AddFriendModal } from './components/AddFriendModal';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CallModal } from './components/CallModal';
import { CallsPanel } from './components/CallsPanel';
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
import type {
  CallSession,
  CallType,
  ChatMessage,
  ChatRoom,
  Community,
  NavTab,
  StatusStory,
  UserProfile,
} from './types/models';
import {
  getLastActive,
  loadBiometricConfig,
  recordLastActive,
  shouldAutoLock,
  type BiometricLockConfig,
} from './utils/biometricLock';
import {
  createDefaultNotificationPrefs,
  formatUnreadTitle,
  isChatUnread,
  loadCachedChats,
  loadLastSelectedChatId,
  loadNotificationPrefs,
  playNotificationChime,
  saveCachedChats,
  saveLastSelectedChatId,
  saveNotificationPrefs,
  showBrowserNotification,
  toggleIdInList,
  type NotificationAndSavePrefs,
} from './utils/notificationsAndBackup';
import { formatArabicTime, timestampToMillis } from './utils/validation';

interface NotificationToast {
  id: string;
  chatId: string;
  title: string;
  body: string;
  avatarUrl?: string;
  isGroup?: boolean;
}

const BASE_DOC_TITLE = 'تواصل — Wasil | محادثات ومجتمعات فورية';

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
  const [chatFilter, setChatFilter] = useState<'all' | 'direct' | 'group' | 'saved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);

  // Realtime collections
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [peerProfiles, setPeerProfiles] = useState<Record<string, UserProfile>>({});
  const [statuses, setStatuses] = useState<StatusStory[]>([]);
  const [publicCommunities, setPublicCommunities] = useState<Community[]>([]);
  const [ownedCommunities, setOwnedCommunities] = useState<Community[]>([]);

  // Notifications & Chat Saving state
  const [notifPrefs, setNotifPrefs] = useState<NotificationAndSavePrefs>(() =>
    createDefaultNotificationPrefs()
  );
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [activeToasts, setActiveToasts] = useState<NotificationToast[]>([]);

  // Voice & Video Calls state
  const [callHistory, setCallHistory] = useState<CallSession[]>([]);
  const [outgoingCall, setOutgoingCall] = useState<{
    chatId: string;
    type: CallType;
    callee: UserProfile;
  } | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);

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

  // Fresh refs for real-time snapshot listener
  const notifPrefsRef = useRef(notifPrefs);
  notifPrefsRef.current = notifPrefs;
  const selectedChatIdRef = useRef(selectedChatId);
  selectedChatIdRef.current = selectedChatId;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const peerProfilesRef = useRef(peerProfiles);
  peerProfilesRef.current = peerProfiles;
  const prevChatTimestampsRef = useRef<Record<string, number>>({});
  const hasLoadedInitialChatsRef = useRef(false);

  const updateNotifPrefs = useCallback(
    (updater: (prev: NotificationAndSavePrefs) => NotificationAndSavePrefs) => {
      setNotifPrefs((prev) => {
        const next = updater(prev);
        if (uid) saveNotificationPrefs(uid, next);
        return next;
      });
    },
    [uid]
  );

  const markChatAsRead = useCallback(
    (chatId: string, explicitMs?: number) => {
      setUnreadCounts((prev) => {
        if (!prev[chatId]) return prev;
        const next = { ...prev };
        delete next[chatId];
        return next;
      });
      setActiveToasts((prev) => prev.filter((t) => t.chatId !== chatId));
      const readAt = Math.max(Date.now(), explicitMs || 0);
      updateNotifPrefs((prev) => ({
        ...prev,
        lastReadByChat: {
          ...prev.lastReadByChat,
          [chatId]: Math.max(prev.lastReadByChat[chatId] || 0, readAt),
        },
      }));
    },
    [updateNotifPrefs]
  );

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
      prevChatTimestampsRef.current = {};
      hasLoadedInitialChatsRef.current = false;
      if (!user) {
        setProfile(null);
        setProfileLoaded(false);
        setChats([]);
        setCallHistory([]);
        setOutgoingCall(null);
        setIncomingCall(null);
        setStatuses([]);
        setPublicCommunities([]);
        setOwnedCommunities([]);
        setSelectedChatId(null);
        setBiometricConfig(null);
        setIsAppLocked(false);
        setNotifPrefs(createDefaultNotificationPrefs());
        setUnreadCounts({});
        setActiveToasts([]);
      } else {
        const cachedChats = loadCachedChats(user.uid);
        if (cachedChats.length > 0) {
          setChats(cachedChats);
        }
        if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
          const savedChatId = loadLastSelectedChatId(user.uid);
          if (savedChatId) setSelectedChatId(savedChatId);
        }
        setNotifPrefs(loadNotificationPrefs(user.uid));
        setUnreadCounts({});
        setActiveToasts([]);
        const cfg = loadBiometricConfig(user.uid);
        setBiometricConfig(cfg);
        if (cfg && shouldAutoLock(cfg, getLastActive(user.uid), Date.now())) {
          setIsAppLocked(true);
        }
      }
    });
    return unsub;
  }, []);

  // Auto-lock when tab returns from background & mark active chat read on focus
  useEffect(() => {
    if (!uid) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (biometricConfig?.enabled) {
          recordLastActive(uid, Date.now());
        }
      } else if (document.visibilityState === 'visible') {
        if (biometricConfig?.enabled && shouldAutoLock(biometricConfig, getLastActive(uid), Date.now())) {
          setIsAppLocked(true);
        }
        if (selectedChatIdRef.current && activeTabRef.current === 'chats') {
          markChatAsRead(selectedChatIdRef.current);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [uid, biometricConfig, markChatAsRead]);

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

  // 3. Live Chats listener + Unread & Real-time Notification Engine
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatRoom);
        list.sort((a, b) => timestampToMillis(b.lastMessageAt) - timestampToMillis(a.lastMessageAt));
        setChats(list);
        saveCachedChats(uid, list);

        const prefs = notifPrefsRef.current;
        const myName = profileRef.current?.displayName || '';

        if (!hasLoadedInitialChatsRef.current) {
          hasLoadedInitialChatsRef.current = true;
          const seedReads: Record<string, number> = { ...prefs.lastReadByChat };
          const initialUnread: Record<string, number> = {};
          let seededNew = false;

          for (const chat of list) {
            const lastMs = timestampToMillis(chat.lastMessageAt);
            prevChatTimestampsRef.current[chat.id] = lastMs;
            const prevRead = seedReads[chat.id];
            if (prevRead === undefined) {
              seedReads[chat.id] = lastMs || Date.now();
              seededNew = true;
            } else if (
              chat.id !== selectedChatIdRef.current &&
              isChatUnread(lastMs, prevRead, chat.lastMessageSenderName, myName)
            ) {
              initialUnread[chat.id] = 1;
            }
          }

          if (seededNew) {
            updateNotifPrefs((prev) => ({
              ...prev,
              lastReadByChat: { ...seedReads, ...prev.lastReadByChat },
            }));
          }
          if (Object.keys(initialUnread).length > 0) {
            setUnreadCounts((prev) => ({ ...initialUnread, ...prev }));
          }
          return;
        }

        // Compare incremental chat updates after initial load
        for (const chat of list) {
          const lastMs = timestampToMillis(chat.lastMessageAt);
          const prevMs = prevChatTimestampsRef.current[chat.id] ?? 0;

          if (lastMs > prevMs && chat.lastMessageText) {
            prevChatTimestampsRef.current[chat.id] = lastMs;
            const isFromOther = !myName || chat.lastMessageSenderName !== myName;
            if (!isFromOther) continue;

            const isViewingNow =
              selectedChatIdRef.current === chat.id &&
              activeTabRef.current === 'chats' &&
              (typeof document === 'undefined' || document.visibilityState === 'visible');

            if (isViewingNow) {
              markChatAsRead(chat.id, lastMs);
              continue;
            }

            setUnreadCounts((prev) => ({
              ...prev,
              [chat.id]: (prev[chat.id] || 0) + 1,
            }));

            const isMuted = prefs.mutedChatIds.includes(chat.id);
            if (!isMuted && prefs.alertsEnabled) {
              const peerId =
                chat.type === 'direct'
                  ? chat.participantIds.find((p) => p !== uid) || ''
                  : '';
              const peer = peerId ? peerProfilesRef.current[peerId] : undefined;
              const toastTitle =
                chat.type === 'group'
                  ? chat.name
                  : peer?.displayName || chat.lastMessageSenderName || 'رسالة جديدة';
              const toastBody =
                chat.type === 'group' && chat.lastMessageSenderName
                  ? `${chat.lastMessageSenderName}: ${chat.lastMessageText}`
                  : chat.lastMessageText;

              const toastId = `${chat.id}_${lastMs}_${Math.random().toString(36).slice(2, 6)}`;
              setActiveToasts((prev) => [
                {
                  id: toastId,
                  chatId: chat.id,
                  title: toastTitle,
                  body: toastBody,
                  avatarUrl: chat.type === 'group' ? chat.avatarUrl : peer?.avatarUrl,
                  isGroup: chat.type === 'group',
                },
                ...prev.slice(0, 2),
              ]);
              window.setTimeout(() => {
                setActiveToasts((prev) => prev.filter((t) => t.id !== toastId));
              }, 5500);

              if (prefs.soundEnabled) {
                playNotificationChime();
              }

              if (
                prefs.browserNotificationsEnabled &&
                (typeof document === 'undefined' ||
                  document.hidden ||
                  selectedChatIdRef.current !== chat.id)
              ) {
                showBrowserNotification(toastTitle, toastBody, () => {
                  setSelectedChatId(chat.id);
                  setActiveTab('chats');
                  markChatAsRead(chat.id, lastMs);
                });
              }
            }
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      }
    );
    return unsub;
  }, [authReady, uid, markChatAsRead, updateNotifPrefs]);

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

  // 3b. Live Calls listener (Call History & Incoming Ringing Calls)
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'calls'),
      where('participantIds', 'array-contains', uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CallSession);
        list.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setCallHistory(list);

        const now = Date.now();
        const activeIncoming = list.find((c) => {
          if (c.calleeId !== uid || c.status !== 'ringing') return false;
          const ageMs = now - (timestampToMillis(c.createdAt) || now);
          return ageMs < 90_000;
        });

        setIncomingCall((prev) => {
          if (outgoingCall) return null;
          if (prev) {
            const updated = list.find((c) => c.id === prev.id);
            if (!updated || (updated.status !== 'ringing' && updated.status !== 'answered')) {
              return null;
            }
            return prev;
          }
          return activeIncoming || null;
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'calls');
      }
    );
    return unsub;
  }, [authReady, uid, outgoingCall]);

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
      if (effectiveFilter === 'saved') {
        if (!notifPrefs.savedChatIds.includes(c.id)) return false;
      } else if (effectiveFilter !== 'all' && c.type !== effectiveFilter) {
        return false;
      }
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
  }, [chats, activeTab, chatFilter, searchQuery, uid, peerProfiles, notifPrefs.savedChatIds]);

  const totalUnread = useMemo(
    () => Object.values(unreadCounts).reduce((acc, count) => acc + count, 0),
    [unreadCounts]
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = formatUnreadTitle(BASE_DOC_TITLE, uid ? totalUnread : 0);
    }
  }, [totalUnread, uid]);

  const handleToggleSaveChat = useCallback(
    (chatId: string) => {
      updateNotifPrefs((prev) => ({
        ...prev,
        savedChatIds: toggleIdInList(prev.savedChatIds, chatId),
      }));
    },
    [updateNotifPrefs]
  );

  const handleToggleMuteChat = useCallback(
    (chatId: string) => {
      updateNotifPrefs((prev) => ({
        ...prev,
        mutedChatIds: toggleIdInList(prev.mutedChatIds, chatId),
      }));
    },
    [updateNotifPrefs]
  );

  const handleToggleStarMessage = useCallback(
    (msg: ChatMessage) => {
      updateNotifPrefs((prev) => {
        const exists = prev.starredMessages.some((m) => m.id === msg.id);
        if (exists) {
          return {
            ...prev,
            starredMessages: prev.starredMessages.filter((m) => m.id !== msg.id),
          };
        }
        return {
          ...prev,
          starredMessages: [
            {
              id: msg.id,
              chatId: msg.chatId,
              senderName: msg.senderName,
              text: msg.text,
              type: msg.type,
              createdAtMs: timestampToMillis(msg.createdAt) || Date.now(),
              savedAtMs: Date.now(),
            },
            ...prev.starredMessages,
          ].slice(0, 200),
        };
      });
    },
    [updateNotifPrefs]
  );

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
    const chatObj = chats.find((c) => c.id === chatId);
    setSelectedChatId(chatId);
    setActiveTab('chats');
    if (uid) saveLastSelectedChatId(uid, chatId);
    markChatAsRead(chatId, chatObj ? timestampToMillis(chatObj.lastMessageAt) : undefined);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col lg:flex-row bg-[#F7F8FA] dark:bg-[#0B141A] relative">
      {/* Real-time In-App Notification Toasts */}
      {activeToasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 left-4 right-4 sm:right-auto sm:w-88 z-50 flex flex-col gap-2 pointer-events-none"
        >
          {activeToasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto bg-white dark:bg-[#202C33] border border-emerald-200 dark:border-emerald-800/70 rounded-2xl shadow-lg p-3 flex items-center gap-3"
            >
              <button
                type="button"
                onClick={() => openChatAndFocus(toast.chatId)}
                className="flex-1 min-w-0 flex items-center gap-3 text-right"
              >
                <Avatar
                  src={toast.avatarUrl}
                  name={toast.title}
                  size="sm"
                  isGroup={toast.isGroup}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {toast.title}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                    {toast.body}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setActiveToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                aria-label="إغلاق الإشعار"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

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
            className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
              activeTab === 'chats'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            {totalUnread > 0 && (
              <span className="absolute -top-1 -left-1 min-w-[20px] h-5 px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-[#F0F2F5] dark:ring-[#202C33]">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('calls');
              setSelectedChatId(null);
            }}
            aria-label="المكالمات"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
              activeTab === 'calls'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
            }`}
          >
            <Phone className="w-5 h-5" />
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
                  onClick={() =>
                    updateNotifPrefs((prev) => ({
                      ...prev,
                      alertsEnabled: !prev.alertsEnabled,
                    }))
                  }
                  aria-label={notifPrefs.alertsEnabled ? 'إيقاف الإشعارات مؤقتاً' : 'تفعيل الإشعارات'}
                  title={notifPrefs.alertsEnabled ? 'الإشعارات مفعّلة' : 'الإشعارات موقفة'}
                  className={`h-9 w-9 rounded-xl border inline-flex items-center justify-center transition-colors ${
                    notifPrefs.alertsEnabled
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:bg-slate-50 dark:hover:bg-[#202C33]'
                  }`}
                >
                  {notifPrefs.alertsEnabled ? (
                    <Bell className="w-4 h-4" />
                  ) : (
                    <BellOff className="w-4 h-4" />
                  )}
                </button>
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
                  {
                    id: 'saved',
                    label:
                      notifPrefs.savedChatIds.length > 0
                        ? `المحفوظة (${notifPrefs.savedChatIds.length})`
                        : 'المحفوظة',
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChatFilter(tab.id as 'all' | 'direct' | 'group' | 'saved')}
                    className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors whitespace-nowrap px-1 ${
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
                  {chatFilter === 'saved'
                    ? 'لا توجد محادثات محفوظة بعد'
                    : activeTab === 'groups'
                      ? 'لا توجد مجموعات بعد'
                      : 'لا توجد محادثات حالياً'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {chatFilter === 'saved'
                    ? 'افتح أي محادثة واضغط على أيقونة الحفظ لإضافتها هنا، كما يمكنك حفظ نسخة ملف من داخل المحادثة.'
                    : 'أضف صديقاً عبر اليوزر الشخصي أو أنشئ مجموعة جديدة للبدء.'}
                </p>
                {chatFilter !== 'saved' && (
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
                )}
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
                const unreadCount = unreadCounts[chat.id] || 0;
                const isSaved = notifPrefs.savedChatIds.includes(chat.id);
                const isMuted = notifPrefs.mutedChatIds.includes(chat.id);

                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => openChatAndFocus(chat.id)}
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
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{rowTitle}</span>
                          {isSaved && (
                            <Bookmark
                              aria-label="محادثة محفوظة"
                              className="w-3.5 h-3.5 text-amber-500 fill-current shrink-0"
                            />
                          )}
                          {isMuted && (
                            <BellOff
                              aria-label="إشعارات مكتومة"
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                            />
                          )}
                        </span>
                        <span
                          className={`text-[11px] tabular-nums shrink-0 ${
                            unreadCount > 0
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatArabicTime(chat.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-xs truncate ${
                            unreadCount > 0
                              ? 'text-slate-800 dark:text-slate-100 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {chat.lastMessageText
                            ? chat.type === 'group' && chat.lastMessageSenderName
                              ? `${chat.lastMessageSenderName}: ${chat.lastMessageText}`
                              : chat.lastMessageText
                            : peer
                              ? `@${peer.username}`
                              : 'ابدأ المحادثة الآن'}
                        </p>
                        {unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0">
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}

            {/* Starred Messages Section in Saved Filter */}
            {chatFilter === 'saved' && activeTab === 'chats' && notifPrefs.starredMessages.length > 0 && (
              <div className="p-4 space-y-2.5 bg-slate-50/70 dark:bg-[#0B141A]/40">
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-amber-500 fill-current" />
                  <span>الرسائل المحفوظة ({notifPrefs.starredMessages.length})</span>
                </p>
                <div className="space-y-1.5">
                  {notifPrefs.starredMessages.slice(0, 12).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openChatAndFocus(item.chatId)}
                      className="w-full p-2.5 rounded-xl bg-white dark:bg-[#202C33] border border-slate-200/70 dark:border-slate-700/70 text-right hover:border-emerald-500 transition-colors"
                    >
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                        {item.senderName}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-200 truncate mt-0.5">
                        {item.type === 'audio' ? `رسالة صوتية (${item.text})` : item.text || 'صورة مرفقة'}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {activeTab === 'calls' ? (
          <CallsPanel
            myProfile={profile}
            calls={callHistory}
            directChats={chats.filter((c) => c.type === 'direct')}
            peerProfiles={peerProfiles}
            onStartCall={(target) => setOutgoingCall(target)}
          />
        ) : activeTab === 'statuses' ? (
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
            isSavedChat={notifPrefs.savedChatIds.includes(activeChat.id)}
            isMutedChat={notifPrefs.mutedChatIds.includes(activeChat.id)}
            starredMessages={notifPrefs.starredMessages}
            onToggleSaveChat={handleToggleSaveChat}
            onToggleMuteChat={handleToggleMuteChat}
            onToggleStarMessage={handleToggleStarMessage}
            onStartCall={(target) => setOutgoingCall(target)}
            onBackMobile={() => {
              setSelectedChatId(null);
              if (uid) saveLastSelectedChatId(uid, null);
            }}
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
                <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-full">
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>حفظ المحادثات والإشعارات الفورية مفعّل</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (hidden when inside an active chat) */}
      {!activeChat && (
        <nav
          aria-label="التنقل السفلي"
          className="lg:hidden h-16 bg-white dark:bg-[#111B21] border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center shrink-0"
        >
          {[
            { id: 'chats', label: 'المحادثات', icon: MessageSquare },
            { id: 'calls', label: 'المكالمات', icon: Phone },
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
                className={`relative h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'chats' && totalUnread > 0 && (
                    <span className="absolute -top-1.5 -left-2 min-w-[18px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
                      {totalUnread > 99 ? '99+' : totalUnread}
                    </span>
                  )}
                </div>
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
          notifPrefs={notifPrefs}
          onUpdateNotifPrefs={updateNotifPrefs}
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

      {(outgoingCall || incomingCall) && (
        <CallModal
          myProfile={profile}
          outgoingTarget={outgoingCall}
          incomingCall={outgoingCall ? null : incomingCall}
          onClose={() => {
            setOutgoingCall(null);
            setIncomingCall(null);
          }}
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
