import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import Plyr from 'plyr';
import { FastForward, SkipForward } from '@phosphor-icons/react';
import type { SkipMarkers } from '../types/cinema';

interface VideoPlayerProps {
  src: string;
  isHls?: boolean;
  poster?: string | null;
  initialTimeSeconds?: number;
  skipMarkers?: SkipMarkers | null;
  onNextEpisode?: (() => void) | null;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
}

export function VideoPlayer({
  src,
  isHls,
  poster,
  initialTimeSeconds = 0,
  skipMarkers,
  onNextEpisode,
  onProgress,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef<number>(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    let plyr: Plyr | null = null;
    const useHls = Boolean(isHls || src.includes('.m3u8'));

    const initPlyr = (qualities?: number[], onQualityChange?: (q: number) => void) => {
      plyr = new Plyr(video, {
        controls: [
          'play-large',
          'play',
          'progress',
          'current-time',
          'duration',
          'mute',
          'volume',
          'settings',
          'pip',
          'airplay',
          'fullscreen',
        ],
        settings: ['quality', 'speed'],
        speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 2] },
        quality: qualities && qualities.length > 0
          ? {
              default: qualities[0],
              options: qualities,
              forced: true,
              onChange: (q) => onQualityChange?.(q),
            }
          : undefined,
      });
    };

    if (useHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const heights = Array.from(new Set(hls!.levels.map((l) => l.height).filter((h) => h > 0))).sort((a, b) => b - a);
        initPlyr(heights, (selectedHeight) => {
          if (!hls) return;
          const idx = hls.levels.findIndex((l) => l.height === selectedHeight);
          hls.currentLevel = idx;
        });
        if (initialTimeSeconds > 5 && video.duration && initialTimeSeconds < video.duration - 10) {
          video.currentTime = initialTimeSeconds;
        }
      });
    } else {
      video.src = src;
      initPlyr();
      const onLoaded = () => {
        if (initialTimeSeconds > 5 && video.duration && initialTimeSeconds < video.duration - 10) {
          video.currentTime = initialTimeSeconds;
        }
      };
      video.addEventListener('loadedmetadata', onLoaded, { once: true });
    }

    const onTime = () => {
      setCurrentTime(video.currentTime);
      if (video.duration) setDuration(video.duration);
      const sec = Math.floor(video.currentTime);
      if (onProgress && video.duration && sec > 0 && Math.abs(sec - lastSavedRef.current) >= 10) {
        lastSavedRef.current = sec;
        onProgress(sec, Math.floor(video.duration));
      }
    };

    video.addEventListener('timeupdate', onTime);

    return () => {
      video.removeEventListener('timeupdate', onTime);
      plyr?.destroy();
      hls?.destroy();
      video.removeAttribute('src');
      video.load();
    };
  }, [src, isHls, initialTimeSeconds, onProgress]);

  const showSkipIntro =
    Boolean(skipMarkers?.available && skipMarkers.introStart != null && skipMarkers.introEnd != null) &&
    currentTime >= (skipMarkers?.introStart ?? 0) &&
    currentTime < (skipMarkers?.introEnd ?? 0) - 1;

  const showNextEpisode =
    Boolean(onNextEpisode) &&
    ((skipMarkers?.creditsStart != null && currentTime >= skipMarkers.creditsStart) ||
      (duration > 60 && currentTime >= duration - 25));

  return (
    <div className="relative overflow-hidden rounded-xl bg-[var(--cinema-stage)] border border-black/15">
      <video
        ref={videoRef}
        playsInline
        poster={poster ?? undefined}
        className="aspect-video w-full bg-[var(--cinema-stage)]"
      />

      {showSkipIntro && skipMarkers?.introEnd != null && (
        <button
          type="button"
          onClick={() => {
            if (videoRef.current && skipMarkers.introEnd != null) {
              videoRef.current.currentTime = skipMarkers.introEnd;
            }
          }}
          className="btn-press absolute bottom-16 right-4 z-20 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] shadow-md hover:bg-white cursor-pointer"
        >
          <FastForward size={14} weight="fill" />
          Пропустить заставку
        </button>
      )}

      {showNextEpisode && onNextEpisode && (
        <button
          type="button"
          onClick={onNextEpisode}
          className="btn-press absolute bottom-16 right-4 z-20 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-md hover:bg-[var(--accent-hover)] cursor-pointer"
        >
          <SkipForward size={14} weight="fill" />
          Следующая серия
        </button>
      )}
    </div>
  );
}
