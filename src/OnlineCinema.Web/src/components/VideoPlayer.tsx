import '@videojs/react/i18n/locales/ru/register';
import { useEffect, useRef } from 'react';
import { findGestureCoordinator } from '@videojs/core/dom';
import { I18nProvider } from '@videojs/react/i18n';
import { Video, VideoPlayer as VjsVideoPlayer, VideoSkin, usePlayer } from '@videojs/react/video';
import { HlsJsVideo } from '@videojs/react/media/hlsjs-video';
import { FastForward, SkipForward } from '@phosphor-icons/react';
import { PosterImage } from './PosterImage';
import type { SkipMarkers } from '../types/cinema';

export interface CinemaVideoPlayerProps {
  src: string;
  isHls?: boolean;
  title?: string;
  poster?: string | null;
  initialTimeSeconds?: number;
  skipMarkers?: SkipMarkers | null;
  onNextEpisode?: (() => void) | null;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
}

export function VideoPlayer(props: CinemaVideoPlayerProps) {
  if (!props.src) return null;
  return <VideoPlayerInner key={props.src} {...props} />;
}

function VideoPlayerInner({
  src,
  isHls,
  title,
  poster,
  initialTimeSeconds = 0,
  skipMarkers,
  onNextEpisode,
  onProgress,
}: CinemaVideoPlayerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const useHls = Boolean(isHls || src.includes('.m3u8'));

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const patchGestures = () => {
      const skinEl = stage.querySelector<HTMLElement>('.video-skin');
      if (!skinEl) return false;
      const coordinator = findGestureCoordinator(skinEl);
      if (!coordinator) return false;
      for (const binding of coordinator.bindings) {
        // Desktop mouse double-click should toggle fullscreen everywhere instead of seeking ±10s.
        if (binding.action === 'seekStep') {
          binding.pointer = 'touch';
        }
      }
      return true;
    };

    if (!patchGestures()) {
      const timer = window.setTimeout(patchGestures, 80);
      return () => window.clearTimeout(timer);
    }
  }, [src]);

  return (
    <I18nProvider locale="ru">
      <div
        ref={stageRef}
        className="relative overflow-hidden rounded-xl bg-[var(--cinema-stage)] border border-black/15"
      >
        <VjsVideoPlayer title={title} poster={poster ?? undefined}>
          <VideoSkin
            className="aspect-video w-full"
            renderPoster={({ className }) =>
              poster ? (
                <PosterImage
                  src={poster}
                  alt={title ?? ''}
                  title={title}
                  eager
                  className={className ?? 'h-full w-full object-cover'}
                />
              ) : null
            }
          >
            {useHls ? (
              <HlsJsVideo src={src} playsInline />
            ) : (
              <Video src={src} playsInline />
            )}
          </VideoSkin>

          <PlayerRuntimeOverlay
            initialTimeSeconds={initialTimeSeconds}
            skipMarkers={skipMarkers}
            onNextEpisode={onNextEpisode}
            onProgress={onProgress}
          />
        </VjsVideoPlayer>
      </div>
    </I18nProvider>
  );
}

function PlayerRuntimeOverlay({
  initialTimeSeconds,
  skipMarkers,
  onNextEpisode,
  onProgress,
}: {
  initialTimeSeconds: number;
  skipMarkers?: SkipMarkers | null;
  onNextEpisode?: (() => void) | null;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
}) {
  const currentTime = usePlayer((s) => s.currentTime ?? 0);
  const duration = usePlayer((s) => s.duration ?? 0);
  const paused = usePlayer((s) => s.paused ?? true);
  const seek = usePlayer((s) => s.seek);

  const restoredRef = useRef(false);
  const lastSavedRef = useRef(0);
  const prevPausedRef = useRef(true);
  const latestTimeRef = useRef(0);
  const latestDurationRef = useRef(0);
  const onProgressRef = useRef(onProgress);

  useEffect(() => {
    latestTimeRef.current = currentTime;
    latestDurationRef.current = duration;
    onProgressRef.current = onProgress;
  }, [currentTime, duration, onProgress]);

  useEffect(() => {
    if (
      restoredRef.current ||
      initialTimeSeconds < 3 ||
      duration <= 0 ||
      initialTimeSeconds >= duration - 5
    ) {
      return;
    }

    restoredRef.current = true;
    lastSavedRef.current = Math.floor(initialTimeSeconds);
    void seek(initialTimeSeconds);

    const retryTimer = window.setTimeout(() => {
      if (latestTimeRef.current < initialTimeSeconds - 3) {
        void seek(initialTimeSeconds);
      }
    }, 400);

    return () => window.clearTimeout(retryTimer);
  }, [initialTimeSeconds, duration, seek]);

  useEffect(() => {
    const sec = Math.floor(currentTime);
    const dur = Math.floor(duration);
    if (onProgress && dur > 0 && sec >= 2 && Math.abs(sec - lastSavedRef.current) >= 5) {
      lastSavedRef.current = sec;
      onProgress(sec, dur);
    }
  }, [currentTime, duration, onProgress]);

  useEffect(() => {
    const wasPlaying = !prevPausedRef.current;
    prevPausedRef.current = paused;
    if (wasPlaying && paused) {
      const sec = Math.floor(latestTimeRef.current);
      const dur = Math.floor(latestDurationRef.current);
      if (onProgressRef.current && dur > 0 && sec >= 2 && Math.abs(sec - lastSavedRef.current) >= 1) {
        lastSavedRef.current = sec;
        onProgressRef.current(sec, dur);
      }
    }
  }, [paused]);

  useEffect(() => {
    const flush = () => {
      const sec = Math.floor(latestTimeRef.current);
      const dur = Math.floor(latestDurationRef.current);
      if (onProgressRef.current && dur > 0 && sec >= 2 && Math.abs(sec - lastSavedRef.current) >= 1) {
        lastSavedRef.current = sec;
        onProgressRef.current(sec, dur);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
  }, []);

  const showSkipIntro =
    Boolean(skipMarkers?.available && skipMarkers.introStart != null && skipMarkers.introEnd != null) &&
    currentTime >= (skipMarkers?.introStart ?? 0) &&
    currentTime < (skipMarkers?.introEnd ?? 0) - 1;

  const showNextEpisode =
    Boolean(onNextEpisode) &&
    ((skipMarkers?.creditsStart != null && currentTime >= skipMarkers.creditsStart) ||
      (duration > 60 && currentTime >= duration - 25));

  return (
    <>
      {showSkipIntro && skipMarkers?.introEnd != null && (
        <button
          type="button"
          onClick={() => void seek(skipMarkers.introEnd!)}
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
    </>
  );
}
