import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle, FilmReel, GameController, Sparkle, Trophy } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { FlappyRivalState, RoomPlayerPresence } from '../hooks/useTonightRoomHub';
import { CINEMA_BLITZ_QUESTIONS, shuffleQuestions } from '../utils/tonightMiniGame';
import { CinemaFlappyGame } from './CinemaFlappyGame';
import { SegmentedTabs } from './ui/SegmentedTabs';

interface TonightCuratingLoaderProps {
  useAi?: boolean;
  modelName?: string | null;
  promptPreview?: string;
  isReady?: boolean;
  readyCount?: number;
  onViewResults?: () => void;
  startedBy?: string | null;
  roomCode?: string;
  gameSeed?: number;
  playerName?: string;
  playerColor?: string;
  rivals?: FlappyRivalState[];
  presence?: RoomPlayerPresence[];
  onSendFlappyState?: (
    state: {
      y: number;
      velocityY: number;
      distanceX: number;
      score: number;
      coins: number;
      alive: boolean;
      hasShield: boolean;
      slowMoActive: boolean;
    },
    force?: boolean,
  ) => void;
  onFlappyFinish?: (score: number) => void;
  onPlayingChange?: (playing: boolean) => void;
}

const CURATING_STAGES = [
  { thresholdMs: 0, label: 'Разбираем описание и настроение' },
  { thresholdMs: 1300, label: 'Ищем совпадения в каталоге «Ракурса»' },
  { thresholdMs: 2800, label: 'Проверяем библиотеку Kino API' },
  { thresholdMs: 4800, label: 'Готовим финальный шорт-лист и комментарии' },
];

