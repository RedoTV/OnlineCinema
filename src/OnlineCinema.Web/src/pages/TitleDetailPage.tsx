import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowsClockwise,
  BookmarkSimple,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  Heart,
  PencilSimple,
  Play,
  Star,
  ThumbsUp,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { VideoPlayer } from '../components/VideoPlayer';
import { TitleCard } from '../components/TitleCard';
import { PosterImage } from '../components/PosterImage';
import { formatRuDate, formatTimecode } from '../utils/date';
import {
  formatActiveStreamTitle,
  formatOnlineLabel,
  isNonGenericEpisodeName,
} from '../utils/playbackLabels';
import type { CommentItem, LibraryStatus, OnlineChoice, OnlineMenu, TitleDetail } from '../types/cinema';

interface OnlineLevel {
  kind: string;
  label: string;
  items: OnlineChoice[];
  selectedCursor: string | null;
}

function getLevelLabel(kind: string, items: OnlineChoice[]): string {
  if (kind === 'voice') return 'Озвучка';
  if (kind === 'season') return 'Сезон';
  if (kind === 'episode') return 'Серия';
  if (kind === 'similar') return 'Вариант';
  return items.some((i) => i.playable) ? 'Потоки и серии' : 'Раздел';
}

const STATUS_OPTIONS: { value: LibraryStatus; label: string }[] = [
  { value: 'Watching', label: 'Смотрю' },
  { value: 'Planned', label: 'В планах' },
  { value: 'Completed', label: 'Просмотрено' },
  { value: 'Favorite', label: 'Избранное' },
];

export function TitleDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const titleId = Number(id);

  const titleQuery = useQuery({
    queryKey: ['title-detail', titleId],
    queryFn: () => cinemaApi.getTitle(titleId),
    enabled: Number.isFinite(titleId) && titleId > 0,
  });

  useEffect(() => {
    if (!titleId || !Number.isFinite(titleId)) return;
    void cinemaApi.recordView(titleId).catch(() => {});
  }, [titleId]);

  if (titleQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 animate-pulse space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-4 aspect-[2/3] rounded-2xl bg-[var(--bg-subtle)]" />
          <div className="md:col-span-8 space-y-4">
            <div className="h-10 w-2/3 rounded bg-[var(--bg-subtle)]" />
            <div className="h-6 w-1/3 rounded bg-[var(--bg-subtle)]" />
            <div className="h-32 w-full rounded bg-[var(--bg-subtle)]" />
          </div>
        </div>
      </div>
    );
  }

  const title = titleQuery.data;
  if (!title) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="font-editorial text-2xl font-semibold">Карточка не найдена</h1>
        <Link to="/catalog" className="text-sm font-medium text-[var(--accent)] hover:underline">
          Вернуться в каталог
        </Link>
      </div>
    );
  }

  const rawS = Number(searchParams.get('s'));
  const rawE = Number(searchParams.get('e'));
  const rawT = Number(searchParams.get('t'));
  const urlS = Number.isFinite(rawS) && rawS > 0 ? rawS : null;
  const urlE = Number.isFinite(rawE) && rawE > 0 ? rawE : null;
  const urlT = Number.isFinite(rawT) && rawT > 0 ? rawT : null;

  return (
    <TitleDetailContent
      key={`${title.id}-${urlS ?? 'n'}-${urlE ?? 'n'}-${urlT ?? 'n'}`}
      title={title}
      urlSeason={urlS}
      urlEpisode={urlE}
      urlTime={urlT}
    />
  );
}

