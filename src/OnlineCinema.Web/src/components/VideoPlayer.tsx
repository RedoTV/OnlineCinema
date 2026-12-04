import { useEffect, useRef } from 'react';
import Hls from 'hls.js';

interface VideoPlayerProps {
  src: string;
  isHls?: boolean;
  poster?: string | null;
  initialTimeSeconds?: number;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
}

export function VideoPlayer({ src, isHls, poster, initialTimeSeconds = 0, onProgress }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef<number>(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    const useHls = Boolean(isHls || src.includes('.m3u8'));

    if (useHls && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (initialTimeSeconds > 5 && video.duration && initialTimeSeconds < video.duration - 10) {
          video.currentTime = initialTimeSeconds;
        }
      });
    } else {
      video.src = src;
      const onLoaded = () => {
        if (initialTimeSeconds > 5 && video.duration && initialTimeSeconds < video.duration - 10) {
          video.currentTime = initialTimeSeconds;
        }
      };
      video.addEventListener('loadedmetadata', onLoaded, { once: true });
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [src, isHls, initialTimeSeconds]);

  function handleTimeUpdate() {
    const video = videoRef.current;
    if (!video || !onProgress || !video.duration) return;
    const now = Math.floor(video.currentTime);
    if (now > 0 && Math.abs(now - lastSavedRef.current) >= 10) {
      lastSavedRef.current = now;
      onProgress(now, Math.floor(video.duration));
    }
  }

  return (
    <div className="overflow-hidden rounded-xl bg-[var(--cinema-stage)] border border-black/15">
      <video
        ref={videoRef}
        controls
        playsInline
        poster={poster ?? undefined}
        onTimeUpdate={handleTimeUpdate}
        className="aspect-video w-full bg-[var(--cinema-stage)]"
      />
    </div>
  );
}
