import axios from 'axios';
import type {
  AdminAiSettingsResponse,
  AdminCommentRow,
  AdminTitleRow,
  AdminUserRow,
  AiRuntimeSettings,
  AiTestResult,
  ArticleDetail,
  ArticleSummary,
  AuthResponse,
  AuthUser,
  CommentItem,
  ContinueWatchingItem,
  EpisodeItem,
  GameLeaderboardResponse,
  GameScoreResult,
  LibraryStats,
  LibraryStatus,
  LiveSearchResponse,
  OnlineMenu,
  PagedResponse,
  PersonDetail,
  SelectionRoom,
  SkipMarkers,
  SuggestItem,
  TitleDetail,
  TitleSummary,
  TonightCandidate,
  TonightParticipant,
  UserLibraryItem,
} from '../types/cinema';

const TOKEN_KEY = 'kinoteka.token';
const USER_KEY = 'kinoteka.user';

export const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function persistAuth(data: AuthResponse): void {
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
}

export function persistUser(user: AuthUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function extractErrorMessage(err: unknown, fallback = 'Произошла ошибка. Попробуйте позже.'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string } | undefined;
    if (data?.message) return data.message;
    if (err.response?.status === 401) return 'Требуется авторизация.';
    if (err.response?.status === 403) return 'Недостаточно прав для этого действия.';
    if (err.response?.status === 429) return 'Слишком много запросов. Подождите несколько секунд.';
  }
  return fallback;
}

function uploadFile<T>(
  url: string,
  file: File,
  onProgress?: (percent: number) => void,
  timeout?: number,
): Promise<T> {
  const fd = new FormData();
  fd.append('file', file);
  return api
    .post<T>(url, fd, {
      ...(timeout ? { timeout } : {}),
      onUploadProgress: (e) => {
        if (onProgress) onProgress(Math.round((e.loaded * 100) / (e.total || 1)));
      },
    })
    .then((r) => r.data);
}

