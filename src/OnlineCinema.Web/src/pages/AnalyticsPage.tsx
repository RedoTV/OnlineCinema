import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatRuDate } from '../utils/date';
import { MagnifyingGlass } from '@phosphor-icons/react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { cinemaApi } from '../api/client';

interface AnalyticsPayload {
  days: number;
  summary: {
    totalTitles: number;
    moviesCount: number;
    seriesCount: number;
    manualCount: number;
    kinoApiCount: number;
    usersCount: number;
    ratingsCount: number;
    commentsCount: number;
    totalViews: number;
    periodViews: number;
  };
  genreBreakdown: { genre: string; titlesCount: number; views: number; avgRating: number }[];
  ratingHistogram: { score: number; count: number }[];
  catalogTable: {
    id: number;
    kind: string;
    source: string;
    titleRu: string;
    releaseYear: number | null;
    kinopoiskRating: number | null;
    imdbRating: number | null;
    localRatingAvg: number;
    localRatingCount: number;
    totalViews: number;
  }[];
  activity: { type: string; actor: string; titleId: number; titleRu: string; detail: string; timestamp: string }[];
}

const PERIODS = [
  { days: 7, label: '7 дней' },
  { days: 30, label: '30 дней' },
  { days: 90, label: '90 дней' },
  { days: 0, label: 'Всё время' },
];

