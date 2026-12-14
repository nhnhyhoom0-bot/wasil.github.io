import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { CallSession, CallStatus, CallType, UserProfile } from '../types/models';
import { VALIDATION_LIMITS } from '../utils/validation';

export const RTC_ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
};

export function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function mapCallMediaError(error: unknown, type: CallType): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return type === 'video'
      ? 'تم رفض إذن الكاميرا أو الميكروفون. يرجى السماح بالوصول من إعدادات المتصفح.'
      : 'تم رفض إذن الميكروفون. يرجى السماح بالوصول من إعدادات المتصفح.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return type === 'video'
      ? 'لم يتم العثور على كاميرا أو ميكروفون متصل بهذا الجهاز.'
      : 'لم يتم العثور على ميكروفون متصل بهذا الجهاز.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'جهاز الصوت أو الكاميرا قيد الاستخدام من تطبيق آخر.';
  }
  return 'تعذر تشغيل الصوت أو الكاميرا للمكالمة في هذا المتصفح.';
}

export async function createCallSession(params: {
  chatId: string;
  type: CallType;
  caller: UserProfile;
  callee: UserProfile;
  offerSdp: string;
}): Promise<CallSession> {
  const callRef = doc(collection(db, 'calls'));
  const payload: CallSession = {
    id: callRef.id,
    chatId: params.chatId.slice(0, VALIDATION_LIMITS.ID_MAX),
    type: params.type,
    status: 'ringing',
    callerId: params.caller.uid,
    callerName: params.caller.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
    callerAvatarUrl: params.caller.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
    calleeId: params.callee.uid,
    calleeName: params.callee.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
    calleeAvatarUrl: params.callee.avatarUrl.slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
    participantIds: [params.caller.uid, params.callee.uid],
    offer: params.offerSdp.slice(0, 25000),
    answer: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(callRef, payload);
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `calls/${callRef.id}`);
  }
}

export async function answerCallSession(callId: string, answerSdp: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'answered',
      answer: answerSdp.slice(0, 25000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function updateCallSessionStatus(callId: string, status: CallStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function addCallIceCandidate(
  callId: string,
  senderId: string,
  candidateInit: RTCIceCandidateInit
): Promise<void> {
  const candRef = doc(collection(db, 'calls', callId, 'candidates'));
  const serialized = JSON.stringify(candidateInit).slice(0, 2000);
  try {
    await setDoc(candRef, {
      id: candRef.id,
      senderId,
      candidate: serialized,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if call closed while trickling ICE candidates
  }
}
