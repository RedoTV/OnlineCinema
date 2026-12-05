import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import {
  ArrowClockwise,
  ArrowsInSimple,
  ArrowsOutSimple,
  Crown,
  ShieldCheck,
  Sparkle,
  Ticket,
  Timer,
  Trophy,
} from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { FlappyRivalState, RoomPlayerPresence } from '../hooks/useTonightRoomHub';
import type { GameScoreResult } from '../types/cinema';
import {
  FLAPPY_BIRD_RADIUS,
  FLAPPY_BIRD_X,
  FLAPPY_CEILING_Y,
  FLAPPY_FLOOR_Y,
  FLAPPY_HEIGHT,
  FLAPPY_PIPE_WIDTH,
  FLAPPY_WIDTH,
  createInitialFlappyState,
  flapBird,
  stepFlappyState,
  type FlappyGameState,
} from '../utils/flappyEngine';

export interface CuratingBannerState {
  isPending: boolean;
  isReady: boolean;
  readyCount: number;
  startedBy?: string | null;
  onExitToResults?: () => void;
}

interface CinemaFlappyGameProps {
  seed?: number;
  roomCode?: string;
  playerName?: string;
  playerColor?: string;
  rivals?: FlappyRivalState[];
  presence?: RoomPlayerPresence[];
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  curatingBanner?: CuratingBannerState;
  onSendState?: (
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
  onFinishRun?: (score: number) => void;
  onPlayingChange?: (playing: boolean) => void;
}

export function CinemaFlappyGame({
  seed = 202612,
  roomCode,
  playerName,
  playerColor = '#C83E2B',
  rivals = [],
  presence = [],
  isFullscreen = false,
  onToggleFullscreen,
  curatingBanner,
  onSendState,
  onFinishRun,
  onPlayingChange,
}: CinemaFlappyGameProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const effectivePlayerName = playerName?.trim() || user?.displayName || 'Гость';
  const mode: 'solo' | 'coop' = roomCode ? 'coop' : 'solo';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<FlappyGameState>(createInitialFlappyState(seed));
  const rivalsRef = useRef<FlappyRivalState[]>(rivals);
  const submittedRunRef = useRef(false);
  const onSendStateRef = useRef(onSendState);
  const onFinishRunRef = useRef(onFinishRun);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onToggleFullscreenRef = useRef(onToggleFullscreen);
  const isFullscreenRef = useRef(isFullscreen);

  const [hud, setHud] = useState<{
    phase: FlappyGameState['phase'];
    score: number;
    coins: number;
    hasShield: boolean;
    slowMo: boolean;
  }>({
    phase: 'ready',
    score: 0,
    coins: 0,
    hasShield: false,
    slowMo: false,
  });
  const [lastResult, setLastResult] = useState<GameScoreResult | null>(null);

  const leaderboardQuery = useQuery({
    queryKey: ['game-leaderboard-mini', 'flappy'],
    queryFn: () => cinemaApi.getGameLeaderboard({ game: 'flappy', limit: 4, playerName: effectivePlayerName }),
    staleTime: 15_000,
  });

  const submitScoreMutation = useMutation({
    mutationFn: (payload: { score: number; coins: number }) =>
      cinemaApi.submitGameScore({
        gameKey: 'flappy',
        mode,
        playerName: effectivePlayerName,
        score: payload.score,
        coinsCollected: payload.coins,
        roomCode,
      }),
    onSuccess: (res) => {
      setLastResult(res);
      void queryClient.invalidateQueries({ queryKey: ['game-leaderboard-mini'] });
      void queryClient.invalidateQueries({ queryKey: ['game-leaderboard'] });
      if (res.isNewRecord && res.score >= 3) {
        confetti({ particleCount: 55, spread: 62, origin: { y: 0.65 }, colors: ['#C83E2B', '#141311', '#D97706'] });
      }
    },
  });
  const submitMutateRef = useRef(submitScoreMutation.mutate);

  useEffect(() => {
    rivalsRef.current = rivals;
    onSendStateRef.current = onSendState;
    onFinishRunRef.current = onFinishRun;
    onPlayingChangeRef.current = onPlayingChange;
    onToggleFullscreenRef.current = onToggleFullscreen;
    isFullscreenRef.current = isFullscreen;
    submitMutateRef.current = submitScoreMutation.mutate;
  });

  useEffect(() => {
    if (!isFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen]);

  const triggerFlap = useCallback(() => {
    const prev = stateRef.current;
    if (prev.phase === 'dead') {
      const fresh = flapBird(createInitialFlappyState(seed));
      stateRef.current = fresh;
      submittedRunRef.current = false;
      setLastResult(null);
      setHud({ phase: 'playing', score: 0, coins: 0, hasShield: false, slowMo: false });
      onPlayingChangeRef.current?.(true);
      return;
    }

    const next = flapBird(prev);
    stateRef.current = next;
    if (prev.phase === 'ready') {
      onPlayingChangeRef.current?.(true);
    }
    setHud({
      phase: next.phase,
      score: next.score,
      coins: next.coins,
      hasShield: next.hasShield,
      slowMo: performance.now() < next.slowMoUntilMs,
    });
  }, [seed]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'Escape' && isFullscreenRef.current) {
        e.preventDefault();
        onToggleFullscreenRef.current?.();
        return;
      }

      const isGameFocused = Boolean(containerRef.current?.contains(document.activeElement));
      const canControl = stateRef.current.phase === 'playing' || isFullscreenRef.current || isGameFocused;
      if (canControl && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW')) {
        e.preventDefault();
        triggerFlap();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerFlap]);

  useEffect(() => {
    let rafId = 0;
    let prevTs = performance.now();

    const loop = (now: number) => {
      const dtSec = (now - prevTs) / 1000;
      prevTs = now;

      const cur = stateRef.current;
      if (cur.phase === 'playing') {
        const next = stepFlappyState(cur, dtSec, now);
        stateRef.current = next;

        const slowMo = now < next.slowMoUntilMs;
        if (
          next.phase !== cur.phase ||
          next.score !== cur.score ||
          next.coins !== cur.coins ||
          next.hasShield !== cur.hasShield ||
          slowMo !== (now < cur.slowMoUntilMs)
        ) {
          setHud({
            phase: next.phase,
            score: next.score,
            coins: next.coins,
            hasShield: next.hasShield,
            slowMo,
          });
        }

        if (next.phase === 'dead') {
          onPlayingChangeRef.current?.(false);
          onFinishRunRef.current?.(next.score);
          onSendStateRef.current?.(
            {
              y: next.birdY,
              velocityY: next.velocityY,
              distanceX: next.distanceX,
              score: next.score,
              coins: next.coins,
              alive: false,
              hasShield: false,
              slowMoActive: false,
            },
            true,
          );
          if (!submittedRunRef.current && next.score > 0) {
            submittedRunRef.current = true;
            submitMutateRef.current({ score: next.score, coins: next.coins });
          }
        } else {
          onSendStateRef.current?.({
            y: next.birdY,
            velocityY: next.velocityY,
            distanceX: next.distanceX,
            score: next.score,
            coins: next.coins,
            alive: true,
            hasShield: next.hasShield,
            slowMoActive: slowMo,
          });
        }
      }

      drawCanvas(canvasRef.current, stateRef.current, rivalsRef.current, effectivePlayerName, playerColor, now);
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [effectivePlayerName, playerColor]);

  const liveStandings = useMemo(() => {
    if (!roomCode) return [];
    const list = [
      ...presence.map((p) => ({
        name: p.playerName,
        color: p.color,
        score: Math.max(p.bestRunScore, p.playerName === effectivePlayerName ? hud.score : 0),
        isMe: p.playerName === effectivePlayerName,
      })),
    ];
    if (!list.some((x) => x.isMe)) {
      list.push({ name: effectivePlayerName, color: playerColor, score: hud.score, isMe: true });
    }
    return list.sort((a, b) => b.score - a.score).slice(0, 4);
  }, [effectivePlayerName, hud.score, playerColor, presence, roomCode]);

  const bestPersonal = lastResult?.personalBest ?? leaderboardQuery.data?.currentUserEntry?.bestScore ?? 0;

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F8F7F4] p-4 sm:p-6 flex flex-col justify-between gap-3 outline-none overflow-hidden'
          : 'rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 sm:p-4 space-y-3 outline-none'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--ink-primary)]">Кино-Флэппи</span>
          <span className="rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] text-[var(--ink-secondary)]">
            {roomCode ? `Дуэль · ${rivals.length + 1} в полёте` : 'Соло'}
          </span>