export const cinemaApi = {
  // Auth & Setup
  setupStatus: () => api.get<{ needsSetup: boolean }>('/auth/setup-status').then((r) => r.data),
  setupAdmin: (payload: { username: string; email: string; password: string; displayName?: string }) =>
    api.post<AuthResponse>('/auth/setup', payload).then((r) => r.data),
  login: (login: string, password: string) =>
    api.post<AuthResponse>('/auth/login', { login, password }).then((r) => r.data),
  register: (payload: { username: string; email: string; password: string; displayName?: string }) =>
    api.post<AuthResponse>('/auth/register', payload).then((r) => r.data),
  me: () => api.get<AuthUser>('/auth/me').then((r) => r.data),
  updateProfile: (displayName: string) =>
    api.patch<AuthUser>('/auth/profile', { displayName }).then((r) => r.data),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    api.post<{ message: string }>('/auth/change-password', payload).then((r) => r.data),

  // Catalog
  getStatus: () =>
    api.get<{
      kinoApiConfigured: boolean;
      totalTitles: number;
      moviesCount: number;
      seriesCount: number;
      manualCount: number;
      kinoStats?: { movies?: number; tv?: number; episodes?: number; people?: number };
    }>('/catalog/status').then((r) => r.data),

  getFeaturedHome: () =>
    api.get<{
      spotlight: TitleSummary | null;
      spotlights?: TitleSummary[];
      catalog: TitleSummary[];
      manualPicks: TitleSummary[];
      kinoApiConfigured: boolean;
    }>('/catalog/featured').then((r) => r.data),

  getPersonalized: () => api.get<TitleSummary[]>('/catalog/personalized').then((r) => r.data),

  getFilters: () =>
    api.get<{
      localGenres: { name: string; titles: number }[];
      localCountries: { name: string; titles: number }[];
      localYears: { year: number; titles: number }[];
      kinoGenres: { name: string; titles: number }[];
      kinoCountries: { name: string; titles: number }[];
    }>('/catalog/filters').then((r) => r.data),

  browseCatalog: (params: Record<string, string | number | undefined>) =>
    api.get<PagedResponse<TitleSummary>>('/catalog/browse', { params }).then((r) => r.data),

  getCatalogTitles: (params: Record<string, string | number | undefined>) =>
    api.get<PagedResponse<TitleSummary>>('/catalog/titles', { params }).then((r) => r.data),

  suggest: (q: string, kind?: string) =>
    api.get<SuggestItem[]>('/catalog/suggest', { params: { q, kind } }).then((r) => r.data),

  liveSearch: (q: string, kind?: string) =>
    api.get<LiveSearchResponse>('/catalog/live-search', { params: { q, kind } }).then((r) => r.data),

  getCollection: (slug: string, page = 1, limit = 24) =>
    api.get<PagedResponse<TitleSummary>>(`/catalog/collections/${slug}`, { params: { page, limit } }).then((r) => r.data),

  getAnime: (page = 1, limit = 24) =>
    api.get<PagedResponse<TitleSummary>>('/catalog/anime', { params: { page, limit } }).then((r) => r.data),

  getCalendar: (kind?: string, limit = 24, page = 1) =>
    api.get<PagedResponse<TitleSummary>>('/catalog/calendar', { params: { kind, limit, page } }).then((r) => r.data),

  // Titles & People
  getTitle: (id: number) => api.get<TitleDetail>(`/titles/${id}`).then((r) => r.data),
  getSimilar: (id: number) => api.get<TitleSummary[]>(`/titles/${id}/similar`).then((r) => r.data),
  getSkipMarkers: (id: number, season?: number, episode?: number) =>
    api.get<SkipMarkers>(`/titles/${id}/skip-markers`, { params: { season, episode } }).then((r) => r.data),
  materializeTitle: (payload: { source: string; externalId: string; kind?: string }) =>
    api.post<TitleDetail>('/titles/materialize', payload).then((r) => r.data),
  recordView: (id: number) => api.post(`/titles/${id}/view`),
  getPerson: (id: number) => api.get<PersonDetail>(`/people/${id}`).then((r) => r.data),

  // Library & Actions
  getLibrary: (params?: { status?: string; kind?: string; q?: string; sort?: string; page?: number; pageSize?: number }) =>
    api.get<{
      stats: LibraryStats;
      items: UserLibraryItem[];
      total: number;
      page: number;
      pageSize: number;
      hasMore: boolean;
      ratings: { titleId: number; score: number; updatedAt: string; title: TitleSummary }[];
      continueWatching: ContinueWatchingItem[];
    }>('/library', { params }).then((r) => r.data),

  setStatus: (titleId: number, status: LibraryStatus) =>
    api.put<{ status: LibraryStatus }>(`/titles/${titleId}/status`, { status }).then((r) => r.data),
  removeStatus: (titleId: number) => api.delete(`/titles/${titleId}/status`).then((r) => r.data),

  setRating: (titleId: number, score: number) =>
    api.put<{ localRatingAvg: number; localRatingCount: number; myRating: number | null }>(`/titles/${titleId}/rating`, { score }).then((r) => r.data),
  removeRating: (titleId: number) =>
    api.delete<{ localRatingAvg: number; localRatingCount: number; myRating: number | null }>(`/titles/${titleId}/rating`).then((r) => r.data),

  getComments: (titleId: number) => api.get<CommentItem[]>(`/titles/${titleId}/comments`).then((r) => r.data),
  addComment: (titleId: number, payload: { parentId?: number | null; body: string; isSpoiler: boolean }) =>
    api.post<CommentItem>(`/titles/${titleId}/comments`, payload).then((r) => r.data),
  toggleCommentLike: (commentId: number) =>
    api.post<{ likesCount: number; liked: boolean }>(`/comments/${commentId}/like`).then((r) => r.data),
  deleteComment: (commentId: number) => api.delete(`/comments/${commentId}`),

  saveProgress: (payload: {
    titleId: number;
    episodeId?: number | null;
    seasonNumber?: number | null;
    episodeNumber?: number | null;
    positionSeconds: number;
    durationSeconds: number;
  }) => api.put('/playback/progress', payload),
  removeProgress: (titleId: number) => api.delete(`/playback/progress/${titleId}`),
  getContinueWatching: () => api.get<ContinueWatchingItem[]>('/playback/continue').then((r) => r.data),

  // Online Playback
  openOnlinePlayback: (titleId: number, fresh = false) =>
    api.get<OnlineMenu>(`/online-playback/${titleId}`, { params: { fresh } }).then((r) => r.data),
  browseOnlinePlayback: (cursor: string, fresh = false) =>
    api.get<OnlineMenu>('/online-playback/browse', { params: { cursor, fresh } }).then((r) => r.data),

  // Tonight & Group Rooms
  getTonightStatus: () =>
    api.get<{ aiConfigured: boolean; aiModel: string | null }>('/tonight/status').then((r) => r.data),
  recommendTonight: (payload: {
    mood?: string;
    kind?: string;
    maxRuntimeMinutes?: number | null;
    yearFrom?: number | null;
    yearTo?: number | null;
    minRating?: number | null;
    excludeWatched: boolean;
    participants: TonightParticipant[];
    genreMatchMode?: 'all' | 'any';
    prompt?: string;
    useAi?: boolean;
  }) => api.post<TonightCandidate[]>('/tonight/recommend', payload).then((r) => r.data),
  createRoom: (payload: {
    name: string;
    mood?: string;
    kind?: string;
    maxRuntimeMinutes?: number | null;
    minRating?: number | null;
    excludeWatched: boolean;
  }) => api.post<SelectionRoom>('/tonight/rooms', payload).then((r) => r.data),
  getRoom: (code: string) => api.get<SelectionRoom>(`/tonight/rooms/${code}`).then((r) => r.data),
  joinRoom: (code: string, payload: { displayName: string; preferredGenres: string[]; excludedGenres: string[]; includeWatchHistory: boolean }) =>
    api.post<SelectionRoom>(`/tonight/rooms/${code}/participants`, payload).then((r) => r.data),
  removeRoomParticipant: (code: string, participantId: number) =>
    api.delete<SelectionRoom>(`/tonight/rooms/${code}/participants/${participantId}`).then((r) => r.data),
  recommendRoom: (
    code: string,
    options?: {
      genreMatchMode?: 'all' | 'any';
      prompt?: string;
      useAi?: boolean;
      initiatedBy?: string;
    },
  ) =>
    api
      .post<TonightCandidate[]>(`/tonight/rooms/${code}/recommend`, {
        genreMatchMode: options?.genreMatchMode ?? 'all',
        prompt: options?.prompt?.trim() || undefined,
        useAi: options?.useAi ?? true,
        initiatedBy: options?.initiatedBy?.trim() || undefined,
      })
      .then((r) => r.data),

  // Mini-games & Leaderboard
  getGameLeaderboard: (params?: { game?: string; mode?: string; limit?: number; playerName?: string }) =>
    api.get<GameLeaderboardResponse>('/games/leaderboard', { params }).then((r) => r.data),
  submitGameScore: (payload: {
    gameKey: 'flappy' | 'blitz';
    mode: 'solo' | 'coop';
    playerName?: string;
    score: number;
    coinsCollected?: number;
    roomCode?: string;
  }) => api.post<GameScoreResult>('/games/scores', payload).then((r) => r.data),

  // Articles / Journal
  getArticles: (params?: { category?: string; q?: string; page?: number; pageSize?: number }) =>
    api.get<PagedResponse<ArticleSummary>>('/articles', { params }).then((r) => r.data),
  getArticle: (idOrSlug: string) => api.get<ArticleDetail>(`/articles/${idOrSlug}`).then((r) => r.data),

  // Analytics
  getAnalyticsOverview: (days = 30) => api.get('/analytics/overview', { params: { days } }).then((r) => r.data),

  // Admin
  adminDashboard: () => api.get('/admin/dashboard').then((r) => r.data),
  adminSyncStatus: () => api.get('/admin/sync/status').then((r) => r.data),
  adminSyncChanges: () => api.post<{ updatedCount: number; nextCursor: string | null }>('/admin/sync/changes').then((r) => r.data),
  adminSyncBulk: (payload: { kind: string; pages: number }) =>
    api.post<{ added: number; kind: string }>('/admin/sync/bulk', payload).then((r) => r.data),
  adminCreateTitle: (payload: Record<string, unknown>) =>
    api.post<TitleDetail>('/admin/titles', payload).then((r) => r.data),
  adminSearchTitles: (params: { q?: string; kind?: string; source?: string; published?: boolean; page?: number; pageSize?: number }) =>
    api.get<PagedResponse<AdminTitleRow>>('/admin/titles', { params }).then((r) => r.data),
  adminUpdateTitle: (id: number, payload: Record<string, unknown>) =>
    api.put<TitleDetail>(`/admin/titles/${id}`, payload).then((r) => r.data),
  adminDeleteTitle: (id: number) => api.delete(`/admin/titles/${id}`),
  adminAddSeason: (titleId: number, payload: { seasonNumber: number; name: string; overview?: string; airDate?: string }) =>
    api.post(`/admin/titles/${titleId}/seasons`, payload).then((r) => r.data),
  adminDeleteSeason: (seasonId: number) => api.delete(`/admin/seasons/${seasonId}`),
  adminAddEpisode: (seasonId: number, payload: { episodeNumber: number; name: string; overview?: string; airDate?: string; runtimeMinutes?: number | null }) =>
    api.post<EpisodeItem>(`/admin/seasons/${seasonId}/episodes`, payload).then((r) => r.data),
  adminAddEpisodesBatch: (seasonId: number, count: number) =>
    api.post<EpisodeItem[]>(`/admin/seasons/${seasonId}/episodes/batch`, { count }).then((r) => r.data),
  adminUpdateEpisode: (episodeId: number, payload: { episodeNumber: number; name: string; overview?: string; airDate?: string; runtimeMinutes?: number | null }) =>
    api.put<EpisodeItem>(`/admin/episodes/${episodeId}`, payload).then((r) => r.data),
  adminDeleteEpisode: (episodeId: number) => api.delete(`/admin/episodes/${episodeId}`),
  adminUploadPoster: (titleId: number, file: File, onProgress?: (percent: number) => void) =>
    uploadFile<{ posterUrl: string }>(`/admin/titles/${titleId}/poster`, file, onProgress),
  adminUploadBackdrop: (titleId: number, file: File, onProgress?: (percent: number) => void) =>
    uploadFile<{ backdropUrl: string }>(`/admin/titles/${titleId}/backdrop`, file, onProgress),
  adminUploadTitleVideo: (titleId: number, file: File, onProgress?: (percent: number) => void) =>
    uploadFile<{ customVideoUrl: string; status: string }>(`/admin/titles/${titleId}/video`, file, onProgress, 600000),
  adminUploadEpisodeVideo: (episodeId: number, file: File, onProgress?: (percent: number) => void) =>
    uploadFile<{ customVideoUrl: string; status: string }>(`/admin/episodes/${episodeId}/video`, file, onProgress, 600000),
  adminImportKino: (payload: { source: string; externalId: string; kind?: string; importEpisodes?: boolean; forceRefresh?: boolean }) =>
    api.post<TitleDetail>('/admin/kino/import', payload).then((r) => r.data),
  adminImportCollection: (payload: { collectionSlug: string; count: number; importEpisodes: boolean }) =>
    api.post<{ requested: number; importedCount: number }>('/admin/kino/import-collection', payload).then((r) => r.data),
  adminCreateArticle: (payload: Record<string, unknown>) =>
    api.post<ArticleDetail>('/admin/articles', payload).then((r) => r.data),
  adminUpdateArticle: (id: number, payload: Record<string, unknown>) =>
    api.put<ArticleDetail>(`/admin/articles/${id}`, payload).then((r) => r.data),
  adminDeleteArticle: (id: number) => api.delete(`/admin/articles/${id}`),
  adminUploadArticleCover: (id: number, file: File, onProgress?: (percent: number) => void) =>
    uploadFile<{ coverUrl: string }>(`/admin/articles/${id}/cover`, file, onProgress),
  adminGenres: () => api.get<{ id: number; name: string; slug: string; titlesCount: number }[]>('/admin/genres').then((r) => r.data),
  adminCreateGenre: (name: string) => api.post('/admin/genres', { name }).then((r) => r.data),
  adminDeleteGenre: (id: number) => api.delete(`/admin/genres/${id}`),
  adminPeople: (q?: string) => api.get<{ id: number; nameRu: string; nameEn: string | null; birthDate: string | null; creditsCount: number }[]>('/admin/people', { params: { q } }).then((r) => r.data),
  adminCreatePerson: (payload: Record<string, unknown>) => api.post('/admin/people', payload).then((r) => r.data),
  adminDeletePerson: (id: number) => api.delete(`/admin/people/${id}`),
  adminComments: () => api.get<AdminCommentRow[]>('/admin/comments').then((r) => r.data),
  adminSetCommentVisibility: (commentId: number, isHidden: boolean) =>
    api.patch(`/admin/comments/${commentId}/visibility`, { isHidden }),
  adminDeleteComment: (commentId: number) => api.delete(`/comments/${commentId}`),
  adminUsers: () => api.get<AdminUserRow[]>('/admin/users').then((r) => r.data),
  adminUpdateUserRole: (userId: number, role: string) =>
    api.patch(`/admin/users/${userId}/role`, { role }),
  adminDeleteUser: (userId: number) => api.delete(`/admin/users/${userId}`),
  adminGetAiSettings: (refresh = false) =>
    api
      .get<AdminAiSettingsResponse>('/admin/ai/settings', {
        params: refresh ? { refresh: true } : undefined,
      })
      .then((r) => r.data),
  adminUpdateAiSettings: (payload: { enabled: boolean; primaryModel: string; fallbackModel: string }) =>
    api.put<AiRuntimeSettings>('/admin/ai/settings', payload).then((r) => r.data),
  adminTestAiModel: (model?: string) =>
    api.post<AiTestResult>('/admin/ai/test', { model: model || null }).then((r) => r.data),
};
