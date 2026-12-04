import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import { MagnifyingGlass, ShieldCheck, SignOut, Trash, UserCircle } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TitleCard } from '../components/TitleCard';
import { ContinueWatchingCard } from '../components/ContinueWatchingCard';
import { formatRuDate } from '../utils/date';
import type { LibraryStatus } from '../types/cinema';

const TABS: { id: string; label: string }[] = [
  { id: '', label: 'Вся медиатека' },
  { id: 'Watching', label: 'Смотрю' },
  { id: 'Planned', label: 'В планах' },
  { id: 'Completed', label: 'Просмотрено' },
  { id: 'Favorite', label: 'Избранное' },
  { id: 'Ratings', label: 'Мои оценки' },
  { id: 'profile', label: 'Профиль' },
];

const VALID_TABS = new Set(TABS.map((t) => t.id));

const STATUS_LABELS: { value: LibraryStatus; label: string }[] = [
  { value: 'Watching', label: 'Смотрю' },
  { value: 'Planned', label: 'В планах' },
  { value: 'Completed', label: 'Просмотрено' },
  { value: 'Favorite', label: 'Избранное' },
];

const ROLE_LABELS: Record<string, string> = {
  Admin: 'Администратор',
  Moderator: 'Модератор',
  User: 'Зритель',
};

