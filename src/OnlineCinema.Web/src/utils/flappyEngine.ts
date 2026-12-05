export const FLAPPY_WIDTH = 520;
export const FLAPPY_HEIGHT = 300;
export const FLAPPY_BIRD_X = 108;
export const FLAPPY_BIRD_RADIUS = 13;
export const FLAPPY_PIPE_WIDTH = 44;
export const FLAPPY_PIPE_SPACING = 230;
export const FLAPPY_FLOOR_Y = FLAPPY_HEIGHT - 22;
export const FLAPPY_CEILING_Y = 18;

export type FlappyPickupKind = 'coin' | 'shield' | 'slowmo';

export interface FlappyPipeColumn {
  index: number;
  x: number;
  gapY: number;
  gapHeight: number;
  passed: boolean;
  pickup: FlappyPickupKind | null;
  pickupOffsetY: number;
  pickupCollected: boolean;
}

export interface FlappyGameState {
  seed: number;
  phase: 'ready' | 'playing' | 'dead';
  birdY: number;
  velocityY: number;
  distanceX: number;
  pipesPassed: number;
  bonusScore: number;
  coins: number;
  score: number;
  hasShield: boolean;
  slowMoUntilMs: number;
  invulnerableUntilMs: number;
  nextPipeIndex: number;
  pipes: FlappyPipeColumn[];
}