function TitleDetailContent({
  title,
  urlSeason,
  urlEpisode,
  urlTime,
}: {
  title: TitleDetail;
  urlSeason: number | null;
  urlEpisode: number | null;
  urlTime: number | null;
}) {
  const titleId = title.id;
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const initialSeasonNum = urlSeason ?? title.myProgress?.seasonNumber ?? title.seasons[0]?.seasonNumber ?? null;
  const matchedInitSeason = title.seasons.find((s) => s.seasonNumber === initialSeasonNum) ?? title.seasons[0] ?? null;
  const initialEpisodeNum = urlEpisode ?? title.myProgress?.episodeNumber ?? null;
  const matchedInitEp =
    (initialEpisodeNum != null
      ? matchedInitSeason?.episodes.find((ep) => ep.episodeNumber === initialEpisodeNum)
      : undefined) ??
    (title.myProgress?.episodeId != null
      ? matchedInitSeason?.episodes.find((ep) => ep.id === title.myProgress?.episodeId)
      : undefined) ??
    matchedInitSeason?.episodes[0] ??
    null;

  const initialResumeTime = urlTime ?? title.myProgress?.positionSeconds ?? 0;

  const hasAnyLocalSeriesVideo =
    title.kind === 'series' &&
    title.seasons.some((s) => s.episodes.some((e) => Boolean(e.customHlsUrl || e.customVideoUrl)));
  const hasLocalMovieVideo = Boolean(title.customHlsUrl || title.customVideoUrl);
  const hasInitialLocal = title.kind === 'series' ? hasAnyLocalSeriesVideo : hasLocalMovieVideo;

  const [playerMode, setPlayerMode] = useState<'online' | 'local' | 'trailer'>(
    hasInitialLocal ? 'local' : 'online',
  );
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number | null>(matchedInitSeason?.seasonNumber ?? null);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(matchedInitEp?.id ?? null);

  const [resumeContext, setResumeContext] = useState({
    season: urlSeason ?? title.myProgress?.seasonNumber ?? null,
    episode: urlEpisode ?? title.myProgress?.episodeNumber ?? null,
    time: initialResumeTime,
    consumed: false,
  });

  const [onlineLoading, setOnlineLoading] = useState(!hasInitialLocal);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineVoices, setOnlineVoices] = useState<OnlineChoice[]>([]);
  const [activeVoiceCursor, setActiveVoiceCursor] = useState<string | null>(null);
  const [onlineLevels, setOnlineLevels] = useState<OnlineLevel[]>([]);
  const [activeStream, setActiveStream] = useState<{
    src: string;
    isHls: boolean;
    label: string;
    season?: number | null;
    episode?: number | null;
  } | null>(null);

  const autoLoadedRef = useRef(false);
  const lastCacheInvalidateRef = useRef(0);

  const [commentBody, setCommentBody] = useState('');
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [replyTo, setReplyTo] = useState<number | null>(null);

  const similarQuery = useQuery({
    queryKey: ['title-similar', titleId],
    queryFn: () => cinemaApi.getSimilar(titleId),
  });

  const commentsQuery = useQuery({
    queryKey: ['title-comments', titleId],
    queryFn: () => cinemaApi.getComments(titleId),
  });

  const activeSeason = title.seasons.find((s) => s.seasonNumber === selectedSeasonNum) ?? title.seasons[0] ?? null;
  const activeEpisode = activeSeason?.episodes.find((e) => e.id === selectedEpisodeId) ?? activeSeason?.episodes[0] ?? null;

  const skipSeasonNumber = playerMode === 'online' ? (activeStream?.season ?? activeSeason?.seasonNumber) : activeSeason?.seasonNumber;
  const skipEpisodeNumber = playerMode === 'online' ? (activeStream?.episode ?? activeEpisode?.episodeNumber) : activeEpisode?.episodeNumber;

  const skipMarkersQuery = useQuery({
    queryKey: ['title-skip', titleId, skipSeasonNumber ?? null, skipEpisodeNumber ?? null],
    queryFn: () =>
      cinemaApi.getSkipMarkers(
        titleId,
        title.kind === 'series' ? skipSeasonNumber : undefined,
        title.kind === 'series' ? skipEpisodeNumber : undefined,
      ),
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: LibraryStatus | null) =>
      nextStatus ? cinemaApi.setStatus(titleId, nextStatus) : cinemaApi.removeStatus(titleId),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['title-detail', titleId] });
      void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
      toast.success(res?.status ? 'Статус в библиотеке обновлён' : 'Убрано из библиотеки');
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const ratingMutation = useMutation({
    mutationFn: (score: number | null) =>
      score ? cinemaApi.setRating(titleId, score) : cinemaApi.removeRating(titleId),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['title-detail', titleId] });
      void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
      toast.success(res.myRating ? `Оценка ${res.myRating}/10 сохранена` : 'Оценка удалена');
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const commentMutation = useMutation({
    mutationFn: () =>
      cinemaApi.addComment(titleId, {
        parentId: replyTo,
        body: commentBody.trim(),
        isSpoiler: commentSpoiler,
      }),
    onSuccess: () => {
      setCommentBody('');
      setCommentSpoiler(false);
      setReplyTo(null);
      void queryClient.invalidateQueries({ queryKey: ['title-comments', titleId] });
      toast.success('Отзыв опубликован');
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const handleProgress = useCallback(
    (pos: number, dur: number) => {
      if (!user) return;

      const resolvedSeason =
        title.kind === 'series'
          ? playerMode === 'online'
            ? (activeStream?.season ?? activeSeason?.seasonNumber ?? null)
            : (activeSeason?.seasonNumber ?? null)
          : null;

      const resolvedEpisode =
        title.kind === 'series'
          ? playerMode === 'online'
            ? (activeStream?.episode ?? activeEpisode?.episodeNumber ?? null)
            : (activeEpisode?.episodeNumber ?? null)
          : null;

      const matchedDbEpisode =
        title.kind === 'series' && resolvedSeason != null && resolvedEpisode != null
          ? title.seasons
              .find((s) => s.seasonNumber === resolvedSeason)
              ?.episodes.find((ep) => ep.episodeNumber === resolvedEpisode)?.id ?? null
          : null;

      const episodeId =
        title.kind === 'series'
          ? playerMode === 'local'
            ? (activeEpisode?.id ?? matchedDbEpisode)
            : matchedDbEpisode
          : null;

      void cinemaApi
        .saveProgress({
          titleId: title.id,
          episodeId,
          seasonNumber: resolvedSeason,
          episodeNumber: resolvedEpisode,
          positionSeconds: pos,
          durationSeconds: dur,
        })
        .then(() => {
          const now = Date.now();
          if (now - lastCacheInvalidateRef.current > 15000) {
            lastCacheInvalidateRef.current = now;
            void queryClient.invalidateQueries({ queryKey: ['continue-watching'] });
          }
        })
        .catch(() => {});
    },
    [
      user,
      title.id,
      title.kind,
      title.seasons,
      playerMode,
      activeStream?.season,
      activeStream?.episode,
      activeSeason?.seasonNumber,
      activeEpisode?.id,
      activeEpisode?.episodeNumber,
      queryClient,
    ],
  );

  const handleNextEpisode = useCallback(() => {
    if (!activeSeason || !activeEpisode) return;
    setResumeContext((prev) => ({ ...prev, consumed: true }));
    const epIdx = activeSeason.episodes.findIndex((e) => e.id === activeEpisode.id);
    if (epIdx >= 0 && epIdx + 1 < activeSeason.episodes.length) {
      setSelectedEpisodeId(activeSeason.episodes[epIdx + 1].id);
      return;
    }
    const seasonIdx = title.seasons.findIndex((s) => s.id === activeSeason.id);
    if (seasonIdx >= 0 && seasonIdx + 1 < title.seasons.length) {
      const nextSeason = title.seasons[seasonIdx + 1];
      setSelectedSeasonNum(nextSeason.seasonNumber);
      setSelectedEpisodeId(nextSeason.episodes[0]?.id ?? null);
    }
  }, [title.seasons, activeSeason, activeEpisode]);

  const resolveMenuHierarchy = useCallback(
    async (
      initialMenu: OnlineMenu,
      prefixLevels: OnlineLevel[],
      targetSeason?: number | null,
      targetEpisode?: number | null,
    ) => {
      const levels: OnlineLevel[] = [...prefixLevels];
      let currentMenu: OnlineMenu = initialMenu;

      for (let depth = 0; depth <= 3; depth++) {
        if (currentMenu.items.length === 0) {
          setOnlineLevels(levels);
          return;
        }

        const playables = currentMenu.items.filter((i) => i.playable);
        if (playables.length > 0) {
          const matched =
            targetEpisode != null
              ? playables.find(
                  (i) => i.episode === targetEpisode && (targetSeason == null || i.season === targetSeason || i.season == null),
                )
              : undefined;
          const chosen = matched ?? playables[0];
          levels.push({
            kind: currentMenu.kind,
            label: getLevelLabel(currentMenu.kind, currentMenu.items),
            items: currentMenu.items,
            selectedCursor: chosen.cursor,
          });
          setOnlineLevels(levels);
          setActiveStream({
            src: `/api/online-playback/stream/${encodeURIComponent(chosen.cursor)}`,
            isHls: chosen.isHls,
            label: chosen.name,
            season: chosen.season ?? targetSeason ?? null,
            episode: chosen.episode ?? targetEpisode ?? null,
          });
          if (chosen.season != null) setSelectedSeasonNum(chosen.season);
          return;
        }

        if (depth === 3) {
          levels.push({
            kind: currentMenu.kind,
            label: getLevelLabel(currentMenu.kind, currentMenu.items),
            items: currentMenu.items,
            selectedCursor: null,
          });
          setOnlineLevels(levels);
          return;
        }

        const targetFolder =
          targetSeason != null
            ? currentMenu.items.find(
                (i) => i.season === targetSeason || new RegExp(`^0?${targetSeason}\\b`).test(i.name.trim()),
              )
            : undefined;
        const chosenFolder = targetFolder ?? currentMenu.items[0];
        levels.push({
          kind: currentMenu.kind,
          label: getLevelLabel(currentMenu.kind, currentMenu.items),
          items: currentMenu.items,
          selectedCursor: chosenFolder.cursor,
        });
        setOnlineLevels([...levels]);

        currentMenu = await cinemaApi.browseOnlinePlayback(chosenFolder.cursor);
      }
    },
    [],
  );

  const activeSeasonNum = activeSeason?.seasonNumber ?? null;
  const activeEpisodeNum = activeEpisode?.episodeNumber ?? null;

  const loadOnlineSources = useCallback(
    async (fresh = false, targetSeasonOverride?: number | null, targetEpisodeOverride?: number | null) => {
      setOnlineLoading(true);
      setOnlineError(null);
      try {
        const menu = await cinemaApi.openOnlinePlayback(titleId, fresh);
        setOnlineVoices(menu.voices ?? []);
        setActiveVoiceCursor(null);
        if (menu.items.length === 0) {
          setOnlineLevels([]);
          setActiveStream(null);
          setOnlineError('Онлайн-потоки для этого тайтла сейчас не найдены. Вы можете посмотреть трейлер или загрузить свой файл в админке.');
          return;
        }
        await resolveMenuHierarchy(
          menu,
          [],
          targetSeasonOverride ?? activeSeasonNum,
          targetEpisodeOverride ?? activeEpisodeNum,
        );
      } catch (e) {
        setOnlineError(extractErrorMessage(e, 'Источники онлайн-просмотра временно недоступны.'));
      } finally {
        setOnlineLoading(false);
      }
    },
    [titleId, resolveMenuHierarchy, activeSeasonNum, activeEpisodeNum],
  );

  useEffect(() => {
    if (playerMode === 'online' && !autoLoadedRef.current) {
      autoLoadedRef.current = true;
      void loadOnlineSources(false, initialSeasonNum, initialEpisodeNum);
    }
  }, [playerMode, loadOnlineSources, initialSeasonNum, initialEpisodeNum]);

  async function selectOnlineVoice(voice: OnlineChoice) {
    setActiveVoiceCursor(voice.cursor);
    setOnlineLoading(true);
    setOnlineError(null);
    setResumeContext((prev) => ({ ...prev, consumed: true }));
    try {
      const nextMenu = await cinemaApi.browseOnlinePlayback(voice.cursor);
      await resolveMenuHierarchy(
        nextMenu,
        [],
        activeStream?.season ?? activeSeason?.seasonNumber ?? null,
        activeStream?.episode ?? activeEpisode?.episodeNumber ?? null,
      );
    } catch (e) {
      setOnlineError(extractErrorMessage(e));
    } finally {
      setOnlineLoading(false);
    }
  }

  async function selectOnlineChoice(levelIndex: number, choice: OnlineChoice) {
    setResumeContext((prev) => ({ ...prev, consumed: true }));
    const keptLevels = onlineLevels.slice(0, levelIndex + 1).map((lvl, idx) =>
      idx === levelIndex ? { ...lvl, selectedCursor: choice.cursor } : lvl,
    );
    if (choice.playable) {
      setOnlineLevels(keptLevels);
      setActiveStream({
        src: `/api/online-playback/stream/${encodeURIComponent(choice.cursor)}`,
        isHls: choice.isHls,
        label: choice.name,
        season: choice.season,
        episode: choice.episode,
      });
      if (choice.season != null) setSelectedSeasonNum(choice.season);
      return;
    }

    setOnlineLevels(keptLevels);
    setOnlineLoading(true);
    setOnlineError(null);
    try {
      const nextMenu = await cinemaApi.browseOnlinePlayback(choice.cursor);
      if (nextMenu.voices && nextMenu.voices.length > 0) {
        setOnlineVoices(nextMenu.voices);
      }
      await resolveMenuHierarchy(nextMenu, keptLevels, choice.season ?? null, null);
    } catch (e) {
      setOnlineError(extractErrorMessage(e));
    } finally {
      setOnlineLoading(false);
    }
  }

  const playableLevelIndex = onlineLevels.findIndex((lvl) => lvl.items.some((i) => i.playable));
  const playableLevel = playableLevelIndex >= 0 ? onlineLevels[playableLevelIndex] : null;
  const playableItems = playableLevel ? playableLevel.items.filter((i) => i.playable) : [];
  const currentPlayablePos = playableLevel
    ? playableItems.findIndex((i) => i.cursor === playableLevel.selectedCursor)
    : -1;
  const parentFolderLevelIndex = playableLevelIndex > 0 ? playableLevelIndex - 1 : -1;
  const parentFolderLevel = parentFolderLevelIndex >= 0 ? onlineLevels[parentFolderLevelIndex] : null;
  const currentFolderPos = parentFolderLevel
    ? parentFolderLevel.items.findIndex((i) => i.cursor === parentFolderLevel.selectedCursor)
    : -1;

  const hasOnlinePrev = currentPlayablePos > 0;
  const hasOnlineNext =
    (currentPlayablePos >= 0 && currentPlayablePos + 1 < playableItems.length) ||
    (currentFolderPos >= 0 && parentFolderLevel !== null && currentFolderPos + 1 < parentFolderLevel.items.length);

  async function stepOnlineEpisode(delta: -1 | 1) {
    if (!playableLevel || currentPlayablePos < 0) return;
    const nextPos = currentPlayablePos + delta;
    if (nextPos >= 0 && nextPos < playableItems.length) {
      await selectOnlineChoice(playableLevelIndex, playableItems[nextPos]);
      return;
    }
    if (delta > 0 && parentFolderLevel && currentFolderPos >= 0 && currentFolderPos + 1 < parentFolderLevel.items.length) {
      await selectOnlineChoice(parentFolderLevelIndex, parentFolderLevel.items[currentFolderPos + 1]);
    }
  }

  const localVideoSrc =
    title.kind === 'series'
      ? activeEpisode?.customHlsUrl ?? activeEpisode?.customVideoUrl
      : title.customHlsUrl ?? title.customVideoUrl;
  const localVideoIsHls = Boolean(title.kind === 'series' ? activeEpisode?.customHlsUrl : title.customHlsUrl);
  const hasNextEp =
    title.kind === 'series' &&
    Boolean(
      activeSeason &&
        activeEpisode &&
        (activeSeason.episodes.findIndex((e) => e.id === activeEpisode.id) + 1 < activeSeason.episodes.length ||
          title.seasons.findIndex((s) => s.id === activeSeason.id) + 1 < title.seasons.length),
    );

  const effectiveInitialTime = (() => {
    if (resumeContext.consumed || resumeContext.time < 3) return 0;
    if (title.kind === 'movie') return resumeContext.time;
    const playingSeason =
      playerMode === 'online' ? (activeStream?.season ?? activeSeason?.seasonNumber ?? null) : (activeSeason?.seasonNumber ?? null);
    const playingEpisode =
      playerMode === 'online' ? (activeStream?.episode ?? activeEpisode?.episodeNumber ?? null) : (activeEpisode?.episodeNumber ?? null);
    if (resumeContext.season != null && playingSeason != null && playingSeason !== resumeContext.season) return 0;
    if (resumeContext.episode != null && playingEpisode != null && playingEpisode !== resumeContext.episode) return 0;
    return resumeContext.time;
  })();

  const canPlayGuideEpisodes = Boolean(
    hasInitialLocal ||
      activeStream ||
      onlineLevels.some((l) => l.items.length > 0),
  );

  const totalEpisodesCount = title.seasons.reduce((acc, s) => acc + s.episodes.length, 0);

  async function handleGuideEpisodeClick(seasonNum: number, epId: number, epNum: number) {
    setResumeContext((prev) => ({ ...prev, consumed: true }));
    setSelectedSeasonNum(seasonNum);
    setSelectedEpisodeId(epId);

    if (playerMode === 'local') {
      document.getElementById('cinema-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (onlineLevels.length > 0) {
      const seasonLevelIdx = onlineLevels.findIndex((l) => l.kind === 'season');
      if (seasonLevelIdx >= 0) {
        const folder = onlineLevels[seasonLevelIdx].items.find(
          (i) => i.season === seasonNum || new RegExp(`^0?${seasonNum}\\b`).test(i.name.trim()),
        );
        if (folder) {
          const keptLevels = onlineLevels.slice(0, seasonLevelIdx + 1).map((lvl, idx) =>
            idx === seasonLevelIdx ? { ...lvl, selectedCursor: folder.cursor } : lvl,
          );
          setOnlineLevels(keptLevels);
          setOnlineLoading(true);
          try {
            const nextMenu = await cinemaApi.browseOnlinePlayback(folder.cursor);
            await resolveMenuHierarchy(nextMenu, keptLevels, seasonNum, epNum);
            document.getElementById('cinema-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } catch (e) {
            setOnlineError(extractErrorMessage(e));
          } finally {
            setOnlineLoading(false);
          }
          return;
        }
      }

      if (playableLevelIndex >= 0) {
        const epChoice = playableItems.find(
          (i) => i.episode === epNum && (i.season == null || i.season === seasonNum),
        );
        if (epChoice) {
          await selectOnlineChoice(playableLevelIndex, epChoice);
          document.getElementById('cinema-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  }

  const seasonEpisodeList = activeSeason ? (
    activeSeason.episodes.length === 0 ? (
      <div className="p-6 text-sm text-[var(--ink-muted)]">В этом сезоне пока нет эпизодов.</div>
    ) : (
      activeSeason.episodes.map((ep) => {
        const selected = activeEpisode?.id === ep.id;
        const innerContent = (
          <>
            <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-muted)]">
              <PosterImage
                src={ep.stillUrl}
                alt={ep.name}
                title={ep.name}
                subtitle={`E${String(ep.episodeNumber).padStart(2, '0')}`}
                kind="still"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="tabular-nums text-xs font-semibold text-[var(--ink-muted)]">{ep.episodeNumber}.</span>
                <span className="truncate text-sm font-medium text-[var(--ink-primary)]">{ep.name}</span>
              </div>
              {ep.overview && <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-secondary)]">{ep.overview}</p>}
            </div>
            <div className="shrink-0 text-right text-xs text-[var(--ink-muted)] tabular-nums space-y-1">
              {ep.runtimeMinutes != null && ep.runtimeMinutes > 0 && <div>{ep.runtimeMinutes} мин</div>}
              {ep.rating != null && ep.rating > 0 && (
                <div className="inline-flex items-center gap-1 text-[var(--ink-primary)] font-medium">
                  <Star size={12} weight="fill" className="text-[var(--rating-gold)]" />
                  {ep.rating.toFixed(1)}
                </div>
              )}
            </div>
          </>
        );

        return canPlayGuideEpisodes ? (
          <button
            key={ep.id}
            type="button"
            onClick={() => void handleGuideEpisodeClick(activeSeason.seasonNumber, ep.id, ep.episodeNumber)}
            className={`flex w-full items-center gap-4 p-4 text-left transition-colors cursor-pointer ${
              selected ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/50'
            }`}
          >
            {innerContent}
          </button>
        ) : (
          <div key={ep.id} className="flex w-full items-center gap-4 p-4 text-left">
            {innerContent}
          </div>
        );
      })
    )
  ) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-12">
      {/* Main Info */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        <div className="md:col-span-4 lg:col-span-3">
          <div className="poster-frame aspect-[2/3] w-full">
            <PosterImage
              src={title.posterUrl}
              fallbackSrc={title.backdropUrl}
              alt={title.titleRu}
              title={title.titleRu}
              subtitle={title.titleOriginal}
              year={title.releaseYear}
              kind={title.kind}
              eager
            />
          </div>
        </div>

        <div className="md:col-span-8 lg:col-span-9 space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--ink-muted)] tabular-nums">
              <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--ink-primary)]">
                {title.kind === 'series' ? 'Сериал' : 'Фильм'}
              </span>
              <span>{title.source === 'manual' ? 'Редакция' : 'Kino API'}</span>
              {title.releaseYear && <span>· {title.releaseYear}</span>}
              {title.runtimeMinutes && <span>· {title.runtimeMinutes} мин</span>}
              {title.ageRating && <span>· {title.ageRating}</span>}
              <span>· {title.viewCount} просмотров</span>
              {(user?.role === 'Admin' || user?.role === 'Moderator') && (
                <Link
                  to={`/admin?edit=${title.id}`}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                >
                  <PencilSimple size={13} /> Редактировать
                </Link>
              )}
            </div>

            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)] leading-tight">
              {title.titleRu}
            </h1>

            {title.titleOriginal && <p className="text-sm text-[var(--ink-muted)]">{title.titleOriginal}</p>}
            {title.tagline && <p className="text-sm italic text-[var(--ink-secondary)]">«{title.tagline}»</p>}
          </div>

          <div className="flex flex-wrap items-center gap-6 py-3 border-y border-[var(--border-subtle)] tabular-nums">
            {title.kinopoiskRating && (
              <div>
                <div className="text-xs font-medium text-[var(--ink-muted)]">Кинопоиск</div>
                <div className="text-xl font-semibold text-[var(--rating-kp)]">{title.kinopoiskRating.toFixed(1)}</div>
              </div>
            )}
            {title.imdbRating && (
              <div>
                <div className="text-xs font-medium text-[var(--ink-muted)]">IMDb</div>
                <div className="text-xl font-semibold text-[var(--ink-primary)]">{title.imdbRating.toFixed(1)}</div>
              </div>
            )}
            <div>
              <div className="text-xs font-medium text-[var(--ink-muted)]">Наша оценка</div>
              <div className="text-xl font-semibold text-[var(--ink-primary)]">
                {title.localRatingCount > 0 ? (
                  <>
                    {title.localRatingAvg.toFixed(1)}{' '}
                    <span className="text-xs font-normal text-[var(--ink-muted)]">({title.localRatingCount})</span>
                  </>
                ) : (
                  <span className="text-sm font-normal text-[var(--ink-muted)]">Пока нет</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {title.genres.map((g) => (
              <Link
                key={g}
                to={`/catalog?genre=${encodeURIComponent(g)}`}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
              >
                {g}
              </Link>
            ))}
            {title.countries.map((c) => (
              <span key={c} className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--ink-muted)]">
                {c}
              </span>
            ))}
          </div>

          {title.description && (
            <p className="text-[15px] leading-relaxed text-[var(--ink-secondary)] max-w-[70ch]">{title.description}</p>
          )}

          {/* User Actions */}
          <div className="surface-card p-4 space-y-4">
            {user ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[var(--ink-muted)] mr-1">В библиотеку:</span>
                  {STATUS_OPTIONS.map((opt) => {
                    const active = title.myStatus === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate(active ? null : opt.value)}
                        className={`btn-press inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {opt.value === 'Favorite' ? (
                          <Heart size={13} weight={active ? 'fill' : 'regular'} />
                        ) : active ? (
                          <Check size={13} />
                        ) : (
                          <BookmarkSimple size={13} />
                        )}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-[var(--ink-muted)] mr-1">Ваша оценка:</span>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((score) => {
                    const active = title.myRating === score;
                    return (
                      <button
                        key={score}
                        type="button"
                        disabled={ratingMutation.isPending}
                        onClick={() => ratingMutation.mutate(active ? null : score)}
                        className={`btn-press tabular-nums h-7 w-7 rounded-md text-xs font-semibold border cursor-pointer ${
                          active
                            ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {score}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="text-[var(--ink-secondary)]">
                  Войдите в аккаунт, чтобы оценивать, добавлять в списки и сохранять позицию просмотра.
                </span>
                <Link
                  to="/login"
                  className="btn-press shrink-0 rounded-lg bg-[var(--ink-primary)] px-3.5 py-1.5 text-xs font-medium text-white"
                >
                  Войти
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Screening Room / Video.js 10 */}
      <section id="cinema-player" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-editorial text-2xl font-semibold">Кинозал и просмотр</h2>
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setPlayerMode('online')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                playerMode === 'online' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
              }`}
            >
              Онлайн-источники
            </button>
            <button
              type="button"
              onClick={() => setPlayerMode('local')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                playerMode === 'local' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
              }`}
            >
              Локальное видео {hasInitialLocal ? '✓' : ''}
            </button>
            <button
              type="button"
              onClick={() => setPlayerMode('trailer')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                playerMode === 'trailer' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
              }`}
            >
              Трейлер {title.trailerYoutubeId ? '✓' : ''}
            </button>
          </div>
        </div>

        <div className="surface-card p-4 sm:p-6 space-y-4">
          {playerMode === 'local' &&
            (localVideoSrc ? (
              <div className="space-y-4">
                {effectiveInitialTime >= 3 && (
                  <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                    Продолжение с <span className="font-semibold text-[var(--ink-primary)]">{formatTimecode(effectiveInitialTime)}</span>
                  </div>
                )}
                <VideoPlayer
                  src={localVideoSrc}
                  isHls={localVideoIsHls}
                  title={title.kind === 'series' && activeEpisode ? `${title.titleRu} — ${activeEpisode.episodeNumber} серия` : title.titleRu}
                  poster={title.backdropUrl ?? title.posterUrl}
                  initialTimeSeconds={effectiveInitialTime}
                  skipMarkers={skipMarkersQuery.data}
                  onNextEpisode={hasNextEp ? handleNextEpisode : null}
                  onProgress={handleProgress}
                />

                {title.kind === 'series' && title.seasons.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[var(--ink-muted)]">Сезон:</span>
                      {title.seasons.length === 1 ? (
                        <span className="text-xs font-semibold text-[var(--ink-primary)] tabular-nums">
                          Сезон {title.seasons[0].seasonNumber}
                        </span>
                      ) : (
                        title.seasons.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setResumeContext((prev) => ({ ...prev, consumed: true }));
                              setSelectedSeasonNum(s.seasonNumber);
                              setSelectedEpisodeId(s.episodes[0]?.id ?? null);
                            }}
                            className={`btn-press rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer tabular-nums ${
                              activeSeason?.id === s.id
                                ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                                : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            Сезон {s.seasonNumber}
                          </button>
                        ))
                      )}
                    </div>

                    {activeSeason && activeSeason.episodes.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-medium text-[var(--ink-muted)] block">Серия</span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-52 overflow-y-auto pr-1">
                          {activeSeason.episodes.map((ep) => {
                            const selected = activeEpisode?.id === ep.id;
                            const hasNamedTitle = isNonGenericEpisodeName(ep.name);
                            const label = hasNamedTitle ? `${ep.episodeNumber}. ${ep.name}` : `${ep.episodeNumber} серия`;
                            return (
                              <button
                                key={ep.id}
                                type="button"
                                onClick={() => {
                                  setResumeContext((prev) => ({ ...prev, consumed: true }));
                                  setSelectedSeasonNum(activeSeason.seasonNumber);
                                  setSelectedEpisodeId(ep.id);
                                }}
                                title={ep.name}
                                className={`btn-press truncate rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer tabular-nums ${
                                  selected
                                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                                    : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-[var(--ink-secondary)] space-y-2">
                <p>Собственный видеофайл пока не загружен для этого тайтла.</p>
                {title.externalPlayerUrl && (
                  <a
                    href={title.externalPlayerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline"
                  >
                    Открыть внешний плеер
                  </a>
                )}
              </div>
            ))}

          {playerMode === 'trailer' &&
            (title.trailerYoutubeId ? (
              <div className="overflow-hidden rounded-xl bg-[var(--cinema-stage)] border border-black/15 aspect-video">
                <iframe
                  title={`Трейлер · ${title.titleRu}`}
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(title.trailerYoutubeId)}?rel=0&modestbranding=1`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full border-0"
                />
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-[var(--ink-secondary)]">
                Трейлер для этого тайтла не найден в Kino API.
              </div>
            ))}

          {playerMode === 'online' && (
            <div className="space-y-4">
              {onlineLoading && !activeStream && (
                <div className="aspect-video w-full rounded-xl bg-[var(--cinema-stage)] flex flex-col items-center justify-center gap-3 text-white/80">
                  <div className="h-7 w-7 rounded-full border-2 border-white/25 border-t-[var(--accent)] animate-spin" />
                  <p className="text-xs tracking-wide">Подбираем доступные потоки и озвучки…</p>
                </div>
              )}

              {!onlineLoading && onlineLevels.length === 0 && !activeStream && !onlineError && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <p className="text-sm text-[var(--ink-secondary)]">
                    Поиск доступных онлайн-озвучек, сезонов и потоков через шлюз media-source.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadOnlineSources(false)}
                    className="btn-press inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white cursor-pointer"
                  >
                    <Play size={15} weight="fill" /> Найти потоки
                  </button>
                </div>
              )}

              {onlineError && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-3">
                  <span>{onlineError}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    {title.trailerYoutubeId && (
                      <button
                        type="button"
                        onClick={() => setPlayerMode('trailer')}
                        className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                      >
                        Смотреть трейлер
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void loadOnlineSources(true)}
                      className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Повторить
                    </button>
                  </div>
                </div>
              )}

              {activeStream && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-medium text-[var(--ink-muted)] tabular-nums">
                      Воспроизводится:{' '}
                      <span className="text-[var(--ink-primary)] font-semibold">
                        {formatActiveStreamTitle(activeStream, title.kind, title.seasons)}
                      </span>
                      {effectiveInitialTime >= 3 && (
                        <span className="ml-2 text-[var(--accent)]">· с {formatTimecode(effectiveInitialTime)}</span>
                      )}
                      {onlineLoading && <span className="ml-2 text-[var(--ink-muted)]">· Обновляем список…</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {hasOnlinePrev && (
                        <button
                          type="button"
                          onClick={() => void stepOnlineEpisode(-1)}
                          className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
                        >
                          <CaretLeft size={13} /> Пред. серия
                        </button>
                      )}
                      {hasOnlineNext && (
                        <button
                          type="button"
                          onClick={() => void stepOnlineEpisode(1)}
                          className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
                        >
                          След. серия <CaretRight size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadOnlineSources(true)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                        title="Обновить список источников"
                      >
                        <ArrowsClockwise size={13} /> Обновить
                      </button>
                    </div>
                  </div>
                  <VideoPlayer
                    src={activeStream.src}
                    isHls={activeStream.isHls}
                    title={formatActiveStreamTitle(activeStream, title.kind, title.seasons)}
                    poster={title.backdropUrl ?? title.posterUrl}
                    initialTimeSeconds={effectiveInitialTime}
                    skipMarkers={skipMarkersQuery.data}
                    onNextEpisode={hasOnlineNext ? () => void stepOnlineEpisode(1) : null}
                    onProgress={handleProgress}
                  />
                </div>
              )}

              {/* Unified Single Voice, Season & Episode Selector */}
              {(onlineVoices.length > 1 || onlineLevels.length > 0) && (
                <div className="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
                  {onlineVoices.length > 1 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-[var(--ink-muted)]">Озвучка</div>
                      <div className="flex flex-wrap gap-1.5">
                        {onlineVoices.map((v, idx) => (
                          <button
                            key={`${v.name}-${idx}`}
                            type="button"
                            onClick={() => void selectOnlineVoice(v)}
                            className={`btn-press rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                              activeVoiceCursor === v.cursor
                                ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                                : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {v.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {onlineLevels.map((level, lvlIdx) => {
                    const isSingleSeason = level.kind === 'season' && level.items.length === 1;
                    if (isSingleSeason) {
                      return (
                        <div key={`${level.kind}-${lvlIdx}`} className="text-xs text-[var(--ink-muted)] tabular-nums">
                          {level.label}:{' '}
                          <span className="font-semibold text-[var(--ink-primary)]">
                            {formatOnlineLabel(level.items[0], level.kind, title.titleRu, title.seasons)}
                          </span>
                        </div>
                      );
                    }

                    const isSeriesEpisodes = title.kind === 'series' && level.items.some((i) => i.playable);
                    return (
                      <div key={`${level.kind}-${lvlIdx}`} className="space-y-2">
                        <div className="text-xs font-medium text-[var(--ink-muted)]">{level.label}</div>
                        <div
                          className={
                            isSeriesEpisodes
                              ? 'grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-52 overflow-y-auto pr-1'
                              : 'flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1'
                          }
                        >
                          {level.items.map((ch, idx) => {
                            const selected = level.selectedCursor === ch.cursor;
                            const label = formatOnlineLabel(ch, level.kind, title.titleRu, title.seasons);
                            return (
                              <button
                                key={`${ch.name}-${idx}`}
                                type="button"
                                onClick={() => void selectOnlineChoice(lvlIdx, ch)}
                                title={label}
                                className={`btn-press truncate rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer tabular-nums ${
                                  selected
                                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                                    : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Series Reference Accordion (only when rich metadata exists, or collapsed non-interactive guide when unplayable) */}
      {title.kind === 'series' &&
        title.seasons.length > 0 &&
        (() => {
          const hasRichMetadata = title.seasons.some((s) =>
            s.episodes.some((e) => Boolean(e.overview?.trim() || e.stillUrl || isNonGenericEpisodeName(e.name))),
          );

          if (canPlayGuideEpisodes) {
            if (!hasRichMetadata) return null;
            return (
              <details className="surface-card p-5 group">
                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none select-none">
                  <div>
                    <h2 className="font-editorial text-xl font-semibold">
                      Описания и кадры серий ({totalEpisodesCount})
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                      Раскройте при необходимости — выбор серии доступен прямо под плеером.
                    </p>
                  </div>
                  <CaretDown size={18} className="text-[var(--ink-muted)] transition-transform group-open:rotate-180" />
                </summary>

                <div className="mt-4 space-y-4">
                  {title.seasons.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {title.seasons.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setSelectedSeasonNum(s.seasonNumber);
                            setSelectedEpisodeId(s.episodes[0]?.id ?? null);
                          }}
                          className={`btn-press rounded-lg px-3 py-1.5 text-xs font-medium border cursor-pointer tabular-nums ${
                            activeSeason?.id === s.id
                              ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                              : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
                          }`}
                        >
                          Сезон {s.seasonNumber}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeSeason && (
                    <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                      {seasonEpisodeList}
                    </div>
                  )}
                </div>
              </details>
            );
          }

          if (onlineLoading) return null;

          return (
            <details className="surface-card p-5 group">
              <summary className="flex items-center justify-between gap-3 cursor-pointer list-none select-none">
                <div>
                  <h2 className="font-editorial text-xl font-semibold">
                    Справочник серий ({totalEpisodesCount})
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    Метаданные из базы каталога — воспроизводимые видеопотоки сейчас недоступны.
                  </p>
                </div>
                <CaretDown size={18} className="text-[var(--ink-muted)] transition-transform group-open:rotate-180" />
              </summary>

              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {title.seasons.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedSeasonNum(s.seasonNumber);
                        setSelectedEpisodeId(s.episodes[0]?.id ?? null);
                      }}
                      className={`btn-press rounded-lg px-3 py-1.5 text-xs font-medium border cursor-pointer tabular-nums ${
                        activeSeason?.id === s.id
                          ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      Сезон {s.seasonNumber}
                    </button>
                  ))}
                </div>

                {activeSeason && (
                  <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                    {seasonEpisodeList}
                  </div>
                )}
              </div>
            </details>
          );
        })()}

      {/* Cast & Crew */}
      {title.credits.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Актёры и создатели</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {title.credits.slice(0, 12).map((c, idx) => (
              <Link
                key={`${c.personId}-${c.profession}-${idx}`}
                to={`/person/${c.personId}`}
                className="surface-card p-3 hover:border-[var(--border-strong)] transition-colors space-y-2"
              >
                <div className="aspect-square w-full overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
                  <PosterImage src={c.photoUrl} alt={c.nameRu} title={c.nameRu} kind="person" />
                </div>
                <div>
                  <div className="truncate text-sm font-medium text-[var(--ink-primary)]">{c.nameRu}</div>
                  <div className="truncate text-xs text-[var(--ink-muted)]">
                    {c.character ?? (c.profession === 'director' ? 'Режиссёр' : 'Актёр')}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Similar Titles */}
      {similarQuery.data && similarQuery.data.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Похожие и рекомендации</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-6">
            {similarQuery.data.slice(0, 6).map((item, idx) => (
              <TitleCard
                key={`sim-${item.localId ?? item.tmdbId ?? item.kinopoiskId ?? idx}`}
                item={item}
              />
            ))}
          </div>
        </section>
      )}

      {/* Reviews & Comments */}
      <section className="space-y-5">
        <h2 className="font-editorial text-2xl font-semibold">Отзывы и обсуждение</h2>

        {user ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (commentBody.trim()) commentMutation.mutate();
            }}
            className="surface-card p-4 space-y-3"
          >
            {replyTo && (
              <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                <span>Ответ на комментарий #{replyTo}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="text-[var(--accent)] hover:underline">
                  Отменить
                </button>
              </div>
            )}
            <textarea
              rows={3}
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder="Поделитесь впечатлениями о фильме или сериале…"
              aria-label="Текст отзыва"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
                <input type="checkbox" checked={commentSpoiler} onChange={(e) => setCommentSpoiler(e.target.checked)} />
                Содержит спойлеры
              </label>
              <button
                type="submit"
                disabled={!commentBody.trim() || commentMutation.isPending}
                className="btn-press rounded-lg bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-40 cursor-pointer"
              >
                Опубликовать
              </button>
            </div>
          </form>
        ) : (
          <div className="surface-card p-4 text-sm text-[var(--ink-secondary)]">
            <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
              Войдите
            </Link>
            , чтобы оставить отзыв или ответить участникам.
          </div>
        )}

        <div className="space-y-3">
          {(commentsQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">Пока нет отзывов. Будьте первым.</p>
          ) : (
            (commentsQuery.data ?? []).map((c) => (
              <CommentCard
                key={c.id}
                comment={c}
                currentUserId={user?.id ?? null}
                isStaff={user?.role === 'Admin' || user?.role === 'Moderator'}
                onReply={() => setReplyTo(c.id)}
                onRefresh={() => void queryClient.invalidateQueries({ queryKey: ['title-comments', titleId] })}
              />
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function CommentCard({
  comment,
  currentUserId,
  isStaff,
  onReply,
  onRefresh,
}: {
  comment: CommentItem;
  currentUserId: number | null;
  isStaff: boolean;
  onReply: () => void;
  onRefresh: () => void;
}) {
  const [revealSpoiler, setRevealSpoiler] = useState(false);

  async function toggleLike() {
    if (!currentUserId) return;
    await cinemaApi.toggleCommentLike(comment.id);
    onRefresh();
  }

  async function removeComment() {
    await cinemaApi.deleteComment(comment.id);
    toast('Комментарий удалён');
    onRefresh();
  }

  return (
    <div className="surface-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--ink-primary)]">{comment.displayName}</span>
          <span className="text-[var(--ink-muted)]">@{comment.username}</span>
          {comment.isHidden && (
            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[var(--accent)]">Скрыт</span>
          )}
        </div>
        <span className="text-[var(--ink-muted)] tabular-nums">
          {formatRuDate(comment.createdAt)}
        </span>
      </div>

      {comment.isSpoiler && !revealSpoiler ? (
        <button
          type="button"
          onClick={() => setRevealSpoiler(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <WarningCircle size={14} /> Спойлер — нажать, чтобы показать
        </button>
      ) : (
        <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{comment.body}</p>
      )}

      <div className="flex items-center gap-4 text-xs text-[var(--ink-muted)]">
        <button
          type="button"
          onClick={() => void toggleLike()}
          className={`inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer ${
            comment.likedByMe ? 'text-[var(--accent)] font-medium' : ''
          }`}
        >
          <ThumbsUp size={14} weight={comment.likedByMe ? 'fill' : 'regular'} />
          <span className="tabular-nums">{comment.likesCount}</span>
        </button>
        {!comment.parentId && (
          <button type="button" onClick={onReply} className="hover:text-[var(--ink-primary)] cursor-pointer">
            Ответить
          </button>
        )}
        {(isStaff || currentUserId === comment.userId) && (
          <button
            type="button"
            onClick={() => void removeComment()}
            className="inline-flex items-center gap-1 hover:text-[var(--accent)] cursor-pointer"
          >
            <Trash size={13} /> Удалить
          </button>
        )}
      </div>

      {comment.replies.length > 0 && (
        <div className="mt-3 space-y-2 border-l-2 border-[var(--border-subtle)] pl-4">
          {comment.replies.map((r) => (
            <div key={r.id} className="py-1.5 space-y-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--ink-primary)]">{r.displayName}</span>
                <span className="text-[var(--ink-muted)] tabular-nums">
                  {formatRuDate(r.createdAt)}
                </span>
              </div>
              <p className="text-sm text-[var(--ink-secondary)]">{r.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
