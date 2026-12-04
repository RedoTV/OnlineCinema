import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TitleCard } from '../components/TitleCard';
import type { LibraryStatus } from '../types/cinema';

const TABS: { id: LibraryStatus | 'Ratings'; label: string }[] = [
  { id: 'Watching', label: 'Смотрю' },
  { id: 'Planned', label: 'В планах' },
  { id: 'Completed', label: 'Просмотрено' },
  { id: 'Favorite', label: 'Избранное' },
  { id: 'Ratings', label: 'Мои оценки' },
];

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<LibraryStatus | 'Ratings'>('Watching');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const libraryQuery = useQuery({
    queryKey: ['user-library'],
    queryFn: () => cinemaApi.getLibrary(),
    enabled: Boolean(user),
  });

  const profileMutation = useMutation({
    mutationFn: () => cinemaApi.updateProfile(displayName),
    onSuccess: async () => {
      await refreshUser();
      setSavedMsg('Имя профиля обновлено.');
    },
    onError: (e) => setSavedMsg(extractErrorMessage(e)),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="font-editorial text-2xl font-semibold">Личная библиотека</h1>
        <p className="text-sm text-[var(--ink-secondary)]">Войдите, чтобы видеть списки просмотра и оценки.</p>
        <Link to="/login" className="btn-press inline-block rounded-lg bg-[var(--ink-primary)] px-4 py-2 text-sm text-white">
          Войти
        </Link>
      </div>
    );
  }

  const items = libraryQuery.data?.items ?? [];
  const filtered = activeTab === 'Ratings' ? [] : items.filter((i) => i.status === activeTab);
  const ratings = libraryQuery.data?.ratings ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="surface-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="font-editorial text-3xl font-semibold">{user.displayName}</h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            @{user.username} · {user.email} · Роль: {user.role}
          </p>
          <Link to="/library" className="mt-2 inline-block text-xs font-medium text-[var(--accent)] hover:underline">
            Открыть полную библиотеку с фильтрами и статистикой →
          </Link>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            profileMutation.mutate();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Отображаемое имя"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={profileMutation.isPending}
            className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-sm font-medium text-white cursor-pointer"
          >
            Сохранить
          </button>
          {savedMsg && <span className="text-xs text-[var(--ink-secondary)]">{savedMsg}</span>}
        </form>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const count = t.id === 'Ratings' ? ratings.length : items.filter((i) => i.status === t.id).length;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`btn-press rounded-xl px-4 py-2 text-sm font-medium border cursor-pointer tabular-nums ${
                activeTab === t.id
                  ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {t.label} ({count})
            </button>
          );
        })}
      </div>

      {libraryQuery.isLoading ? (
        <div className="text-sm text-[var(--ink-muted)]">Загрузка библиотеки…</div>
      ) : activeTab === 'Ratings' ? (
        ratings.length === 0 ? (
          <div className="surface-card p-8 text-center text-sm text-[var(--ink-muted)]">Вы пока не оценили ни одного тайтла.</div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
            {ratings.map((r) => (
              <div key={r.titleId} className="space-y-1.5">
                <TitleCard item={r.title} />
                <div className="text-xs font-semibold text-[var(--accent)] tabular-nums">Ваша оценка: {r.score}/10</div>
              </div>
            ))}
          </div>
        )
      ) : filtered.length === 0 ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--ink-muted)]">В этом списке пока пусто.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
          {filtered.map((entry) => (
            <TitleCard key={entry.titleId} item={entry.title} />
          ))}
        </div>
      )}
    </div>
  );
}