export function createSeededRandom(seed: number): () => number {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getPipeColumnSpec(index: number, seed: number): Omit<FlappyPipeColumn, 'x' | 'passed' | 'pickupCollected'> {
  const columnSeed = (Math.imul(seed || 1337, 374761393) + Math.imul(index + 1, 668265263)) >>> 0;
  const rng = createSeededRandom(columnSeed);
  const gapHeight = Math.max(88, 114 - Math.min(26, Math.floor(index / 2)));
  const minCenter = FLAPPY_CEILING_Y + gapHeight / 2 + 24;
  const maxCenter = FLAPPY_FLOOR_Y - gapHeight / 2 - 24;
  const gapY = minCenter + rng() * Math.max(12, maxCenter - minCenter);

  let pickup: FlappyPickupKind | null = null;
  if (index > 0 && index % 7 === 0) {
    pickup = 'slowmo';
  } else if (index > 0 && index % 5 === 0) {
    pickup = 'shield';
  } else if (rng() < 0.58) {
    pickup = 'coin';
  }

  const pickupOffsetY = (rng() - 0.5) * (gapHeight * 0.36);

  return {
    index,
    gapY,
    gapHeight,
    pickup,
    pickupOffsetY,
  };
}

export function createInitialFlappyState(seed: number): FlappyGameState {
  const initialPipes: FlappyPipeColumn[] = [];
  for (let i = 0; i < 4; i++) {
    const spec = getPipeColumnSpec(i, seed);
    initialPipes.push({
      ...spec,
      x: FLAPPY_WIDTH + 90 + i * FLAPPY_PIPE_SPACING,
      passed: false,
      pickupCollected: false,
    });
  }

  return {
    seed,
    phase: 'ready',
    birdY: FLAPPY_HEIGHT / 2 - 8,
    velocityY: 0,
    distanceX: 0,
    pipesPassed: 0,
    bonusScore: 0,
    coins: 0,
    score: 0,
    hasShield: false,
    slowMoUntilMs: 0,
    invulnerableUntilMs: 0,
    nextPipeIndex: 4,
    pipes: initialPipes,
  };
}

export function flapBird(state: FlappyGameState): FlappyGameState {
  if (state.phase === 'dead') return state;
  return {
    ...state,
    phase: 'playing',
    velocityY: -258,
  };
}

export function stepFlappyState(state: FlappyGameState, dtSec: number, nowMs: number): FlappyGameState {
  if (state.phase !== 'playing') return state;

  const clampedDt = Math.min(Math.max(dtSec, 0.001), 0.045);
  const slowFactor = nowMs < state.slowMoUntilMs ? 0.65 : 1;
  const baseSpeed = 148 + Math.min(state.pipesPassed * 2.1, 52);
  const horizontalSpeed = baseSpeed * slowFactor;

  const gravity = 760;
  let velocityY = state.velocityY + gravity * clampedDt;
  let birdY = state.birdY + velocityY * clampedDt;
  const distanceX = state.distanceX + horizontalSpeed * clampedDt;

  let pipesPassed = state.pipesPassed;
  let bonusScore = state.bonusScore;
  let coins = state.coins;
  let hasShield = state.hasShield;
  let slowMoUntilMs = state.slowMoUntilMs;
  let invulnerableUntilMs = state.invulnerableUntilMs;

  const nextPipes: FlappyPipeColumn[] = [];
  let collided = birdY + FLAPPY_BIRD_RADIUS >= FLAPPY_FLOOR_Y || birdY - FLAPPY_BIRD_RADIUS <= FLAPPY_CEILING_Y;

  if (birdY - FLAPPY_BIRD_RADIUS < FLAPPY_CEILING_Y) {
    birdY = FLAPPY_CEILING_Y + FLAPPY_BIRD_RADIUS;
    velocityY = Math.max(0, velocityY);
  }

  for (const pipe of state.pipes) {
    const moved: FlappyPipeColumn = { ...pipe, x: pipe.x - horizontalSpeed * clampedDt };

    if (!moved.passed && moved.x + FLAPPY_PIPE_WIDTH < FLAPPY_BIRD_X - FLAPPY_BIRD_RADIUS) {
      moved.passed = true;
      pipesPassed += 1;
    }

    if (moved.pickup && !moved.pickupCollected) {
      const px = moved.x + FLAPPY_PIPE_WIDTH / 2;
      const py = moved.gapY + moved.pickupOffsetY;
      const dx = FLAPPY_BIRD_X - px;
      const dy = birdY - py;
      if (dx * dx + dy * dy <= (FLAPPY_BIRD_RADIUS + 11) * (FLAPPY_BIRD_RADIUS + 11)) {
        moved.pickupCollected = true;
        if (moved.pickup === 'coin') {
          coins += 1;
          bonusScore += 3;
        } else if (moved.pickup === 'shield') {
          hasShield = true;
          bonusScore += 1;
        } else if (moved.pickup === 'slowmo') {
          slowMoUntilMs = Math.max(slowMoUntilMs, nowMs) + 4000;
          bonusScore += 1;
        }
      }
    }

    const overlapsX =
      FLAPPY_BIRD_X + FLAPPY_BIRD_RADIUS - 3 > moved.x &&
      FLAPPY_BIRD_X - FLAPPY_BIRD_RADIUS + 3 < moved.x + FLAPPY_PIPE_WIDTH;

    if (overlapsX) {
      const gapTop = moved.gapY - moved.gapHeight / 2;
      const gapBottom = moved.gapY + moved.gapHeight / 2;
      if (birdY - FLAPPY_BIRD_RADIUS + 3 < gapTop || birdY + FLAPPY_BIRD_RADIUS - 3 > gapBottom) {
        collided = true;
      }
    }

    if (moved.x + FLAPPY_PIPE_WIDTH > -40) {
      nextPipes.push(moved);
    }
  }

  let nextPipeIndex = state.nextPipeIndex;
  while (nextPipes.length < 4) {
    const tailX = nextPipes.length > 0 ? nextPipes[nextPipes.length - 1].x : FLAPPY_WIDTH;
    const spec = getPipeColumnSpec(nextPipeIndex, state.seed);
    nextPipes.push({
      ...spec,
      x: tailX + FLAPPY_PIPE_SPACING,
      passed: false,
      pickupCollected: false,
    });
    nextPipeIndex += 1;
  }

  let phase: FlappyGameState['phase'] = state.phase;
  if (collided) {
    if (birdY + FLAPPY_BIRD_RADIUS >= FLAPPY_FLOOR_Y) {
      if (hasShield && nowMs >= invulnerableUntilMs) {
        hasShield = false;
        invulnerableUntilMs = nowMs + 1100;
        birdY = FLAPPY_FLOOR_Y - FLAPPY_BIRD_RADIUS - 14;
        velocityY = -230;
      } else if (nowMs >= invulnerableUntilMs) {
        birdY = FLAPPY_FLOOR_Y - FLAPPY_BIRD_RADIUS;
        phase = 'dead';
      }
    } else if (hasShield && nowMs >= invulnerableUntilMs) {
      hasShield = false;
      invulnerableUntilMs = nowMs + 1100;
    } else if (nowMs >= invulnerableUntilMs) {
      phase = 'dead';
    }
  }

  return {
    ...state,
    phase,
    birdY,
    velocityY,
    distanceX,
    pipesPassed,
    bonusScore,
    coins,
    score: pipesPassed + bonusScore,
    hasShield,
    slowMoUntilMs,
    invulnerableUntilMs,
    nextPipeIndex,
    pipes: nextPipes,
  };
}
