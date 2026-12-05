import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Crown, GameController, Medal, Sparkle, Ticket, Trophy } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { useAuth } from '../context/AuthContext';
import { formatRuDate } from '../utils/date';

export function LeaderboardPage() {
  const { user } = useAuth();
  const [game, setGame] = useState<'flappy' | 'blitz'>('flappy');
  const [mode, setMode] = useState<'all' | 'solo' | 'coop'>('all');

  const query = useQuery({
    queryKey: ['game-leaderboard', game, mode],
    queryFn: () =>
      cinemaApi.getGameLeaderboard({
        game,
        mode: mode === 'all' ? undefined : mode,
        limit: 50,
        playerName: user?.displayName,
      }),
    refetchInterval: 30_000,
  });

  const data = query.data;
  const entries = data?.entries ?? [];
  const podium = entries.slice(0, 3);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent-hover)]">
            <Trophy size={14} weight="fill" /> Зал славы зрителей
          </div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold mt-1">Таблица лидеров</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Рекорды мини-игр во время подбора «Кино на вечер» — в соло и командных дуэлях комнат.
          </p>
        </div>

        <Link
          to="/tonight"
          className="btn-press self-start inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          <Sparkle size={14} weight="fill" /> Подобрать фильм и сыграть
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          value={game}
          onChange={setGame}
          size="md"
          options={[
            { id: 'flappy', label: 'Кино-Флэппи' },
            { id: 'blitz', label: 'Кино-блиц' },
          ]}
        />

        <SegmentedTabs
          value={mode}
          onChange={setMode}
          size="sm"
          options={[
            { id: 'all', label: 'Все режимы' },
            { id: 'solo', label: 'Соло' },
            { id: 'coop', label: 'Комнаты (Live)' },
          ]}
        />
      </div>

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="surface-card p-4 space-y-1">
            <div className="text-[var(--ink-muted)]">Участников в рейтинге</div>
            <div className="text-2xl font-editorial font-semibold text-[var(--ink-primary)]">{data.totalPlayers}</div>
          </div>
          <div className="surface-card p-4 space-y-1">
            <div className="text-[var(--ink-muted)]">Сыграно партий</div>
            <div className="text-2xl font-editorial font-semibold text-[var(--ink-primary)]">{data.totalRuns}</div>
          </div>
          <div className="surface-card p-4 space-y-1">
            <div className="text-[var(--ink-muted)]">Лидер сезона</div>
            <div className="text-base font-semibold text-[var(--ink-primary)] truncate">
              {entries[0]?.playerName ?? '—'}
            </div>
          </div>
          <div className="surface-card p-4 space-y-1">
            <div className="text-[var(--ink-muted)]">Ваш лучший счёт</div>
            <div className="text-2xl font-editorial font-semibold text-[var(--accent)]">
              {data.currentUserEntry ? `${data.currentUserEntry.bestScore} (#${data.currentUserEntry.rank})` : '—'}
            </div>
          </div>
        </div>
      )}

      {podium.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {podium.map((entry, idx) => (
            <motion.div
              key={`${entry.rank}-${entry.playerName}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.05, ease: [0.23, 1, 0.32, 1] }}
              className={`surface-card p-5 space-y-3 ${
                idx === 0 ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/30' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] tabular-nums">
                  {idx === 0 ? (
                    <Crown size={15} weight="fill" className="text-amber-500" />
                  ) : (
                    <Medal size={15} weight="fill" className={idx === 1 ? 'text-slate-400' : 'text-amber-700'} />
                  )}
                  {entry.rank}-е место
                </span>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                  {entry.mode === 'coop' ? 'Комната' : 'Соло'}
                </span>
              </div>

              <div>
                <div className="font-editorial text-xl font-semibold text-[var(--ink-primary)] truncate">
                  {entry.playerName}
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-[var(--ink-secondary)] tabular-nums">
                  <span className="font-semibold text-[var(--accent)] text-base">{entry.bestScore}</span>
                  <span>партий: {entry.gamesPlayed}</span>
                  {game === 'flappy' && (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <Ticket size={12} weight="fill" /> {entry.totalCoins}
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </section>
      )}

      <section className="surface-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
            <GameController size={16} className="text-[var(--accent)]" />
            <span>Полный рейтинг ({game === 'flappy' ? 'Кино-Флэппи' : 'Кино-блиц'})</span>
          </div>
          <span className="text-xs text-[var(--ink-muted)] tabular-nums">Топ-{entries.length}</span>
        </div>

        {query.isLoading ? (
          <div className="p-8 text-center text-sm text-[var(--ink-muted)]">Загрузка таблицы лидеров…</div>
        ) : entries.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--ink-secondary)]">
            Пока нет зафиксированных попыток в этом режиме — станьте первым на странице «Кино на вечер»!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Игрок</th>
                  <th className="px-4 py-3">Режим</th>
                  <th className="px-4 py-3 text-right">Рекорд</th>
                  {game === 'flappy' && <th className="px-4 py-3 text-right">Билеты</th>}
                  <th className="px-4 py-3 text-right">Партий</th>
                  <th className="px-4 py-3 text-right hidden sm:table-cell">Дата рекорда</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {entries.map((entry) => {
                  const isCurrentUser = Boolean(user && entry.userId === user.id);
                  return (
                    <tr
                      key={`${entry.rank}-${entry.playerName}`}
                      className={isCurrentUser ? 'bg-[var(--accent-soft)]/45 font-medium' : 'hover:bg-[var(--bg-canvas)]/70'}
                    >
                      <td className="px-4 py-3 font-semibold text-[var(--ink-primary)]">#{entry.rank}</td>
                      <td className="px-4 py-3 text-[var(--ink-primary)]">
                        <span className="inline-flex items-center gap-1.5">
                          {entry.playerName}
                          {isCurrentUser && (
                            <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] text-white">Вы</span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {entry.mode === 'coop' ? 'Комната' : 'Соло'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--ink-primary)]">{entry.bestScore}</td>
                      {game === 'flappy' && (
                        <td className="px-4 py-3 text-right text-amber-700">{entry.totalCoins}</td>
                      )}
                      <td className="px-4 py-3 text-right text-[var(--ink-secondary)]">{entry.gamesPlayed}</td>
                      <td className="px-4 py-3 text-right text-[var(--ink-muted)] hidden sm:table-cell">
                        {formatRuDate(entry.achievedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
