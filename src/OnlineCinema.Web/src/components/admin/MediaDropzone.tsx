import { useEffect, useState } from 'react';
import { useDropzone, type Accept } from 'react-dropzone';
import { CheckCircle, FilmStrip, Image as ImageIcon, Link as LinkIcon, UploadSimple, X } from '@phosphor-icons/react';

export interface MediaDropzoneProps {
  mode: 'image' | 'video';
  aspectClass?: string;
  label: string;
  hint: string;
  previewUrl?: string | null;
  statusLabel?: string | null;
  progress?: number | null;
  urlValue?: string;
  onUrlChange?: (next: string) => void;
  onFileSelected: (file: File) => void;
  onClearStaged?: () => void;
}

const IMAGE_ACCEPT: Accept = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
};

const VIDEO_ACCEPT: Accept = {
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
  'video/x-matroska': ['.mkv'],
  'video/webm': ['.webm'],
};

export function MediaDropzone({
  mode,
  aspectClass = 'aspect-[2/3]',
  label,
  hint,
  previewUrl,
  statusLabel,
  progress,
  urlValue,
  onUrlChange,
  onFileSelected,
  onClearStaged,
}: MediaDropzoneProps) {
  const [stagedFile, setStagedFile] = useState<{ name: string; sizeMb: string; objectUrl: string | null } | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);

  useEffect(() => {
    const objUrl = stagedFile?.objectUrl;
    return () => {
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [stagedFile?.objectUrl]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: mode === 'image' ? IMAGE_ACCEPT : VIDEO_ACCEPT,
    multiple: false,
    onDropAccepted: (files) => {
      const file = files[0];
      if (!file) return;
      const nextUrl = mode === 'image' ? URL.createObjectURL(file) : null;
      setStagedFile({
        name: file.name,
        sizeMb: (file.size / (1024 * 1024)).toFixed(1),
        objectUrl: nextUrl,
      });
      onFileSelected(file);
    },
  });

  const activeImageSrc = stagedFile?.objectUrl ?? previewUrl ?? null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ink-secondary)]">{label}</span>
        {onUrlChange && (
          <button
            type="button"
            onClick={() => setShowUrlInput((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <LinkIcon size={12} />
            {showUrlInput ? 'Скрыть URL' : 'По ссылке'}
          </button>
        )}
      </div>

      <div
        {...getRootProps()}
        className={`relative overflow-hidden rounded-xl border border-dashed p-3 text-center transition-colors cursor-pointer ${
          isDragActive
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-[var(--ink-secondary)]'
        }`}
      >
        <input {...getInputProps()} aria-label={label} />

        {mode === 'image' ? (
          <div className="flex items-center gap-3 text-left">
            <div className={`relative w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] ${aspectClass}`}>
              {activeImageSrc ? (
                <img src={activeImageSrc} alt={label} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[var(--ink-muted)]">
                  <ImageIcon size={20} />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
                <UploadSimple size={14} className="shrink-0 text-[var(--accent)]" />
                <span className="truncate">
                  {isDragActive ? 'Отпустите изображение…' : stagedFile ? stagedFile.name : 'Перетащите файл или выберите'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug">{hint}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-left py-1">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
              <FilmStrip size={20} />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ink-primary)]">
                <span className="truncate">
                  {isDragActive
                    ? 'Отпустите видеофайл…'
                    : stagedFile
                      ? `${stagedFile.name} (${stagedFile.sizeMb} МБ)`
                      : 'Перетащите MP4 / MKV / MOV или нажмите для выбора'}
                </span>
                {statusLabel && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--rating-kp)] border border-[var(--border-subtle)]">
                    <CheckCircle size={11} weight="fill" />
                    {statusLabel}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug">{hint}</p>
            </div>
          </div>
        )}

        {progress != null && progress >= 0 && progress < 100 && (
          <div className="mt-2.5 space-y-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div className="h-full bg-[var(--accent)] transition-[width] duration-150" style={{ width: `${progress}%` }} />
            </div>
            <div className="text-right text-[10px] font-medium text-[var(--ink-muted)] tabular-nums">
              Загрузка: {progress}%
            </div>
          </div>
        )}
      </div>

      {stagedFile && onClearStaged && (
        <button
          type="button"
          onClick={() => {
            setStagedFile(null);
            onClearStaged();
          }}
          className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
        >
          <X size={11} /> Отменить выбранный файл
        </button>
      )}

      {showUrlInput && onUrlChange && (
        <input
          type="url"
          value={urlValue ?? ''}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://..."
          aria-label={`URL для «${label}»`}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--border-strong)]"
        />
      )}
    </div>
  );
}
