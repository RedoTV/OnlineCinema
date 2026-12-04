import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MagnifyingGlass, Trash } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../../api/client';

type GenreSort = 'alpha' | 'most' | 'least';
type PeopleSort = 'alpha' | 'most';

export function AdminDirectoriesPanel() {
  const queryClient = useQueryClient();

  const [newGenre, setNewGenre] = useState('');
  const [genreSearch, setGenreSearch] = useState('');
  const [genreSort, setGenreSort] = useState<GenreSort>('alpha');

  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonEn, setNewPersonEn] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [debouncedPeopleQ, setDebouncedPeopleQ] = useState('');
  const [peopleSort, setPeopleSort] = useState<PeopleSort>('alpha');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPeopleQ(peopleSearch.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [peopleSearch]);

  const genresQuery = useQuery({
    queryKey: ['admin-genres'],
    queryFn: () => cinemaApi.adminGenres(),
  });

  const peopleQuery = useQuery({
    queryKey: ['admin-people', debouncedPeopleQ],
    queryFn: () => cinemaApi.adminPeople(debouncedPeopleQ || undefined),
  });

  const filteredGenres = useMemo(() => {
    const list = genresQuery.data ?? [];
    const term = genreSearch.trim().toLowerCase();
    const matched = term ? list.filter((g) => g.name.toLowerCase().includes(term)) : [...list];
    matched.sort((a, b) => {
      if (genreSort === 'most') return b.titlesCount - a.titlesCount || a.name.localeCompare(b.name, 'ru');
      if (genreSort === 'least') return a.titlesCount - b.titlesCount || a.name.localeCompare(b.name, 'ru');
      return a.name.localeCompare(b.name, 'ru');
    });
    return matched;
  }, [genresQuery.data, genreSearch, genreSort]);

  const sortedPeople = useMemo(() => {
    const list = [...(peopleQuery.data ?? [])];
    list.sort((a, b) => {
      if (peopleSort === 'most') return b.creditsCount - a.creditsCount || a.nameRu.localeCompare(b.nameRu, 'ru');
      return a.nameRu.localeCompare(b.nameRu, 'ru');
    });
    return list;
  }, [peopleQuery.data, peopleSort]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Genres Directory */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-semibold">Справочник жанров</h2>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
            {filteredGenres.length} из {genresQuery.data?.length ?? 0}
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newGenre.trim()) return;
            try {
              await cinemaApi.adminCreateGenre(newGenre);
              setNewGenre('');
              toast.success('Жанр добавлен');
              void queryClient.invalidateQueries({ queryKey: ['admin-genres'] });
            } catch (err) {
              toast.error(extractErrorMessage(err));
            }
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={newGenre}
            onChange={(e) => setNewGenre(e.target.value)}
            placeholder="Новый жанр…"
            aria-label="Новый жанр"
            className="flex-1 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="btn-press shrink-0 rounded-xl bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
          >
            Добавить
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          <label className="flex flex-1 min-w-[160px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
            <MagnifyingGlass size={14} className="text-[var(--ink-muted)] shrink-0" />
            <input
              type="text"
              value={genreSearch}
              onChange={(e) => setGenreSearch(e.target.value)}
              placeholder="Фильтр по жанрам…"
              aria-label="Фильтр по жанрам"
              className="w-full bg-transparent text-xs rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            />
          </label>
          <select
            value={genreSort}
            onChange={(e) => setGenreSort(e.target.value as GenreSort)}
            aria-label="Сортировка жанров"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            <option value="alpha">По алфавиту</option>
            <option value="most">Больше тайтлов</option>
            <option value="least">Меньше тайтлов</option>
          </select>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 overflow-hidden">
          <div className="admin-scroll max-h-[420px] overflow-y-auto divide-y divide-[var(--border-subtle)] pl-3 pr-2 py-1">
            {filteredGenres.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--ink-muted)]">Жанры не найдены.</div>
            ) : (
              filteredGenres.map((g) => (
                <div key={g.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="capitalize font-medium text-[var(--ink-primary)] truncate">{g.name}</span>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)] tabular-nums shrink-0">
                      {g.titlesCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Удалить жанр ${g.name}`}
                    onClick={async () => {
                      if (!window.confirm(`Удалить жанр «${g.name}»?`)) return;
                      try {
                        await cinemaApi.adminDeleteGenre(g.id);
                        toast.success('Жанр удалён');
                        void queryClient.invalidateQueries({ queryKey: ['admin-genres'] });
                      } catch (err) {
                        toast.error(extractErrorMessage(err));
                      }
                    }}
                    className="shrink-0 rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer transition-colors"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* People Directory */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-semibold">Справочник персон</h2>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
            {sortedPeople.length} показаны
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newPersonName.trim()) return;
            try {
              await cinemaApi.adminCreatePerson({ nameRu: newPersonName, nameEn: newPersonEn || null });
              setNewPersonName('');
              setNewPersonEn('');
              toast.success('Персона добавлена');
              void queryClient.invalidateQueries({ queryKey: ['admin-people'] });
            } catch (err) {
              toast.error(extractErrorMessage(err));
            }
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={newPersonName}
            onChange={(e) => setNewPersonName(e.target.value)}
            placeholder="Имя (RU)…"
            aria-label="Имя персоны по-русски"
            className="flex-1 min-w-[140px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
          />
          <input
            type="text"
            value={newPersonEn}
            onChange={(e) => setNewPersonEn(e.target.value)}
            placeholder="Имя (EN)"
            aria-label="Имя персоны на английском"
            className="flex-1 min-w-[140px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="btn-press shrink-0 rounded-xl bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
          >
            Добавить
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          <label className="flex flex-1 min-w-[160px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
            <MagnifyingGlass size={14} className="text-[var(--ink-muted)] shrink-0" />
            <input
              type="text"
              value={peopleSearch}
              onChange={(e) => setPeopleSearch(e.target.value)}
              placeholder="Поиск персоны по имени…"
              aria-label="Поиск персоны по имени"
              className="w-full bg-transparent text-xs rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            />
          </label>
          <select
            value={peopleSort}
            onChange={(e) => setPeopleSort(e.target.value as PeopleSort)}
            aria-label="Сортировка персон"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            <option value="alpha">По алфавиту</option>
            <option value="most">Больше работ</option>
          </select>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 overflow-hidden">
          <div className="admin-scroll max-h-[420px] overflow-y-auto divide-y divide-[var(--border-subtle)] pl-3 pr-2 py-1">
            {sortedPeople.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--ink-muted)]">Персоны не найдены.</div>
            ) : (
              sortedPeople.map((p) => {
                const showDistinctEn =
                  Boolean(p.nameEn) && p.nameEn!.trim().toLowerCase() !== p.nameRu.trim().toLowerCase();
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link to={`/person/${p.id}`} className="truncate font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]">
                        {p.nameRu}
                        {showDistinctEn && (
                          <span className="ml-1.5 font-normal text-[var(--ink-muted)]">({p.nameEn})</span>
                        )}
                      </Link>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)] tabular-nums shrink-0">
                        {p.creditsCount} раб.
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Удалить персону ${p.nameRu}`}
                      onClick={async () => {
                        if (!window.confirm(`Удалить персону «${p.nameRu}»?`)) return;
                        try {
                          await cinemaApi.adminDeletePerson(p.id);
                          toast.success('Персона удалена');
                          void queryClient.invalidateQueries({ queryKey: ['admin-people'] });
                        } catch (err) {
                          toast.error(extractErrorMessage(err));
                        }
                      }}
                      className="shrink-0 rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer transition-colors"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
