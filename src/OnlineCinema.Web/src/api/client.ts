import axios from 'axios';
import type {
  AuthResponse,
  AuthUser,
  CommentItem,
  ContinueWatchingItem,
  LibraryStatus,
  LiveSearchResponse,
  OnlineMenu,
  PagedResponse,
  PersonDetail,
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
  }
  return fallback;
}

export const cinemaApi = {
  // Auth
  login: (login: string, password: string) =>
    api.post<AuthResponse>('/auth/login', { login, password }).then((r) => r.data),
  register: (payload: { username: string; email: string; password: string; displayName?: string }) =>
    api.post<AuthResponse>('/auth/register', payload).then((r) => r.data),
  me: () => api.get<AuthUser>('/auth/me').then((r) => r.data),
  updateProfile: (displayName: string) =>
    api.patch<AuthUser>('/auth/profile', { displayName }).then((r) => r.data),

  // Catalog
  getStatus: () =>
    api.get<{
      kinoApiConfigured: boolean;
      totalTitles: number;
      moviesCount: number;
      seriesCount: number;
      manualCount: number;
    }>('/catalog/status').then((r) => r.data),

  getFeaturedHome: () =>
    api.get<{
      spotlight: TitleSummary | null;
      catalog: TitleSummary[];
      manualPicks: TitleSummary[];
      kinoApiConfigured: boolean;
    }>('/catalog/featured').then((r) => r.data),

  getFilters: () =>
    api.get<{
      localGenres: { name: string; titles: number }[];
      localCountries: { name: string; titles: number }[];
      localYears: { year: number; titles: number }[];
      kinoGenres: { name: string; titles: number }[];
      kinoCountries: { name: string; titles: number }[];
    }>('/catalog/filters').then((r) => r.data),

  getCatalogTitles: (params: Record<string, string | number | undefined>) =>
    api.get<PagedResponse<TitleSummary>>('/catalog/titles', { params }).then((r) => r.data),

  liveSearch: (q: string, kind?: string) =>
    api.get<LiveSearchResponse>('/catalog/live-search', { params: { q, kind } }).then((r) => r.data),

  getCollection: (slug: string, page = 1, limit = 20) =>
    api.get<PagedResponse<TitleSummary>>(`/catalog/collections/${slug}`, { params: { page, limit } }).then((r) => r.data),

  // Titles & People
  getTitle: (id: number) => api.get<TitleDetail>(`/titles/${id}`).then((r) => r.data),
  materializeTitle: (payload: { source: string; externalId: string; kind?: string }) =>
    api.post<TitleDetail>('/titles/materialize', payload).then((r) => r.data),
  recordView: (id: number) => api.post(`/titles/${id}/view`),
  getPerson: (id: number) => api.get<PersonDetail>(`/people/${id}`).then((r) => r.data),

  // Library & Actions
  getLibrary: () =>
    api.get<{
      items: UserLibraryItem[];
      ratings: { titleId: number; score: number; updatedAt: string; title: TitleSummary }[];
      continueWatching: ContinueWatchingItem[];
    }>('/library').then((r) => r.data),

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

  saveProgress: (payload: { titleId: number; episodeId?: number | null; positionSeconds: number; durationSeconds: number }) =>
    api.put('/playback/progress', payload),
  getContinueWatching: () => api.get<ContinueWatchingItem[]>('/playback/continue').then((r) => r.data),

  // Online Playback
  openOnlinePlayback: (titleId: number, fresh = false) =>
    api.get<OnlineMenu>(`/online-playback/${titleId}`, { params: { fresh } }).then((r) => r.data),
  browseOnlinePlayback: (cursor: string, fresh = false) =>
    api.get<OnlineMenu>('/online-playback/browse', { params: { cursor, fresh } }).then((r) => r.data),

  // Tonight
  recommendTonight: (payload: {
    mood?: string;
    kind?: string;
    maxRuntimeMinutes?: number | null;
    yearFrom?: number | null;
    yearTo?: number | null;
    minRating?: number | null;
    excludeWatched: boolean;
    participants: TonightParticipant[];
  }) => api.post<TonightCandidate[]>('/tonight/recommend', payload).then((r) => r.data),

  // Analytics
  getAnalyticsOverview: (days = 30) => api.get('/analytics/overview', { params: { days } }).then((r) => r.data),

  // Admin
  adminDashboard: () => api.get('/admin/dashboard').then((r) => r.data),
  adminCreateTitle: (payload: Record<string, unknown>) =>
    api.post<TitleDetail>('/admin/titles', payload).then((r) => r.data),
  adminUpdateTitle: (id: number, payload: Record<string, unknown>) =>
    api.put<TitleDetail>(`/admin/titles/${id}`, payload).then((r) => r.data),
  adminDeleteTitle: (id: number) => api.delete(`/admin/titles/${id}`),
  adminAddSeason: (titleId: number, payload: { seasonNumber: number; name: string; overview?: string; airDate?: string }) =>
    api.post(`/admin/titles/${titleId}/seasons`, payload).then((r) => r.data),
  adminAddEpisode: (seasonId: number, payload: { episodeNumber: number; name: string; overview?: string; airDate?: string; runtimeMinutes?: number | null }) =>
    api.post(`/admin/seasons/${seasonId}/episodes`, payload).then((r) => r.data),
  adminDeleteEpisode: (episodeId: number) => api.delete(`/admin/episodes/${episodeId}`),
  adminUploadPoster: (titleId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<{ posterUrl: string }>(`/admin/titles/${titleId}/poster`, fd).then((r) => r.data);
  },
  adminUploadTitleVideo: (titleId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<{ customVideoUrl: string; status: string }>(`/admin/titles/${titleId}/video`, fd, { timeout: 600000 }).then((r) => r.data);
  },
  adminUploadEpisodeVideo: (episodeId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<{ customVideoUrl: string; status: string }>(`/admin/episodes/${episodeId}/video`, fd, { timeout: 600000 }).then((r) => r.data);
  },
  adminImportKino: (payload: { source: string; externalId: string; kind?: string; importEpisodes?: boolean; forceRefresh?: boolean }) =>
    api.post<TitleDetail>('/admin/kino/import', payload).then((r) => r.data),
  adminImportCollection: (payload: { collectionSlug: string; count: number; importEpisodes: boolean }) =>
    api.post<{ requested: number; importedCount: number }>('/admin/kino/import-collection', payload).then((r) => r.data),
  adminComments: () => api.get('/admin/comments').then((r) => r.data),
  adminSetCommentVisibility: (commentId: number, isHidden: boolean) =>
    api.patch(`/admin/comments/${commentId}/visibility`, { isHidden }),
  adminDeleteComment: (commentId: number) => api.delete(`/admin/comments/${commentId}`),
  adminUsers: () => api.get('/admin/users').then((r) => r.data),
  adminUpdateUserRole: (userId: number, role: string) =>
    api.patch(`/admin/users/${userId}/role`, { role }),
};
