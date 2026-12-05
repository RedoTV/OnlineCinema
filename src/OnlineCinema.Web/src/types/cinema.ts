export type TitleKind = 'movie' | 'series';
export type LibraryStatus = 'Watching' | 'Planned' | 'Completed' | 'Favorite';
export type UserRole = 'User' | 'Moderator' | 'Admin';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt?: string | null;
}

export interface AdminCommentRow {
  id: number;
  titleId: number;
  titleRu: string;
  username: string;
  displayName: string;
  body: string;
  isSpoiler: boolean;
  isHidden: boolean;
  likesCount: number;
  createdAt: string;
}

export interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  libraryCount: number;
  ratingsCount: number;
  commentsCount: number;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface TitleSummary {
  localId: number | null;
  tmdbId: number | null;
  kinopoiskId: number | null;
  imdbId: string | null;
  kind: TitleKind;
  source: 'kinoapi' | 'manual';
  titleRu: string;
  titleOriginal: string | null;
  shortDescription: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  ageRating: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  kinopoiskRating: number | null;
  imdbRating: number | null;
  localRatingAvg: number;
  localRatingCount: number;
  viewCount: number;
  genres: string[];
  countries: string[];
  hasLocalVideo: boolean;
  isFeatured: boolean;
  myStatus?: LibraryStatus | null;
}

export interface CreditItem {
  personId: number;
  tmdbPersonId: number | null;
  nameRu: string;
  nameEn: string | null;
  photoUrl: string | null;
  profession: string;
  character: string | null;
}

export interface EpisodeItem {
  id: number;
  episodeNumber: number;
  name: string;
  overview: string | null;
  airDate: string | null;
  runtimeMinutes: number | null;
  rating: number | null;
  stillUrl: string | null;
  customVideoUrl: string | null;
  customHlsUrl: string | null;
  videoTranscodeStatus: string;
}

export interface SeasonItem {
  id: number;
  seasonNumber: number;
  name: string;
  overview: string | null;
  airDate: string | null;
  posterUrl: string | null;
  episodeCount: number;
  episodes: EpisodeItem[];
}

