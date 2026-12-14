import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowRight,
  AtSign,
  Bell,
  BellOff,
  Bookmark,
  Check,
  Download,
  HardDrive,
  ImagePlus,
  Info,
  MessageSquare,
  Mic,
  Pencil,
  Phone,
  Plus,
  Reply,
  Send,
  Smile,
  Trash2,
  UserMinus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { PRESET_BANNERS, QUICK_REACTIONS } from '../constants/banners';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  addGroupMemberByUsername,
  deleteChatMessage,
  fetchChatMembers,
  fetchUserProfile,
  removeGroupMember,
  sendChatMessage,
  toggleMessageReaction,
  updateGroupDetails,
} from '../services/chatService';
import type { CallType, ChatMember, ChatMessage, ChatRoom, UserProfile } from '../types/models';
import {
  blobToDataUrl,
  formatAudioDuration,
  mapMicrophoneError,
  MAX_VOICE_SECONDS,
  pickSupportedAudioMimeType,
} from '../utils/audioRecorder';
import { compressImageFile } from '../utils/imageUtils';
import {
  downloadTextFile,
  formatChatTranscriptForExport,
  loadCachedChatMessages,
  sanitizeExportFileName,
  saveCachedChatMessages,
  type StarredMessageSnapshot,
} from '../utils/notificationsAndBackup';
import { formatArabicTime, timestampToMillis, VALIDATION_LIMITS } from '../utils/validation';
import { Avatar } from './Avatar';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';