export function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [tableSearch, setTableSearch] = useState('');
  const [tableSort, setTableSort] = useState<'views' | 'rating' | 'year'>('views');

  const query = useQuery<AnalyticsPayload>({
    queryKey: ['analytics-overview', days],
    queryFn: () => cinemaApi.getAnalyticsOverview(days),
  });

  const data = query.data;

  const filteredTable = useMemo(() => {
    if (!data) return [];
    const term = tableSearch.trim().toLowerCase();
    const rows = term
      ? data.catalogTable.filter((r) => r.titleRu.toLowerCase().includes(term))
      : [...data.catalogTable];

    rows.sort((a, b) => {
      if (tableSort === 'year') return (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
      if (tableSort === 'rating') {
        const ra = a.kinopoiskRating ?? a.imdbRating ?? a.localRatingAvg;
        const rb = b.kinopoiskRating ?? b.imdbRating ?? b.localRatingAvg;
        return rb - ra;
      }
      return b.totalViews - a.totalViews;
    });
    return rows.slice(0, 30);
  }, [data, tableSearch, tableSort]);

  const splitChartData = data
    ? [
        { name: 'Фильмы', value: data.summary.moviesCount },
        { name: 'Сериалы', value: data.summary.seriesCount },
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Аналитика каталога</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Статистика базы PostgreSQL, распределение жанров, рейтинги и активность зрителей.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] self-start">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              onClick={() => setDays(p.days)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                days === p.days ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {query.isLoading || !data ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="surface-card h-24 bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
            <StatTile label="Тайтлов в базе" value={data.summary.totalTitles} sub={`${data.summary.moviesCount} фильмов · ${data.summary.seriesCount} сериалов`} />
            <StatTile label="Источники" value={`${data.summary.kinoApiCount} / ${data.summary.manualCount}`} sub="Kino API / добавлены вручную" />
            <StatTile label="Просмотры" value={data.summary.totalViews} sub={`За период: ${data.summary.periodViews}`} />
            <StatTile label="Оценки и отзывы" value={data.summary.ratingsCount} sub={`Отзывов: ${data.summary.commentsCount} · Юзеров: ${data.summary.usersCount}`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Genre BarChart */}
            <div className="lg:col-span-7 surface-card p-5 space-y-4">
              <h2 className="font-editorial text-xl font-semibold">Жанры в каталоге</h2>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.genreBreakdown.slice(0, 10)} layout="vertical" margin={{ left: 16, right: 16, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,19,17,0.08)" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#847e76' }} />
                    <YAxis dataKey="genre" type="category" width={100} tick={{ fontSize: 12, fill: '#141311' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', borderColor: 'rgba(20,19,17,0.12)', borderRadius: 10, fontSize: 12 }}
                    />
                    <Bar dataKey="titlesCount" name="Тайтлов" fill="#c83e2b" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Histogram & Split */}
            <div className="lg:col-span-5 space-y-6">
              <div className="surface-card p-5 space-y-3">
                <h2 className="font-editorial text-xl font-semibold">Оценки зрителей (1–10)</h2>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.ratingHistogram} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,19,17,0.08)" vertical={false} />
                      <XAxis dataKey="score" tick={{ fontSize: 11, fill: '#847e76' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#847e76' }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#ffffff', borderColor: 'rgba(20,19,17,0.12)', borderRadius: 10, fontSize: 12 }}
                      />
                      <Bar dataKey="count" name="Оценок" fill="#141311" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="surface-card p-5 space-y-3">
                <h2 className="font-editorial text-xl font-semibold">Структура каталога</h2>
                <div className="flex items-center gap-6">
                  <div className="h-32 w-32 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={splitChartData} dataKey="value" nameKey="name" innerRadius={32} outerRadius={54} paddingAngle={3}>
                          <Cell fill="#c83e2b" />
                          <Cell fill="#141311" />
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2 text-xs tabular-nums">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                      <span>Фильмы: <strong>{data.summary.moviesCount}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[var(--ink-primary)]" />
                      <span>Сериалы: <strong>{data.summary.seriesCount}</strong></span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Activity + Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 surface-card p-5 space-y-3">
              <h2 className="font-editorial text-xl font-semibold">Лента активности</h2>
              {data.activity.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">Активность зрителей появится после первых оценок и отзывов.</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] max-h-80 overflow-y-auto">
                  {data.activity.map((ev, i) => (
                    <div key={i} className="py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--ink-primary)]">{ev.actor}</span>
                        <span className="text-[var(--ink-muted)] tabular-nums">
                          {formatRuDate(ev.timestamp, 'd MMM yyyy')}
                        </span>
                      </div>
                      <div className="text-[var(--ink-secondary)]">
                        <Link to={`/title/${ev.titleId}`} className="font-medium text-[var(--accent)] hover:underline">
                          {ev.titleRu}
                        </Link>{' '}
                        — {ev.detail}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-8 surface-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-editorial text-xl font-semibold">Сводная таблица каталога</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs">
                    <MagnifyingGlass size={14} className="text-[var(--ink-muted)]" />
                    <input
                      type="text"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Фильтр по названию…"
                      className="bg-transparent focus:outline-none"
                    />
                  </label>
                  <select
                    value={tableSort}
                    onChange={(e) => setTableSort(e.target.value as 'views' | 'rating' | 'year')}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="views">По просмотрам</option>
                    <option value="rating">По рейтингу</option>
                    <option value="year">По году</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                      <th className="py-2.5 pr-4 font-medium">Название</th>
                      <th className="py-2.5 px-3 font-medium">Тип</th>
                      <th className="py-2.5 px-3 font-medium">Год</th>
                      <th className="py-2.5 px-3 font-medium">КП / IMDb</th>
                      <th className="py-2.5 px-3 font-medium">Наша</th>
                      <th className="py-2.5 pl-3 text-right font-medium">Просмотры</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredTable.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--bg-subtle)]/50">
                        <td className="py-2.5 pr-4 font-medium">
                          <Link to={`/title/${row.id}`} className="text-[var(--ink-primary)] hover:text-[var(--accent)]">
                            {row.titleRu}
                          </Link>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--ink-secondary)]">{row.kind === 'series' ? 'Сериал' : 'Фильм'}</td>
                        <td className="py-2.5 px-3 text-[var(--ink-secondary)]">{row.releaseYear ?? '—'}</td>
                        <td className="py-2.5 px-3">
                          {row.kinopoiskRating?.toFixed(1) ?? '—'} / {row.imdbRating?.toFixed(1) ?? '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.localRatingCount > 0 ? `${row.localRatingAvg.toFixed(1)} (${row.localRatingCount})` : '—'}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-medium">{row.totalViews}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function StatTile({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="surface-card p-4 space-y-1">
      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">{label}</div>
      <div className="text-2xl font-semibold text-[var(--ink-primary)]">{value}</div>
      <div className="text-xs text-[var(--ink-secondary)]">{sub}</div>
    </div>
  );
}
