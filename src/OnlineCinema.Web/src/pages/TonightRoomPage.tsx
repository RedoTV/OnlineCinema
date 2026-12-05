import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCopyToClipboard } from 'usehooks-ts';
import { Copy, Sparkle, Trash, Users } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTonightRoomHub } from '../hooks/useTonightRoomHub';
import { TonightMatchCard } from '../components/TonightMatchCard';
import { TonightCuratingStatus } from '../components/TonightCuratingStatus';
import { TonightArcadeSection } from '../components/TonightArcadeSection';

function hashRoomCode(code: string): number {
  let h = 202612;
  for (let i = 0; i < code.length; i++) {
    h = (Math.imul(h, 31) + code.charCodeAt(i)) >>> 0;
  }
  return Math.max(1000, h % 999999);
}

export function TonightRoomPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const resultsRef = useRef<HTMLElement | null>(null);

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [preferredGenres, setPreferredGenres] = useState<string[]>([]);
  const [excludedGenres, setExcludedGenres] = useState<string[]>([]);
  const [includeHistory, setIncludeHistory] = useState(Boolean(user));
  const [genreMatchMode, setGenreMatchMode] = useState<'all' | 'any'>('all');
  const [prompt, setPrompt] = useState('');
  const [useAi, setUseAi] = useState(true);

  const prevStatusRef = useRef<string>('idle');
  const [, copyToClipboard] = useCopyToClipboard();

  const statusQuery = useQuery({
    queryKey: ['tonight-status'],
    queryFn: () => cinemaApi.getTonightStatus(),
  });

  const roomQuery = useQuery({
    queryKey: ['tonight-room', code],
    queryFn: () => cinemaApi.getRoom(code!),
    enabled: Boolean(code),
    refetchInterval: (q) => (q.state.data?.selectionState?.status === 'selecting' ? 3000 : 10_000),
  });

  const filtersQuery = useQuery({
    queryKey: ['catalog-filters'],
    queryFn: () => cinemaApi.getFilters(),
  });

  const effectiveName = displayName.trim() || user?.displayName || 'Гость';
  const hub = useTonightRoomHub(code, effectiveName);

  const baseRoom = roomQuery.data;
  const liveRoom = hub.roomSnapshot && (!baseRoom || hub.roomSnapshot.participants.length >= baseRoom.participants.length)
    ? hub.roomSnapshot
    : baseRoom;
  const room = liveRoom ?? baseRoom;

  const hubSelection = hub.selectionState;
  const querySelection = baseRoom?.selectionState ?? null;
  const activeSelection = (() => {
    if (!hubSelection) return querySelection;
    if (!querySelection) return hubSelection;
    const hubTs = Date.parse(hubSelection.startedAt ?? '') || 0;
    const queryTs = Date.parse(querySelection.startedAt ?? '') || 0;
    if (hubTs > queryTs) return hubSelection;
    if (queryTs > hubTs) return querySelection;
    return querySelection.status === 'ready' ? querySelection : hubSelection;
  })();

  const selectionStatus = activeSelection?.status ?? 'idle';

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = selectionStatus;
    if (selectionStatus === 'ready' && prev !== 'ready') {
      void queryClient.invalidateQueries({ queryKey: ['tonight-room', code] });
    }
  }, [code, queryClient, selectionStatus]);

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
    mutationFn: () =>
      cinemaApi.recommendRoom(code!, {
        genreMatchMode,
        prompt: prompt.trim() || undefined,
        useAi,
        initiatedBy: effectiveName,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tonight-room', code] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const availableGenres = (filtersQuery.data?.localGenres ?? []).slice(0, 24).map((g) => g.name);
  const effectiveResults = activeSelection?.results?.length
    ? activeSelection.results
    : recommendMutation.data ?? [];
  const isSelectingNow = selectionStatus === 'selecting' || recommendMutation.isPending;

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

  const onlineNames = hub.presence.length > 0
    ? hub.presence.map((p) => p.playerName)
    : room.participants.map((p) => p.displayName);

  const stableSeed =
    activeSelection && activeSelection.gameSeed > 0
      ? activeSelection.gameSeed
      : hashRoomCode(room.code);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="surface-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)] tabular-nums">
            <span>Комната #{room.code}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal ${
                hub.connected ? 'bg-emerald-500/10 text-emerald-700' : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${hub.connected ? 'bg-emerald-500' : 'bg-stone-400'}`} />
              {hub.connected ? `Live · в сети: ${onlineNames.length}` : 'Синхронизация'}
            </span>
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

          <div className="space-y-3">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Пожелание для AI-куратора (необязательно): лёгкая комедия на компанию…"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs resize-none"
            />

            {statusQuery.data?.aiConfigured && (
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAi}
                  onChange={(e) => setUseAi(e.target.checked)}
                />
                Усилить подбор нейросетью ({statusQuery.data.aiModel ?? 'AI'})
              </label>
            )}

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
              disabled={isSelectingNow}
              onClick={() => recommendMutation.mutate()}
              className="btn-press w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60 cursor-pointer"
            >
              <Sparkle size={16} weight="fill" />
              {isSelectingNow ? 'Подбираем для компании…' : 'Подобрать для всей компании'}
            </button>
          </div>
        </div>
      </div>

      {isSelectingNow ? (
        <TonightCuratingStatus
          useAi={Boolean(statusQuery.data?.aiConfigured && useAi)}
          modelName={statusQuery.data?.aiModel}
          promptPreview={activeSelection?.prompt ?? (prompt.trim() || undefined)}
          startedBy={activeSelection?.startedBy ?? effectiveName}
        />
      ) : (
        effectiveResults.length > 0 && (
          <section ref={resultsRef} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-editorial text-2xl font-semibold">Общий выбор комнаты</h2>
                {activeSelection?.startedBy && (
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                    Запустил: {activeSelection.startedBy}
                  </span>
                )}
              </div>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                Вариантов: {effectiveResults.length}
              </span>
            </div>

            {genreMatchMode === 'all' &&
              effectiveResults.every((r) => r.isExactMatch === false) && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]">
                  Строгого пересечения интересов всех участников не нашлось — показаны наиболее близкие компромиссные варианты.
                </div>
              )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {effectiveResults.map((pick) => (
                <TonightMatchCard key={pick.title.localId ?? pick.title.titleRu} pick={pick} />
              ))}
            </div>
          </section>
        )
      )}

      <TonightArcadeSection
        roomCode={room.code}
        gameSeed={stableSeed}
        playerName={effectiveName}
        playerColor={hub.playerColor}
        rivals={hub.rivals}
        presence={hub.presence}
        onSendFlappyState={hub.sendFlappyState}
        onFlappyFinish={hub.notifyFlappyFinished}
        curatingBanner={{
          isPending: isSelectingNow,
          isReady: !isSelectingNow && effectiveResults.length > 0,
          readyCount: effectiveResults.length,
          startedBy: activeSelection?.startedBy,
          onExitToResults: () => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        }}
      />
    </div>
  );
}
