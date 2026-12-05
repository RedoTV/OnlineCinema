import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Aperture,
  ArrowRight,
  CheckCircle,
  FilmReel,
  GameController,
  Sparkle,
  Trophy,
} from '@phosphor-icons/react';
import {
  CINEMA_BLITZ_QUESTIONS,
  evaluateFrameCatch,
  shuffleQuestions,
  type FrameCatchVerdict,
} from '../utils/tonightMiniGame';

interface TonightCuratingLoaderProps {
  useAi?: boolean;
  modelName?: string | null;
  promptPreview?: string;
}

const CURATING_STAGES = [
  { thresholdMs: 0, label: 'Разбираем описание и настроение' },
  { thresholdMs: 1300, label: 'Ищем совпадения в каталоге «Ракурса»' },
  { thresholdMs: 2800, label: 'Проверяем библиотеку Kino API' },
  { thresholdMs: 4800, label: 'Готовим финальный шорт-лист и комментарии' },
];

type MiniGameMode = 'blitz' | 'frame';

export function TonightCuratingLoader({
  useAi = false,
  modelName,
  promptPreview,
}: TonightCuratingLoaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [gameMode, setGameMode] = useState<MiniGameMode>('blitz');

  // Shared score & streak across both mini-game modes
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  // Mode 1: Cinema Blitz quiz
  const [questions] = useState(() => shuffleQuestions(CINEMA_BLITZ_QUESTIONS));
  const [questionIdx, setQuestionIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const autoAdvanceRef = useRef<number | null>(null);

  // Mode 2: Catch the Frame shutter timing
  const [needlePos, setNeedlePos] = useState(18);
  const needlePosRef = useRef(18);
  const needleDirRef = useRef(1);
  const [catchFeedback, setCatchFeedback] = useState<{
    verdict: FrameCatchVerdict;
    label: string;
    capturedAt: number;
  } | null>(null);

  useEffect(() => {
    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      setElapsedMs(performance.now() - startedAt);
    }, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (autoAdvanceRef.current !== null) {
        window.clearTimeout(autoAdvanceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (gameMode !== 'frame') return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let prevTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min((now - prevTs) / 1000, 0.05);
      prevTs = now;

      const baseSpeed = prefersReduced ? 28 : 58 + Math.min(streak * 6, 42);
      let next = needlePosRef.current + needleDirRef.current * baseSpeed * dtSec;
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
  }, [gameMode, streak]);

  const activeStageIdx = CURATING_STAGES.reduce(
    (acc, stage, idx) => (elapsedMs >= stage.thresholdMs ? idx : acc),
    0,
  );
  const progressPercent = Math.min(94, Math.max(8, Math.round((1 - Math.exp(-elapsedMs / 4200)) * 96)));
  const currentQuestion = questions[questionIdx % questions.length];

  function advanceQuestion() {
    if (autoAdvanceRef.current !== null) {
      window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
    setSelectedOption(null);
    setQuestionIdx((prev) => (prev + 1) % questions.length);
  }

  function handleBlitzAnswer(optionIdx: number) {
    if (selectedOption !== null) return;
    setSelectedOption(optionIdx);

    if (optionIdx === currentQuestion.answerIndex) {
      setScore((prev) => prev + 100);
      setStreak((prev) => {
        const next = prev + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
    } else {
      setStreak(0);
    }

    autoAdvanceRef.current = window.setTimeout(() => {
      setSelectedOption(null);
      setQuestionIdx((prev) => (prev + 1) % questions.length);
      autoAdvanceRef.current = null;
    }, 850);
  }

  function handleCatchFrame() {
    const pos = needlePosRef.current;
    const evaluation = evaluateFrameCatch(pos, 50);
    setCatchFeedback({ ...evaluation, capturedAt: pos });

    if (evaluation.points > 0) {
      setScore((prev) => prev + evaluation.points);
      setStreak((prev) => {
        const next = prev + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
    } else {
      setStreak(0);
    }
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
        {/* Left: Live 4-Stage Curating Simulation */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-hover)]">
                <FilmReel size={16} weight="duotone" className="animate-spin [animation-duration:3.5s]" />
                <span>{useAi ? 'AI-куратор в работе' : 'Подбираем совпадения'}</span>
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
                {useAi ? 'AI-куратор собирает подборку' : 'Собираем подборку'}
              </h2>
              {promptPreview && (
                <p className="mt-1.5 rounded-lg border-l-2 border-[var(--accent)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] line-clamp-2">
                  «{promptPreview}»
                </p>
              )}
            </div>

            {/* Smooth asymptotic progress bar */}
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

            {/* 4 progressive stages */}
            <ol className="space-y-2.5 pt-1">
              {CURATING_STAGES.map((stage, idx) => {
                const isDone = idx < activeStageIdx;
                const isActive = idx === activeStageIdx;
                return (
                  <li
                    key={stage.label}
                    className={`flex items-center gap-2.5 text-xs transition-colors ${
                      isDone
                        ? 'text-[var(--ink-primary)] font-medium'
                        : isActive
                          ? 'text-[var(--ink-primary)] font-medium'
                          : 'text-[var(--ink-muted)]'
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
            Пока нейросеть ищет точные фильмы и сериалы, можете сыграть в мини-игру справа — результаты откроются автоматически.
          </p>
        </div>

        {/* Right: Interactive Mini-Game */}
        <div className="lg:col-span-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5 flex flex-col justify-between gap-4 min-h-[276px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] text-xs">
              <button
                type="button"
                onClick={() => setGameMode('blitz')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium cursor-pointer transition ${
                  gameMode === 'blitz'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                <GameController size={13} /> Кино-блиц
              </button>
              <button
                type="button"
                onClick={() => setGameMode('frame')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium cursor-pointer transition ${
                  gameMode === 'frame'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                <Aperture size={13} /> Поймай кадр
              </button>
            </div>

            <div className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium tabular-nums">
              <Trophy size={13} weight="fill" className="text-[var(--accent)]" />
              <span>Очки: {score}</span>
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

          {gameMode === 'blitz' ? (
            <div className="flex-1 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] uppercase tracking-wider">
                  <span>Угадайте тайтл по описанию</span>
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

                  let stateStyle =
                    'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]';
                  if (isAnswered) {
                    if (isCorrectOption) {
                      stateStyle = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium';
                    } else if (isChosen) {
                      stateStyle = 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-hover)]';
                    } else {
                      stateStyle = 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 text-[var(--ink-muted)]';
                    }
                  }

                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleBlitzAnswer(idx)}
                      className={`btn-press w-full text-left rounded-xl border px-3.5 py-2 text-xs transition cursor-pointer disabled:cursor-default ${stateStyle}`}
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
                    : 'За каждый верный ответ начисляется +100 очков'}
                </span>
                <button
                  type="button"
                  onClick={advanceQuestion}
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline cursor-pointer shrink-0 ml-2"
                >
                  Дальше <ArrowRight size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  35-мм затвор
                </div>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Нажмите «Снять дубль», когда маркер попадёт в центр зелёной рамки фокуса.
                </p>
              </div>

              {/* Matte cinema viewfinder track */}
              <div className="space-y-2.5">
                <div className="relative h-16 w-full overflow-hidden rounded-xl bg-[#141311] border border-white/10 shadow-inner">
                  {/* Subtle film sprocket marks */}
                  <div
                    className="absolute inset-x-0 top-1 flex justify-between px-2 opacity-25 pointer-events-none"
                    aria-hidden="true"
                  >
                    {Array.from({ length: 14 }).map((_, i) => (
                      <span key={i} className="h-1 w-2 rounded-xs bg-white" />
                    ))}
                  </div>
                  <div
                    className="absolute inset-x-0 bottom-1 flex justify-between px-2 opacity-25 pointer-events-none"
                    aria-hidden="true"
                  >
                    {Array.from({ length: 14 }).map((_, i) => (
                      <span key={i} className="h-1 w-2 rounded-xs bg-white" />
                    ))}
                  </div>

                  {/* Good outer zone (33%..67%) */}
                  <div
                    className="absolute inset-y-2.5 rounded-lg bg-white/8 border border-white/15"
                    style={{ left: '33%', width: '34%' }}
                  />

                  {/* Sweet spot target center window (42%..58%) */}
                  <div
                    className="absolute inset-y-2 rounded-lg bg-emerald-500/20 border-2 border-emerald-400/80"
                    style={{ left: '42%', width: '16%' }}
                  />

                  {/* Last capture ghost marker */}
                  {catchFeedback && (
                    <div
                      className="absolute inset-y-3 w-0.5 bg-white/55"
                      style={{ left: `${catchFeedback.capturedAt}%`, transform: 'translateX(-50%)' }}
                    />
                  )}

                  {/* Moving vermilion shutter needle */}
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
                    Снять дубль
                  </button>

                  <span
                    className={`text-xs font-medium tabular-nums ${
                      catchFeedback?.verdict === 'perfect'
                        ? 'text-emerald-700'
                        : catchFeedback?.verdict === 'good'
                          ? 'text-[var(--ink-primary)]'
                          : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {catchFeedback ? catchFeedback.label : 'Скорость растёт с каждой успешной серией'}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-[var(--ink-muted)]">
                Точное попадание в центр: +100 · По краю рамки: +50
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.section>
  );
}
