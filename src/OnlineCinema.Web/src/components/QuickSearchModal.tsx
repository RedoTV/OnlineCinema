import { useEffect, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { MagnifyingGlass, X, ArrowRight, FilmSlate } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import type { TitleSummary } from '../types/cinema';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function QuickSearchModal({ open, onClose }: QuickSearchModalProps) {
  if (!open) return null;
  return <QuickSearchDialog onClose={onClose} />;
}

function QuickSearchDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [localItems, setLocalItems] = useState<TitleSummary[]>([]);
  const [kinoItems, setKinoItems] = useState<TitleSummary[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [materializingKey, setMaterializingKey] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await cinemaApi.liveSearch(trimmed);
        if (cancelled) return;
        setLocalItems(res.local.slice(0, 5));
        const localIds = new Set(res.local.map((l) => l.localId));
        setKinoItems(res.kinoApi.filter((k) => !k.localId || !localIds.has(k.localId)).slice(0, 6));
        setActiveIndex(0);
      } catch {
        if (cancelled) return;
        setLocalItems([]);
        setKinoItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const trimmedQuery = query.trim();
  const visibleLocal = trimmedQuery.length >= 2 ? localItems : [];
  const visibleKino = trimmedQuery.length >= 2 ? kinoItems : [];
  const combined = [...visibleLocal, ...visibleKino];

  async function selectItem(item: TitleSummary) {
    if (item.localId) {
      onClose();
      navigate(`/title/${item.localId}`);
      return;
    }
    const source = item.tmdbId ? 'tmdb' : item.kinopoiskId ? 'kinopoisk' : item.imdbId ? 'imdb' : null;
    const extId = item.tmdbId?.toString() ?? item.kinopoiskId?.toString() ?? item.imdbId ?? null;
    if (!source || !extId) return;

    const key = `${source}:${extId}`;
    setMaterializingKey(key);
    try {
      const detail = await cinemaApi.materializeTitle({ source, externalId: extId, kind: item.kind });
      onClose();
      navigate(`/title/${detail.id}`);
    } finally {
      setMaterializingKey(null);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown' && combined.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % combined.length);
    } else if (e.key === 'ArrowUp' && combined.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + combined.length) % combined.length);
    } else if (e.key === 'Enter' && combined[activeIndex]) {
      e.preventDefault();
      void selectItem(combined[activeIndex]);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 pt-16 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Быстрый поиск по каталогу"
    >
      <div
        className="modal-panel w-full max-w-2xl overflow-hidden rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <MagnifyingGlass size={20} className="text-[var(--ink-muted)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Название фильма, сериала или оригинал…"
            className="w-full bg-transparent text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          {loading && <span className="text-xs text-[var(--ink-muted)]">Поиск…</span>}
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть поиск"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-3">
          {query.trim().length < 2 && (
            <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
              Введите минимум 2 символа для поиска по нашему каталогу и базе Kino API.
            </div>
          )}

          {query.trim().length >= 2 && !loading && combined.length === 0 && (
            <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
              По запросу «{query}» ничего не найдено.
            </div>
          )}

          {visibleLocal.length > 0 && (
            <div className="mb-3">
              <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                В нашем каталоге
              </div>
              <div className="space-y-1">
                {visibleLocal.map((item, idx) => (
                  <SearchResultRow
                    key={`loc-${item.localId}`}
                    item={item}
                    active={activeIndex === idx}
                    busy={false}
                    onSelect={() => void selectItem(item)}
                  />
                ))}
              </div>
            </div>
          )}

          {visibleKino.length > 0 && (
            <div>
              <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Найдено в Kino API (откроется и сохранится в каталог)
              </div>
              <div className="space-y-1">
                {visibleKino.map((item, idx) => {
                  const globalIdx = visibleLocal.length + idx;
                  const key = `${item.tmdbId ?? ''}:${item.kinopoiskId ?? ''}:${item.imdbId ?? ''}`;
                  return (
                    <SearchResultRow
                      key={`kino-${key}-${idx}`}
                      item={item}
                      active={activeIndex === globalIdx}
                      busy={materializingKey !== null && key.includes(materializingKey.split(':')[1] ?? '')}
                      onSelect={() => void selectItem(item)}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs text-[var(--ink-muted)]">
          <span>↑↓ навигация · Enter открыть · Esc закрыть</span>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/catalog?q=${encodeURIComponent(query.trim())}`);
            }}
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
          >
            Все фильтры каталога <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SearchResultRow({
  item,
  active,
  busy,
  onSelect,
}: {
  item: TitleSummary;
  active: boolean;
  busy: boolean;
  onSelect: () => void;
}) {
  const rating = item.kinopoiskRating ?? item.imdbRating;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
        active ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]'
      }`}
    >
      <div className="h-12 w-8 shrink-0 overflow-hidden rounded-md bg-[var(--bg-muted)]">
        {item.posterUrl ? (
          <img src={item.posterUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--ink-muted)]">
            <FilmSlate size={16} />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-[var(--ink-primary)]">{item.titleRu}</div>
        <div className="truncate text-xs text-[var(--ink-muted)] tabular-nums">
          {item.kind === 'series' ? 'Сериал' : 'Фильм'}
          {item.releaseYear ? ` · ${item.releaseYear}` : ''}
          {item.titleOriginal ? ` · ${item.titleOriginal}` : ''}
        </div>
      </div>
      {busy ? (
        <span className="text-xs text-[var(--accent)]">Сохраняем…</span>
      ) : (
        rating !== null &&
        rating > 0 && (
          <span className="tabular-nums rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-xs font-semibold text-[var(--ink-secondary)]">
            {rating.toFixed(1)}
          </span>
        )
      )}
    </button>
  );
}
