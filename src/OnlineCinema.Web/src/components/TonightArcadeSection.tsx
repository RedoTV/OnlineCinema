import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { GameController, Trophy } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { FlappyRivalState, RoomPlayerPresence } from '../hooks/useTonightRoomHub';
import { CINEMA_BLITZ_QUESTIONS, shuffleQuestions } from '../utils/tonightMiniGame';
import { CinemaFlappyGame, type CuratingBannerState } from './CinemaFlappyGame';
import { SegmentedTabs } from './ui/SegmentedTabs';

interface TonightArcadeSectionProps {
  roomCode?: string;
  gameSeed?: number;
  playerName?: string;
  playerColor?: string;
  rivals?: FlappyRivalState[];
  presence?: RoomPlayerPresence[];
  curatingBanner?: CuratingBannerState;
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
}

export function TonightArcadeSection({
  roomCode,
  gameSeed = 202612,
  playerName,
  playerColor,
  rivals,
  presence,
  curatingBanner,
  onSendFlappyState,
  onFlappyFinish,
}: TonightArcadeSectionProps) {
  const { user } = useAuth();
  const [miniGame, setMiniGame] = useState<'flappy' | 'blitz'>('flappy');
  const [isFullscreen, setIsFullscreen] = useState(false);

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
    return () => {
      if (autoAdvanceRef.current !== null) window.clearTimeout(autoAdvanceRef.current);
    };
  }, []);

  const currentQuestion = questions[questionIdx % questions.length];

  function handleBlitzAnswer(optIndex: number) {
    if (selectedOpt !== null) return;
    setSelectedOpt(optIndex);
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
    <section className="surface-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            <GameController size={15} weight="duotone" className="text-[var(--accent)]" />
            <span>{roomCode ? 'Совместная аркада комнаты' : 'Кино-аркада под рукой'}</span>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            {roomCode
              ? 'Играйте на одной трассе с друзьями сразу, пока формулируете запрос и ждёте нейросеть — при желании разворачивается на весь экран.'
              : 'Запускайте сразу, пока думаете над запросом или ждёте ответ AI-куратора. Рекорды попадают в общую таблицу лидеров.'}
          </p>
        </div>

        <SegmentedTabs
          value={miniGame}
          onChange={setMiniGame}
          size="sm"
          className="self-start sm:self-auto"
          options={[
            { id: 'flappy', label: roomCode ? 'Кино-Флэппи (Live)' : 'Кино-Флэппи' },
            { id: 'blitz', label: 'Кино-блиц' },
          ]}
        />
      </div>

      {miniGame === 'flappy' ? (
        <CinemaFlappyGame
          key={roomCode ?? 'solo'}
          seed={gameSeed}
          roomCode={roomCode}
          playerName={effectivePlayerName}
          playerColor={playerColor}
          rivals={rivals}
          presence={presence}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => setIsFullscreen((v) => !v)}
          curatingBanner={curatingBanner}
          onSendState={onSendFlappyState}
          onFinishRun={onFlappyFinish}
        />
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-[var(--ink-muted)]">Угадайте фильм или сериал по короткой сцене</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-hover)]">
              <Trophy size={12} weight="fill" /> {blitzScore}
            </span>
          </div>

          <p className="text-sm font-medium text-[var(--ink-primary)] leading-snug">{currentQuestion.clue}</p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                  className={`btn-press rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${cls}`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span>{selectedOpt !== null ? currentQuestion.hint : 'Верный ответ приносит +100 очков в рейтинг'}</span>
            <Link to="/leaderboard" className="font-medium text-[var(--accent)] hover:underline">
              Таблица лидеров →
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
