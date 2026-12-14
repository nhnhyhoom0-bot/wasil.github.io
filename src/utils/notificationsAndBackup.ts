import type { ChatMessage, ChatRoom } from '../types/models';

export interface StarredMessageSnapshot {
  id: string;
  chatId: string;
  senderName: string;
  text: string;
  type: ChatMessage['type'];
  createdAtMs: number;
  savedAtMs: number;
}

export interface NotificationAndSavePrefs {
  alertsEnabled: boolean;
  soundEnabled: boolean;
  browserNotificationsEnabled: boolean;
  mutedChatIds: string[];
  savedChatIds: string[];
  lastReadByChat: Record<string, number>;
  starredMessages: StarredMessageSnapshot[];
}

export type BrowserNotificationState = 'unsupported' | 'default' | 'granted' | 'denied';

const STORAGE_PREFIX = 'wasil_notif_save_v1_';
const MAX_STARRED_MESSAGES = 200;

export function createDefaultNotificationPrefs(): NotificationAndSavePrefs {
  return {
    alertsEnabled: true,
    soundEnabled: true,
    browserNotificationsEnabled: false,
    mutedChatIds: [],
    savedChatIds: [],
    lastReadByChat: {},
    starredMessages: [],
  };
}

export function loadNotificationPrefs(uid: string): NotificationAndSavePrefs {
  const defaults = createDefaultNotificationPrefs();
  if (!uid || typeof localStorage === 'undefined') return defaults;

  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<NotificationAndSavePrefs>;

    return {
      alertsEnabled: typeof parsed.alertsEnabled === 'boolean' ? parsed.alertsEnabled : true,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      browserNotificationsEnabled:
        typeof parsed.browserNotificationsEnabled === 'boolean'
          ? parsed.browserNotificationsEnabled
          : false,
      mutedChatIds: Array.isArray(parsed.mutedChatIds)
        ? parsed.mutedChatIds.filter((id): id is string => typeof id === 'string')
        : [],
      savedChatIds: Array.isArray(parsed.savedChatIds)
        ? parsed.savedChatIds.filter((id): id is string => typeof id === 'string')
        : [],
      lastReadByChat:
        parsed.lastReadByChat && typeof parsed.lastReadByChat === 'object'
          ? Object.fromEntries(
              Object.entries(parsed.lastReadByChat).filter(
                ([k, v]) => typeof k === 'string' && typeof v === 'number' && Number.isFinite(v)
              )
            )
          : {},
      starredMessages: Array.isArray(parsed.starredMessages)
        ? parsed.starredMessages
            .filter(
              (item): item is StarredMessageSnapshot =>
                Boolean(item) &&
                typeof item.id === 'string' &&
                typeof item.chatId === 'string' &&
                typeof item.senderName === 'string' &&
                typeof item.text === 'string'
            )
            .slice(0, MAX_STARRED_MESSAGES)
        : [],
    };
  } catch {
    return defaults;
  }
}

export function saveNotificationPrefs(uid: string, prefs: NotificationAndSavePrefs): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    const trimmed: NotificationAndSavePrefs = {
      ...prefs,
      starredMessages: prefs.starredMessages.slice(0, MAX_STARRED_MESSAGES),
    };
    localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors in restricted storage environments
  }
}

export function toggleIdInList(list: string[], id: string): string[] {
  if (list.includes(id)) {
    return list.filter((item) => item !== id);
  }
  return [...list, id];
}

export function isChatUnread(
  lastMessageAtMs: number,
  lastReadAtMs: number,
  lastMessageSenderName: string | undefined,
  myDisplayName: string
): boolean {
  if (!lastMessageAtMs || lastMessageAtMs <= 0) return false;
  if (lastMessageSenderName && myDisplayName && lastMessageSenderName === myDisplayName) {
    return false;
  }
  return lastMessageAtMs > (lastReadAtMs || 0);
}

export function formatUnreadTitle(baseTitle: string, totalUnread: number): string {
  if (!Number.isFinite(totalUnread) || totalUnread <= 0) return baseTitle;
  const capped = totalUnread > 99 ? '99+' : String(Math.floor(totalUnread));
  return `(${capped}) ${baseTitle}`;
}

export function sanitizeExportFileName(chatTitle: string): string {
  const cleaned = chatTitle
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 48);
  return `${cleaned || 'wasil_chat'}_backup.txt`;
}

function toTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'object' && value !== null) {
    const rec = value as { toMillis?: () => number; seconds?: number };
    if (typeof rec.toMillis === 'function') return rec.toMillis();
    if (typeof rec.seconds === 'number') return rec.seconds * 1000;
  }
  return 0;
}

export function formatChatTranscriptForExport(chatTitle: string, messages: ChatMessage[]): string {
  const exportedDate = new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());

  const header = [
    `نسخة محفوظة من محادثة: ${chatTitle}`,
    `تاريخ الحفظ: ${exportedDate}`,
    `عدد الرسائل: ${messages.length}`,
    '========================================',
    '',
  ];

  if (messages.length === 0) {
    return [...header, 'لا توجد رسائل في هذه المحادثة حتى الآن.'].join('\n');
  }

  const lines = messages.map((msg) => {
    const ms = toTimestampMs(msg.createdAt);
    const timeLabel = ms
      ? new Intl.DateTimeFormat('ar-EG', {
          dateStyle: 'short',
          timeStyle: 'short',
        }).format(new Date(ms))
      : 'الآن';

    let body = msg.text?.trim() || '';
    if (msg.type === 'audio') {
      body = `[رسالة صوتية${body ? ` — المدة ${body}` : ''}]`;
    } else if (msg.mediaUrl && !body) {
      body = '[صورة مرفقة]';
    } else if (msg.mediaUrl && body) {
      body = `${body} [صورة مرفقة]`;
    }

    const replyPrefix = msg.replyToText
      ? ` (رداً على ${msg.replyToSenderName}: "${msg.replyToText}")`
      : '';

    return `[${timeLabel}] ${msg.senderName}${replyPrefix}: ${body}`;
  });

  return [...header, ...lines].join('\n');
}

