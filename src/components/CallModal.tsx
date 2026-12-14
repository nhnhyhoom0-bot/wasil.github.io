import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { db } from '../firebase';
import {
  addCallIceCandidate,
  answerCallSession,
  createCallSession,
  formatCallDuration,
  mapCallMediaError,
  RTC_ICE_SERVERS,
  updateCallSessionStatus,
} from '../services/callService';
import type { CallCandidate, CallSession, CallType, UserProfile } from '../types/models';
import { startCallRingtoneLoop } from '../utils/notificationsAndBackup';
import { Avatar } from './Avatar';

interface OutgoingCallTarget {
  chatId: string;
  type: CallType;
  callee: UserProfile;
}

interface CallModalProps {
  myProfile: UserProfile;
  outgoingTarget: OutgoingCallTarget | null;
  incomingCall: CallSession | null;
  onClose: () => void;
}

export const CallModal: React.FC<CallModalProps> = ({
  myProfile,
  outgoingTarget,
  incomingCall,
  onClose,
}) => {
  const isOutgoing = Boolean(outgoingTarget);
  const callType: CallType = outgoingTarget?.type || incomingCall?.type || 'audio';

  const peerName = outgoingTarget
    ? outgoingTarget.callee.displayName
    : incomingCall?.callerName || 'مستخدم';
  const peerAvatar = outgoingTarget
    ? outgoingTarget.callee.avatarUrl
    : incomingCall?.callerAvatarUrl || '';
  const peerUsername = outgoingTarget?.callee.username || '';

  const [sessionId, setSessionId] = useState<string | null>(incomingCall?.id || null);
  const [phase, setPhase] = useState<'preparing' | 'ringing' | 'connecting' | 'connected' | 'ended'>(
    isOutgoing ? 'preparing' : 'ringing'
  );
  const [statusNote, setStatusNote] = useState(
    isOutgoing ? 'جاري بدء الاتصال...' : callType === 'video' ? 'مكالمة فيديو واردة...' : 'مكالمة صوتية واردة...'
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCamOff, setIsCamOff] = useState(callType !== 'video');
  const [elapsedSec, setElapsedSec] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const sessionIdRef = useRef<string | null>(incomingCall?.id || null);
  const remoteDescSetRef = useRef(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const seenCandidateIdsRef = useRef<Set<string>>(new Set());
  const closedRef = useRef(false);

  const cleanupMediaAndPc = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    remoteStreamRef.current = null;
  };

  // Ringtone while ringing (outgoing or incoming before answer)
  useEffect(() => {
    if (phase !== 'ringing') return;
    const stopRing = startCallRingtoneLoop();
    return stopRing;
  }, [phase]);

  // Live duration timer while connected
  useEffect(() => {
    if (phase !== 'connected') return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const attachStreamsToElements = () => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  };

  const preparePeerConnection = async (activeCallIdResolver: () => string | null): Promise<RTCPeerConnection> => {
    const pc = new RTCPeerConnection(RTC_ICE_SERVERS);
    pcRef.current = pc;
    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    pc.ontrack = (event) => {
      event.streams.forEach((stream) => {
        stream.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
      });
      if (event.track && !remoteStream.getTracks().includes(event.track)) {
        remoteStream.addTrack(event.track);
      }
      attachStreamsToElements();
    };

    pc.onicecandidate = (event) => {
      const cid = activeCallIdResolver();
      if (event.candidate && cid) {
        void addCallIceCandidate(cid, myProfile.uid, event.candidate.toJSON());
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setPhase('connected');
        setStatusNote('متصل الآن');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setStatusNote('تم قطع الاتصال');
      }
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType === 'video',
        });
        localStreamRef.current = stream;
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
        attachStreamsToElements();
      } else {
        setErrorMsg('المتصفح لا يدعم الوصول للميكروفون أو الكاميرا.');
      }
    } catch (err) {
      setErrorMsg(mapCallMediaError(err, callType));
    }

    return pc;
  };

  // Start outgoing call automatically on mount
  useEffect(() => {
    if (!outgoingTarget) return;
    let cancelled = false;

    const bootOutgoing = async () => {
      try {
        const pc = await preparePeerConnection(() => sessionIdRef.current);
        if (cancelled) {
          cleanupMediaAndPc();
          return;
        }
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === 'video',
        });
        await pc.setLocalDescription(offer);

        const created = await createCallSession({
          chatId: outgoingTarget.chatId,
          type: outgoingTarget.type,
          caller: myProfile,
          callee: outgoingTarget.callee,
          offerSdp: JSON.stringify(offer),
        });
        if (cancelled) {
          void updateCallSessionStatus(created.id, 'ended').catch(() => undefined);
          cleanupMediaAndPc();
          return;
        }
        sessionIdRef.current = created.id;
        setSessionId(created.id);
        setPhase('ringing');
        setStatusNote('جاري الرنين...');
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'تعذر بدء المكالمة');
          setPhase('ended');
        }
      }
    };

    void bootOutgoing();

    return () => {
      cancelled = true;
      cleanupMediaAndPc();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to call document & ICE candidates once sessionId is known
  useEffect(() => {
    if (!sessionId) return;

    const unsubDoc = onSnapshot(doc(db, 'calls', sessionId), (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as CallSession;

      if (data.status === 'rejected') {
        setPhase('ended');
        setStatusNote('تم رفض المكالمة');
        cleanupMediaAndPc();
        window.setTimeout(() => {
          if (!closedRef.current) {
            closedRef.current = true;
            onClose();
          }
        }, 1400);
        return;
      }

      if (data.status === 'ended' || data.status === 'missed') {
        setPhase('ended');
        setStatusNote('انتهت المكالمة');
        cleanupMediaAndPc();
        window.setTimeout(() => {
          if (!closedRef.current) {
            closedRef.current = true;
            onClose();
          }
        }, 1200);
        return;
      }

      if (isOutgoing && data.status === 'answered' && data.answer && pcRef.current && !remoteDescSetRef.current) {
        remoteDescSetRef.current = true;
        setPhase('connected');
        setStatusNote('متصل الآن');
        try {
          const answerDesc = JSON.parse(data.answer) as RTCSessionDescriptionInit;
          void pcRef.current.setRemoteDescription(new RTCSessionDescription(answerDesc)).then(() => {
            for (const cand of pendingIceRef.current) {
              void pcRef.current?.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
            }
            pendingIceRef.current = [];
          });
        } catch {
          // Ignore malformed SDP
        }
      }
    });

    const unsubCandidates = onSnapshot(
      query(collection(db, 'calls', sessionId, 'candidates')),
      (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const candData = change.doc.data() as CallCandidate;
          if (!candData || candData.senderId === myProfile.uid) return;
          if (seenCandidateIdsRef.current.has(candData.id)) return;
          seenCandidateIdsRef.current.add(candData.id);

          try {
            const parsed = JSON.parse(candData.candidate) as RTCIceCandidateInit;
            if (pcRef.current && pcRef.current.remoteDescription) {
              void pcRef.current.addIceCandidate(new RTCIceCandidate(parsed)).catch(() => undefined);
            } else {
              pendingIceRef.current.push(parsed);
            }
          } catch {
            // Ignore malformed candidate
          }
        });
      }
    );

    return () => {
      unsubDoc();
      unsubCandidates();
    };
  }, [sessionId, isOutgoing, myProfile.uid, onClose]);

  const handleAnswerIncoming = async () => {
    if (!incomingCall) return;
    setPhase('connecting');
    setStatusNote('جاري توصيل المكالمة...');
    try {
      const pc = await preparePeerConnection(() => incomingCall.id);
      if (incomingCall.offer) {
        const offerDesc = JSON.parse(incomingCall.offer) as RTCSessionDescriptionInit;
        await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
        remoteDescSetRef.current = true;
        for (const cand of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
        }
        pendingIceRef.current = [];
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await answerCallSession(incomingCall.id, JSON.stringify(answer));
      setPhase('connected');
      setStatusNote('متصل الآن');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الرد على المكالمة');
    }
  };

  const handleRejectOrHangup = async () => {
    const activeId = sessionIdRef.current || incomingCall?.id;
    const nextStatus = !isOutgoing && phase === 'ringing' ? 'rejected' : 'ended';
    cleanupMediaAndPc();
    setPhase('ended');
    if (activeId) {
      await updateCallSessionStatus(activeId, nextStatus).catch(() => undefined);
    }
    if (!closedRef.current) {
      closedRef.current = true;
      onClose();
    }
  };

  const toggleMic = () => {
    const next = !isMicMuted;
    setIsMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    if (callType !== 'video') return;
    const next = !isCamOff;
    setIsCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={callType === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'}
      className="fixed inset-0 z-50 bg-[#0B141A]/95 backdrop-blur-md flex flex-col items-center justify-between p-6 text-white"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Status Bar */}
      <div className="w-full max-w-2xl flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-800/60 px-3 py-1.5 rounded-full">
          {callType === 'video' ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
          <span>{callType === 'video' ? 'مكالمة فيديو مشفّرة' : 'مكالمة صوتية مشفّرة'}</span>
        </div>

        {phase === 'connected' && (
          <span className="font-mono text-sm tabular-nums bg-white/10 px-3 py-1 rounded-full">
            {formatCallDuration(elapsedSec)}
          </span>
        )}
      </div>

      {/* Main Call Stage */}
      <div className="flex-1 w-full max-w-3xl flex flex-col items-center justify-center relative my-4">
        {callType === 'video' && phase === 'connected' ? (
          <div className="relative w-full h-full max-h-[65vh] min-h-[300px] rounded-3xl overflow-hidden bg-slate-900 border border-slate-700/70 flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-4 left-4 w-28 sm:w-36 aspect-video rounded-2xl overflow-hidden border-2 border-white/30 bg-slate-800 shadow-lg">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            </div>
            <div className="absolute top-4 right-4 bg-black/50 backdrop-blur-xs px-3 py-1.5 rounded-xl text-xs font-semibold">
              {peerName}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center gap-4">
            <div className={`relative rounded-full p-2 ${phase === 'ringing' ? 'ring-4 ring-emerald-500/40 animate-pulse' : ''}`}>
              <Avatar src={peerAvatar} name={peerName} size="xl" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold">{peerName}</h2>
              {peerUsername && (
                <p className="text-xs font-mono text-slate-400" dir="ltr">
                  @{peerUsername}
                </p>
              )}
              <p className="text-sm text-emerald-300 font-medium pt-1">{statusNote}</p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 max-w-md bg-amber-950/70 border border-amber-700/70 text-amber-200 text-xs px-4 py-2.5 rounded-2xl text-center">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="w-full max-w-md flex items-center justify-center gap-4 pb-2">
        {!isOutgoing && phase === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={() => void handleRejectOrHangup()}
              aria-label="رفض المكالمة"
              className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <button
              type="button"
              onClick={() => void handleAnswerIncoming()}
              aria-label="رد على المكالمة"
              className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105"
            >
              {callType === 'video' ? <Video className="w-7 h-7" /> : <Phone className="w-7 h-7" />}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={isMicMuted ? 'إلغاء كتم الميكروفون' : 'كتم الميكروفون'}
              className={`w-13 h-13 rounded-full flex items-center justify-center transition-colors ${
                isMicMuted ? 'bg-amber-600 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {callType === 'video' && (
              <button
                type="button"
                onClick={toggleCamera}
                aria-label={isCamOff ? 'تشغيل الكاميرا' : 'إيقاف الكاميرا'}
                className={`w-13 h-13 rounded-full flex items-center justify-center transition-colors ${
                  isCamOff ? 'bg-amber-600 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {isCamOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            )}

            <div className="w-13 h-13 rounded-full bg-white/10 text-slate-300 flex items-center justify-center">
              <Volume2 className="w-5 h-5" />
            </div>

            <button
              type="button"
              onClick={() => void handleRejectOrHangup()}
              aria-label="إنهاء المكالمة"
              className="w-15 h-15 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