interface ChatWorkspaceProps {
  myProfile: UserProfile;
  chat: ChatRoom;
  peerProfile?: UserProfile | null;
  isSavedChat: boolean;
  isMutedChat: boolean;
  starredMessages: StarredMessageSnapshot[];
  onToggleSaveChat: (chatId: string) => void;
  onToggleMuteChat: (chatId: string) => void;
  onToggleStarMessage: (msg: ChatMessage) => void;
  onStartCall?: (params: { chatId: string; type: CallType; callee: UserProfile }) => void;
  onBackMobile: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  myProfile,
  chat,
  peerProfile: initialPeer,
  isSavedChat,
  isMutedChat,
  starredMessages,
  onToggleSaveChat,
  onToggleMuteChat,
  onToggleStarMessage,
  onStartCall,
  onBackMobile,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadCachedChatMessages(myProfile.uid, chat.id)
  );
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [peerProfile, setPeerProfile] = useState<UserProfile | null>(initialPeer || null);
  const [text, setText] = useState('');
  const [pendingMedia, setPendingMedia] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [myReactions, setMyReactions] = useState<Record<string, string>>({});
  const [exportNotice, setExportNotice] = useState('');

  // Voice Note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingLevels, setRecordingLevels] = useState<number[]>(() => Array(16).fill(0.25));
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordingSecondsRef = useRef(0);
  const cancelRecordingFlagRef = useRef(false);

  // Group edit state inside Info Drawer
  const [editingGroup, setEditingGroup] = useState(false);
  const [editGroupName, setEditGroupName] = useState(chat.name);
  const [editGroupDesc, setEditGroupDesc] = useState(chat.description);
  const [editGroupBanner, setEditGroupBanner] = useState(chat.bannerUrl);
  const [newMemberHandle, setNewMemberHandle] = useState('');
  const [groupActionError, setGroupActionError] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const peerUid =
    chat.type === 'direct' ? chat.participantIds.find((id) => id !== myProfile.uid) || '' : '';

  const cleanupRecordingResources = () => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recordingRafRef.current !== null) {
      window.cancelAnimationFrame(recordingRafRef.current);
      recordingRafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
  };

  useEffect(() => {
    setShowInfoDrawer(false);
    setEditingGroup(false);
    setReplyTo(null);
    setPendingMedia('');
    setComposerError('');
    setGroupActionError('');
    setEditGroupName(chat.name);
    setEditGroupDesc(chat.description);
    setEditGroupBanner(chat.bannerUrl);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingFlagRef.current = true;
      mediaRecorderRef.current.stop();
    }
    cleanupRecordingResources();
    setIsRecording(false);
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
  }, [chat.id, chat.name, chat.description, chat.bannerUrl]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingFlagRef.current = true;
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingResources();
    };
  }, []);

  useEffect(() => {
    if (!peerUid) {
      setPeerProfile(null);
      return;
    }
    if (initialPeer && initialPeer.uid === peerUid) {
      setPeerProfile(initialPeer);
    } else {
      void fetchUserProfile(peerUid).then(setPeerProfile);
    }
  }, [peerUid, initialPeer]);

  useEffect(() => {
    setMessages(loadCachedChatMessages(myProfile.uid, chat.id));
    void fetchChatMembers(chat.id).then(setMembers).catch(() => undefined);
  }, [chat.id, chat.memberCount, myProfile.uid]);

  useEffect(() => {
    const msgPath = `chats/${chat.id}/messages`;
    const q = query(collection(db, msgPath), orderBy('createdAt', 'desc'), limit(200));
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatMessage);
        list.reverse();
        list.sort((a, b) => {
          const aMs = timestampToMillis(a.createdAt) || Date.now();
          const bMs = timestampToMillis(b.createdAt) || Date.now();
          return aMs - bMs;
        });
        setMessages(list);
        saveCachedChatMessages(myProfile.uid, chat.id, list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, msgPath);
      }
    );
    return unsub;
  }, [chat.id, myProfile.uid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chat.id]);

  const title =
    chat.type === 'group' ? chat.name : peerProfile?.displayName || 'محادثة مباشرة';
  const avatarSrc = chat.type === 'group' ? chat.avatarUrl : peerProfile?.avatarUrl;
  const activeBanner =
    chat.type === 'group'
      ? chat.bannerUrl || PRESET_BANNERS[1].url
      : peerProfile?.bannerUrl || PRESET_BANNERS[0].url;

  const myMemberRecord = members.find((m) => m.uid === myProfile.uid);
  const isGroupAdmin = chat.type === 'group' && myMemberRecord?.role === 'admin';
  const chatStarredList = starredMessages.filter((s) => s.chatId === chat.id);
  const starredIdSet = new Set(chatStarredList.map((s) => s.id));

  const handleExportChat = () => {
    const content = formatChatTranscriptForExport(title, messages);
    const ok = downloadTextFile(sanitizeExportFileName(title), content);
    setExportNotice(
      ok ? 'تم حفظ نسخة من المحادثة على جهازك.' : 'تعذر تنزيل الملف في المتصفح الحالي.'
    );
    window.setTimeout(() => setExportNotice(''), 3500);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1080,
        maxHeight: 1080,
        maxCharLength: VALIDATION_LIMITS.BANNER_URL_MAX - 5000,
      });
      setPendingMedia(compressed);
    } catch {
      // Ignored or show inline
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!text.trim() && !pendingMedia) || sending) return;
    setComposerError('');
    setSending(true);
    try {
      await sendChatMessage({
        chatId: chat.id,
        sender: myProfile,
        text,
        mediaUrl: pendingMedia,
        replyTo: replyTo
          ? {
              id: replyTo.id,
              text:
                replyTo.type === 'audio'
                  ? 'رسالة صوتية'
                  : replyTo.text || 'صورة مرفقة',
              senderName: replyTo.senderName,
            }
          : null,
      });
      setText('');
      setPendingMedia('');
      setReplyTo(null);
      setShowEmojiPicker(false);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة');
    } finally {
      setSending(false);
    }
  };

  const stopAndSendRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    cancelRecordingFlagRef.current = false;
    recorder.stop();
  };

  const cancelRecording = () => {
    const recorder = mediaRecorderRef.current;
    cancelRecordingFlagRef.current = true;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
  };

  const startVoiceRecording = async () => {
    if (isRecording || sending) return;
    setComposerError('');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setComposerError('متصفحك الحالي لا يدعم تسجيل الرسائل الصوتية.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedAudioMimeType();
      const recorderOptions: MediaRecorderOptions = { audioBitsPerSecond: 16000 };
      if (mimeType) recorderOptions.mimeType = mimeType;

      const recorder = new MediaRecorder(stream, recorderOptions);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      cancelRecordingFlagRef.current = false;
      recordingSecondsRef.current = 0;
      setRecordingSeconds(0);
      setIsRecording(true);
      setShowEmojiPicker(false);

      // Live audio waveform visualization
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
            analyser.getByteFrequencyData(dataArray);
            const bars = Array.from({ length: 16 }, (_, idx) => {
              const val = dataArray[idx % dataArray.length] || 0;
              return Math.max(0.2, Math.min(1, val / 180));
            });
            setRecordingLevels(bars);
            recordingRafRef.current = window.requestAnimationFrame(tick);
          };
          recordingRafRef.current = window.requestAnimationFrame(tick);
        }
      } catch {
        // Fallback static bars if AudioContext unavailable
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const shouldCancel = cancelRecordingFlagRef.current;
        const durationSec = Math.max(1, recordingSecondsRef.current);
        const chunks = [...audioChunksRef.current];
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm';

        cleanupRecordingResources();
        setIsRecording(false);
        setRecordingSeconds(0);
        recordingSecondsRef.current = 0;

        if (shouldCancel || chunks.length === 0) return;

        void (async () => {
          setSending(true);
          try {
            const blob = new Blob(chunks, { type: recordedMime });
            const dataUrl = await blobToDataUrl(blob);
            if (dataUrl.length > VALIDATION_LIMITS.MEDIA_URL_MAX) {
              setComposerError('مدة التسجيل الصوتي كبيرة جداً، يرجى إرسال مقطع أقصر.');
              return;
            }
            await sendChatMessage({
              chatId: chat.id,
              sender: myProfile,
              type: 'audio',
              text: formatAudioDuration(durationSec),
              mediaUrl: dataUrl,
              replyTo: replyTo
                ? {
                    id: replyTo.id,
                    text:
                      replyTo.type === 'audio'
                        ? 'رسالة صوتية'
                        : replyTo.text || 'صورة مرفقة',
                    senderName: replyTo.senderName,
                  }
                : null,
            });
            setReplyTo(null);
          } catch (err) {
            setComposerError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة الصوتية');
          } finally {
            setSending(false);
          }
        })();
      };

      recorder.start(250);
      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
        if (recordingSecondsRef.current >= MAX_VOICE_SECONDS) {
          stopAndSendRecording();
        }
      }, 1000);
    } catch (err) {
      cleanupRecordingResources();
      setIsRecording(false);
      setComposerError(mapMicrophoneError(err));
    }
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    setMyReactions((prev) => ({
      ...prev,
      [messageId]: prev[messageId] === emoji ? '' : emoji,
    }));
    await toggleMessageReaction({
      chatId: chat.id,
      messageId,
      userId: myProfile.uid,
      emoji,
    });
  };

  const handleSaveGroupEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupActionError('');
    setSavingGroup(true);
    try {
      await updateGroupDetails({
        chatId: chat.id,
        name: editGroupName,
        description: editGroupDesc,
        bannerUrl: editGroupBanner,
        avatarUrl: chat.avatarUrl,
      });
      setEditingGroup(false);
    } catch (err) {
      setGroupActionError(err instanceof Error ? err.message : 'تعذر تحديث المجموعة');
    } finally {
      setSavingGroup(false);
    }
  };

  const handleAddGroupMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberHandle.trim()) return;
    setGroupActionError('');
    try {
      await addGroupMemberByUsername(chat, newMemberHandle);
      setNewMemberHandle('');
      const refreshed = await fetchChatMembers(chat.id);
      setMembers(refreshed);
    } catch (err) {
      setGroupActionError(err instanceof Error ? err.message : 'تعذر إضافة العضو');
    }
  };

  const handleRemoveGroupMember = async (targetUid: string) => {
    setGroupActionError('');
    try {
      await removeGroupMember(chat, targetUid);
      const refreshed = await fetchChatMembers(chat.id);
      setMembers(refreshed);
    } catch (err) {
      setGroupActionError(err instanceof Error ? err.message : 'تعذر إزالة العضو');
    }
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden relative">
      {/* Main Chat Thread */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Chat Header */}
        <header className="h-16 px-4 bg-white dark:bg-[#111B21] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="العودة إلى قائمة المحادثات"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowInfoDrawer((v) => !v)}
              className="flex items-center gap-3 min-w-0 text-right hover:opacity-85 transition-opacity"
            >
              <Avatar
                src={avatarSrc}
                name={title}
                size="md"
                isGroup={chat.type === 'group'}
                isOnline={chat.type === 'direct' && Boolean(peerProfile?.isOnline)}
              />
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  {title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {chat.type === 'group' ? (
                    <span className="tabular-nums">{chat.memberCount} أعضاء</span>
                  ) : peerProfile ? (
                    <span>
                      <span dir="ltr" className="font-mono">@{peerProfile.username}</span>
                      {peerProfile.isOnline ? ' · متصل الآن' : peerProfile.statusText ? ` · ${peerProfile.statusText}` : ''}
                    </span>
                  ) : (
                    'جاري التحميل...'
                  )}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {chat.type === 'direct' && peerProfile && onStartCall && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onStartCall({ chatId: chat.id, type: 'audio', callee: peerProfile })
                  }
                  aria-label="مكالمة صوتية"
                  title="مكالمة صوتية"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartCall({ chatId: chat.id, type: 'video', callee: peerProfile })
                  }
                  aria-label="مكالمة فيديو"
                  title="مكالمة فيديو"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onToggleMuteChat(chat.id)}
              aria-label={isMutedChat ? 'تفعيل إشعارات المحادثة' : 'كتم إشعارات المحادثة'}
              title={isMutedChat ? 'تفعيل الإشعارات' : 'كتم الإشعارات'}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                isMutedChat
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#202C33]'
              }`}
            >
              {isMutedChat ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onToggleSaveChat(chat.id)}
              aria-label={isSavedChat ? 'إزالة المحادثة من المحفوظة' : 'حفظ المحادثة'}
              title={isSavedChat ? 'محفوظة في المفضلة' : 'حفظ المحادثة'}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                isSavedChat
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#202C33]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSavedChat ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setShowInfoDrawer((v) => !v)}
              aria-label="عرض البانر ومعلومات المحادثة"
              aria-expanded={showInfoDrawer}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                showInfoDrawer
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#202C33]'
              }`}
            >
              <Info className="w-4 h-4" />
              <span className="hidden sm:inline">الملف والبانر</span>
            </button>
          </div>
        </header>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3 chat-wallpaper-light dark:chat-wallpaper-dark">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6">
              <div className="bg-white/90 dark:bg-[#111B21]/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-sm space-y-2">
                <MessageSquare className="w-7 h-7 text-emerald-700 dark:text-emerald-400 mx-auto" />
                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                  ابدأ المحادثة مع {title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  الرسائل تصل فوراً ومحمية بقواعد أمان حقيقية.
                </p>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderId === myProfile.uid;
              const myReact = myReactions[msg.id];
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`group relative max-w-[82%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                      isMine
                        ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-slate-900 dark:text-slate-50 rounded-tr-xs'
                        : 'bg-white dark:bg-[#202C33] text-slate-900 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70 rounded-tl-xs'
                    }`}
                  >
                    {chat.type === 'group' && !isMine && (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                        {msg.senderName}
                      </p>
                    )}

                    {msg.replyToText && (
                      <div className="mb-2 p-2 rounded-lg bg-black/5 dark:bg-black/25 text-xs">
                        <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                          {msg.type === 'status_reply' ? `رد على حالة ${msg.replyToSenderName}` : msg.replyToSenderName}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300 truncate">{msg.replyToText}</p>
                      </div>
                    )}

                    {msg.type === 'audio' && msg.mediaUrl ? (
                      <VoiceMessagePlayer
                        messageId={msg.id}
                        src={msg.mediaUrl}
                        durationLabel={msg.text}
                        isMine={isMine}
                      />
                    ) : (
                      <>
                        {msg.mediaUrl && (
                          <img
                            src={msg.mediaUrl}
                            alt="مرفق المحادثة"
                            className="rounded-xl max-h-72 object-cover mb-2"
                          />
                        )}

                        {msg.text && (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>
                        )}
                      </>
                    )}

                    <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-slate-500 dark:text-slate-300/75 tabular-nums">
                      {starredIdSet.has(msg.id) && (
                        <Bookmark
                          aria-label="رسالة محفوظة"
                          className="w-3 h-3 text-amber-600 dark:text-amber-400 fill-current"
                        />
                      )}
                      {myReact && <span className="text-sm">{myReact}</span>}
                      <span>{formatArabicTime(msg.createdAt)}</span>
                    </div>

                    {/* Hover Quick Actions */}
                    <div
                      className={`opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute -top-3 ${
                        isMine ? 'left-2' : 'right-2'
                      } flex items-center gap-0.5 bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-700 rounded-full px-1.5 py-0.5 shadow-sm`}
                    >
                      {QUICK_REACTIONS.slice(0, 3).map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => void handleReaction(msg.id, em)}
                          aria-label={`تفاعل بـ ${em}`}
                          className="w-6 h-6 text-xs hover:scale-125 transition-transform"
                        >
                          {em}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => onToggleStarMessage(msg)}
                        aria-label={starredIdSet.has(msg.id) ? 'إزالة الرسالة من المحفوظة' : 'حفظ الرسالة'}
                        className={`w-6 h-6 flex items-center justify-center transition-colors ${
                          starredIdSet.has(msg.id)
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 hover:text-amber-600'
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${starredIdSet.has(msg.id) ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyTo(msg)}
                        aria-label="رد على الرسالة"
                        className="w-6 h-6 flex items-center justify-center text-slate-500 hover:text-emerald-600"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => void deleteChatMessage(chat.id, msg.id)}
                          aria-label="حذف الرسالة"
                          className="w-6 h-6 flex items-center justify-center text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Composer Error Banner */}
        {composerError && (
          <div
            role="alert"
            className="px-4 py-2 bg-red-50 dark:bg-red-950/40 border-t border-red-200 dark:border-red-900 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300"
          >
            <span>{composerError}</span>
            <button
              type="button"
              onClick={() => setComposerError('')}
              aria-label="إغلاق تنبيه الخطأ"
              className="p-1 hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Reply / Media Preview Bar */}
        {(replyTo || pendingMedia) && (
          <div className="px-4 py-2.5 bg-slate-100 dark:bg-[#202C33] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {pendingMedia && (
                <img src={pendingMedia} alt="مرفق" className="w-12 h-12 rounded-lg object-cover" />
              )}
              {replyTo && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    رد على {replyTo.senderName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {replyTo.type === 'audio' ? 'رسالة صوتية' : replyTo.text || 'صورة مرفقة'}
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setPendingMedia('');
              }}
              aria-label="إلغاء الرد أو المرفق"
              className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Composer or Active Voice Recording Bar */}
        {isRecording ? (
          <div className="p-3 bg-white dark:bg-[#111B21] border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <button
              type="button"
              onClick={cancelRecording}
              aria-label="إلغاء التسجيل الصوتي"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0"
            >
              <Trash2 className="w-5 h-5" />
            </button>

            <div className="flex-1 h-11 px-4 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
                <span className="text-sm font-mono font-semibold tabular-nums text-red-700 dark:text-red-300">
                  {formatAudioDuration(recordingSeconds)}
                </span>
              </div>

              <div className="flex items-center gap-1 h-6 flex-1 justify-center overflow-hidden" aria-hidden="true">
                {recordingLevels.map((lvl, i) => (
                  <span
                    key={i}
                    style={{ height: `${Math.round(lvl * 22)}px` }}
                    className="w-1 rounded-full bg-red-500/80 dark:bg-red-400/80 transition-all duration-75"
                  />
                ))}
              </div>

              <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline shrink-0">
                جاري تسجيل الصوتية...
              </span>
            </div>

            <button
              type="button"
              onClick={stopAndSendRecording}
              aria-label="إرسال الرسالة الصوتية"
              className="min-h-[44px] min-w-[44px] px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSend}
            className="p-3 bg-white dark:bg-[#111B21] border-t border-slate-200 dark:border-slate-800 flex items-end gap-2 relative"
          >
            {showEmojiPicker && (
              <div className="absolute bottom-16 right-4 z-30 bg-white dark:bg-[#202C33] border border-slate-200 dark:border-slate-700 rounded-2xl p-2 shadow-lg flex items-center gap-1.5">
                {['😀', '❤️', '👍', '🔥', '🎉', '🙏', '✨', '👏'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setText((prev) => `${prev}${em}`);
                      setShowEmojiPicker(false);
                    }}
                    className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-lg"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              aria-label="إدراج رمز تعبيري"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            >
              <Smile className="w-5 h-5" />
            </button>

            <label
              aria-label="إرفاق صورة"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33] cursor-pointer"
            >
              <ImagePlus className="w-5 h-5" />
              <input type="file" accept="image/*" onChange={handleImagePick} className="sr-only" />
            </label>

            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="اكتب رسالتك هنا..."
              aria-label="نص الرسالة"
              className="flex-1 min-h-[44px] max-h-32 py-2.5 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />

            {text.trim() || pendingMedia ? (
              <button
                type="submit"
                disabled={sending}
                aria-label="إرسال الرسالة"
                className="min-h-[44px] min-w-[44px] px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={() => void startVoiceRecording()}
                aria-label="تسجيل رسالة صوتية"
                className="min-h-[44px] min-w-[44px] px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </form>
        )}
      </div>

      {/* Right Info / Banner & Bio Drawer */}
      {showInfoDrawer && (
        <aside className="w-full sm:w-80 lg:w-84 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] flex flex-col overflow-y-auto absolute inset-0 sm:static z-30">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
              {chat.type === 'group' ? 'معلومات المجموعة والبانر' : 'الملف الشخصي والبانر'}
            </h3>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              aria-label="إغلاق لوحة المعلومات"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202C33]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Banner + Avatar + Bio */}
          <div className="border-b border-slate-200 dark:border-slate-800">
            <div
              className="h-32 w-full bg-cover bg-center"
              style={{ backgroundColor: peerProfile?.bannerColor || '#0F766E' }}
            >
              {activeBanner && (
                <img
                  src={activeBanner}
                  alt={`بانر ${title}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <div className="px-5 pb-5">
              <div className="flex items-end justify-between -mt-9 mb-3 relative z-10">
                <Avatar src={avatarSrc} name={title} size="lg" isGroup={chat.type === 'group'} />
                {isGroupAdmin && !editingGroup && (
                  <button
                    type="button"
                    onClick={() => setEditingGroup(true)}
                    className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 hover:underline"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>
                )}
              </div>

              {editingGroup ? (
                <form onSubmit={handleSaveGroupEdit} className="space-y-3 mt-2">
                  <input
                    type="text"
                    value={editGroupName}
                    onChange={(e) => setEditGroupName(e.target.value)}
                    maxLength={80}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-sm"
                  />
                  <textarea
                    rows={2}
                    value={editGroupDesc}
                    onChange={(e) => setEditGroupDesc(e.target.value)}
                    placeholder="وصف المجموعة..."
                    maxLength={300}
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-xs resize-none"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {PRESET_BANNERS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setEditGroupBanner(b.url)}
                        className={`h-9 rounded-md overflow-hidden border-2 ${
                          editGroupBanner === b.url ? 'border-emerald-600' : 'border-transparent'
                        }`}
                      >
                        <img src={b.url} alt={b.label} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingGroup(false)}
                      className="text-xs text-slate-500 px-2.5 py-1.5"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={savingGroup}
                      className="text-xs bg-emerald-700 text-white px-3 py-1.5 rounded-lg inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>حفظ</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-1.5">
                  <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    {title}
                  </h4>
                  {chat.type === 'direct' && peerProfile && (
                    <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400" dir="ltr">
                      @{peerProfile.username}
                    </p>
                  )}
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                    {chat.type === 'group'
                      ? chat.description || 'لا يوجد وصف للمجموعة.'
                      : peerProfile?.bio || 'لا يوجد بايو.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Saved Chat, Backup Export & Notifications Controls */}
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400">
              حفظ المحادثة والإشعارات
            </h4>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onToggleSaveChat(chat.id)}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  isSavedChat
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#202C33]'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isSavedChat ? 'fill-current' : ''}`} />
                <span>{isSavedChat ? 'محفوظة' : 'حفظ المحادثة'}</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleMuteChat(chat.id)}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  isMutedChat
                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#202C33]'
                }`}
              >
                {isMutedChat ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                <span>{isMutedChat ? 'مكتومة' : 'الإشعارات مفعّلة'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportChat}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#202C33] hover:bg-slate-200/80 dark:hover:bg-slate-700/60 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>حفظ نسخة من المحادثة (.txt)</span>
            </button>

            {exportNotice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium text-center">
                {exportNotice}
              </p>
            )}

            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#202C33]/60 px-3 py-2 rounded-xl">
              <HardDrive className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>الحفظ التلقائي مفعّل — المحادثات محفوظة سحابياً ومحلياً.</span>
            </div>

            {chatStarredList.length > 0 && (
              <div className="pt-2 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-current" />
                  <span>الرسائل المحفوظة ({chatStarredList.length})</span>
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {chatStarredList.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#202C33] border border-slate-200/70 dark:border-slate-700/60 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                          {item.senderName}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
                          {item.type === 'audio' ? `رسالة صوتية (${item.text})` : item.text || 'صورة مرفقة'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleStarMessage({
                            id: item.id,
                            chatId: item.chatId,
                            senderId: '',
                            senderName: item.senderName,
                            senderUsername: '',
                            senderAvatarUrl: '',
                            type: item.type,
                            text: item.text,
                            mediaUrl: '',
                            replyToId: '',
                            replyToText: '',
                            replyToSenderName: '',
                            createdAt: item.createdAtMs as unknown as ChatMessage['createdAt'],
                            updatedAt: item.createdAtMs as unknown as ChatMessage['updatedAt'],
                          })
                        }
                        aria-label="إزالة من الرسائل المحفوظة"
                        className="p-1 text-slate-400 hover:text-red-500 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Group Members Section */}
          {chat.type === 'group' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Users className="w-4 h-4" />
                  <span className="tabular-nums">{members.length} أعضاء</span>
                </span>
              </div>

              {isGroupAdmin && (
                <form onSubmit={handleAddGroupMember} className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <AtSign className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      dir="ltr"
                      value={newMemberHandle}
                      onChange={(e) => setNewMemberHandle(e.target.value)}
                      placeholder="username"
                      className="w-full h-9 pr-8 pl-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-xs font-mono text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <button
                    type="submit"
                    aria-label="إضافة عضو للمجموعة"
                    className="h-9 px-2.5 rounded-lg bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة</span>
                  </button>
                </form>
              )}

              {groupActionError && (
                <p className="text-xs text-red-600 dark:text-red-400">{groupActionError}</p>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((m) => (
                  <div key={m.uid} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {m.displayName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          @{m.username} · {m.role === 'admin' ? 'مشرف' : 'عضو'}
                        </p>
                      </div>
                    </div>
                    {isGroupAdmin && m.uid !== myProfile.uid && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveGroupMember(m.uid)}
                        aria-label={`إزالة ${m.displayName}`}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
