import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import { MagnifyingGlass, X, FilmSlate, ArrowRight, Compass, Sparkle, Newspaper } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import type { SuggestItem } from '../types/cinema';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function QuickSearchModal({ open, onClose }: QuickSearchModalProps) {
  if (!open) return null;
  return <QuickSearchPalette onClose={onClose} />;
}

function QuickSearchPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SuggestItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await cinemaApi.suggest(trimmed);
        if (!cancelled) setItems(res);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const visibleItems = query.trim().length >= 2 ? items : [];

  async function openSuggest(item: SuggestItem) {
    if (item.localId) {
      onClose();
      navigate(`/title/${item.localId}`);
      return;
    }
    const key = `${item.kind}:${item.tmdbId}`;
    setBusyId(key);
    try {
      const detail = await cinemaApi.materializeTitle({
        source: 'tmdb',
        externalId: String(item.tmdbId),
        kind: item.kind,
      });
      onClose();
      navigate(`/title/${detail.id}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 pt-16 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Командный поиск"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Command shouldFilter={false} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
          <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
            <MagnifyingGlass size={20} className="text-[var(--ink-muted)] shrink-0" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Поиск фильмов, сериалов и аниме…"
              className="w-full bg-transparent text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
            {loading && <span className="text-xs text-[var(--ink-muted)]">Поиск…</span>}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <Command.List className="max-h-[62vh] overflow-y-auto p-2.5">
            {query.trim().length < 2 ? (
              <Command.Group heading="Быстрые переходы" className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] px-2 py-1">
                <Command.Item
                  value="nav-catalog"
                  onSelect={() => {
                    onClose();
                    navigate('/catalog');
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Compass size={17} className="text-[var(--accent)]" />
                  Весь каталог (Kino API + редакция)
                </Command.Item>
                <Command.Item
                  value="nav-tonight"
                  onSelect={() => {
                    onClose();
                    navigate('/tonight');
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Sparkle size={17} className="text-[var(--accent)]" />
                  Кино на вечер и групповые комнаты
                </Command.Item>
                <Command.Item
                  value="nav-news"
                  onSelect={() => {
                    onClose();
                    navigate('/news');
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink-primary)] aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Newspaper size={17} className="text-[var(--accent)]" />
                  Журнал и рецензии
                </Command.Item>
              </Command.Group>
            ) : visibleItems.length === 0 && !loading ? (
              <Command.Empty className="py-10 text-center text-sm text-[var(--ink-muted)]">
                По запросу «{query}» ничего не найдено.
              </Command.Empty>
            ) : (
              <Command.Group heading="Результаты" className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] px-2">
                {visibleItems.map((item, idx) => {
                  const key = `${item.kind}:${item.tmdbId}:${item.localId ?? idx}`;
                  const busy = busyId === `${item.kind}:${item.tmdbId}`;
                  return (
                    <Command.Item
                      key={key}
                      value={key}
                      onSelect={() => void openSuggest(item)}
                      className="flex items-center gap-3 rounded-xl px-2.5 py-2 text-left aria-selected:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <div className="h-12 w-8 shrink-0 overflow-hidden rounded-md bg-[var(--bg-muted)]">
                        {item.posterUrl ? (
                          <img src={item.posterUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[var(--ink-muted)]">
                            <FilmSlate size={15} />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-[var(--ink-primary)]">{item.titleRu}</div>
                        <div className="truncate text-xs text-[var(--ink-muted)] tabular-nums">
                          {item.kind === 'series' ? 'Сериал' : 'Фильм'}
                          {item.year ? ` · ${item.year}` : ''}
                          {item.titleOriginal ? ` · ${item.titleOriginal}` : ''}
                        </div>
                      </div>
                      {busy ? (
                        <span className="text-xs text-[var(--accent)]">Открываем…</span>
                      ) : (
                        item.rating !== null &&
                        item.rating > 0 && (
                          <span className="tabular-nums rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-xs font-semibold text-[var(--ink-secondary)]">
                            {item.rating.toFixed(1)}
                          </span>
                        )
                      )}
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}
          </Command.List>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs text-[var(--ink-muted)]">
            <span>↑↓ выбор · Enter открыть · Esc закрыть</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(`/catalog?q=${encodeURIComponent(query.trim())}`);
              }}
              className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              Полный поиск в каталоге <ArrowRight size={13} />
            </button>
          </div>
        </Command>
      </div>
    </div>
  );
}