export interface PlaybackProgressInfo {
  episodeId: number | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export interface TitleDetail {
  id: number;
  tmdbId: number | null;
  kinopoiskId: number | null;
  imdbId: string | null;
  kind: TitleKind;
  source: 'kinoapi' | 'manual';
  manualOverride: boolean;
  titleRu: string;
  titleOriginal: string | null;
  tagline: string | null;
  shortDescription: string | null;
  description: string;
  releaseYear: number | null;
  releaseDate: string | null;
  runtimeMinutes: number | null;
  ageRating: string | null;
  status: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  logoUrl: string | null;
  trailerYoutubeId: string | null;
  customVideoUrl: string | null;
  customHlsUrl: string | null;
  videoTranscodeStatus: string;
  externalPlayerUrl: string | null;
  kinopoiskRating: number | null;
  kinopoiskVotes: number | null;
  imdbRating: number | null;
  imdbVotes: number | null;
  tmdbRating: number | null;
  localRatingAvg: number;
  localRatingCount: number;
  viewCount: number;
  isPublished: boolean;
  isFeatured: boolean;
  genres: string[];
  countries: string[];
  voiceovers: string[];
  credits: CreditItem[];
  seasons: SeasonItem[];
  myStatus: LibraryStatus | null;
  myRating: number | null;
  myProgress?: PlaybackProgressInfo | null;
}

export interface PagedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface SuggestItem {
  localId: number | null;
  tmdbId: number;
  kind: TitleKind;
  titleRu: string;
  titleOriginal: string | null;
  year: number | null;
  posterUrl: string | null;
  rating: number | null;
}

export interface LiveSearchResponse {
  local: TitleSummary[];
  kinoApi: TitleSummary[];
  kinoApiConfigured: boolean;
}

export interface PersonDetail {
  id: number;
  tmdbPersonId: number | null;
  nameRu: string;
  nameEn: string | null;
  photoUrl: string | null;
  birthDate: string | null;
  bio: string | null;
  filmography: TitleSummary[];
}

export interface CommentItem {
  id: number;
  titleId: number;
  userId: number;
  username: string;
  displayName: string;
  parentId: number | null;
  body: string;
  isSpoiler: boolean;
  isHidden: boolean;
  likesCount: number;
  likedByMe: boolean;
  createdAt: string;
  replies: CommentItem[];
}

export interface ContinueWatchingItem {
  titleId: number;
  kind: TitleKind;
  titleRu: string;
  posterUrl: string | null;
  episodeId: number | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeName: string | null;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export interface UserLibraryItem {
  titleId: number;
  status: LibraryStatus;
  myRating: number | null;
  updatedAt: string;
  title: TitleSummary;
}

export interface LibraryStats {
  totalItems: number;
  watchingCount: number;
  plannedCount: number;
  completedCount: number;
  favoriteCount: number;
  ratedCount: number;
  avgRating: number;
  estimatedHoursWatched: number;
}

export interface TonightParticipant {
  name: string;
  preferredGenres: string[];
  excludedGenres: string[];
}

export interface TonightCandidate {
  title: TitleSummary;
  matchScore: number;
  reasons: string[];
  matchedGenres?: string[];
  missingGenres?: string[];
  isExactMatch?: boolean;
  aiPitch?: string | null;
  usedAi?: boolean;
}

export interface SelectionParticipant {
  id: number;
  userId: number | null;
  displayName: string;
  preferredGenres: string[];
  excludedGenres: string[];
  includeWatchHistory: boolean;
}

export interface RoomSelectionState {
  status: 'idle' | 'selecting' | 'ready';
  startedBy: string | null;
  startedAt: string | null;
  genreMatchMode: string | null;
  prompt: string | null;
  gameSeed: number;
  results: TonightCandidate[];
}

export interface SelectionRoom {
  id: number;
  code: string;
  name: string;
  mood: string | null;
  kind: string | null;
  maxRuntimeMinutes: number | null;
  minRating: number | null;
  excludeWatched: boolean;
  createdAt: string;
  participants: SelectionParticipant[];
  selectionState?: RoomSelectionState | null;
}

export interface OnlineChoice {
  name: string;
  cursor: string;
  playable: boolean;
  season: number | null;
  episode: number | null;
  isHls: boolean;
}

export interface OnlineMenu {
  kind: string;
  items: OnlineChoice[];
  voices?: OnlineChoice[] | null;
}

export interface SkipMarkers {
  available: boolean;
  introStart?: number | null;
  introEnd?: number | null;
  recapStart?: number | null;
  recapEnd?: number | null;
  creditsStart?: number | null;
  creditsEnd?: number | null;
}

export interface ArticleSummary {
  id: number;
  slug: string;
  title: string;
  summary: string;
  category: string;
  coverUrl: string | null;
  authorName: string;
  publishedAt: string;
  linkedTitles: TitleSummary[];
}

export interface ArticleDetail extends ArticleSummary {
  contentHtml: string;
  isPublished: boolean;
}

export interface AdminTitleRow {
  id: number;
  titleRu: string;
  titleOriginal: string | null;
  kind: TitleKind;
  source: 'manual' | 'kinoapi';
  releaseYear: number | null;
  posterUrl: string | null;
  kinopoiskRating: number | null;
  isPublished: boolean;
  isFeatured: boolean;
  manualOverride: boolean;
  videoTranscodeStatus: string;
  hasLocalVideo: boolean;
  seasonsCount: number;
  episodesCount: number;
}

export interface AiRuntimeSettings {
  configured: boolean;
  enabled: boolean;
  primaryModel: string;
  fallbackModel: string;
  baseUrlHost: string | null;
  updatedAt: string | null;
}

export interface AiModelOption {
  id: string;
  ownedBy: string | null;
  recommended: boolean;
}

export interface AdminAiSettingsResponse {
  settings: AiRuntimeSettings;
  models: AiModelOption[];
}

export interface AiTestResult {
  success: boolean;
  model: string;
  latencyMs: number;
  message: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number | null;
  playerName: string;
  bestScore: number;
  gamesPlayed: number;
  totalCoins: number;
  mode: string;
  achievedAt: string;
}

export interface GameLeaderboardResponse {
  gameKey: string;
  entries: LeaderboardEntry[];
  currentUserEntry: LeaderboardEntry | null;
  totalPlayers: number;
  totalRuns: number;
}

export interface GameScoreResult {
  id: number;
  score: number;
  personalBest: number;
  isNewRecord: boolean;
  rank: number | null;
}
