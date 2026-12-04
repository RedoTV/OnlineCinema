import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeSlash, Heart, MagnifyingGlass, Trash, WarningCircle } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { formatRuDate } from '../../utils/date';
import type { AdminCommentRow, AdminUserRow } from '../../types/cinema';

type CommentFilter = 'all' | 'visible' | 'hidden' | 'spoiler';
type CommentSort = 'newest' | 'oldest' | 'likes' | 'title' | 'author';
type UserRoleFilter = 'all' | 'Admin' | 'Moderator' | 'User';
type UserSort = 'newest' | 'oldest' | 'name' | 'activity';

const ROLE_LABELS: Record<string, string> = {
  Admin: 'Администратор',
  Moderator: 'Модератор',
  User: 'Зритель',
};

export function AdminModerationPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [commentQ, setCommentQ] = useState('');
  const [commentFilter, setCommentFilter] = useState<CommentFilter>('all');
  const [commentSort, setCommentSort] = useState<CommentSort>('newest');

  const [userQ, setUserQ] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<UserRoleFilter>('all');
  const [userSort, setUserSort] = useState<UserSort>('newest');

  const commentsQuery = useQuery<AdminCommentRow[]>({
    queryKey: ['admin-comments'],
    queryFn: () => cinemaApi.adminComments(),
  });

  const usersQuery = useQuery<AdminUserRow[]>({
    queryKey: ['admin-users'],
    queryFn: () => cinemaApi.adminUsers(),
    enabled: user?.role === 'Admin',
  });

  const commentCounts = useMemo(() => {
    const list = commentsQuery.data ?? [];
    return {
      all: list.length,
      visible: list.filter((c) => !c.isHidden).length,
      hidden: list.filter((c) => c.isHidden).length,
      spoiler: list.filter((c) => c.isSpoiler).length,
    };
  }, [commentsQuery.data]);

  const filteredComments = useMemo(() => {
    const list = commentsQuery.data ?? [];
    const term = commentQ.trim().toLowerCase();
    const filtered = list.filter((c) => {
      if (commentFilter === 'visible' && c.isHidden) return false;
      if (commentFilter === 'hidden' && !c.isHidden) return false;
      if (commentFilter === 'spoiler' && !c.isSpoiler) return false;
      if (
        term &&
        !c.body.toLowerCase().includes(term) &&
        !c.displayName.toLowerCase().includes(term) &&
        !c.username.toLowerCase().includes(term) &&
        !c.titleRu.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (commentSort) {
        case 'oldest':
          return Date.parse(a.createdAt) - Date.parse(b.createdAt);
        case 'likes':
          return b.likesCount - a.likesCount || Date.parse(b.createdAt) - Date.parse(a.createdAt);
        case 'title':
          return a.titleRu.localeCompare(b.titleRu, 'ru');
        case 'author':
          return a.displayName.localeCompare(b.displayName, 'ru');
        default:
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
    });
    return filtered;
  }, [commentsQuery.data, commentQ, commentFilter, commentSort]);

  const userCounts = useMemo(() => {
    const list = usersQuery.data ?? [];
    return {
      all: list.length,
      Admin: list.filter((u) => u.role === 'Admin').length,
      Moderator: list.filter((u) => u.role === 'Moderator').length,
      User: list.filter((u) => u.role === 'User').length,
    };
  }, [usersQuery.data]);

  const filteredUsers = useMemo(() => {
    const list = usersQuery.data ?? [];
    const term = userQ.trim().toLowerCase();
    const filtered = list.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (
        term &&
        !u.displayName.toLowerCase().includes(term) &&
        !u.username.toLowerCase().includes(term) &&
        !u.email.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (userSort) {
        case 'oldest':
          return Date.parse(a.createdAt) - Date.parse(b.createdAt);
        case 'name':
          return a.displayName.localeCompare(b.displayName, 'ru');
        case 'activity': {
          const actA = a.libraryCount + a.ratingsCount + a.commentsCount;
          const actB = b.libraryCount + b.ratingsCount + b.commentsCount;
          return actB - actA || Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        default:
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
    });
    return filtered;
  }, [usersQuery.data, userQ, userRoleFilter, userSort]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Comments Moderation */}
      <div className={`${user?.role === 'Admin' ? 'lg:col-span-7' : 'lg:col-span-12'} surface-card p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-semibold">Модерация комментариев</h2>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
            {filteredComments.length} из {commentCounts.all}
          </span>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <label className="flex flex-1 min-w-[180px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
              <MagnifyingGlass size={14} className="text-[var(--ink-muted)] shrink-0" />
              <input
                type="text"
                value={commentQ}
                onChange={(e) => setCommentQ(e.target.value)}
                placeholder="Поиск по тексту, автору или тайтлу…"
                aria-label="Поиск по комментариям"
                className="w-full bg-transparent text-xs rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              />
            </label>
            <select
              value={commentSort}
              onChange={(e) => setCommentSort(e.target.value as CommentSort)}
              aria-label="Сортировка комментариев"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
            >
              <option value="newest">Сначала новые</option>
              <option value="oldest">Сначала старые</option>
              <option value="likes">По лайкам</option>
              <option value="title">По тайтлу (А–Я)</option>
              <option value="author">По автору (А–Я)</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Все', count: commentCounts.all },
                { id: 'visible', label: 'Видимые', count: commentCounts.visible },
                { id: 'hidden', label: 'Скрытые', count: commentCounts.hidden },
                { id: 'spoiler', label: 'Со спойлерами', count: commentCounts.spoiler },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCommentFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border tabular-nums cursor-pointer transition-colors ${
                  commentFilter === f.id
                    ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                {f.label} · {f.count}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 overflow-hidden">
          <div className="admin-scroll max-h-[520px] overflow-y-auto divide-y divide-[var(--border-subtle)] p-2">
            {filteredComments.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-xs text-[var(--ink-muted)]">Комментарии по текущим фильтрам не найдены.</p>
                {(commentQ || commentFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setCommentQ('');
                      setCommentFilter('all');
                    }}
                    className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Сбросить фильтры
                  </button>
                )}
              </div>
            ) : (
              filteredComments.map((c) => (
                <div
                  key={c.id}
                  className={`p-3 rounded-lg space-y-2 text-xs transition-colors ${
                    c.isHidden ? 'opacity-70 bg-[var(--bg-subtle)]/55' : 'hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--ink-primary)]">{c.displayName}</span>
                        <span className="text-[11px] text-[var(--ink-muted)]">@{c.username}</span>
                        <span className="text-[var(--ink-muted)]">→</span>
                        <Link to={`/title/${c.titleId}`} className="font-medium text-[var(--accent)] hover:underline truncate">
                          {c.titleRu}
                        </Link>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <span>{formatRuDate(c.createdAt)}</span>
                        <span className="inline-flex items-center gap-1">
                          <Heart size={11} /> {c.likesCount}
                        </span>
                        {c.isHidden && (
                          <span className="rounded bg-[var(--ink-primary)] px-1.5 py-0.5 text-[10px] font-medium text-white">
                            Скрыт
                          </span>
                        )}
                        {c.isSpoiler && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-hover)]">
                            <WarningCircle size={11} /> Спойлер
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await cinemaApi.adminSetCommentVisibility(c.id, !c.isHidden);
                            toast.success(c.isHidden ? 'Комментарий снова виден' : 'Комментарий скрыт');
                            void queryClient.invalidateQueries({ queryKey: ['admin-comments'] });
                            void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
                          } catch (err) {
                            toast.error(extractErrorMessage(err));
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--border-strong)] cursor-pointer"
                      >
                        {c.isHidden ? <Eye size={13} /> : <EyeSlash size={13} />}
                        {c.isHidden ? 'Показать' : 'Скрыть'}
                      </button>
                      <button
                        type="button"
                        aria-label="Удалить комментарий"
                        onClick={async () => {
                          if (!window.confirm('Удалить комментарий безвозвратно?')) return;
                          try {
                            await cinemaApi.adminDeleteComment(c.id);
                            toast.success('Комментарий удалён');
                            void queryClient.invalidateQueries({ queryKey: ['admin-comments'] });
                            void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
                          } catch (err) {
                            toast.error(extractErrorMessage(err));
                          }
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--ink-secondary)] whitespace-pre-line">{c.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Users & Roles (Admin Only) */}
      {user?.role === 'Admin' && (
        <div className="lg:col-span-5 surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-xl font-semibold">Пользователи и роли</h2>
            <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
              {filteredUsers.length} из {userCounts.all}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <label className="flex flex-1 min-w-[160px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
                <MagnifyingGlass size={14} className="text-[var(--ink-muted)] shrink-0" />
                <input
                  type="text"
                  value={userQ}
                  onChange={(e) => setUserQ(e.target.value)}
                  placeholder="Имя, @логин или email…"
                  aria-label="Поиск пользователей"
                  className="w-full bg-transparent text-xs rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                />
              </label>
              <select
                value={userSort}
                onChange={(e) => setUserSort(e.target.value as UserSort)}
                aria-label="Сортировка пользователей"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="newest">Сначала новые</option>
                <option value="oldest">Сначала старые</option>
                <option value="name">По имени (А–Я)</option>
                <option value="activity">По активности</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'Все', count: userCounts.all },
                  { id: 'Admin', label: 'Admin', count: userCounts.Admin },
                  { id: 'Moderator', label: 'Moderator', count: userCounts.Moderator },
                  { id: 'User', label: 'User', count: userCounts.User },
                ] as const
              ).map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => setUserRoleFilter(rf.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border tabular-nums cursor-pointer transition-colors ${
                    userRoleFilter === rf.id
                      ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {rf.label} · {rf.count}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 overflow-hidden">
            <div className="admin-scroll max-h-[520px] overflow-y-auto divide-y divide-[var(--border-subtle)] p-2">
              {filteredUsers.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-xs text-[var(--ink-muted)]">Пользователи по фильтру не найдены.</p>
                  {(userQ || userRoleFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserQ('');
                        setUserRoleFilter('all');
                      }}
                      className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Сбросить фильтры
                    </button>
                  )}
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const isSelf = u.id === user.id;
                  const initials = (u.displayName || u.username).slice(0, 1).toUpperCase();
                  return (
                    <div key={u.id} className="p-2.5 rounded-lg hover:bg-[var(--bg-surface)] space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-8 w-8 shrink-0 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center font-editorial font-semibold text-xs text-[var(--ink-primary)]">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[var(--ink-primary)] truncate">{u.displayName}</span>
                              {isSelf && (
                                <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-hover)] shrink-0">
                                  Вы
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)] truncate">
                              @{u.username} · {u.email}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={u.role}
                            disabled={isSelf}
                            title={isSelf ? 'Нельзя изменить собственную роль' : ROLE_LABELS[u.role] ?? u.role}
                            aria-label={`Роль пользователя ${u.displayName}`}
                            onChange={async (e) => {
                              try {
                                await cinemaApi.adminUpdateUserRole(u.id, e.target.value);
                                toast.success('Роль обновлена');
                                void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                              } catch (err) {
                                toast.error(extractErrorMessage(err));
                              }
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs disabled:opacity-60"
                          >
                            <option value="User">User</option>
                            <option value="Moderator">Moderator</option>
                            <option value="Admin">Admin</option>
                          </select>
                          <button
                            type="button"
                            disabled={isSelf}
                            title={isSelf ? 'Нельзя удалить собственный аккаунт' : 'Удалить аккаунт'}
                            aria-label={`Удалить пользователя ${u.displayName}`}
                            onClick={async () => {
                              if (!window.confirm(`Удалить пользователя «${u.displayName}» (@${u.username})?`)) return;
                              try {
                                await cinemaApi.adminDeleteUser(u.id);
                                toast.success('Пользователь удалён');
                                void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                                void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
                              } catch (err) {
                                toast.error(extractErrorMessage(err));
                              }
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Trash size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-10 text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <span>Рег.: {formatRuDate(u.createdAt)}</span>
                        <span>·</span>
                        <span>Списки: {u.libraryCount}</span>
                        <span>·</span>
                        <span>Оценки: {u.ratingsCount}</span>
                        <span>·</span>
                        <span>Комм.: {u.commentsCount}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
