import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DownloadSimple, MagnifyingGlass } from '@phosphor-icons/react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { cinemaApi } from '../../api/client';
import { PosterImage } from '../PosterImage';
import { formatRuDate } from '../../utils/date';

interface AnalyticsOverviewPayload {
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
  viewsTimeline: { date: string; views: number; uniqueUsers: number }[];
  playbackEngagement: {
    activeWatchers: number;
    activeSessions: number;
    totalWatchedMinutes: number;
    libraryStatusBreakdown: { status: string; label: string; count: number }[];
  };
  catalogHealth: {
    publishedCount: number;
    draftCount: number;
    withLocalVideoCount: number;
    withKinopoiskIdCount: number;
    articlesCount: number;
    activeRoomsCount: number;
  };
  topWatchedTitles: {
    id: number;
    titleRu: string;
    kind: string;
    releaseYear: number | null;
    posterUrl: string | null;
    kinopoiskRating: number | null;
    totalViews: number;
    periodViews: number;
    activeSessions: number;
  }[];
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
    periodViews: number;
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

type GenreMetric = 'titlesCount' | 'views' | 'avgRating';

export function AdminAnalyticsDashboard() {
  const [days, setDays] = useState(30);
  const [genreMetric, setGenreMetric] = useState<GenreMetric>('views');
  const [tableKind, setTableKind] = useState<'' | 'movie' | 'series'>('');
  const [tableSearch, setTableSearch] = useState('');
  const [tableSort, setTableSort] = useState<'views' | 'rating' | 'year'>('views');

  const query = useQuery<AnalyticsOverviewPayload>({
    queryKey: ['analytics-overview', days],
    queryFn: () => cinemaApi.getAnalyticsOverview(days),
  });

  const data = query.data;

  const filteredTable = useMemo(() => {
    if (!data) return [];
    const term = tableSearch.trim().toLowerCase();
    const rows = data.catalogTable.filter((r) => {
      if (tableKind && r.kind !== tableKind) return false;
      if (term && !r.titleRu.toLowerCase().includes(term)) return false;
      return true;
    });

    rows.sort((a, b) => {
      if (tableSort === 'year') return (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
      if (tableSort === 'rating') {
        const ra = a.kinopoiskRating ?? a.imdbRating ?? a.localRatingAvg;
        const rb = b.kinopoiskRating ?? b.imdbRating ?? b.localRatingAvg;
        return rb - ra;
      }
      return b.totalViews - a.totalViews;
    });
    return rows.slice(0, 40);
  }, [data, tableKind, tableSearch, tableSort]);

  function exportCsv() {
    if (!data) return;
    const headers = ['ID', 'Название', 'Тип', 'Год', 'Источник', 'КП', 'IMDb', 'Наша оценка', 'Просмотры за период', 'Всего просмотров'];
    const lines = data.catalogTable.map((r) =>
      [
        r.id,
        `"${r.titleRu.replace(/"/g, '""')}"`,
        r.kind,
        r.releaseYear ?? '',
        r.source,
        r.kinopoiskRating ?? '',
        r.imdbRating ?? '',
        r.localRatingCount > 0 ? r.localRatingAvg : '',
        r.periodViews,
        r.totalViews,
      ].join(','),
    );
    const csv = '\uFEFF' + [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kinoteka-analytics-${days || 'all'}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (query.isLoading || !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="surface-card h-24 bg-[var(--bg-subtle)]" />
          ))}
        </div>
        <div className="surface-card h-72 bg-[var(--bg-subtle)]" />
      </div>
    );
  }

  const maxTopViews = Math.max(1, ...data.topWatchedTitles.map((t) => t.totalViews));
  const totalLibCount = Math.max(1, data.playbackEngagement.libraryStatusBreakdown.reduce((a, b) => a + b.count, 0));

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-2xl font-semibold">Аналитика и телеметрия</h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Динамика просмотров, вовлечённость плеера, здоровье каталога и статистика аудитории.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]">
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

