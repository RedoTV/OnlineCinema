import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { User } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { TitleCard } from '../components/TitleCard';

export function PersonPage() {
  const { id } = useParams();
  const personId = Number(id);

  const query = useQuery({
    queryKey: ['person', personId],
    queryFn: () => cinemaApi.getPerson(personId),
    enabled: Number.isFinite(personId) && personId > 0,
  });

  if (query.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 animate-pulse space-y-6">
        <div className="h-32 w-64 rounded-2xl bg-[var(--bg-subtle)]" />
      </div>
    );
  }

  const person = query.data;
  if (!person) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-3">
        <h1 className="font-editorial text-2xl font-semibold">Персона не найдена</h1>
        <Link to="/catalog" className="text-sm text-[var(--accent)] hover:underline">
          В каталог
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-10">
      <div className="surface-card p-6 sm:p-8 flex flex-col sm:flex-row gap-6 items-start">
        <div className="h-44 w-32 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          {person.photoUrl ? (
            <img src={person.photoUrl} alt={person.nameRu} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--ink-muted)]">
              <User size={36} />
            </div>
          )}
        </div>
        <div className="space-y-2">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">{person.nameRu}</h1>
          {person.nameEn && <p className="text-sm text-[var(--ink-muted)]">{person.nameEn}</p>}
          {person.birthDate && (
            <p className="text-xs text-[var(--ink-secondary)] tabular-nums">Дата рождения: {person.birthDate}</p>
          )}
          {person.bio && <p className="pt-2 text-sm text-[var(--ink-secondary)] max-w-2xl">{person.bio}</p>}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-editorial text-2xl font-semibold">Фильмография</h2>
        {person.filmography.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">Список работ пока пуст.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
            {person.filmography.map((item, idx) => (
              <TitleCard
                key={`film-${item.localId ?? item.tmdbId ?? item.kinopoiskId ?? idx}`}
                item={item}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
