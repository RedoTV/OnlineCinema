import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCopyToClipboard } from 'usehooks-ts';
import { Copy, Sparkle, Trash, Users } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TonightMatchCard } from '../components/TonightMatchCard';
import { TonightCuratingLoader } from '../components/TonightCuratingLoader';
import { TonightGameLounge } from '../components/TonightGameLounge';

export function TonightRoomPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [preferredGenres, setPreferredGenres] = useState<string[]>([]);
  const [excludedGenres, setExcludedGenres] = useState<string[]>([]);
  const [includeHistory, setIncludeHistory] = useState(Boolean(user));
  const [genreMatchMode, setGenreMatchMode] = useState<'all' | 'any'>('all');
  const [showRoomGames, setShowRoomGames] = useState(false);
  const [, copyToClipboard] = useCopyToClipboard();

  const roomQuery = useQuery({
    queryKey: ['tonight-room', code],
    queryFn: () => cinemaApi.getRoom(code!),
    enabled: Boolean(code),
    refetchInterval: 8000,
  });

  const filtersQuery = useQuery({
    queryKey: ['catalog-filters'],
    queryFn: () => cinemaApi.getFilters(),
  });

  const joinMutation = useMutation({
    mutationFn: () =>
      cinemaApi.joinRoom(code!, {
        displayName: displayName.trim(),
        preferredGenres,
        excludedGenres,
        includeWatchHistory: includeHistory,
      }),
    onSuccess: () => {
      toast.success('Ваши пожелания сохранены в комнате');
      void queryClient.invalidateQueries({ queryKey: ['tonight-room', code] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const recommendMutation = useMutation({
    mutationFn: () => cinemaApi.recommendRoom(code!, genreMatchMode),
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const room = roomQuery.data;
  const availableGenres = (filtersQuery.data?.localGenres ?? []).slice(0, 24).map((g) => g.name);

  function cycleGenre(genre: string) {
    if (!preferredGenres.includes(genre) && !excludedGenres.includes(genre)) {
      setPreferredGenres((prev) => [...prev, genre]);
    } else if (preferredGenres.includes(genre)) {
      setPreferredGenres((prev) => prev.filter((g) => g !== genre));
      setExcludedGenres((prev) => [...prev, genre]);
    } else {
      setExcludedGenres((prev) => prev.filter((g) => g !== genre));
    }
  }

  async function copyLink() {
    await copyToClipboard(window.location.href);
    toast.success('Ссылка на комнату скопирована');
  }

  if (roomQuery.isLoading) {
    return <div className="mx-auto max-w-4xl px-4 py-12 text-sm text-[var(--ink-muted)]">Загрузка комнаты…</div>;
  }

  if (!room) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-3">
        <h1 className="font-editorial text-2xl font-semibold">Комната не найдена</h1>
        <Link to="/tonight" className="text-sm text-[var(--accent)] hover:underline">
          Создать новую комнату
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="surface-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)] tabular-nums">
            Комната #{room.code}
          </div>
          <h1 className="font-editorial text-3xl font-semibold mt-1">{room.name}</h1>
        </div>

        <button
          type="button"
          onClick={() => void copyLink()}
          className="btn-press inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium cursor-pointer"
        >
          <Copy size={15} /> Скопировать приглашение
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-card p-6 space-y-4">
          <h2 className="font-editorial text-xl font-semibold">Ваши пожелания</h2>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Имя участника</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Как вас подписать"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
          </label>

          <div className="space-y-2">
            <div className="text-[11px] text-[var(--ink-muted)]">
              Один клик — желаемый жанр, второй — исключить, третий — сбросить:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableGenres.map((g) => {
                const isPref = preferredGenres.includes(g);
                const isExcl = excludedGenres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => cycleGenre(g)}
                    className={`rounded-lg px-2.5 py-1 text-xs border cursor-pointer ${
                      isPref
                        ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                        : isExcl
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)] line-through'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {g.charAt(0).toUpperCase() + g.slice(1)}
                  </button>
                );
              })}
            </div>
          </div>

          {user && (
            <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={includeHistory}
                onChange={(e) => setIncludeHistory(e.target.checked)}
              />
              Учитывать мои оценки и просмотренное
            </label>
          )}

          <div>
            <button
              type="button"
              disabled={!displayName.trim() || joinMutation.isPending}
              onClick={() => joinMutation.mutate()}
              className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-40 cursor-pointer"
            >
              Сохранить мой голос
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 surface-card p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              <Users size={15} /> Участники ({room.participants.length}/5)
            </div>
            {room.participants.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">Пока никто не добавил голос. Заполните форму слева.</p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {room.participants.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-medium text-[var(--ink-primary)]">{p.displayName}</div>
                      <div className="text-[var(--ink-muted)]">
                        {p.preferredGenres.length > 0 ? p.preferredGenres.join(', ') : 'Любые жанры'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await cinemaApi.removeRoomParticipant(room.code, p.id);
                        void queryClient.invalidateQueries({ queryKey: ['tonight-room', code] });
                      }}
                      className="text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                      aria-label="Удалить участника"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="inline-flex w-full rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] text-[11px]">
              <button
                type="button"
                onClick={() => setGenreMatchMode('all')}
                className={`flex-1 rounded-lg px-2 py-1 font-medium cursor-pointer ${
                  genreMatchMode === 'all' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                }`}
              >
                Для всех сразу (И)
              </button>
              <button
                type="button"
                onClick={() => setGenreMatchMode('any')}
                className={`flex-1 rounded-lg px-2 py-1 font-medium cursor-pointer ${
                  genreMatchMode === 'any' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                }`}
              >
                Компромисс (ИЛИ)
              </button>
            </div>

            <button
              type="button"
              disabled={recommendMutation.isPending}
              onClick={() => recommendMutation.mutate()}
              className="btn-press w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white cursor-pointer"
            >
              <Sparkle size={16} weight="fill" />
              {recommendMutation.isPending ? 'Подбираем…' : 'Подобрать для всей компании'}
            </button>
          </div>
        </div>
      </div>

      {recommendMutation.isPending ? (
        <TonightCuratingLoader useAi={false} players={room.participants.map((p) => p.displayName)} />
      ) : (
        recommendMutation.data && (
          <section className="space-y-4">
            <h2 className="font-editorial text-2xl font-semibold">Общий выбор комнаты</h2>
            {genreMatchMode === 'all' &&
              recommendMutation.data.length > 0 &&
              recommendMutation.data.every((r) => r.isExactMatch === false) && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]">
                  Строгого пересечения интересов всех участников не нашлось — показаны наиболее близкие компромиссные варианты.
                </div>
              )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {recommendMutation.data.map((pick) => (
                <TonightMatchCard key={pick.title.localId ?? pick.title.titleRu} pick={pick} />
              ))}
            </div>
          </section>
        )
      )}

      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-semibold">Кино-игры для комнаты</h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Кооперативная дуэль и поимка кадра с именами участников этой комнаты.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRoomGames((prev) => !prev)}
            className="btn-press rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {showRoomGames ? 'Свернуть игры' : 'Играть компанией'}
          </button>
        </div>
        {showRoomGames && (
          <TonightGameLounge
            players={room.participants.map((p) => p.displayName)}
            compact
            allowQuickCoopToggle
          />
        )}
      </section>
    </div>
  );
}