          <button
            type="button"
            onClick={exportCsv}
            className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <DownloadSimple size={15} />
            Экспорт CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="surface-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Каталог (опубл. / черновики)</div>
          <div className="text-2xl font-semibold text-[var(--ink-primary)]">
            {data.catalogHealth.publishedCount}{' '}
            <span className="text-sm font-normal text-[var(--ink-muted)]">/ {data.catalogHealth.draftCount}</span>
          </div>
          <div className="text-xs text-[var(--ink-secondary)]">
            {data.summary.moviesCount} фильмов · {data.summary.seriesCount} сериалов
          </div>
        </div>

        <div className="surface-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Просмотры карточек</div>
          <div className="text-2xl font-semibold text-[var(--ink-primary)]">{data.summary.totalViews}</div>
          <div className="text-xs text-[var(--ink-secondary)]">За выбранный период: {data.summary.periodViews}</div>
        </div>

        <div className="surface-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Активность плеера</div>
          <div className="text-2xl font-semibold text-[var(--ink-primary)]">
            {data.playbackEngagement.totalWatchedMinutes} мин
          </div>
          <div className="text-xs text-[var(--ink-secondary)]">
            Сессий: {data.playbackEngagement.activeSessions} · Зрителей: {data.playbackEngagement.activeWatchers}
          </div>
        </div>

        <div className="surface-card p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Оценки и отзывы</div>
          <div className="text-2xl font-semibold text-[var(--ink-primary)]">{data.summary.ratingsCount}</div>
          <div className="text-xs text-[var(--ink-secondary)]">
            Отзывов: {data.summary.commentsCount} · Пользователей: {data.summary.usersCount}
          </div>
        </div>
      </div>

