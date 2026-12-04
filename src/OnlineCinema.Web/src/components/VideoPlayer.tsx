import '@videojs/react/i18n/locales/ru/register';
import { useEffect, useRef } from 'react';
import { I18nProvider } from '@videojs/react/i18n';
import { Video, VideoPlayer as VjsVideoPlayer, VideoSkin, usePlayer } from '@videojs/react/video';
import { HlsJsVideo } from '@videojs/react/media/hlsjs-video';
import { YouTubeVideo } from '@videojs/react/media/youtube-video';
import { FastForward, SkipForward } from '@phosphor-icons/react';
import { PosterImage } from './PosterImage';
import type { SkipMarkers } from '../types/cinema';

export interface CinemaVideoPlayerProps {
  src?: string | null;
  youtubeId?: string | null;
  isHls?: boolean;
  title?: string;
  poster?: string | null;
  initialTimeSeconds?: number;
  skipMarkers?: SkipMarkers | null;
  onNextEpisode?: (() => void) | null;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
}

export function VideoPlayer(props: CinemaVideoPlayerProps) {
  const sourceKey = `${props.youtubeId ?? ''}::${props.src ?? ''}`;
  if (!props.src && !props.youtubeId) return null;

  return <VideoPlayerInner key={sourceKey} {...props} />;
}

function VideoPlayerInner({
  src,
  youtubeId,
  isHls,
  title,
  poster,
  initialTimeSeconds = 0,
  skipMarkers,
  onNextEpisode,
  onProgress,
}: CinemaVideoPlayerProps) {
  const useYoutube = Boolean(youtubeId);
  const useHls = !useYoutube && Boolean(isHls || src?.includes('.m3u8'));

  return (
    <I18nProvider locale="ru">
      <div className="relative overflow-hidden rounded-xl bg-[var(--cinema-stage)] border border-black/15">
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
            {useYoutube && youtubeId ? (
              <YouTubeVideo
                src={`https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`}
                playsInline
              />
            ) : useHls && src ? (
              <HlsJsVideo src={src} playsInline />
            ) : src ? (
              <Video src={src} playsInline />
            ) : null}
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
  const seek = usePlayer((s) => s.seek);

  const restoredRef = useRef(false);
  const lastSavedRef = useRef(0);

  useEffect(() => {
    if (
      !restoredRef.current &&
      initialTimeSeconds > 5 &&
      duration > 0 &&
      initialTimeSeconds < duration - 10
    ) {
      restoredRef.current = true;
      void seek(initialTimeSeconds);
    }
  }, [initialTimeSeconds, duration, seek]);

  useEffect(() => {
    const sec = Math.floor(currentTime);
    const dur = Math.floor(duration);
    if (onProgress && dur > 0 && sec > 0 && Math.abs(sec - lastSavedRef.current) >= 10) {
      lastSavedRef.current = sec;
      onProgress(sec, dur);
    }
  }, [currentTime, duration, onProgress]);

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