export function TonightCuratingLoader({
  useAi = false,
  modelName,
  promptPreview,
  isReady = false,
  readyCount = 0,
  onViewResults,
  startedBy,
  roomCode,
  gameSeed,
  playerName,
  playerColor,
  rivals,
  presence,
  onSendFlappyState,
  onFlappyFinish,
  onPlayingChange,
}: TonightCuratingLoaderProps) {
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [miniGame, setMiniGame] = useState<'flappy' | 'blitz'>('flappy');

  // Compact Blitz trivia state
  const [questions] = useState(() => shuffleQuestions(CINEMA_BLITZ_QUESTIONS));
  const [questionIdx, setQuestionIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [blitzScore, setBlitzScore] = useState(0);
  const autoAdvanceRef = useRef<number | null>(null);

  const effectivePlayerName = playerName?.trim() || user?.displayName || 'Гость';
  const submitBlitzMutation = useMutation({
    mutationFn: (score: number) =>
      cinemaApi.submitGameScore({
        gameKey: 'blitz',
        mode: roomCode ? 'coop' : 'solo',
        playerName: effectivePlayerName,
        score,
        coinsCollected: 0,
        roomCode,
      }),
  });

  useEffect(() => {
    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    if (isReady) return;
    const startedAt = performance.now();
    const timer = window.setInterval(() => setElapsedMs(performance.now() - startedAt), 100);
    return () => window.clearInterval(timer);
  }, [isReady]);

  useEffect(() => {
    return () => {
      if (autoAdvanceRef.current !== null) window.clearTimeout(autoAdvanceRef.current);
    };
  }, []);

  const currentQuestion = questions[questionIdx % questions.length];
  const activeStageIdx = isReady
    ? CURATING_STAGES.length
    : CURATING_STAGES.reduce((acc, stage, idx) => (elapsedMs >= stage.thresholdMs ? idx : acc), 0);
  const progressPercent = isReady ? 100 : Math.min(94, Math.max(8, Math.round((1 - Math.exp(-elapsedMs / 4200)) * 96)));

  function handleBlitzAnswer(optIndex: number) {
    if (selectedOpt !== null) return;
    setSelectedOpt(optIndex);
    onPlayingChange?.(true);
    const isCorrect = optIndex === currentQuestion.answerIndex;
    const nextScore = blitzScore + (isCorrect ? 100 : 0);
    if (isCorrect) {
      setBlitzScore(nextScore);
      submitBlitzMutation.mutate(nextScore);
    }
    autoAdvanceRef.current = window.setTimeout(() => {
      setQuestionIdx((prev) => prev + 1);
      setSelectedOpt(null);
    }, 1100);
  }

  return (
    <motion.section
      ref={containerRef}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
      className="surface-card p-5 sm:p-6"
      aria-live="polite"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-hover)]">
                <FilmReel
                  size={16}
                  weight="duotone"
                  className={isReady ? '' : 'animate-spin [animation-duration:3.5s]'}
                />
                <span>{isReady ? 'Подборка готова' : useAi ? 'AI-куратор в работе' : 'Подбираем совпадения'}</span>
              </div>
              <div className="flex items-center gap-2 tabular-nums">
                {useAi && modelName && (
                  <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-mono text-[var(--ink-secondary)]">
                    {modelName}
                  </span>
                )}
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-hover)]">
                  {(elapsedMs / 1000).toFixed(1)} с
                </span>
              </div>
            </div>

            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">
                {isReady
                  ? `Готово вариантов: ${readyCount}`
                  : useAi
                    ? 'AI-куратор собирает подборку'
                    : 'Собираем подборку'}
              </h2>
              {startedBy && (
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  Подбор запустил участник <strong className="text-[var(--ink-primary)]">{startedBy}</strong> — результаты появятся у всей компании сразу.
                </p>
              )}
              {promptPreview && (
                <p className="mt-1.5 rounded-lg border-l-2 border-[var(--accent)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] line-clamp-2">
                  «{promptPreview}»
                </p>
              )}
            </div>

            {isReady && onViewResults ? (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                  <Sparkle size={16} weight="fill" />
                  <span>Фильмы уже подобраны! Можете доиграть дубль или открыть список прямо сейчас.</span>
                </div>
                <button
                  type="button"
                  onClick={onViewResults}
                  className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  Показать фильмы ({readyCount}) <ArrowRight size={14} />
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200 ease-out"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                  <span>Анализ каталога и внешних источников</span>
                  <span>{progressPercent}%</span>
                </div>
              </div>
            )}

            <ol className="space-y-2.5 pt-1">
              {CURATING_STAGES.map((stage, idx) => {
                const isDone = isReady || idx < activeStageIdx;
                const isActive = !isReady && idx === activeStageIdx;
                return (
                  <li
                    key={stage.label}
                    className={`flex items-center gap-2.5 text-xs transition-colors ${
                      isDone || isActive ? 'text-[var(--ink-primary)] font-medium' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle size={16} weight="fill" className="shrink-0 text-emerald-600" />
                    ) : isActive ? (
                      <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                        <span className="absolute h-2.5 w-2.5 rounded-full bg-[var(--accent)]/40 animate-ping" />
                        <span className="relative h-2 w-2 rounded-full bg-[var(--accent)]" />
                      </span>
                    ) : (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--border-strong)]" />
                      </span>
                    )}
                    <span>{stage.label}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          <p className="text-[11px] text-[var(--ink-muted)]">
            Мини-игры работают прямо во время ожидания подборки. Все рекорды сохраняются в таблицу лидеров.
          </p>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              <GameController size={15} weight="duotone" className="text-[var(--accent)]" />
              <span>Развлечение в ожидании</span>
            </div>

            <SegmentedTabs
              value={miniGame}
              onChange={(next) => {
                setMiniGame(next);
                if (next === 'blitz') onPlayingChange?.(true);
              }}
              size="sm"
              options={[
                { id: 'flappy', label: roomCode ? 'Кино-Флэппи (Live)' : 'Кино-Флэппи' },
                { id: 'blitz', label: 'Кино-блиц' },
              ]}
            />
          </div>

          {miniGame === 'flappy' ? (
            <CinemaFlappyGame
              key={gameSeed ?? 202612}
              seed={gameSeed ?? 202612}
              roomCode={roomCode}
              playerName={effectivePlayerName}
              playerColor={playerColor}
              rivals={rivals}
              presence={presence}
              onSendState={onSendFlappyState}
              onFinishRun={onFlappyFinish}
              onPlayingChange={onPlayingChange}
            />
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-[var(--ink-muted)]">Угадайте фильм или сериал по описанию</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-hover)]">
                  <Trophy size={12} weight="fill" /> {blitzScore}
                </span>
              </div>

              <p className="text-sm font-medium text-[var(--ink-primary)] leading-snug">{currentQuestion.clue}</p>

              <div className="grid grid-cols-1 gap-2">
                {currentQuestion.options.map((option, idx) => {
                  const answered = selectedOpt !== null;
                  const isCorrect = idx === currentQuestion.answerIndex;
                  const isPicked = idx === selectedOpt;
                  let cls =
                    'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]';
                  if (answered && isCorrect) {
                    cls = 'border-emerald-600 bg-emerald-500/10 text-emerald-800';
                  } else if (answered && isPicked) {
                    cls = 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-hover)]';
                  }

                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={answered}
                      onClick={() => handleBlitzAnswer(idx)}
                      className={`btn-press rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${cls}`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span>{selectedOpt !== null ? currentQuestion.hint : 'Каждый верный ответ +100 в рейтинг'}</span>
                <Link to="/leaderboard" className="font-medium text-[var(--accent)] hover:underline">
                  Таблица лидеров →
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.section>
  );
}
