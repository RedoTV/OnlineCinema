import { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Aperture,
  ArrowRight,
  GameController,
  Sparkle,
  Trophy,
  UserMinus,
  UserPlus,
  UsersThree,
} from '@phosphor-icons/react';
import { cn } from '../utils/cn';
import {
  CINEMA_BLITZ_QUESTIONS,
  evaluateFrameCatch,
  getCoopGoal,
  normalizePlayerNames,
  shuffleQuestions,
  type FrameCatchVerdict,
} from '../utils/tonightMiniGame';
import { SegmentedTabs } from './ui/SegmentedTabs';

interface TonightGameLoungeProps {
  players?: string[];
  compact?: boolean;
  allowQuickCoopToggle?: boolean;
}

type LoungeMode = 'blitz' | 'frame';

export function TonightGameLounge({
  players,
  compact = false,
  allowQuickCoopToggle = false,
}: TonightGameLoungeProps) {
  const [extraPlayers, setExtraPlayers] = useState<string[]>([]);
  const basePlayers = useMemo(() => normalizePlayerNames(players), [players]);
  const effectivePlayers = useMemo(
    () => normalizePlayerNames([...basePlayers, ...extraPlayers]),
    [basePlayers, extraPlayers],
  );
  const isCoop = effectivePlayers.length > 1;

  const [mode, setMode] = useState<LoungeMode>('blitz');
  const [scoresByPlayer, setScoresByPlayer] = useState<Record<string, number>>({});
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [turnIdx, setTurnIdx] = useState(0);

  // Blitz state
  const [questions] = useState(() => shuffleQuestions(CINEMA_BLITZ_QUESTIONS));
  const [questionIdx, setQuestionIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const autoAdvanceRef = useRef<number | null>(null);

  // Frame catch state
  const [needlePos, setNeedlePos] = useState(18);
  const needlePosRef = useRef(18);
  const needleDirRef = useRef(1);
  const [catchFeedback, setCatchFeedback] = useState<{
    verdict: FrameCatchVerdict;
    label: string;
    capturedAt: number;
    player: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (autoAdvanceRef.current !== null) window.clearTimeout(autoAdvanceRef.current);
    };
  }, []);

  useEffect(() => {
    if (mode !== 'frame') return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let prevTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min((now - prevTs) / 1000, 0.05);
      prevTs = now;

      const speed = prefersReduced ? 28 : 58 + Math.min(streak * 6, 42);
      let next = needlePosRef.current + needleDirRef.current * speed * dtSec;
      if (next >= 96) {
        next = 96;
        needleDirRef.current = -1;
      } else if (next <= 4) {
        next = 4;
        needleDirRef.current = 1;
      }

      needlePosRef.current = next;
      setNeedlePos(next);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, streak]);

  const activePlayer = effectivePlayers[turnIdx % effectivePlayers.length];
  const totalScore = effectivePlayers.reduce((sum, name) => sum + (scoresByPlayer[name] ?? 0), 0);
  const coopGoal = getCoopGoal(totalScore);
  const currentQuestion = questions[questionIdx % questions.length];

  function awardPoints(points: number) {
    if (points > 0) {
      const prevLevel = Math.floor(totalScore / 300);
      const nextLevel = Math.floor((totalScore + points) / 300);
      setScoresByPlayer((prev) => ({
        ...prev,
        [activePlayer]: (prev[activePlayer] ?? 0) + points,
      }));
      setStreak((prev) => {
        const next = prev + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
      if (nextLevel > prevLevel && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        void confetti({ particleCount: 45, spread: 60, origin: { y: 0.7 } });
      }
    } else {
      setStreak(0);
    }
  }

  function advanceTurnAndQuestion() {
    if (autoAdvanceRef.current !== null) {
      window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
    setSelectedOption(null);
    setQuestionIdx((prev) => (prev + 1) % questions.length);
    if (isCoop) setTurnIdx((prev) => (prev + 1) % effectivePlayers.length);
  }

  function handleBlitzAnswer(optionIdx: number) {
    if (selectedOption !== null) return;
    setSelectedOption(optionIdx);
    awardPoints(optionIdx === currentQuestion.answerIndex ? 100 : 0);

    autoAdvanceRef.current = window.setTimeout(() => {
      setSelectedOption(null);
      setQuestionIdx((prev) => (prev + 1) % questions.length);
      if (isCoop) setTurnIdx((prev) => (prev + 1) % effectivePlayers.length);
      autoAdvanceRef.current = null;
    }, 850);
  }

  function handleCatchFrame() {
    const pos = needlePosRef.current;
    const evaluation = evaluateFrameCatch(pos, 50);
    setCatchFeedback({ ...evaluation, capturedAt: pos, player: activePlayer });
    awardPoints(evaluation.points);
    if (isCoop) setTurnIdx((prev) => (prev + 1) % effectivePlayers.length);
  }

  function addCoopPlayer() {
    const nextNum = effectivePlayers.length + 1;
    if (nextNum > 5) return;
    setExtraPlayers((prev) => [...prev, `Игрок ${nextNum}`]);
  }

  function removeLastCoopPlayer() {
    setExtraPlayers((prev) => prev.slice(0, -1));
  }

  return (
    <div
      className={cn(
        'rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex flex-col justify-between gap-4',
        compact ? 'p-4 sm:p-5 min-h-[288px]' : 'surface-card p-5 sm:p-6 min-h-[320px]',
      )}
    >
      {/* Top Bar: Mode switcher, Player Mode badge & Score */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            value={mode}
            onChange={setMode}
            options={[
              { id: 'blitz', label: isCoop ? 'Кино-дуэль' : 'Кино-блиц' },
              { id: 'frame', label: isCoop ? 'Синхронный дубль' : 'Поймай кадр' },
            ]}
          />

          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium',
              isCoop
                ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-hover)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]',
            )}
          >
            {isCoop ? <UsersThree size={13} weight="fill" /> : <GameController size={13} />}
            {isCoop ? `Кооператив · ${effectivePlayers.length}` : 'Соло'}
          </span>

          {allowQuickCoopToggle && (
            <div className="inline-flex items-center gap-1">
              {effectivePlayers.length < 5 && (
                <button
                  type="button"
                  onClick={addCoopPlayer}
                  className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <UserPlus size={12} /> + Игрок
                </button>
              )}
              {extraPlayers.length > 0 && (
                <button
                  type="button"
                  onClick={removeLastCoopPlayer}
                  aria-label="Убрать добавленного игрока"
                  className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--ink-secondary)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <UserMinus size={12} />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium tabular-nums">
          <Trophy size={13} weight="fill" className="text-[var(--accent)]" />
          <span>{isCoop ? `Команда: ${totalScore}` : `Очки: ${totalScore}`}</span>
          <span className="text-[var(--ink-muted)]">·</span>
          <span>Серия: {streak}</span>
          {bestStreak > 1 && (
            <>
              <span className="text-[var(--ink-muted)]">·</span>
              <span className="text-[var(--ink-secondary)]">Рекорд: {bestStreak}</span>
            </>
          )}
        </div>
      </div>

      {/* Co-op Hot-Seat Players Strip & Team Milestone */}
      {isCoop && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {effectivePlayers.map((name) => {
                const isTurn = name === activePlayer;
                return (
                  <span
                    key={name}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] tabular-nums border transition',
                      isTurn
                        ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)] font-medium'
                        : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                    )}
                  >
                    <span>{isTurn ? `Ход: ${name}` : name}</span>
                    <span className={isTurn ? 'text-white/75' : 'text-[var(--ink-muted)]'}>
                      {scoresByPlayer[name] ?? 0}
                    </span>
                  </span>
                );
              })}
            </div>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              Цель ур. {coopGoal.level}: {totalScore} / {coopGoal.currentTarget}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300 ease-out"
              style={{ width: `${coopGoal.progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Game Body */}
      {mode === 'blitz' ? (
        <div className="flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] uppercase tracking-wider">
              <span>{isCoop ? `Отвечает: ${activePlayer}` : 'Угадайте тайтл по описанию'}</span>
              <span className="tabular-nums">Вопрос {(questionIdx % questions.length) + 1}</span>
            </div>
            <p className="font-editorial text-base font-semibold text-[var(--ink-primary)] leading-snug">
              {currentQuestion.clue}
            </p>
          </div>

          <div className="space-y-2">
            {currentQuestion.options.map((option, idx) => {
              const isAnswered = selectedOption !== null;
              const isCorrectOption = idx === currentQuestion.answerIndex;
              const isChosen = idx === selectedOption;

              return (
                <button
                  key={option}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => handleBlitzAnswer(idx)}
                  className={cn(
                    'btn-press w-full text-left rounded-xl border px-3.5 py-2 text-xs transition cursor-pointer disabled:cursor-default',
                    !isAnswered &&
                      'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]',
                    isAnswered && isCorrectOption && 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium',
                    isAnswered && !isCorrectOption && isChosen && 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-hover)]',
                    isAnswered && !isCorrectOption && !isChosen && 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 text-[var(--ink-muted)]',
                  )}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] min-h-[20px]">
            <span className="text-[var(--ink-secondary)]">
              {selectedOption !== null
                ? selectedOption === currentQuestion.answerIndex
                  ? `Верно! +100 — ${currentQuestion.hint}`
                  : `Не совсем: это «${currentQuestion.options[currentQuestion.answerIndex]}»`
                : isCoop
                  ? 'Очки идут в копилку игрока и в общую цель команды'
                  : 'За каждый верный ответ начисляется +100 очков'}
            </span>
            <button
              type="button"
              onClick={advanceTurnAndQuestion}
              className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline cursor-pointer shrink-0 ml-2"
            >
              Дальше <ArrowRight size={12} />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
              <span>{isCoop ? `35-мм затвор · ход: ${activePlayer}` : '35-мм затвор'}</span>
              {isCoop && <Aperture size={13} />}
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Нажмите «Снять дубль», когда маркер попадёт в центр зелёной рамки фокуса.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="relative h-16 w-full overflow-hidden rounded-xl bg-[#141311] border border-white/10 shadow-inner">
              <div className="absolute inset-x-0 top-1 flex justify-between px-2 opacity-25 pointer-events-none" aria-hidden="true">
                {Array.from({ length: 14 }).map((_, i) => (
                  <span key={i} className="h-1 w-2 rounded-xs bg-white" />
                ))}
              </div>
              <div className="absolute inset-x-0 bottom-1 flex justify-between px-2 opacity-25 pointer-events-none" aria-hidden="true">
                {Array.from({ length: 14 }).map((_, i) => (
                  <span key={i} className="h-1 w-2 rounded-xs bg-white" />
                ))}
              </div>

              <div className="absolute inset-y-2.5 rounded-lg bg-white/8 border border-white/15" style={{ left: '33%', width: '34%' }} />
              <div className="absolute inset-y-2 rounded-lg bg-emerald-500/20 border-2 border-emerald-400/80" style={{ left: '42%', width: '16%' }} />

              {catchFeedback && (
                <div
                  className="absolute inset-y-3 w-0.5 bg-white/55"
                  style={{ left: `${catchFeedback.capturedAt}%`, transform: 'translateX(-50%)' }}
                />
              )}

              <div
                className="absolute inset-y-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_10px_rgba(200,62,43,0.9)]"
                style={{ left: `${needlePos}%`, transform: 'translateX(-50%)' }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCatchFrame}
                className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 cursor-pointer"
              >
                <Sparkle size={14} weight="fill" className="text-[var(--accent)]" />
                {isCoop ? `Снять дубль (${activePlayer})` : 'Снять дубль'}
              </button>

              <span
                className={cn(
                  'text-xs font-medium tabular-nums',
                  catchFeedback?.verdict === 'perfect'
                    ? 'text-emerald-700'
                    : catchFeedback?.verdict === 'good'
                      ? 'text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)]',
                )}
              >
                {catchFeedback
                  ? `${catchFeedback.player}: ${catchFeedback.label}`
                  : 'Скорость растёт с каждой успешной серией'}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-[var(--ink-muted)]">
            Точное попадание в центр: +100 · По краю рамки: +50
          </div>
        </div>
      )}
    </div>
  );
}
