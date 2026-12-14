import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  OAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type UserCredential,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { PRESET_BANNERS } from '../constants/banners';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ChatMember,
  ChatMessage,
  ChatRoom,
  Community,
  CommunityAnnouncement,
  CommunityMember,
  StatusStory,
  UsernameRecord,
  UserProfile,
} from '../types/models';
import {
  buildDirectChatId,
  deriveOAuthUsernameBase,
  mapFirebaseAuthError,
  normalizeUsername,
  validateCommunityInput,
  validateGroupInput,
  validateLoginInput,
  validateOAuthProviderId,
  validatePasswordResetEmail,
  validateProfileUpdate,
  validateSignupInput,
  validateStatusInput,
  validateUsernameFormat,
  VALIDATION_LIMITS,
} from '../utils/validation';

export async function registerWithEmail(params: {
  displayName: string;
  username: string;
  email: string;
  password: string;
}): Promise<UserProfile> {
  const check = validateSignupInput(params);
  if (!check.valid) {
    const firstError = Object.values(check.errors)[0] || 'يرجى التحقق من الحقول المدخلة';
    throw new Error(firstError);
  }

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, check.normalizedEmail, params.password);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }

  const uid = cred.user.uid;
  const cleanName = params.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
  const uname = check.normalizedUsername;

  try {
    const unameRef = doc(db, 'usernames', uname);
    const existingUname = await getDoc(unameRef);
    if (existingUname.exists()) {
      await deleteUser(cred.user).catch(() => undefined);
      throw new Error(`اسم المستخدم (@${uname}) محجوز بالفعل، يرجى اختيار يوزر آخر.`);
    }

    await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);

    const defaultBanner = PRESET_BANNERS[0].url;
    const defaultBannerColor = PRESET_BANNERS[0].accentColor;
    const batch = writeBatch(db);

    const userProfilePayload: UserProfile = {
      uid,
      displayName: cleanName,
      username: uname,
      bio: 'مرحباً! أنا أستخدم تواصل.',
      avatarUrl: '',
      bannerUrl: defaultBanner,
      bannerColor: defaultBannerColor,
      statusText: 'متاح',
      isOnline: true,
      lastSeen: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(doc(db, 'users', uid), userProfilePayload);
    batch.set(doc(db, 'users', uid, 'private', 'info'), {
      uid,
      email: check.normalizedEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(unameRef, {
      uid,
      username: uname,
      displayName: cleanName,
      avatarUrl: '',
      bannerUrl: defaultBanner,
      bio: 'مرحباً! أنا أستخدم تواصل.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return userProfilePayload;
  } catch (error) {
    if (error instanceof Error && error.message.includes('محجوز بالفعل')) {
      throw error;
    }
    // Roll back auth user if profile setup fails so email isn't left orphaned
    await deleteUser(cred.user).catch(() => undefined);
    if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
    throw error;
  }
}

export async function loginWithEmail(params: { email: string; password: string }): Promise<void> {
  const check = validateLoginInput(params);
  if (!check.valid) {
    const firstError = Object.values(check.errors)[0] || 'بيانات الدخول غير مكتملة';
    throw new Error(firstError);
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, check.normalizedEmail, params.password);
    await updateDoc(doc(db, 'users', cred.user.uid), {
      isOnline: true,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }
}

export async function requestPasswordReset(email: string): Promise<string> {
  const check = validatePasswordResetEmail(email);
  if (!check.valid) {
    throw new Error(check.error || 'يرجى إدخال بريد إلكتروني صحيح');
  }
  try {
    auth.languageCode = 'ar';
    await sendPasswordResetEmail(auth, check.normalizedEmail);
    return check.normalizedEmail;
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }
}

const DISCORD_PROVIDER_STORAGE_KEY = 'wasil_discord_provider_id';
export const DEFAULT_DISCORD_PROVIDER_ID =
  import.meta.env.VITE_FIREBASE_DISCORD_PROVIDER_ID?.trim() || 'oidc.discord';

export function getDiscordProviderId(): string {
  try {
    const saved = localStorage.getItem(DISCORD_PROVIDER_STORAGE_KEY)?.trim();
    if (saved && validateOAuthProviderId(saved).valid) return saved;
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_DISCORD_PROVIDER_ID;
}

export function setDiscordProviderId(providerId: string): string {
  const check = validateOAuthProviderId(providerId);
  if (!check.valid) {
    throw new Error(check.error || 'معرف مزود Discord غير صالح');
  }
  try {
    localStorage.setItem(DISCORD_PROVIDER_STORAGE_KEY, check.normalized);
  } catch {
    // Ignore storage access errors
  }
  return check.normalized;
}

async function syncOAuthUserProfile(cred: UserCredential, fallbackDomain: string): Promise<void> {
  const user = cred.user;
  const userRef = doc(db, 'users', user.uid);
  const additional = getAdditionalUserInfo(cred);
  const profileClaims = (additional?.profile || {}) as Record<string, unknown>;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, {
        isOnline: true,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      return;
    }

    const preferredHandle =
      typeof profileClaims.preferred_username === 'string'
        ? profileClaims.preferred_username
        : typeof profileClaims.username === 'string'
          ? profileClaims.username
          : additional?.username || null;

    const claimName =
      typeof profileClaims.global_name === 'string'
        ? profileClaims.global_name
        : typeof profileClaims.name === 'string'
          ? profileClaims.name
          : null;

    const claimPicture =
      typeof profileClaims.picture === 'string' ? profileClaims.picture : null;

    const baseClean = deriveOAuthUsernameBase({
      preferredHandle,
      email: user.email,
      displayName: user.displayName || claimName,
      uid: user.uid,
    });

    let candidate = baseClean;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const candidateSnap = await getDoc(doc(db, 'usernames', candidate));
      if (!candidateSnap.exists()) break;
      candidate = `${baseClean.slice(0, 16)}_${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const cleanName = (user.displayName?.trim() || claimName?.trim() || candidate).slice(
      0,
      VALIDATION_LIMITS.DISPLAY_NAME_MAX
    );
    const avatarUrl = (user.photoURL || claimPicture || '').slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX);
    const defaultBanner = PRESET_BANNERS[0].url;

    const batch = writeBatch(db);
    batch.set(userRef, {
      uid: user.uid,
      displayName: cleanName,
      username: candidate,
      bio: 'مرحباً! أنا أستخدم تواصل.',
      avatarUrl,
      bannerUrl: defaultBanner,
      bannerColor: PRESET_BANNERS[0].accentColor,
      statusText: 'متاح',
      isOnline: true,
      lastSeen: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'private', 'info'), {
      uid: user.uid,
      email: (user.email || `${candidate}@${fallbackDomain}`).slice(0, VALIDATION_LIMITS.EMAIL_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'usernames', candidate), {
      uid: user.uid,
      username: candidate,
      displayName: cleanName,
      avatarUrl,
      bannerUrl: defaultBanner,
      bio: 'مرحباً! أنا أستخدم تواصل.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  let cred: UserCredential;
  try {
    cred = await signInWithPopup(auth, provider);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error, 'google'));
  }
  await syncOAuthUserProfile(cred, 'google.local');
}

export async function signInWithDiscord(customProviderId?: string): Promise<void> {
  const providerId = customProviderId
    ? setDiscordProviderId(customProviderId)
    : getDiscordProviderId();
  const provider = new OAuthProvider(providerId);
  provider.addScope('identify');
  provider.addScope('email');

  let cred: UserCredential;
  try {
    auth.languageCode = 'ar';
    cred = await signInWithPopup(auth, provider);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error, 'discord'));
  }
  await syncOAuthUserProfile(cred, 'discord.local');
}

export async function logoutUser(uid?: string): Promise<void> {
  if (uid) {
    await updateDoc(doc(db, 'users', uid), {
      isOnline: false,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
  await signOut(auth);
}

export async function sendVerificationEmailToCurrentUser(): Promise<void> {
  if (!auth.currentUser) throw new Error('يرجى تسجيل الدخول أولاً');
  await sendEmailVerification(auth.currentUser);
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function fetchPrivateEmail(uid: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    return snap.exists() ? String(snap.data().email || '') : null;
  } catch {
    return null;
  }
}

export async function updateUserProfile(
  profile: UserProfile,
  updates: {
    displayName: string;
    bio: string;
    statusText: string;
    avatarUrl: string;
    bannerUrl: string;
    bannerColor: string;
  }
): Promise<void> {
  const check = validateProfileUpdate(updates);
  if (!check.valid) {
    throw new Error(check.error || 'بيانات الملف الشخصي غير صالحة');
  }

  const cleanName = updates.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
  const cleanBio = updates.bio.trim().slice(0, VALIDATION_LIMITS.BIO_MAX);
  const cleanStatus = updates.statusText.trim().slice(0, VALIDATION_LIMITS.STATUS_TEXT_MAX);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', profile.uid), {
      displayName: cleanName,
      bio: cleanBio,
      statusText: cleanStatus,
      avatarUrl: updates.avatarUrl,
      bannerUrl: updates.bannerUrl,
      bannerColor: updates.bannerColor.slice(0, VALIDATION_LIMITS.BANNER_COLOR_MAX),
      isOnline: true,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'usernames', profile.username), {
      displayName: cleanName,
      avatarUrl: updates.avatarUrl,
      bannerUrl: updates.bannerUrl,
      bio: cleanBio,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function lookupUserByUsername(rawUsername: string): Promise<UsernameRecord | null> {
  const check = validateUsernameFormat(rawUsername);
  if (!check.valid) {
    throw new Error(check.error || 'صيغة اليوزر غير صحيحة');
  }

  try {
    const snap = await getDoc(doc(db, 'usernames', check.normalized));
    return snap.exists() ? (snap.data() as UsernameRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usernames/${check.normalized}`);
  }
}

export async function openOrCreateDirectChat(
  myProfile: UserProfile,
  target: UsernameRecord
): Promise<string> {
  if (myProfile.uid === target.uid) {
    throw new Error('لا يمكنك فتح محادثة مع نفسك.');
  }

  const chatId = buildDirectChatId(myProfile.uid, target.uid);
  const chatRef = doc(db, 'chats', chatId);

  try {
    const existing = await getDoc(chatRef);
    if (existing.exists()) {
      return chatId;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `chats/${chatId}`);
  }

  try {
    const batch = writeBatch(db);
    const chatPayload: ChatRoom = {
      id: chatId,
      type: 'direct',
      name: '',
      description: '',
      avatarUrl: '',
      bannerUrl: '',
      communityId: '',
      createdBy: myProfile.uid,
      participantIds: [myProfile.uid, target.uid],
      memberCount: 2,
      lastMessageText: '',
      lastMessageSenderName: '',
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(chatRef, chatPayload);
    batch.set(doc(db, 'chats', chatId, 'members', myProfile.uid), {
      uid: myProfile.uid,
      chatId,
      role: 'admin',
      displayName: myProfile.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      username: myProfile.username,
      avatarUrl: myProfile.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies ChatMember);
    batch.set(doc(db, 'chats', chatId, 'members', target.uid), {
      uid: target.uid,
      chatId,
      role: 'member',
      displayName: target.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      username: target.username,
      avatarUrl: target.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies ChatMember);

    await batch.commit();
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function sendChatMessage(params: {
  chatId: string;
  sender: UserProfile;
  text: string;
  mediaUrl?: string;
  type?: 'text' | 'image' | 'audio' | 'status_reply';
  replyTo?: { id: string; text: string; senderName: string } | null;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, VALIDATION_LIMITS.MESSAGE_TEXT_MAX);
  const rawMedia = params.mediaUrl || '';
  const msgType = params.type || (rawMedia ? 'image' : 'text');
  const maxMedia =
    msgType === 'audio' ? VALIDATION_LIMITS.MEDIA_URL_MAX : VALIDATION_LIMITS.BANNER_URL_MAX;
  if (rawMedia.length > maxMedia) {
    throw new Error(
      msgType === 'audio'
        ? 'حجم الرسالة الصوتية طويل جداً، يرجى تقصير مدة التسجيل'
        : 'حجم الصورة المرفقة كبير جداً'
    );
  }
  const mediaUrl = rawMedia.slice(0, maxMedia);

  if (!cleanText && !mediaUrl) {
    throw new Error('يرجى كتابة رسالة أو إرفاق ملف');
  }

  const msgRef = doc(collection(db, 'chats', params.chatId, 'messages'));
  const previewText =
    msgType === 'audio'
      ? cleanText
        ? `رسالة صوتية (${cleanText})`
        : 'رسالة صوتية'
      : cleanText
        ? cleanText.slice(0, 300)
        : 'صورة مرفقة';

  try {
    const batch = writeBatch(db);
    const payload: ChatMessage = {
      id: msgRef.id,
      chatId: params.chatId,
      senderId: params.sender.uid,
      senderName: params.sender.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      senderUsername: params.sender.username,
      senderAvatarUrl: params.sender.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      type: msgType,
      text: cleanText,
      mediaUrl,
      replyToId: params.replyTo?.id.slice(0, VALIDATION_LIMITS.ID_MAX) || '',
      replyToText: params.replyTo?.text.slice(0, 200) || '',
      replyToSenderName: params.replyTo?.senderName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(msgRef, payload);
    batch.update(doc(db, 'chats', params.chatId), {
      lastMessageText: previewText,
      lastMessageSenderName: params.sender.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${params.chatId}/messages/${msgRef.id}`);
  }
}

export async function deleteChatMessage(chatId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'chats', chatId, 'messages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function toggleMessageReaction(params: {
  chatId: string;
  messageId: string;
  userId: string;
  emoji: string;
}): Promise<void> {
  const ref = doc(db, 'chats', params.chatId, 'messages', params.messageId, 'reactions', params.userId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data().emoji === params.emoji) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        userId: params.userId,
        emoji: params.emoji.slice(0, 16),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ref.path);
  }
}

export async function createGroupChat(params: {
  creator: UserProfile;
  name: string;
  description: string;
  bannerUrl: string;
  avatarUrl: string;
  memberUsernames: string[];
  communityId?: string;
}): Promise<string> {
  const membersMap = new Map<string, { uid: string; displayName: string; username: string; avatarUrl: string }>();
  membersMap.set(params.creator.uid, {
    uid: params.creator.uid,
    displayName: params.creator.displayName,
    username: params.creator.username,
    avatarUrl: params.creator.avatarUrl,
  });

  for (const rawUname of params.memberUsernames) {
    const normalized = normalizeUsername(rawUname);
    if (!normalized || normalized === params.creator.username) continue;
    const found = await lookupUserByUsername(normalized);
    if (!found) {
      throw new Error(`لم يتم العثور على المستخدم @${normalized}`);
    }
    membersMap.set(found.uid, {
      uid: found.uid,
      displayName: found.displayName,
      username: found.username,
      avatarUrl: found.avatarUrl,
    });
  }

  const participantIds = Array.from(membersMap.keys());
  const check = validateGroupInput({
    name: params.name,
    description: params.description,
    participantIds,
  });
  if (!check.valid) {
    throw new Error(check.error || 'بيانات المجموعة غير صالحة');
  }

  const chatRef = doc(collection(db, 'chats'));
  const chatId = chatRef.id;
  const cleanName = params.name.trim().slice(0, VALIDATION_LIMITS.CHAT_NAME_MAX);
  const cleanDesc = params.description.trim().slice(0, VALIDATION_LIMITS.CHAT_DESC_MAX);
  const communityId = (params.communityId || '').slice(0, VALIDATION_LIMITS.ID_MAX);

  try {
    const batch = writeBatch(db);
    batch.set(chatRef, {
      id: chatId,
      type: 'group',
      name: cleanName,
      description: cleanDesc,
      avatarUrl: params.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      bannerUrl: (params.bannerUrl || PRESET_BANNERS[1].url).slice(0, VALIDATION_LIMITS.BANNER_URL_MAX),
      communityId,
      createdBy: params.creator.uid,
      participantIds,
      memberCount: participantIds.length,
      lastMessageText: 'تم إنشاء المجموعة',
      lastMessageSenderName: params.creator.displayName,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies ChatRoom);

    for (const m of membersMap.values()) {
      batch.set(doc(db, 'chats', chatId, 'members', m.uid), {
        uid: m.uid,
        chatId,
        role: m.uid === params.creator.uid ? 'admin' : 'member',
        displayName: m.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
        username: m.username,
        avatarUrl: m.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies ChatMember);
    }

    if (communityId) {
      batch.update(doc(db, 'communities', communityId), {
        linkedChatIds: arrayUnion(chatId),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function updateGroupDetails(params: {
  chatId: string;
  name: string;
  description: string;
  bannerUrl: string;
  avatarUrl: string;
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, VALIDATION_LIMITS.CHAT_NAME_MAX);
  if (!cleanName) throw new Error('اسم المجموعة مطلوب');
  try {
    await updateDoc(doc(db, 'chats', params.chatId), {
      name: cleanName,
      description: params.description.trim().slice(0, VALIDATION_LIMITS.CHAT_DESC_MAX),
      bannerUrl: params.bannerUrl.slice(0, VALIDATION_LIMITS.BANNER_URL_MAX),
      avatarUrl: params.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${params.chatId}`);
  }
}

export async function addGroupMemberByUsername(chat: ChatRoom, rawUsername: string): Promise<void> {
  if (chat.type !== 'group') throw new Error('الإضافة متاحة للمجموعات فقط');
  if (chat.participantIds.length >= VALIDATION_LIMITS.MAX_PARTICIPANTS) {
    throw new Error('وصلت المجموعة للحد الأقصى (50 عضواً)');
  }
  const found = await lookupUserByUsername(rawUsername);
  if (!found) {
    throw new Error(`لم يتم العثور على المستخدم @${normalizeUsername(rawUsername)}`);
  }
  if (chat.participantIds.includes(found.uid)) {
    throw new Error(`@${found.username} عضو بالفعل في المجموعة`);
  }

  try {
    const batch = writeBatch(db);
    const nextParticipants = [...chat.participantIds, found.uid];
    batch.update(doc(db, 'chats', chat.id), {
      participantIds: nextParticipants,
      memberCount: nextParticipants.length,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chat.id, 'members', found.uid), {
      uid: found.uid,
      chatId: chat.id,
      role: 'member',
      displayName: found.displayName,
      username: found.username,
      avatarUrl: found.avatarUrl,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies ChatMember);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chat.id}`);
  }
}

export async function removeGroupMember(chat: ChatRoom, targetUid: string): Promise<void> {
  if (chat.type !== 'group') return;
  const nextParticipants = chat.participantIds.filter((id) => id !== targetUid);
  if (nextParticipants.length < 1) {
    throw new Error('لا يمكن إزالة آخر عضو في المجموعة');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'chats', chat.id), {
      participantIds: nextParticipants,
      memberCount: nextParticipants.length,
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'chats', chat.id, 'members', targetUid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chat.id}`);
  }
}

export async function createCommunity(params: {
  owner: UserProfile;
  name: string;
  description: string;
  bannerUrl: string;
  avatarUrl: string;
  isPublic: boolean;
}): Promise<string> {
  const check = validateCommunityInput({ name: params.name, description: params.description });
  if (!check.valid) {
    throw new Error(check.error || 'بيانات المجتمع غير صالحة');
  }

  const commRef = doc(collection(db, 'communities'));
  const commId = commRef.id;
  const cleanName = params.name.trim().slice(0, VALIDATION_LIMITS.COMMUNITY_NAME_MAX);
  const cleanDesc = params.description.trim().slice(0, VALIDATION_LIMITS.COMMUNITY_DESC_MAX);

  try {
    const batch = writeBatch(db);
    batch.set(commRef, {
      id: commId,
      name: cleanName,
      description: cleanDesc,
      avatarUrl: params.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      bannerUrl: (params.bannerUrl || PRESET_BANNERS[2].url).slice(0, VALIDATION_LIMITS.BANNER_URL_MAX),
      ownerId: params.owner.uid,
      isPublic: params.isPublic,
      memberCount: 1,
      linkedChatIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Community);

    batch.set(doc(db, 'communities', commId, 'members', params.owner.uid), {
      uid: params.owner.uid,
      communityId: commId,
      role: 'owner',
      displayName: params.owner.displayName,
      username: params.owner.username,
      avatarUrl: params.owner.avatarUrl,
      joinedAt: serverTimestamp(),
    } satisfies CommunityMember);

    await batch.commit();
    return commId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `communities/${commId}`);
  }
}

export async function joinCommunity(community: Community, user: UserProfile): Promise<void> {
  const memberRef = doc(db, 'communities', community.id, 'members', user.uid);
  try {
    const existing = await getDoc(memberRef);
    if (existing.exists()) return;

    const batch = writeBatch(db);
    batch.update(doc(db, 'communities', community.id), {
      memberCount: community.memberCount + 1,
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: user.uid,
      communityId: community.id,
      role: 'member',
      displayName: user.displayName,
      username: user.username,
      avatarUrl: user.avatarUrl,
      joinedAt: serverTimestamp(),
    } satisfies CommunityMember);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `communities/${community.id}`);
  }
}

export async function leaveCommunity(community: Community, uid: string): Promise<void> {
  if (community.ownerId === uid) {
    throw new Error('لا يمكن لمؤسس المجتمع مغادرته');
  }
  const memberRef = doc(db, 'communities', community.id, 'members', uid);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'communities', community.id), {
      memberCount: Math.max(1, community.memberCount - 1),
      updatedAt: serverTimestamp(),
    });
    batch.delete(memberRef);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `communities/${community.id}`);
  }
}

export async function linkGroupToCommunity(community: Community, chatId: string): Promise<void> {
  if (community.linkedChatIds.includes(chatId)) return;
  if (community.linkedChatIds.length >= 20) {
    throw new Error('الحد الأقصى للمجموعات المرتبطة بالمجتمع هو 20 مجموعة');
  }
  try {
    await updateDoc(doc(db, 'communities', community.id), {
      linkedChatIds: arrayUnion(chatId),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `communities/${community.id}`);
  }
}

export async function unlinkGroupFromCommunity(communityId: string, chatId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'communities', communityId), {
      linkedChatIds: arrayRemove(chatId),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `communities/${communityId}`);
  }
}

export async function postCommunityAnnouncement(params: {
  communityId: string;
  author: UserProfile;
  title: string;
  body: string;
}): Promise<void> {
  const cleanTitle = params.title.trim().slice(0, VALIDATION_LIMITS.ANNOUNCEMENT_TITLE_MAX);
  const cleanBody = params.body.trim().slice(0, VALIDATION_LIMITS.ANNOUNCEMENT_BODY_MAX);
  if (!cleanTitle || !cleanBody) {
    throw new Error('يرجى كتابة عنوان ونص الإعلان');
  }

  const ref = doc(collection(db, 'communities', params.communityId, 'announcements'));
  try {
    await setDoc(ref, {
      id: ref.id,
      communityId: params.communityId,
      authorId: params.author.uid,
      authorName: params.author.displayName,
      title: cleanTitle,
      body: cleanBody,
      createdAt: serverTimestamp(),
    } satisfies CommunityAnnouncement);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ref.path);
  }
}

export async function createStatusStory(params: {
  author: UserProfile;
  type: 'text' | 'image';
  text: string;
  mediaUrl: string;
  bgColor: string;
}): Promise<string> {
  const check = validateStatusInput({
    type: params.type,
    text: params.text,
    mediaUrl: params.mediaUrl,
  });
  if (!check.valid) {
    throw new Error(check.error || 'بيانات الحالة غير صالحة');
  }

  const ref = doc(collection(db, 'statuses'));
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  try {
    await setDoc(ref, {
      id: ref.id,
      authorId: params.author.uid,
      authorName: params.author.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      authorUsername: params.author.username,
      authorAvatarUrl: params.author.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
      type: params.type,
      text: params.text.trim().slice(0, VALIDATION_LIMITS.STATUS_STORY_TEXT_MAX),
      mediaUrl: params.mediaUrl.slice(0, VALIDATION_LIMITS.BANNER_URL_MAX),
      bgColor: params.bgColor.slice(0, 40),
      visibility: 'public',
      viewCount: 0,
      expiresAt,
      createdAt: serverTimestamp(),
    } satisfies StatusStory);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ref.path);
  }
}

export async function markStatusViewed(status: StatusStory, viewer: UserProfile): Promise<void> {
  if (status.authorId === viewer.uid) return;
  const viewRef = doc(db, 'statuses', status.id, 'views', viewer.uid);
  try {
    const existing = await getDoc(viewRef);
    if (existing.exists()) return;

    const batch = writeBatch(db);
    batch.set(viewRef, {
      viewerId: viewer.uid,
      viewerName: viewer.displayName,
      viewerUsername: viewer.username,
      viewedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'statuses', status.id), {
      viewCount: status.viewCount + 1,
    });
    await batch.commit();
  } catch {
    // Non-critical if concurrent viewer incremented viewCount simultaneously
  }
}

export async function deleteStatusStory(statusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `statuses/${statusId}`);
  }
}

export async function fetchCommunityMembers(communityId: string): Promise<CommunityMember[]> {
  try {
    const q = query(collection(db, 'communities', communityId, 'members'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CommunityMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `communities/${communityId}/members`);
  }
}

export async function fetchChatMembers(chatId: string): Promise<ChatMember[]> {
  try {
    const q = query(collection(db, 'chats', chatId, 'members'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ChatMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `chats/${chatId}/members`);
  }
}

export async function fetchPublicCommunities(): Promise<Community[]> {
  try {
    const q = query(collection(db, 'communities'), where('isPublic', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Community);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'communities');
  }
}