          {isFullscreen && curatingBanner?.isPending && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-hover)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-ping" />
              {curatingBanner.startedBy ? `${curatingBanner.startedBy} запустил подбор…` : 'AI подбирает фильмы…'}
            </span>
          )}

          {isFullscreen && curatingBanner?.isReady && curatingBanner.readyCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onToggleFullscreen?.();
                curatingBanner.onExitToResults?.();
              }}
              className="btn-press inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-medium text-white cursor-pointer"
            >
              <Sparkle size={11} weight="fill" /> Подборка готова ({curatingBanner.readyCount}) · Смотреть
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 tabular-nums">
          {hud.hasShield && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              <ShieldCheck size={12} weight="fill" /> Каскадёр
            </span>
          )}
          {hud.slowMo && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-600/10 px-2 py-0.5 text-[10px] font-medium text-blue-700">
              <Timer size={12} weight="fill" /> Рапид
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] text-amber-700">
            <Ticket size={13} weight="fill" /> {hud.coins}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-hover)]">
            {hud.score}
          </span>
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              aria-label={isFullscreen ? 'Свернуть из полноэкранного режима' : 'Открыть на весь экран'}
            >
              {isFullscreen ? <ArrowsInSimple size={14} /> : <ArrowsOutSimple size={14} />}
              <span className="hidden sm:inline">{isFullscreen ? 'Свернуть (Esc)' : 'На весь экран'}</span>
            </button>
          )}
        </div>
      </div>

      {liveStandings.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums shrink-0">
          <Crown size={13} className="text-amber-600 shrink-0" weight="fill" />
          {liveStandings.map((p, idx) => (
            <span
              key={`${p.name}-${idx}`}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 border ${
                p.isMe
                  ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white font-medium'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: p.color }} />
              {p.name}: {p.score}
            </span>
          ))}
        </div>
      )}

      <div
        className={`relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[#F8F7F4] select-none ${
          isFullscreen ? 'flex-1 min-h-0 flex items-center justify-center' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={() => {
            containerRef.current?.focus({ preventScroll: true });
            triggerFlap();
          }}
          role="application"
          aria-label="Игровое поле Кино-Флэппи"
          className={
            isFullscreen
              ? 'block h-full max-h-full w-auto max-w-full aspect-[520/300] cursor-pointer touch-manipulation'
              : 'block w-full aspect-[520/300] cursor-pointer touch-manipulation'
          }
        />

        {hud.phase === 'ready' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#F8F7F4]/35 px-4 text-center">
            <span className="rounded-full bg-[var(--ink-primary)] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm">
              Кликните по экрану или нажмите Пробел, чтобы взлететь
            </span>
            <p className="mt-2 text-[11px] text-[var(--ink-secondary)]">
              Ловите золотые билеты (+3), щит каскадёра и рапид
            </p>
          </div>
        )}

        {hud.phase === 'dead' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#F8F7F4]/90 backdrop-blur-[2px] px-4 text-center space-y-2.5">
            {lastResult?.isNewRecord && lastResult.score > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                <Sparkle size={12} weight="fill" /> Новый личный рекорд!
              </span>
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Дубль завершён
              </span>
            )}
            <div className="text-2xl font-editorial font-semibold text-[var(--ink-primary)] tabular-nums">
              Счёт: {hud.score}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-[var(--ink-secondary)] tabular-nums">
              <span>Билеты: +{hud.coins * 3}</span>
              <span>Рекорд: {Math.max(bestPersonal, hud.score)}</span>
              {lastResult?.rank && <span>Место в рейтинге: #{lastResult.rank}</span>}
            </div>
            <button
              type="button"
              onClick={() => triggerFlap()}
              className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              <ArrowClockwise size={14} /> Сыграть ещё
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] shrink-0">
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <Trophy size={13} className="text-amber-600" weight="fill" />
          {(leaderboardQuery.data?.entries ?? []).slice(0, 3).map((e) => (
            <span key={e.rank}>
              #{e.rank} {e.playerName} ({e.bestScore})
            </span>
          ))}
        </div>
        <Link
          to="/leaderboard"
          onClick={() => {
            if (isFullscreen) onToggleFullscreen?.();
          }}
          className="font-medium text-[var(--accent)] hover:underline"
        >
          Таблица лидеров →
        </Link>
      </div>
    </div>
  );
}

function drawCanvas(
  canvas: HTMLCanvasElement | null,
  state: FlappyGameState,
  rivals: FlappyRivalState[],
  playerName: string,
  playerColor: string,
  nowMs: number,
) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = FLAPPY_WIDTH * dpr;
  const targetH = FLAPPY_HEIGHT * dpr;
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#F8F7F4';
  ctx.fillRect(0, 0, FLAPPY_WIDTH, FLAPPY_HEIGHT);

  ctx.strokeStyle = 'rgba(20, 19, 17, 0.04)';
  ctx.lineWidth = 1;
  const gridOffset = -(state.distanceX * 0.25) % 48;
  for (let x = gridOffset; x < FLAPPY_WIDTH; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, FLAPPY_CEILING_Y);
    ctx.lineTo(x, FLAPPY_FLOOR_Y);
    ctx.stroke();
  }

  if (nowMs < state.slowMoUntilMs) {
    ctx.fillStyle = 'rgba(29, 78, 216, 0.05)';
    ctx.fillRect(0, FLAPPY_CEILING_Y, FLAPPY_WIDTH, FLAPPY_FLOOR_Y - FLAPPY_CEILING_Y);
  }

  for (const pipe of state.pipes) {
    const topH = Math.max(0, pipe.gapY - pipe.gapHeight / 2 - FLAPPY_CEILING_Y);
    const botY = pipe.gapY + pipe.gapHeight / 2;
    const botH = Math.max(0, FLAPPY_FLOOR_Y - botY);

    ctx.fillStyle = '#141311';
    ctx.fillRect(pipe.x, FLAPPY_CEILING_Y, FLAPPY_PIPE_WIDTH, topH);
    ctx.fillRect(pipe.x, botY, FLAPPY_PIPE_WIDTH, botH);

    ctx.fillStyle = '#C83E2B';
    if (topH > 6) ctx.fillRect(pipe.x - 2, FLAPPY_CEILING_Y + topH - 6, FLAPPY_PIPE_WIDTH + 4, 6);
    if (botH > 6) ctx.fillRect(pipe.x - 2, botY, FLAPPY_PIPE_WIDTH + 4, 6);

    if (pipe.pickup && !pipe.pickupCollected) {
      const px = pipe.x + FLAPPY_PIPE_WIDTH / 2;
      const py = pipe.gapY + pipe.pickupOffsetY + Math.sin(nowMs / 210 + pipe.index) * 3;
      drawPickup(ctx, pipe.pickup, px, py);
    }
  }

  for (const rival of rivals) {
    const relX = Math.max(24, Math.min(FLAPPY_WIDTH - 24, FLAPPY_BIRD_X + (rival.distanceX - state.distanceX)));
    ctx.save();
    ctx.globalAlpha = rival.alive ? 0.68 : 0.3;
    drawBird(ctx, relX, rival.y, rival.velocityY, rival.color, rival.hasShield, false);

    ctx.font = '600 10px sans-serif';
    const tag = `${rival.playerName} · ${rival.score}`;
    const tw = ctx.measureText(tag).width + 10;
    ctx.fillStyle = 'rgba(20, 19, 17, 0.78)';
    ctx.beginPath();
    ctx.roundRect(relX - tw / 2, Math.max(FLAPPY_CEILING_Y + 2, rival.y - 30), tw, 15, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, relX, Math.max(FLAPPY_CEILING_Y + 9.5, rival.y - 22.5));
    ctx.restore();
  }

  const blinking = nowMs < state.invulnerableUntilMs && Math.floor(nowMs / 90) % 2 === 0;
  drawBird(ctx, FLAPPY_BIRD_X, state.birdY, state.velocityY, playerColor, state.hasShield, blinking);
  if (rivals.length > 0) {
    ctx.font = '700 10px sans-serif';
    ctx.fillStyle = '#141311';
    ctx.textAlign = 'center';
    ctx.fillText(playerName, FLAPPY_BIRD_X, Math.max(FLAPPY_CEILING_Y + 12, state.birdY - 20));
  }

  drawFilmStrip(ctx, 0, FLAPPY_CEILING_Y, state.distanceX);
  drawFilmStrip(ctx, FLAPPY_FLOOR_Y, FLAPPY_HEIGHT - FLAPPY_FLOOR_Y, state.distanceX);

  ctx.restore();
}

function drawFilmStrip(ctx: CanvasRenderingContext2D, y: number, height: number, distanceX: number) {
  ctx.fillStyle = '#141311';
  ctx.fillRect(0, y, FLAPPY_WIDTH, height);
  ctx.fillStyle = '#F8F7F4';
  const offset = -(distanceX % 24);
  for (let x = offset; x < FLAPPY_WIDTH + 24; x += 24) {
    ctx.fillRect(x, y + 4, 11, Math.max(4, height - 8));
  }
}

function drawPickup(ctx: CanvasRenderingContext2D, kind: 'coin' | 'shield' | 'slowmo', x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'coin') {
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.roundRect(-9, -6, 18, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+3', 0, 0.5);
  } else if (kind === 'shield') {
    ctx.fillStyle = '#0F766E';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Щ', 0, 0.5);
  } else {
    ctx.fillStyle = '#1D4ED8';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⏱', 0, 0.5);
  }
  ctx.restore();
}

function drawBird(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  velocityY: number,
  color: string,
  hasShield: boolean,
  blinking: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  if (blinking) ctx.globalAlpha = 0.45;

  const angle = Math.max(-0.45, Math.min(0.65, velocityY / 420));
  ctx.rotate(angle);

  if (hasShield) {
    ctx.strokeStyle = '#0F766E';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, FLAPPY_BIRD_RADIUS + 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, FLAPPY_BIRD_RADIUS + 1, FLAPPY_BIRD_RADIUS - 1, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.beginPath();
  ctx.ellipse(-3, 2 + (velocityY < 0 ? 2 : -1), 6, 4, -0.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(6, -4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#141311';
  ctx.beginPath();
  ctx.arc(7.2, -4, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(FLAPPY_BIRD_RADIUS, -2);
  ctx.lineTo(FLAPPY_BIRD_RADIUS + 6, 1.5);
  ctx.lineTo(FLAPPY_BIRD_RADIUS, 4);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
