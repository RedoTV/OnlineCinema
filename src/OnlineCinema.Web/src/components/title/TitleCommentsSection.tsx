import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ThumbsUp, Trash, WarningCircle } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { formatRuDate } from '../../utils/date';
import type { CommentItem } from '../../types/cinema';

export function TitleCommentsSection({ titleId }: { titleId: number }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [commentBody, setCommentBody] = useState('');
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [replyTo, setReplyTo] = useState<number | null>(null);

  const commentsQuery = useQuery({
    queryKey: ['title-comments', titleId],
    queryFn: () => cinemaApi.getComments(titleId),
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

  return (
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
        <span className="text-[var(--ink-muted)] tabular-nums">{formatRuDate(comment.createdAt)}</span>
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
                <span className="text-[var(--ink-muted)] tabular-nums">{formatRuDate(r.createdAt)}</span>
              </div>
              <p className="text-sm text-[var(--ink-secondary)]">{r.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
