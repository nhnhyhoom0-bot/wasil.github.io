import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { buildWaveformSeedBars, formatAudioDuration } from '../utils/audioRecorder';

interface VoiceMessagePlayerProps {
  messageId: string;
  src: string;
  durationLabel?: string;
  isMine: boolean;
}

const SPEEDS = [1, 1.5, 2] as const;

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  messageId,
  src,
  durationLabel,
  isMine,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);

  const bars = useMemo(() => buildWaveformSeedBars(messageId, 22), [messageId]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [src]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        audio.playbackRate = SPEEDS[speedIndex];
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIdx];
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    // Support RTL or LTR click ratio cleanly: left-to-right progress visual
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setCurrentTime(audio.currentTime);
  };

  const progress = duration > 0 && Number.isFinite(duration) ? Math.min(1, currentTime / duration) : 0;
  const activeBars = Math.round(progress * bars.length);

  const displayDuration = isPlaying || currentTime > 0
    ? formatAudioDuration(currentTime)
    : Number.isFinite(duration) && duration > 0
      ? formatAudioDuration(duration)
      : durationLabel || '0:00';

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[245px] py-0.5" dir="ltr">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
      />

      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={isPlaying ? 'إيقاف الرسالة الصوتية' : 'تشغيل الرسالة الصوتية'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          isMine
            ? 'bg-emerald-700 hover:bg-emerald-800 text-white dark:bg-emerald-400 dark:text-slate-950'
            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
        }`}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1">
        <div
          role="slider"
          aria-label="شريط تقدم الرسالة الصوتية"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 100)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleSeek}
          className="h-7 flex items-center gap-[2.5px] cursor-pointer"
        >
          {bars.map((height, idx) => {
            const played = idx < activeBars;
            return (
              <span
                key={idx}
                style={{ height: `${Math.round(height * 24)}px` }}
                className={`w-[3px] rounded-full transition-colors ${
                  played
                    ? isMine
                      ? 'bg-emerald-800 dark:bg-emerald-300'
                      : 'bg-emerald-700 dark:bg-emerald-400'
                    : isMine
                      ? 'bg-emerald-900/25 dark:bg-white/25'
                      : 'bg-slate-300 dark:bg-slate-600'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span>{displayDuration}</span>
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label="تغيير سرعة التشغيل"
            className="px-1.5 py-0.5 rounded-md bg-black/8 dark:bg-white/10 hover:bg-black/15 dark:hover:bg-white/20 text-[10px] font-semibold"
          >
            {SPEEDS[speedIndex]}x
          </button>
        </div>
      </div>
    </div>
  );
};
