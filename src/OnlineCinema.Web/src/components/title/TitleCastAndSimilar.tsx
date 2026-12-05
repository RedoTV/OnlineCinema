import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { cinemaApi } from '../../api/client';
import { PosterImage } from '../PosterImage';
import { TitleCard } from '../TitleCard';
import type { CreditItem } from '../../types/cinema';

export function TitleCastAndSimilar({
  titleId,
  credits,
}: {
  titleId: number;
  credits: CreditItem[];
}) {
  const similarQuery = useQuery({
    queryKey: ['title-similar', titleId],
    queryFn: () => cinemaApi.getSimilar(titleId),
  });

  return (
    <>
      {credits.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Актёры и создатели</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {credits.slice(0, 12).map((c, idx) => (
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
    </>
  );
}
