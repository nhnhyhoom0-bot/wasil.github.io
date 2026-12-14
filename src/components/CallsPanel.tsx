import React from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import type { CallSession, CallType, ChatRoom, UserProfile } from '../types/models';
import { formatArabicTime } from '../utils/validation';
import { Avatar } from './Avatar';

interface CallsPanelProps {
  myProfile: UserProfile;
  calls: CallSession[];
  directChats: ChatRoom[];
  peerProfiles: Record<string, UserProfile>;
  onStartCall: (params: { chatId: string; type: CallType; callee: UserProfile }) => void;
}

export const CallsPanel: React.FC<CallsPanelProps> = ({
  myProfile,
  calls,
  directChats,
  peerProfiles,
  onStartCall,
}) => {
  const contacts = directChats
    .map((chat) => {
      const peerId = chat.participantIds.find((id) => id !== myProfile.uid) || '';
      const peer = peerProfiles[peerId];
      return peer ? { chatId: chat.id, peer } : null;
    })
    .filter((item): item is { chatId: string; peer: UserProfile } => Boolean(item));

  return (
    <div className="flex-1 overflow-y-auto bg-[#F7F8FA] dark:bg-[#0B141A] p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              المكالمات
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              مكالمات صوتية ومرئية فورية مع أصدقائك وسجل المكالمات الأخيرة.
            </p>
          </div>
        </div>

        {/* Quick Call Contacts */}
        <section className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            اتصال سريع بالأصدقاء
          </h2>

          {contacts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              أضف صديقاً باليوزر الشخصي أو افتح محادثة مباشرة للاتصال به صوتياً أو بالفيديو.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {contacts.map(({ chatId, peer }) => (
                <div key={peer.uid} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={peer.avatarUrl}
                      name={peer.displayName}
                      size="md"
                      isOnline={Boolean(peer.isOnline)}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {peer.displayName}
                      </p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                        @{peer.username}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartCall({ chatId, type: 'audio', callee: peer })}
                      aria-label={`مكالمة صوتية مع ${peer.displayName}`}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-4 h-4" />
                      <span className="hidden sm:inline">صوتية</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall({ chatId, type: 'video', callee: peer })}
                      aria-label={`مكالمة فيديو مع ${peer.displayName}`}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Video className="w-4 h-4" />
                      <span className="hidden sm:inline">فيديو</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Call History */}
        <section className="bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            سجل المكالمات الأخيرة
          </h2>

          {calls.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Phone className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                لا توجد مكالمات مسجلة بعد
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ستظهر هنا مكالماتك الصادرة والواردة بمجرد إجراء أول اتصال.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {calls.map((call) => {
                const isOutgoing = call.callerId === myProfile.uid;
                const peerUid = isOutgoing ? call.calleeId : call.callerId;
                const peerObj = peerProfiles[peerUid];
                const name = isOutgoing ? call.calleeName : call.callerName;
                const avatar = isOutgoing ? call.calleeAvatarUrl : call.callerAvatarUrl;
                const isMissed = !isOutgoing && (call.status === 'missed' || call.status === 'rejected');

                return (
                  <div key={call.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={avatar} name={name} size="md" />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isMissed
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {name}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {isMissed ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-red-500" />
                          ) : isOutgoing ? (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                          <span>
                            {call.type === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'} ·{' '}
                            {isOutgoing ? 'صادرة' : isMissed ? 'فائتة' : 'واردة'}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">{formatArabicTime(call.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    {peerObj && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({ chatId: call.chatId, type: call.type, callee: peerObj })
                        }
                        aria-label={`إعادة الاتصال بـ ${name}`}
                        className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0"
                      >
                        {call.type === 'video' ? (
                          <Video className="w-4 h-4" />
                        ) : (
                          <Phone className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