export function downloadTextFile(filename: string, content: string): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
  try {
    const blob = new Blob([`\uFEFF${content}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function getBrowserNotificationStatus(): BrowserNotificationState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission || 'denied';
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  onClick?: () => void
): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const notification = new Notification(title, {
      body,
      dir: 'rtl',
      lang: 'ar',
    });
    if (onClick) {
      notification.onclick = () => {
        window.focus();
        onClick();
        notification.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.06, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(587.33, 0, 0.14); // D5
    playTone(880, 0.11, 0.22); // A5

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 600);
  } catch {
    // Ignore autoplay restrictions before user gesture
  }
}

const MSG_CACHE_PREFIX = 'wasil_chat_msgs_v1_';
const CHATS_CACHE_PREFIX = 'wasil_chats_cache_v1_';
const LAST_CHAT_PREFIX = 'wasil_last_chat_v1_';
const MAX_CACHED_MESSAGES_PER_CHAT = 80;
const MAX_LOCAL_MEDIA_LEN = 32000;

interface CachedChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderAvatarUrl: string;
  type: ChatMessage['type'];
  text: string;
  mediaUrl: string;
  replyToId: string;
  replyToText: string;
  replyToSenderName: string;
  createdAtMs: number;
}

export function loadCachedChatMessages(uid: string, chatId: string): ChatMessage[] {
  if (!uid || !chatId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${MSG_CACHE_PREFIX}${uid}_${chatId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CachedChatMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.id === 'string' && typeof m.chatId === 'string')
      .map((m) => ({
        id: m.id,
        chatId: m.chatId,
        senderId: m.senderId || '',
        senderName: m.senderName || '',
        senderUsername: m.senderUsername || '',
        senderAvatarUrl: m.senderAvatarUrl || '',
        type: m.type || 'text',
        text: m.text || '',
        mediaUrl: m.mediaUrl || '',
        replyToId: m.replyToId || '',
        replyToText: m.replyToText || '',
        replyToSenderName: m.replyToSenderName || '',
        createdAt: m.createdAtMs || 0,
        updatedAt: m.createdAtMs || 0,
      }));
  } catch {
    return [];
  }
}

export function saveCachedChatMessages(
  uid: string,
  chatId: string,
  messages: ChatMessage[]
): void {
  if (!uid || !chatId || typeof localStorage === 'undefined') return;
  try {
    const slice = messages.slice(-MAX_CACHED_MESSAGES_PER_CHAT).map((m): CachedChatMessage => ({
      id: m.id,
      chatId: m.chatId,
      senderId: m.senderId,
      senderName: m.senderName,
      senderUsername: m.senderUsername,
      senderAvatarUrl: m.senderAvatarUrl.length <= 2048 ? m.senderAvatarUrl : '',
      type: m.type,
      text: m.text,
      mediaUrl: m.mediaUrl.length <= MAX_LOCAL_MEDIA_LEN ? m.mediaUrl : '',
      replyToId: m.replyToId,
      replyToText: m.replyToText,
      replyToSenderName: m.replyToSenderName,
      createdAtMs: toTimestampMs(m.createdAt) || Date.now(),
    }));
    localStorage.setItem(`${MSG_CACHE_PREFIX}${uid}_${chatId}`, JSON.stringify(slice));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedChats(uid: string): ChatRoom[] {
  if (!uid || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${CHATS_CACHE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatRoom[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedChats(uid: string, chats: ChatRoom[]): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    const compact = chats.slice(0, 60).map((c) => ({
      ...c,
      avatarUrl: c.avatarUrl.length <= 2048 ? c.avatarUrl : '',
      bannerUrl: c.bannerUrl.length <= 2048 ? c.bannerUrl : '',
      lastMessageAt: toTimestampMs(c.lastMessageAt) || Date.now(),
      createdAt: toTimestampMs(c.createdAt) || Date.now(),
      updatedAt: toTimestampMs(c.updatedAt) || Date.now(),
    }));
    localStorage.setItem(`${CHATS_CACHE_PREFIX}${uid}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastSelectedChatId(uid: string): string | null {
  if (!uid || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(`${LAST_CHAT_PREFIX}${uid}`) || null;
  } catch {
    return null;
  }
}

export function saveLastSelectedChatId(uid: string, chatId: string | null): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    if (chatId) {
      localStorage.setItem(`${LAST_CHAT_PREFIX}${uid}`, chatId);
    } else {
      localStorage.removeItem(`${LAST_CHAT_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function startCallRingtoneLoop(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let stopped = false;
  let timerId: number | null = null;

  const playBurst = () => {
    if (stopped) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554.37, now + 0.18);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.05, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.48);
      window.setTimeout(() => void ctx.close().catch(() => undefined), 700);
    } catch {
      // Ignore audio errors
    }
  };

  playBurst();
  timerId = window.setInterval(playBurst, 2200);

  return () => {
    stopped = true;
    if (timerId !== null) window.clearInterval(timerId);
  };
}
