import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Copy, Plus, Sparkle, Trash, Users } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { TonightMatchCard } from '../components/TonightMatchCard';
import { TonightCuratingLoader } from '../components/TonightCuratingLoader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { useAuth } from '../context/AuthContext';
import type { TonightParticipant } from '../types/cinema';

const MOODS = [
  { id: '', label: 'Любое настроение' },
  { id: 'cozy', label: 'Уютно и легко' },
  { id: 'tense', label: 'Напряжённо и остро' },
  { id: 'mindbend', label: 'Загадки и фантастика' },
  { id: 'deep', label: 'Глубокая драма' },
  { id: 'action', label: 'Динамика и приключения' },
];

export function TonightPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tab, setTab] = useState<'solo' | 'room'>('solo');
  const [resultsReleased, setResultsReleased] = useState(true);
  const isPlayingMiniGameRef = useRef(false);

  const [mood, setMood] = useState('');
  const [kind, setKind] = useState('');
  const [maxRuntime, setMaxRuntime] = useState<string>('150');
  const [minRating, setMinRating] = useState<string>('7.0');
  const [excludeWatched, setExcludeWatched] = useState(true);
  const [genreMatchMode, setGenreMatchMode] = useState<'all' | 'any'>('all');
  const [freePrompt, setFreePrompt] = useState('');
  const [useAi, setUseAi] = useState(true);
  const [participants, setParticipants] = useState<TonightParticipant[]>([
    { name: 'Участник 1', preferredGenres: [], excludedGenres: [] },
  ]);

  // Room creation / join
  const [roomName, setRoomName] = useState('Вечер с друзьями');
  const [joinCode, setJoinCode] = useState('');

  const statusQuery = useQuery({
    queryKey: ['tonight-status'],
    queryFn: () => cinemaApi.getTonightStatus(),
  });

  const filtersQuery = useQuery({
    queryKey: ['catalog-filters'],
    queryFn: () => cinemaApi.getFilters(),
  });

  const mutation = useMutation({
    mutationFn: () =>
      cinemaApi.recommendTonight({
        mood: mood || undefined,
        kind: kind || undefined,
        maxRuntimeMinutes: maxRuntime ? Number(maxRuntime) : null,
        minRating: minRating ? Number(minRating) : null,
        excludeWatched,
        participants,
        genreMatchMode,
        prompt: freePrompt.trim() || undefined,
        useAi,
      }),
    onMutate: () => {
      isPlayingMiniGameRef.current = false;
      setResultsReleased(false);
    },
    onSuccess: () => {
      if (!isPlayingMiniGameRef.current) {
        setResultsReleased(true);
      }
    },
    onError: (e) => {
      setResultsReleased(true);
      toast.error(extractErrorMessage(e));
    },
  });

  const createRoomMutation = useMutation({
    mutationFn: () =>
      cinemaApi.createRoom({
        name: roomName.trim() || 'Вечерний кинозал',
        mood: mood || undefined,
        kind: kind || undefined,
        maxRuntimeMinutes: maxRuntime ? Number(maxRuntime) : null,
        minRating: minRating ? Number(minRating) : null,
        excludeWatched,
      }),
    onSuccess: (room) => {
      toast.success(`Комната ${room.code} создана`);
      navigate(`/tonight/room/${room.code}`);
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const availableGenres = (filtersQuery.data?.localGenres ?? []).slice(0, 24).map((g) => g.name);

  function addParticipant() {
    if (participants.length >= 5) return;
    setParticipants((prev) => [
      ...prev,
      { name: `Участник ${prev.length + 1}`, preferredGenres: [], excludedGenres: [] },
    ]);
  }

  function removeParticipant(idx: number) {
    if (participants.length <= 1) return;
    setParticipants((prev) => prev.filter((_, i) => i !== idx));
  }

  function cycleGenre(idx: number, genre: string) {
    setParticipants((prev) =>
      prev.map((p, i) => {
        if (i !== idx) return p;
        const isPref = p.preferredGenres.includes(genre);
        const isExcl = p.excludedGenres.includes(genre);
        if (!isPref && !isExcl) {
          return { ...p, preferredGenres: [...p.preferredGenres, genre] };
        }
        if (isPref) {
          return {
            ...p,
            preferredGenres: p.preferredGenres.filter((g) => g !== genre),
            excludedGenres: [...p.excludedGenres, genre],
          };
        }
        return {
          ...p,
          excludedGenres: p.excludedGenres.filter((g) => g !== genre),
        };
      }),
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Кино на вечер</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Быстрый индивидуальный подбор или совместная комната со ссылкой для друзей (до 5 участников).
          </p>
        </div>

        <SegmentedTabs
          value={tab}
          onChange={setTab}
          size="md"
          className="self-start"
          options={[
            { id: 'solo', label: 'Быстрый подбор' },
            { id: 'room', label: 'Совместная комната' },
          ]}
        />
      </div>

      {tab === 'room' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="surface-card p-6 space-y-4">
            <h2 className="font-editorial text-2xl font-semibold">Создать комнату</h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              После создания вы получите ссылку-приглашение: каждый сможет отметить любимые и исключённые жанры со своего устройства.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--ink-secondary)]">Название комнаты</span>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={createRoomMutation.isPending}
              onClick={() => createRoomMutation.mutate()}
              className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white cursor-pointer"
            >
              <Copy size={16} />
              {createRoomMutation.isPending ? 'Создаём…' : 'Создать и получить ссылку'}
            </button>
          </div>

          <div className="surface-card p-6 space-y-4">
            <h2 className="font-editorial text-2xl font-semibold">Войти по коду</h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Введите 8-символьный код комнаты, которую создал кто-то из компании.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (joinCode.trim()) navigate(`/tonight/room/${joinCode.trim().toLowerCase()}`);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Например: a1b2c3d4"
                aria-label="Код комнаты"
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white cursor-pointer"
              >
                Перейти
              </button>
            </form>
          </div>
        </div>
      ) : (
        <>
          <div className="surface-card p-6 space-y-6">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">Настроение</div>
              <div className="flex flex-wrap gap-2">
                {MOODS.map((m) => (
                  <button
                    key={m.id || 'any'}
                    type="button"
                    onClick={() => setMood(m.id)}
                    className={`btn-press rounded-xl px-3.5 py-2 text-xs font-medium border cursor-pointer ${
                      mood === m.id
                        ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                        : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">Формат</span>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Фильмы и сериалы</option>
                  <option value="movie">Только фильмы</option>
                  <option value="series">Только сериалы</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">Макс. длительность</span>
                <select
                  value={maxRuntime}
                  onChange={(e) => setMaxRuntime(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Без ограничения</option>
                  <option value="100">До 100 мин</option>
                  <option value="130">До 130 мин</option>
                  <option value="150">До 150 мин</option>
                  <option value="180">До 180 мин</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">Минимальный рейтинг</span>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Любой</option>
                  <option value="6.5">От 6.5</option>
                  <option value="7.0">От 7.0</option>
                  <option value="7.8">От 7.8</option>
                  <option value="8.2">От 8.2</option>
                </select>
              </label>
            </div>

            {/* AI Free-Text Curator */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    <span>AI-куратор</span>
                    {statusQuery.data?.aiConfigured && (
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-[var(--accent-hover)]">
                        Нейросеть активна{statusQuery.data.aiModel ? ` · ${statusQuery.data.aiModel}` : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Опишите атмосферу своими словами — куратор учтёт нюансы сюжета поверх жанров и оценок.
                  </p>
                </div>

                {statusQuery.data?.aiConfigured && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useAi}
                      onChange={(e) => setUseAi(e.target.checked)}
                    />
                    Усилить подбор нейросетью
                  </label>
                )}
              </div>

              <textarea
                rows={2}
                value={freePrompt}
                onChange={(e) => setFreePrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !mutation.isPending) {
                    e.preventDefault();
                    mutation.mutate();
                  }
                }}
                aria-label="Свободный запрос для AI-куратора"
                placeholder="Например: аниме про суперсильного героя или лёгкая фантастика о путешествиях во времени…"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm resize-y"
              />

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Аниме про суперсильного героя, побеждающего одним ударом',
                  'Уютное путешествие во времени с юмором',
                  'Напряжённый детектив с неожиданной развязкой',
                ].map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setFreePrompt(example)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Логика совпадения жанров
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Векторное сравнение вкусов с поддержкой строгого пересечения выбранных жанров.
                  </p>
                </div>

                <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] text-xs">
                  <button
                    type="button"
                    onClick={() => setGenreMatchMode('all')}
                    className={`rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                      genreMatchMode === 'all' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Все выбранные вместе (И)
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenreMatchMode('any')}
                    className={`rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                      genreMatchMode === 'any' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Умный компромисс (ИЛИ)
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  <Users size={15} /> Участники ({participants.length}/5)
                </div>
                {participants.length < 5 && (
                  <button
                    type="button"
                    onClick={addParticipant}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <Plus size={14} /> Добавить участника
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {participants.map((p, idx) => (
                  <div key={idx} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={p.name}
                        aria-label={`Имя участника ${idx + 1}`}
                        onChange={(e) =>
                          setParticipants((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                          )
                        }
                        className="bg-transparent text-sm font-medium text-[var(--ink-primary)] rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                      />
                      {participants.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeParticipant(idx)}
                          className="text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                          aria-label="Удалить участника"
                        >
                          <Trash size={15} />
                        </button>
                      )}
                    </div>

                    {availableGenres.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          Один клик — желаемый жанр, второй — исключить из подбора, третий — сбросить:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {availableGenres.map((g) => {
                            const isPref = p.preferredGenres.includes(g);
                            const isExcl = p.excludedGenres.includes(g);
                            return (
                              <button
                                key={g}
                                type="button"
                                onClick={() => cycleGenre(idx, g)}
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
                        {(p.preferredGenres.length > 0 || p.excludedGenres.length > 0) && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--ink-secondary)]">
                            {p.preferredGenres.length > 0 && (
                              <span>
                                Хочу: <strong className="text-[var(--ink-primary)]">{p.preferredGenres.join(', ')}</strong>
                              </span>
                            )}
                            {p.excludedGenres.length > 0 && (
                              <span>
                                Исключить: <strong className="text-[var(--accent)]">{p.excludedGenres.join(', ')}</strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeWatched}
                  onChange={(e) => setExcludeWatched(e.target.checked)}
                />
                Исключить уже просмотренное
              </label>

              <button
                type="button"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate()}
                className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                <Sparkle size={16} weight="fill" />
                {mutation.isPending ? 'Подбираем…' : 'Подобрать варианты'}
              </button>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {mutation.isPending || (mutation.data && !resultsReleased) ? (
              <TonightCuratingLoader
                key="curating-loader"
                useAi={useAi && Boolean(statusQuery.data?.aiConfigured)}
                modelName={statusQuery.data?.aiModel}
                promptPreview={freePrompt.trim() || undefined}
                playerName={user?.displayName ?? participants[0]?.name}
                isReady={Boolean(!mutation.isPending && mutation.data)}
                readyCount={mutation.data?.length ?? 0}
                onViewResults={() => setResultsReleased(true)}
                onPlayingChange={(playing) => {
                  isPlayingMiniGameRef.current = playing;
                }}
              />
            ) : (
              mutation.data && (
                <motion.section
                  key="curating-results"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-editorial text-2xl font-semibold">
                        {mutation.data.length > 0 ? 'Подходящие варианты на вечер' : 'Совпадений не найдено'}
                      </h2>
                      {mutation.data.some((r) => r.usedAi) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-hover)]">
                          <Sparkle size={12} weight="fill" /> Подобрано AI-куратором
                        </span>
                      )}
                    </div>
                    {mutation.data.length > 0 && (
                      <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                        Найдено вариантов: {mutation.data.length}
                      </span>
                    )}
                  </div>

                  {useAi &&
                    freePrompt.trim().length > 0 &&
                    statusQuery.data?.aiConfigured &&
                    !mutation.data.some((r) => r.usedAi) && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
                        Нейросеть не успела ответить или выбранная модель недоступна — показан локальный подбор. Проверьте модель в админке.
                      </div>
                    )}

                  {genreMatchMode === 'all' &&
                    mutation.data.length > 0 &&
                    mutation.data.every((r) => r.isExactMatch === false) && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]">
                        Точного пересечения со всеми выбранными жанрами и ограничениями не нашлось — показаны наиболее близкие по векторному сходству варианты.
                      </div>
                    )}

                  {mutation.data.length === 0 ? (
                    <div className="surface-card p-6 text-sm text-[var(--ink-secondary)]">
                      Попробуйте ослабить ограничения по рейтингу, длительности или исключённым жанрам.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {mutation.data.map((pick, i) => (
                        <motion.div
                          key={pick.title.localId ?? pick.title.titleRu}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, delay: Math.min(i * 0.04, 0.24), ease: [0.23, 1, 0.32, 1] }}
                        >
                          <TonightMatchCard pick={pick} />
                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.section>
              )
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}
