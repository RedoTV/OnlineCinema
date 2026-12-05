import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, BookmarkSimple, CaretLeft, CaretRight, Check, Play, Sparkle } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TitleCard } from '../components/TitleCard';
import { PosterImage } from '../components/PosterImage';
import { ContinueWatchingCard } from '../components/ContinueWatchingCard';
import type { TitleSummary } from '../types/cinema';

const CATEGORY_LABELS: Record<string, string> = {
  editorial: 'Редакция',
  news: 'Новости',
  review: 'Рецензии',
  selection: 'Гиды и подборки',
};

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export function HomePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const homeQuery = useQuery({
    queryKey: ['home-featured'],
    queryFn: () => cinemaApi.getFeaturedHome(),
  });

  const personalizedQuery = useQuery({
    queryKey: ['home-personalized'],
    queryFn: () => cinemaApi.getPersonalized(),
    enabled: Boolean(user),
  });

  const topMoviesQuery = useQuery({
    queryKey: ['collection', 'top250-movies', 1],
    queryFn: () => cinemaApi.getCollection('top250-movies', 1, 12),
  });

  const popularTvQuery = useQuery({
    queryKey: ['collection', 'popular-tv', 1],
    queryFn: () => cinemaApi.getCollection('popular-tv', 1, 12),
  });

  const articlesQuery = useQuery({
    queryKey: ['home-articles'],
    queryFn: () => cinemaApi.getArticles({ page: 1, pageSize: 3 }),
  });

  const continueQuery = useQuery({
    queryKey: ['continue-watching'],
    queryFn: () => cinemaApi.getContinueWatching(),
    enabled: Boolean(user),
  });

  const rawSpotlights = homeQuery.data?.spotlights ?? [];
  const spotlights: TitleSummary[] =
    rawSpotlights.length > 0
      ? rawSpotlights
      : homeQuery.data?.spotlight
        ? [homeQuery.data.spotlight]
        : (topMoviesQuery.data?.items ?? []).slice(0, 5);

  const catalogItems = homeQuery.data?.catalog ?? [];
  const personalizedItems = personalizedQuery.data ?? [];
  const continueItems = continueQuery.data ?? [];
  const articles = articlesQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-14 space-y-14">
      {/* Full-Bleed Animated Cinema Hero Carousel */}
      <section aria-label="Выбор редакции">
        {homeQuery.isLoading && spotlights.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--cinema-stage)] min-h-[440px] sm:min-h-[500px] animate-pulse" />
        ) : spotlights.length > 0 ? (
          <SpotlightHeroCarousel items={spotlights} />
        ) : (
          <div className="surface-card p-8 text-center space-y-3">
            <h1 className="font-editorial text-3xl font-semibold">Добро пожаловать в Ракурс</h1>
            <p className="text-sm text-[var(--ink-secondary)] max-w-xl mx-auto">
              Каталог синхронизируется с Kino API или ожидает наполнения в админ-панели.
            </p>
            <div className="pt-2 flex justify-center gap-3">
              <Link
                to="/catalog"
                className="btn-press rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Открыть каталог
              </Link>
              <Link
                to="/collections"
                className="btn-press rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink-primary)]"
              >
                Подборки Kino API
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Continue Watching */}
      {user && continueItems.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.08 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          className="space-y-4"
        >
          <div className="flex items-baseline justify-between">
            <h2 className="font-editorial text-2xl font-semibold">Продолжить просмотр</h2>
            <Link to="/library" className="text-sm font-medium text-[var(--accent)] hover:underline">
              Вся медиатека
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {continueItems.slice(0, 4).map((c) => (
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
        </motion.section>
      )}

      {/* Personalized */}
      {user && personalizedItems.length > 0 && (
        <ShelfSection
          title="Подобрано для вас"
          subtitle="На основе ваших любимых жанров и высоких оценок"
          to="/library"
          items={personalizedItems.slice(0, 6)}
        />
      )}

      {/* Catalog Shelf */}
      {catalogItems.length > 0 && (
        <ShelfSection
          title="В нашем каталоге"
          subtitle="Популярное кино и сериалы из базы PostgreSQL и редакции"
          to="/catalog"
          items={catalogItems.slice(0, 12)}
        />
      )}

      {/* Top 250 Movies */}
      {topMoviesQuery.data && topMoviesQuery.data.items.length > 0 && (
        <ShelfSection
          title="Топ-250 фильмов"
          subtitle="Мировая классика из живого каталога Kino API"
          to="/collections?tab=top250-movies"
          items={topMoviesQuery.data.items.slice(0, 12)}
        />
      )}

      {/* Tonight Callout */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        className="surface-card flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-6 sm:p-8 bg-[var(--bg-surface)]"
      >
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Не знаете, что посмотреть вечером?</h2>
          <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed">
            Опишите настроение своими словами для AI-куратора, задайте строгие жанры вместе или соберите компанию в совместной комнате — подберём точные варианты с объяснением.
          </p>
        </div>
        <Link
          to="/tonight"
          className="btn-press inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          <Sparkle size={18} weight="fill" />
          Подобрать кино на вечер
        </Link>
      </motion.section>

      {/* Popular TV */}
      {popularTvQuery.data && popularTvQuery.data.items.length > 0 && (
        <ShelfSection
          title="Популярные сериалы"
          subtitle="Сериалы с сезонами, эпизодами и оценками зрителей"
          to="/collections?tab=popular-tv"
          items={popularTvQuery.data.items.slice(0, 12)}
        />
      )}

      {/* Editorial Journal */}
      {articles.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.08 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          className="space-y-5"
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">Журнал Ракурса</h2>
              <p className="mt-0.5 text-sm text-[var(--ink-muted)]">Статьи, рецензии и тематические гиды</p>
            </div>
            <Link to="/news" className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent)] hover:underline">
              Все материалы <ArrowRight size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {articles.map((a) => (
              <Link
                key={a.id}
                to={`/news/${a.slug}`}
                className="surface-card group overflow-hidden flex flex-col hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="aspect-[16/9] bg-[var(--bg-subtle)] overflow-hidden">
                  <PosterImage
                    src={a.coverUrl}
                    alt={a.title}
                    title={a.title}
                    kind="article"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-4 space-y-2 flex-1">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--accent)]">
                    {CATEGORY_LABELS[a.category] ?? a.category}
                  </div>
                  <h3 className="font-editorial text-lg font-semibold leading-snug">{a.title}</h3>
                  {a.summary && <p className="text-xs text-[var(--ink-secondary)] line-clamp-2">{a.summary}</p>}
                </div>
              </Link>
            ))}
          </div>
        </motion.section>
      )}
    </div>
  );
}