      {/* Views Timeline + Top Watched */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-editorial text-xl font-semibold">Динамика просмотров по дням</h3>
            <span className="text-xs text-[var(--ink-muted)] tabular-nums">
              {data.viewsTimeline.length} дн.
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.viewsTimeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#c83e2b" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#c83e2b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,19,17,0.08)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => formatRuDate(String(d), 'd MMM')}
                  tick={{ fontSize: 11, fill: '#847e76' }}
                  minTickGap={20}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#847e76' }} />
                <Tooltip
                  labelFormatter={(d) => formatRuDate(String(d), 'd MMMM yyyy')}
                  contentStyle={{ backgroundColor: '#ffffff', borderColor: 'rgba(20,19,17,0.12)', borderRadius: 10, fontSize: 12 }}
                />
                <Area
                  type="monotone"
                  dataKey="views"
                  name="Просмотры"
                  stroke="#c83e2b"
                  strokeWidth={2}
                  fill="url(#viewsFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Watched Leaderboard */}
        <div className="lg:col-span-5 surface-card p-5 space-y-4">
          <h3 className="font-editorial text-xl font-semibold">Топ просмотров в каталоге</h3>
          <div className="space-y-3">
            {data.topWatchedTitles.map((t, idx) => {
              const pct = Math.max(4, Math.round((t.totalViews / maxTopViews) * 100));
              return (
                <div key={t.id} className="flex items-center gap-3 text-xs">
                  <span className="w-4 shrink-0 text-[var(--ink-muted)] font-semibold tabular-nums">{idx + 1}.</span>
                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-[var(--bg-subtle)]">
                    <PosterImage src={t.posterUrl} alt={t.titleRu} title={t.titleRu} kind={t.kind === 'series' ? 'series' : 'movie'} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/admin?edit=${t.id}`} className="truncate font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]">
                        {t.titleRu}
                      </Link>
                      <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-primary)]">{t.totalViews}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Interactive Genre Explorer + Library Funnel & Catalog Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-editorial text-xl font-semibold">Разрез по жанрам</h3>
            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] text-xs">
              {[
                { id: 'views', label: 'Просмотры' },
                { id: 'titlesCount', label: 'Тайтлы' },
                { id: 'avgRating', label: 'Ср. рейтинг' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setGenreMetric(m.id as GenreMetric)}
                  className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                    genreMetric === m.id ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.genreBreakdown.slice(0, 10)} layout="vertical" margin={{ left: 16, right: 16, top: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,19,17,0.08)" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#847e76' }} />
                <YAxis dataKey="genre" type="category" width={105} tick={{ fontSize: 12, fill: '#141311' }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderColor: 'rgba(20,19,17,0.12)', borderRadius: 10, fontSize: 12 }}
                />
                <Bar
                  dataKey={genreMetric}
                  name={genreMetric === 'views' ? 'Просмотры' : genreMetric === 'titlesCount' ? 'Тайтлов' : 'Ср. рейтинг'}
                  fill={genreMetric === 'views' ? '#c83e2b' : '#141311'}
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="surface-card p-5 space-y-3">
            <h3 className="font-editorial text-xl font-semibold">Списки зрителей и покрытие базы</h3>
            <div className="space-y-2.5 text-xs tabular-nums">
              {data.playbackEngagement.libraryStatusBreakdown.map((st) => {
                const pct = Math.round((st.count / totalLibCount) * 100);
                return (
                  <div key={st.status} className="space-y-1">
                    <div className="flex justify-between text-[var(--ink-secondary)]">
                      <span>{st.label}</span>
                      <span className="font-semibold text-[var(--ink-primary)]">{st.count}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div className="h-full bg-[var(--ink-primary)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[var(--border-subtle)] text-xs tabular-nums">
              <div className="rounded-lg bg-[var(--bg-canvas)] px-3 py-2">
                <div className="text-[var(--ink-muted)]">С Kinopoisk ID</div>
                <div className="font-semibold text-[var(--ink-primary)] mt-0.5">{data.catalogHealth.withKinopoiskIdCount}</div>
              </div>
              <div className="rounded-lg bg-[var(--bg-canvas)] px-3 py-2">
                <div className="text-[var(--ink-muted)]">С локальным видео</div>
                <div className="font-semibold text-[var(--ink-primary)] mt-0.5">{data.catalogHealth.withLocalVideoCount}</div>
              </div>
              <div className="rounded-lg bg-[var(--bg-canvas)] px-3 py-2">
                <div className="text-[var(--ink-muted)]">Статей в журнале</div>
                <div className="font-semibold text-[var(--ink-primary)] mt-0.5">{data.catalogHealth.articlesCount}</div>
              </div>
              <div className="rounded-lg bg-[var(--bg-canvas)] px-3 py-2">
                <div className="text-[var(--ink-muted)]">Комнат подбора</div>
                <div className="font-semibold text-[var(--ink-primary)] mt-0.5">{data.catalogHealth.activeRoomsCount}</div>
              </div>
            </div>
          </div>

          <div className="surface-card p-5 space-y-3">
            <h3 className="font-editorial text-xl font-semibold">Распределение оценок (1–10)</h3>
            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.ratingHistogram} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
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
        </div>
      </div>

      {/* Activity + Filterable Catalog Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 surface-card p-5 space-y-3">
          <h3 className="font-editorial text-xl font-semibold">Лента активности</h3>
          {data.activity.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">Активность зрителей появится после первых оценок и отзывов.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] max-h-96 overflow-y-auto pr-1">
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
            <h3 className="font-editorial text-xl font-semibold">Таблица просмотров и оценок</h3>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs focus-within:border-[var(--accent)]">
                <MagnifyingGlass size={14} className="text-[var(--ink-muted)]" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Фильтр по названию…"
                  aria-label="Фильтр таблицы по названию"
                  className="bg-transparent"
                />
              </label>
              <select
                value={tableKind}
                onChange={(e) => setTableKind(e.target.value as '' | 'movie' | 'series')}
                aria-label="Фильтр по типу"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="">Все типы</option>
                <option value="movie">Фильмы</option>
                <option value="series">Сериалы</option>
              </select>
              <select
                value={tableSort}
                onChange={(e) => setTableSort(e.target.value as 'views' | 'rating' | 'year')}
                aria-label="Сортировка таблицы"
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
                      <Link to={`/admin?edit=${row.id}`} className="text-[var(--ink-primary)] hover:text-[var(--accent)]">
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
    </div>
  );
}