export function LibraryPage() {
  const { user, refreshUser, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const rawTab = searchParams.get('tab') ?? '';
  const tab = VALID_TABS.has(rawTab) ? rawTab : '';

  const [kind, setKind] = useState<string>('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('updated');

  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const effectiveDisplayName = displayNameDraft ?? user?.displayName ?? '';

  const { ref: loadMoreRef, inView } = useInView({ rootMargin: '320px' });

  const libQuery = useInfiniteQuery({
    queryKey: ['user-library-full', tab === 'profile' ? '' : tab, kind, q, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      cinemaApi.getLibrary({
        status: tab && tab !== 'Ratings' && tab !== 'profile' ? tab : undefined,
        kind: kind || undefined,
        q: q.trim() || undefined,
        sort,
        page: pageParam,
        pageSize: 24,
      }),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (inView && tab !== 'profile' && tab !== 'Ratings' && libQuery.hasNextPage && !libQuery.isFetchingNextPage) {
      void libQuery.fetchNextPage();
    }
  }, [inView, tab, libQuery]);

  const profileMutation = useMutation({
    mutationFn: () => cinemaApi.updateProfile(effectiveDisplayName.trim()),
    onSuccess: async () => {
      await refreshUser();
      setDisplayNameDraft(null);
      toast.success('Имя профиля обновлено');
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const passwordMutation = useMutation({
    mutationFn: () => cinemaApi.changePassword({ currentPassword, newPassword }),
    onSuccess: (res) => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(res.message || 'Пароль успешно обновлён');
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="font-editorial text-3xl font-semibold">Личная медиатека</h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Войдите в аккаунт, чтобы вести списки «Смотрю», «В планах», «Просмотрено», ставить оценки и сохранять прогресс.
        </p>
        <Link to="/login" className="btn-press inline-block rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white">
          Войти
        </Link>
      </div>
    );
  }

  function selectTab(nextTab: string) {
    const next = new URLSearchParams(searchParams);
    if (nextTab) next.set('tab', nextTab);
    else next.delete('tab');
    setSearchParams(next, { replace: true });
  }

  const firstPage = libQuery.data?.pages[0];
  const stats = firstPage?.stats;
  const continueWatching = firstPage?.continueWatching ?? [];
  const items = libQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const ratings = firstPage?.ratings ?? [];

  async function changeStatus(titleId: number, status: LibraryStatus) {
    await cinemaApi.setStatus(titleId, status);
    toast.success('Статус обновлён');
    void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
  }

  async function removeFromLibrary(titleId: number) {
    await cinemaApi.removeStatus(titleId);
    toast('Удалено из списка');
    void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      {/* Compact Header with Inline Metrics */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="space-y-2">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Моя медиатека</h1>
          {stats ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-secondary)] tabular-nums">
              <span>В списках: <strong className="text-[var(--ink-primary)]">{stats.totalItems}</strong></span>
              <span>·</span>
              <span>Просмотрено: <strong className="text-[var(--ink-primary)]">{stats.completedCount}</strong></span>
              <span>·</span>
              <span>
                Оценок: <strong className="text-[var(--ink-primary)]">{stats.ratedCount}</strong>
                {stats.avgRating > 0 ? ` (ср. ${stats.avgRating.toFixed(1)})` : ''}
              </span>
              <span>·</span>
              <span>Время: <strong className="text-[var(--ink-primary)]">~{stats.estimatedHoursWatched} ч</strong></span>
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-secondary)]">
              Продолжение просмотра, ваши списки, оценки и настройки аккаунта.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => selectTab(tab === 'profile' ? '' : 'profile')}
            className={`btn-press inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium cursor-pointer ${
              tab === 'profile'
                ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <UserCircle size={15} />
            {user.displayName}
          </button>
          <Link
            to="/catalog"
            className="btn-press rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            Пополнить из каталога
          </Link>
        </div>
      </div>

      {/* Continue Watching — Primary Returning User Action */}
      {continueWatching.length > 0 && tab !== 'profile' && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold">Продолжить просмотр</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {continueWatching.map((c) => (
              <ContinueWatchingCard
                key={`${c.titleId}-${c.episodeId ?? 'm'}-${c.seasonNumber ?? 0}-${c.episodeNumber ?? 0}`}
                item={c}
                onRemove={(tid) => {
                  void cinemaApi.removeProgress(tid).then(() => {
                    void queryClient.invalidateQueries({ queryKey: ['continue-watching'] });
                    void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
                  });
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* Unified Tabs + Filter Bar */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.id || 'all'}
              type="button"
              onClick={() => selectTab(t.id)}
              className={`btn-press rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium border cursor-pointer ${
                tab === t.id
                  ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== 'Ratings' && tab !== 'profile' && (
          <div className="surface-card p-3.5 flex flex-wrap items-center gap-3">
            <label className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
              <MagnifyingGlass size={16} className="text-[var(--ink-muted)] shrink-0" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Поиск в моей медиатеке…"
                aria-label="Поиск в моей медиатеке"
                className="w-full bg-transparent text-sm"
              />
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              aria-label="Тип"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
            >
              <option value="">Фильмы и сериалы</option>
              <option value="movie">Только фильмы</option>
              <option value="series">Только сериалы</option>
            </select>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Сортировка"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
            >
              <option value="updated">По дате обновления</option>
              <option value="rating">По оценке</option>
              <option value="year">По году выхода</option>
              <option value="title">По алфавиту</option>
            </select>
          </div>
        )}
      </div>

      {/* Main View */}
      {tab === 'profile' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Identity + Library Summary */}
          <div className="lg:col-span-5 space-y-5">
            <div className="surface-card p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-12 w-12 shrink-0 rounded-full bg-[var(--ink-primary)] text-white flex items-center justify-center font-editorial text-xl font-semibold">
                    {(user.displayName || user.username).slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-editorial text-xl font-semibold truncate">{user.displayName}</h2>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-hover)]">
                        {ROLE_LABELS[user.role] ?? user.role}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-muted)] truncate">
                      @{user.username} · {user.email}
                    </p>
                    {user.createdAt && (
                      <p className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                        На платформе с {formatRuDate(user.createdAt)}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                {(user.role === 'Admin' || user.role === 'Moderator') && (
                  <Link
                    to="/admin"
                    className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-medium text-white"
                  >
                    <ShieldCheck size={14} />
                    Админ-панель
                  </Link>
                )}
                <Link
                  to="/tonight"
                  className="btn-press rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                >
                  Кино на вечер
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="btn-press ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <SignOut size={14} />
                  Выйти
                </button>
              </div>
            </div>

            {stats && (
              <div className="surface-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-editorial text-lg font-semibold">Сводка медиатеки</h3>
                  <span className="text-xs text-[var(--ink-muted)] tabular-nums">~{stats.estimatedHoursWatched} ч просмотра</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                  {[
                    { tabId: 'Watching', label: 'Смотрю', value: stats.watchingCount },
                    { tabId: 'Planned', label: 'В планах', value: stats.plannedCount },
                    { tabId: 'Completed', label: 'Просмотрено', value: stats.completedCount },
                    { tabId: 'Favorite', label: 'Избранное', value: stats.favoriteCount },
                  ].map((s) => (
                    <button
                      key={s.tabId}
                      type="button"
                      onClick={() => selectTab(s.tabId)}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <span className="text-[var(--ink-secondary)]">{s.label}</span>
                      <span className="font-semibold text-[var(--ink-primary)]">{s.value}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => selectTab('Ratings')}
                  className="w-full flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs tabular-nums hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <span className="text-[var(--ink-secondary)]">Мои оценки</span>
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {stats.ratedCount}
                    {stats.avgRating > 0 ? ` · средняя ${stats.avgRating.toFixed(1)}` : ''}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Profile Settings & Password */}
          <div className="lg:col-span-7 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (effectiveDisplayName.trim() && effectiveDisplayName.trim() !== user.displayName) {
                  profileMutation.mutate();
                }
              }}
              className="surface-card p-6 space-y-4"
            >
              <div>
                <h3 className="font-editorial text-lg font-semibold">Настройки профиля</h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Отображаемое имя используется в комментариях, оценках и комнатах подбора.
                </p>
              </div>
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">Отображаемое имя</span>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={effectiveDisplayName}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={
                      profileMutation.isPending ||
                      !effectiveDisplayName.trim() ||
                      effectiveDisplayName.trim() === user.displayName
                    }
                    className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs sm:text-sm font-medium text-white disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {profileMutation.isPending ? 'Сохраняем…' : 'Сохранить'}
                  </button>
                </div>
              </label>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newPassword.length < 6) {
                  toast.error('Новый пароль должен содержать не менее 6 символов.');
                  return;
                }
                if (newPassword !== confirmPassword) {
                  toast.error('Новые пароли не совпадают.');
                  return;
                }
                passwordMutation.mutate();
              }}
              className="surface-card p-6 space-y-4"
            >
              <div>
                <h3 className="font-editorial text-lg font-semibold">Безопасность и пароль</h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Смена пароля аккаунта (минимум 6 символов).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Текущий пароль</span>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Новый пароль</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Повторите пароль</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              {confirmPassword && newPassword !== confirmPassword && (
                <p className="text-xs text-[var(--accent)]">Пароли не совпадают.</p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    passwordMutation.isPending ||
                    !currentPassword ||
                    newPassword.length < 6 ||
                    newPassword !== confirmPassword
                  }
                  className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs sm:text-sm font-medium text-white disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                >
                  {passwordMutation.isPending ? 'Обновляем…' : 'Сменить пароль'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : libQuery.isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 animate-pulse">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : tab === 'Ratings' ? (
        ratings.length === 0 ? (
          <div className="surface-card p-10 text-center text-sm text-[var(--ink-muted)]">
            Вы пока не поставили ни одной оценки.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-7">
            {ratings.map((r) => (
              <div key={r.titleId} className="space-y-1.5">
                <TitleCard item={r.title} />
                <div className="text-xs font-semibold text-[var(--accent)] tabular-nums">
                  Ваша оценка: {r.score}/10
                </div>
              </div>
            ))}
          </div>
        )
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <p className="text-sm text-[var(--ink-secondary)]">В выбранном списке пока пусто — откройте любой фильм или сериал и добавьте его кнопкой «В библиотеку».</p>
          <Link to="/catalog" className="btn-press inline-block rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white">
            Перейти в каталог
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-7">
            {items.map((entry) => (
              <div key={entry.titleId} className="space-y-2">
                <TitleCard item={entry.title} />
                <div className="flex items-center gap-1.5">
                  <select
                    value={entry.status}
                    onChange={(e) => void changeStatus(entry.titleId, e.target.value as LibraryStatus)}
                    aria-label="Статус"
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--ink-secondary)]"
                  >
                    {STATUS_LABELS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void removeFromLibrary(entry.titleId)}
                    title="Убрать из списка"
                    aria-label="Убрать из списка"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <Trash size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div ref={loadMoreRef} className="py-4 flex justify-center">
            {libQuery.isFetchingNextPage && (
              <span className="text-sm text-[var(--ink-muted)]">Загружаем ещё…</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
