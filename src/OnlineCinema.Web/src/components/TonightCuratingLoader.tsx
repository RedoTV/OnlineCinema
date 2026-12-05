import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle, FilmReel } from '@phosphor-icons/react';
import { TonightGameLounge } from './TonightGameLounge';

interface TonightCuratingLoaderProps {
  useAi?: boolean;
  modelName?: string | null;
  promptPreview?: string;
  players?: string[];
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
  players,
}: TonightCuratingLoaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    const startedAt = performance.now();
    const timer = window.setInterval(() => setElapsedMs(performance.now() - startedAt), 100);
    return () => window.clearInterval(timer);
  }, []);

  const activeStageIdx = CURATING_STAGES.reduce(
    (acc, stage, idx) => (elapsedMs >= stage.thresholdMs ? idx : acc),
    0,
  );
  const progressPercent = Math.min(94, Math.max(8, Math.round((1 - Math.exp(-elapsedMs / 4200)) * 96)));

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

            <ol className="space-y-2.5 pt-1">
              {CURATING_STAGES.map((stage, idx) => {
                const isDone = idx < activeStageIdx;
                const isActive = idx === activeStageIdx;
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
            Пока нейросеть ищет точные фильмы и сериалы, можете сыграть в мини-игру справа — результаты откроются автоматически.
          </p>
        </div>

        <div className="lg:col-span-6">
          <TonightGameLounge players={players} compact />
        </div>
      </div>
    </motion.section>
  );
}