function SpotlightHeroCarousel({ items }: { items: TitleSummary[] }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const prefersReduced = useReducedMotion();

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [savingPlanId, setSavingPlanId] = useState<number | null>(null);
  const [plannedMap, setPlannedMap] = useState<Record<number, boolean>>({});

  const safeIdx = activeIndex % items.length;
  const item = items[safeIdx];

  useEffect(() => {
    if (items.length <= 1 || paused || prefersReduced) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [items.length, paused, prefersReduced]);

  const rating = item.kinopoiskRating ?? item.imdbRating ?? (item.localRatingCount > 0 ? item.localRatingAvg : null);
  const heroBg = item.backdropUrl ?? item.posterUrl;
  const isPlanned = item.localId
    ? (plannedMap[item.localId] ?? item.myStatus === 'Planned')
    : false;

  async function resolveTitleId(target: TitleSummary): Promise<number | null> {
    if (target.localId) return target.localId;
    const source = target.tmdbId ? 'tmdb' : target.kinopoiskId ? 'kinopoisk' : target.imdbId ? 'imdb' : null;
    const extId = target.tmdbId?.toString() ?? target.kinopoiskId?.toString() ?? target.imdbId ?? null;
    if (!source || !extId) return null;
    const detail = await cinemaApi.materializeTitle({ source, externalId: extId, kind: target.kind });
    return detail.id;
  }

  async function handleWatchClick() {
    if (item.localId) {
      navigate(`/title/${item.localId}`);
      return;
    }
    setOpeningId(item.tmdbId ?? -1);
    try {
      const id = await resolveTitleId(item);
      if (id) navigate(`/title/${id}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setOpeningId(null);
    }
  }

  async function handlePlanClick() {
    if (!user) {
      toast('Войдите в аккаунт, чтобы добавлять фильмы в медиатеку');
      navigate('/login');
      return;
    }
    try {
      const targetId = await resolveTitleId(item);
      if (!targetId) return;
      setSavingPlanId(targetId);
      if (isPlanned) {
        await cinemaApi.removeStatus(targetId);
        setPlannedMap((prev) => ({ ...prev, [targetId]: false }));
        toast('Удалено из «В планах»');
      } else {
        await cinemaApi.setStatus(targetId, 'Planned');
        setPlannedMap((prev) => ({ ...prev, [targetId]: true }));
        toast.success('Добавлено в «В планах»');
      }
      void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingPlanId(null);
    }
  }

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--cinema-stage)] text-white shadow-sm"
    >
      {/* Full-Bleed Animated Backdrop Layer */}
      <div className="relative min-h-[430px] sm:min-h-[490px] lg:min-h-[530px] flex flex-col justify-between">
        <AnimatePresence mode="sync" initial={false}>
          <motion.div
            key={`hero-bg-${item.localId ?? item.tmdbId ?? safeIdx}`}
            initial={{ opacity: 0, scale: prefersReduced ? 1 : 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="absolute inset-0"
          >
            {heroBg && (
              <PosterImage
                src={heroBg}
                fallbackSrc={item.posterUrl}
                alt={item.titleRu}
                title={item.titleRu}
                subtitle={item.titleOriginal}
                year={item.releaseYear}
                kind={item.kind}
                eager
                className="h-full w-full object-cover object-center"
              />
            )}
          </motion.div>
        </AnimatePresence>

        {/* Directional Dark Editorial Scrim for Crisp Typography Contrast */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(95deg, rgba(13, 13, 15, 0.94) 0%, rgba(13, 13, 15, 0.78) 45%, rgba(13, 13, 15, 0.25) 100%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'linear-gradient(180deg, rgba(13, 13, 15, 0.15) 0%, rgba(13, 13, 15, 0.9) 100%)',
          }}
        />

        {/* Top Bar: Editorial Kicker + Prev/Next Controls */}
        <div className="relative z-10 flex items-center justify-between px-6 pt-5 sm:px-10 sm:pt-7">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-white/85 backdrop-blur-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            Выбор редакции Ракурса
          </span>

          {items.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Предыдущий слайд"
                onClick={() => setActiveIndex((prev) => (prev - 1 + items.length) % items.length)}
                className="btn-press rounded-full border border-white/20 bg-black/40 p-2 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <CaretLeft size={15} />
              </button>
              <button
                type="button"
                aria-label="Следующий слайд"
                onClick={() => setActiveIndex((prev) => (prev + 1) % items.length)}
                className="btn-press rounded-full border border-white/20 bg-black/40 p-2 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <CaretRight size={15} />
              </button>
            </div>
          )}
        </div>

        {/* Center Editorial Content */}
        <div className="relative z-10 px-6 py-6 sm:px-10 lg:py-8 max-w-3xl">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`hero-copy-${item.localId ?? item.tmdbId ?? safeIdx}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-white/80 tabular-nums">
                <span className="rounded-md bg-white/15 px-2.5 py-0.5 text-white">
                  {item.kind === 'series' ? 'Сериал' : 'Фильм'}
                </span>
                {item.releaseYear && <span>{item.releaseYear}</span>}
                {item.runtimeMinutes && (
                  <>
                    <span>·</span>
                    <span>{item.runtimeMinutes} мин</span>
                  </>
                )}
                {item.genres.slice(0, 3).map((g) => (
                  <span key={g} className="text-white/70">
                    · {g}
                  </span>
                ))}
              </div>

              <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-white leading-[1.08]">
                {item.titleRu}
              </h1>

              {item.titleOriginal && <p className="text-sm text-white/65">{item.titleOriginal}</p>}

              {item.shortDescription && (
                <p className="text-[15px] sm:text-[16px] leading-relaxed text-white/85 max-w-[60ch] line-clamp-3">
                  {item.shortDescription}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={openingId !== null}
                  onClick={() => void handleWatchClick()}
                  className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  <Play size={16} weight="fill" />
                  Смотреть сейчас
                </button>

                <button
                  type="button"
                  disabled={savingPlanId !== null}
                  onClick={() => void handlePlanClick()}
                  className="btn-press inline-flex items-center gap-2 rounded-xl border border-white/25 bg-black/40 px-4 py-3 text-sm font-medium text-white hover:bg-white/15 cursor-pointer"
                >
                  {isPlanned ? <Check size={16} weight="bold" /> : <BookmarkSimple size={16} />}
                  {isPlanned ? 'В планах' : 'Буду смотреть'}
                </button>

                <div className="flex items-center gap-4 pl-2 text-sm tabular-nums">
                  {item.kinopoiskRating && (
                    <div>
                      <span className="text-white/60 text-[11px] block">Кинопоиск</span>
                      <span className="font-semibold text-[#5EE07E]">{item.kinopoiskRating.toFixed(1)}</span>
                    </div>
                  )}
                  {item.imdbRating && (
                    <div>
                      <span className="text-white/60 text-[11px] block">IMDb</span>
                      <span className="font-semibold text-white">{item.imdbRating.toFixed(1)}</span>
                    </div>
                  )}
                  {!item.kinopoiskRating && !item.imdbRating && rating && (
                    <div>
                      <span className="text-white/60 text-[11px] block">Рейтинг</span>
                      <span className="font-semibold text-white">{rating.toFixed(1)}</span>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Filmstrip Switcher */}
        {items.length > 1 && (
          <div className="relative z-10 border-t border-white/10 bg-black/45 px-4 py-3 sm:px-8 backdrop-blur-xs">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {items.map((slide, idx) => {
                const isActive = idx === safeIdx;
                return (
                  <button
                    key={`strip-${slide.localId ?? slide.tmdbId ?? idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`group relative flex items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors cursor-pointer ${
                      isActive ? 'bg-white/15 text-white' : 'text-white/65 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <div className="h-10 w-7 shrink-0 overflow-hidden rounded-md bg-white/10">
                      <PosterImage
                        src={slide.posterUrl}
                        fallbackSrc={slide.backdropUrl}
                        alt={slide.titleRu}
                        title={slide.titleRu}
                        kind={slide.kind}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{slide.titleRu}</div>
                      <div className="text-[10px] text-white/55 tabular-nums">
                        {slide.releaseYear ?? (slide.kind === 'series' ? 'Сериал' : 'Фильм')}
                      </div>
                    </div>
                    {isActive && (
                      <motion.span
                        layoutId="hero-strip-bar"
                        transition={{ duration: 0.25, ease: EASE_OUT }}
                        className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-[var(--accent)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ShelfSection({
  title,
  subtitle,
  to,
  items,
}: {
  title: string;
  subtitle: string;
  to: string;
  items: TitleSummary[];
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.28, ease: EASE_OUT }}
      className="space-y-5"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">{title}</h2>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">{subtitle}</p>
        </div>
        <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-[var(--accent)] hover:underline">
          Все <ArrowRight size={14} />
        </Link>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
        {items.map((item, idx) => (
          <TitleCard
            key={`${item.localId ?? 'k'}-${item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? idx}`}
            item={item}
          />
        ))}
      </div>
    </motion.section>
  );
}
