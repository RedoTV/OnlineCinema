import type { FlappyRivalState } from '../hooks/useTonightRoomHub';
import {
  FLAPPY_BIRD_RADIUS,
  FLAPPY_BIRD_X,
  FLAPPY_CEILING_Y,
  FLAPPY_FLOOR_Y,
  FLAPPY_HEIGHT,
  FLAPPY_PIPE_WIDTH,
  FLAPPY_WIDTH,
  type FlappyGameState,
  type FlappyPickupKind,
} from './flappyEngine';

export interface FlappyParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'feather' | 'spark' | 'ring' | 'dust';
  rotation: number;
  vRot: number;
}

export interface FlappyFloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface FlappyVisualEffects {
  particles: FlappyParticle[];
  floatingTexts: FlappyFloatingText[];
  flapImpulseMs: number;
  flashAlpha: number;
}

export function createVisualEffects(): FlappyVisualEffects {
  return {
    particles: [],
    floatingTexts: [],
    flapImpulseMs: -1000,
    flashAlpha: 0,
  };
}

export function spawnFlapBurst(fx: FlappyVisualEffects, x: number, y: number, color: string) {
  for (let i = 0; i < 4; i++) {
    fx.particles.push({
      x: x - 6 + Math.random() * 4,
      y: y + (Math.random() - 0.5) * 8,
      vx: -35 - Math.random() * 45,
      vy: 15 + (Math.random() - 0.3) * 45,
      size: 2.2 + Math.random() * 2.4,
      life: 0.42 + Math.random() * 0.18,
      maxLife: 0.6,
      color: i === 0 ? '#FFFFFF' : color,
      kind: 'feather',
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 8,
    });
  }
}

export function spawnPipeScoreText(fx: FlappyVisualEffects, x: number, y: number) {
  fx.floatingTexts.push({
    x,
    y: Math.max(FLAPPY_CEILING_Y + 26, Math.min(FLAPPY_FLOOR_Y - 26, y)),
    vy: -26,
    text: '+1',
    color: '#141311',
    life: 0.72,
    maxLife: 0.72,
  });
}

export function spawnPickupBurst(fx: FlappyVisualEffects, x: number, y: number, kind: FlappyPickupKind) {
  const palette =
    kind === 'coin'
      ? { color: '#D97706', text: '+3 Билет' }
      : kind === 'shield'
        ? { color: '#0F766E', text: 'Щит Каскадёр' }
        : { color: '#1D4ED8', text: 'Рапид ×0.65' };

  fx.particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    size: 26,
    life: 0.42,
    maxLife: 0.42,
    color: palette.color,
    kind: 'ring',
    rotation: 0,
    vRot: 0,
  });

  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
    const speed = 40 + Math.random() * 65;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      size: 1.8 + Math.random() * 2.2,
      life: 0.48 + Math.random() * 0.16,
      maxLife: 0.64,
      color: i % 2 === 0 ? palette.color : '#FBBF24',
      kind: 'spark',
      rotation: a,
      vRot: 0,
    });
  }

  fx.floatingTexts.push({
    x,
    y: Math.max(FLAPPY_CEILING_Y + 28, y - 10),
    vy: -34,
    text: palette.text,
    color: palette.color,
    life: 0.95,
    maxLife: 0.95,
  });
}

export function spawnShieldBreak(fx: FlappyVisualEffects, x: number, y: number) {
  fx.flashAlpha = 0.25;
  fx.particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    size: 38,
    life: 0.48,
    maxLife: 0.48,
    color: '#0F766E',
    kind: 'ring',
    rotation: 0,
    vRot: 0,
  });
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    const spd = 65 + Math.random() * 55;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: 3,
      life: 0.5,
      maxLife: 0.5,
      color: '#10B981',
      kind: 'spark',
      rotation: a,
      vRot: 0,
    });
  }
  fx.floatingTexts.push({
    x,
    y: y - 16,
    vy: -30,
    text: 'Щит спас!',
    color: '#0F766E',
    life: 0.95,
    maxLife: 0.95,
  });
}

export function spawnCrashBurst(fx: FlappyVisualEffects, x: number, y: number, color: string) {
  fx.flashAlpha = 0.45;
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 50 + Math.random() * 110;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 30,
      size: 2.5 + Math.random() * 3,
      life: 0.65 + Math.random() * 0.25,
      maxLife: 0.9,
      color: i % 3 === 0 ? '#FAF8F4' : color,
      kind: 'feather',
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 10,
    });
  }
}

export function stepVisualEffects(fx: FlappyVisualEffects, dtSec: number) {
  const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
  fx.flashAlpha = Math.max(0, fx.flashAlpha - dt * 1.4);

  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.vRot * dt;
    if (p.kind === 'feather') {
      p.vy += 120 * dt;
      p.vx *= 0.96;
    } else if (p.kind === 'spark') {
      p.vx *= 0.93;
      p.vy *= 0.93;
    }
  }

  for (let i = fx.floatingTexts.length - 1; i >= 0; i--) {
    const t = fx.floatingTexts[i];
    t.life -= dt;
    if (t.life <= 0) {
      fx.floatingTexts.splice(i, 1);
      continue;
    }
    t.y += t.vy * dt;
  }
}

export function renderFlappyFrame(
  canvas: HTMLCanvasElement | null,
  state: FlappyGameState,
  rivals: FlappyRivalState[],
  fx: FlappyVisualEffects,
  playerName: string,
  playerColor: string,
  nowMs: number,
) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Dynamic Retina sizing matching displayed rect so curves & text never pixelate
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.max(Math.round((rect.width || FLAPPY_WIDTH) * dpr), FLAPPY_WIDTH * 2);
  const targetH = Math.max(Math.round((rect.height || FLAPPY_HEIGHT) * dpr), FLAPPY_HEIGHT * 2);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.setTransform(canvas.width / FLAPPY_WIDTH, 0, 0, canvas.height / FLAPPY_HEIGHT, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const scroll = state.phase === 'ready' ? nowMs * 0.018 : state.distanceX;
  const isSlowMo = nowMs < state.slowMoUntilMs;

  drawBackdrop(ctx, scroll, isSlowMo, nowMs);
  drawAmbientMotes(ctx, scroll, nowMs);
  drawPillars(ctx, state, nowMs);
  drawRivals(ctx, state, rivals, fx.flapImpulseMs, nowMs);
  drawHeroCharacter(ctx, state, fx.flapImpulseMs, playerName, playerColor, rivals.length > 0, nowMs);
  drawParticlesAndLabels(ctx, fx);
  drawFilmStripFrame(ctx, scroll);

  if (fx.flashAlpha > 0.005) {
    ctx.fillStyle = `rgba(255, 252, 246, ${fx.flashAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, FLAPPY_WIDTH, FLAPPY_HEIGHT);
  }

  ctx.restore();
}

function drawBackdrop(ctx: CanvasRenderingContext2D, scroll: number, isSlowMo: boolean, nowMs: number) {
  const skyGrad = ctx.createLinearGradient(0, FLAPPY_CEILING_Y, 0, FLAPPY_FLOOR_Y);
  if (isSlowMo) {
    skyGrad.addColorStop(0, '#EFF4FB');
    skyGrad.addColorStop(0.55, '#E4ECF7');
    skyGrad.addColorStop(1, '#D5E1F0');
  } else {
    skyGrad.addColorStop(0, '#FCF9F2');
    skyGrad.addColorStop(0.58, '#F5ECD9');
    skyGrad.addColorStop(1, '#EADAC0');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, FLAPPY_CEILING_Y, FLAPPY_WIDTH, FLAPPY_FLOOR_Y - FLAPPY_CEILING_Y);

  // Warm sun / projector glow halo
  const sunGrad = ctx.createRadialGradient(415, 76, 8, 415, 76, 115);
  sunGrad.addColorStop(0, isSlowMo ? 'rgba(147, 197, 253, 0.35)' : 'rgba(245, 158, 11, 0.22)');
  sunGrad.addColorStop(0.6, isSlowMo ? 'rgba(147, 197, 253, 0.08)' : 'rgba(245, 158, 11, 0.06)');
  sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, FLAPPY_CEILING_Y, FLAPPY_WIDTH, FLAPPY_FLOOR_Y - FLAPPY_CEILING_Y);

  // Sweeping cinema projector light beams
  ctx.save();
  for (let i = 0; i < 2; i++) {
    const sway = Math.sin(nowMs * 0.00055 + i * 2.1) * 26;
    const bx = 130 + i * 240;
    const beamGrad = ctx.createLinearGradient(bx, FLAPPY_CEILING_Y, bx + 90 + sway, FLAPPY_FLOOR_Y);
    beamGrad.addColorStop(0, 'rgba(255, 252, 245, 0.32)');
    beamGrad.addColorStop(1, 'rgba(255, 252, 245, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(bx - 16, FLAPPY_CEILING_Y);
    ctx.lineTo(bx + 16, FLAPPY_CEILING_Y);
    ctx.lineTo(bx + 120 + sway, FLAPPY_FLOOR_Y);
    ctx.lineTo(bx + 20 + sway, FLAPPY_FLOOR_Y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Far parallax: soft layered clouds
  const cloudScroll = (scroll * 0.08) % 300;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let i = -1; i < 3; i++) {
    const cx = i * 300 - cloudScroll + 70;
    const cy = 62 + (i % 2) * 24;
    drawCloud(ctx, cx, cy, 1);
    drawCloud(ctx, cx + 155, cy + 18, 0.78);
  }

  // Far parallax silhouette: historic cinema domes & art-deco roofline
  const farScroll = (scroll * 0.14) % 260;
  ctx.fillStyle = isSlowMo ? 'rgba(148, 163, 184, 0.28)' : 'rgba(180, 158, 130, 0.25)';
  for (let x = -farScroll - 260; x < FLAPPY_WIDTH + 260; x += 260) {
    ctx.fillRect(x + 12, FLAPPY_FLOOR_Y - 56, 48, 56);
    ctx.fillRect(x + 70, FLAPPY_FLOOR_Y - 76, 56, 76);
    // Cinema dome
    ctx.beginPath();
    ctx.arc(x + 98, FLAPPY_FLOOR_Y - 76, 22, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(x + 140, FLAPPY_FLOOR_Y - 46, 62, 46);
    ctx.fillRect(x + 210, FLAPPY_FLOOR_Y - 64, 38, 64);
  }

  // Mid parallax: film studio pavilion & marquee
  const midScroll = (scroll * 0.26) % 320;
  ctx.fillStyle = isSlowMo ? 'rgba(100, 116, 139, 0.22)' : 'rgba(145, 122, 98, 0.24)';
  for (let x = -midScroll - 320; x < FLAPPY_WIDTH + 320; x += 320) {
    ctx.fillRect(x + 24, FLAPPY_FLOOR_Y - 36, 78, 36);
    ctx.fillRect(x + 135, FLAPPY_FLOOR_Y - 48, 92, 48);
    // Studio boom / spire
    ctx.fillRect(x + 179, FLAPPY_FLOOR_Y - 66, 4, 18);
    ctx.fillRect(x + 250, FLAPPY_FLOOR_Y - 30, 52, 30);
  }
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.arc(16, -5, 18, 0, Math.PI * 2);
  ctx.arc(34, -1, 14, 0, Math.PI * 2);
  ctx.arc(18, 6, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAmbientMotes(ctx: CanvasRenderingContext2D, scroll: number, nowMs: number) {
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const x = (((i * 79 - scroll * 0.42) % (FLAPPY_WIDTH + 40)) + FLAPPY_WIDTH + 40) % (FLAPPY_WIDTH + 40) - 20;
    const y = FLAPPY_CEILING_Y + 28 + ((i * 53) % (FLAPPY_FLOOR_Y - FLAPPY_CEILING_Y - 56)) + Math.sin(nowMs * 0.002 + i) * 5;
    const alpha = 0.2 + 0.15 * Math.sin(nowMs * 0.003 + i * 1.7);
    ctx.fillStyle = `rgba(217, 119, 6, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, i % 3 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPillars(ctx: CanvasRenderingContext2D, state: FlappyGameState, nowMs: number) {
  for (const pipe of state.pipes) {
    const topH = Math.max(0, pipe.gapY - pipe.gapHeight / 2 - FLAPPY_CEILING_Y);
    const botY = pipe.gapY + pipe.gapHeight / 2;
    const botH = Math.max(0, FLAPPY_FLOOR_Y - botY);

    if (topH > 0) drawSinglePillar(ctx, pipe.x, FLAPPY_CEILING_Y, FLAPPY_PIPE_WIDTH, topH, 'top');
    if (botH > 0) drawSinglePillar(ctx, pipe.x, botY, FLAPPY_PIPE_WIDTH, botH, 'bottom');

    if (pipe.pickup && !pipe.pickupCollected) {
      const px = pipe.x + FLAPPY_PIPE_WIDTH / 2;
      const py = pipe.gapY + pipe.pickupOffsetY + Math.sin(nowMs / 210 + pipe.index) * 3.5;
      drawPickupModel(ctx, pipe.pickup, px, py, nowMs, pipe.index);
    }
  }
}

function drawSinglePillar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  side: 'top' | 'bottom',
) {
  ctx.save();
  // Soft drop shadow
  ctx.fillStyle = 'rgba(20, 19, 17, 0.14)';
  ctx.fillRect(x + 4, y, w, h);

  // Cylindrical shaded graphite shaft
  const shaftGrad = ctx.createLinearGradient(x, 0, x + w, 0);
  shaftGrad.addColorStop(0, '#272522');
  shaftGrad.addColorStop(0.24, '#44403B');
  shaftGrad.addColorStop(0.58, '#1F1D1A');
  shaftGrad.addColorStop(1, '#11100E');
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(x, y, w, h);

  // Specular highlight strip on left edge
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(x + 5, y, 3, h);

  // Recessed cinema film sprocket perforations along inner shaft
  const holeStart = side === 'top' ? y + 6 : y + 20;
  const holeEnd = side === 'top' ? y + h - 18 : y + h - 6;
  ctx.fillStyle = 'rgba(248, 247, 244, 0.18)';
  for (let hy = holeStart; hy < holeEnd; hy += 14) {
    ctx.beginPath();
    ctx.roundRect(x + w - 9, hy, 4, 6, 1.5);
    ctx.fill();
  }

  // Clapperboard cap
  const capH = Math.min(16, h);
  if (capH >= 6) {
    const capY = side === 'top' ? y + h - capH : y;
    const capX = x - 4;
    const capW = w + 8;

    // Clapper shadow beneath cap
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    if (side === 'top') ctx.fillRect(x, capY - 3, w, 3);
    else ctx.fillRect(x, capY + capH, w, 3);

    // Base dark header
    ctx.fillStyle = '#181614';
    ctx.beginPath();
    ctx.roundRect(capX, capY, capW, capH, 4);
    ctx.fill();

    // Crisp diagonal clapper stripes
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(capX + 1, capY + 1, capW - 2, capH - 2, 3);
    ctx.clip();
    for (let sx = -16; sx < capW + 16; sx += 14) {
      ctx.fillStyle = sx % 28 === 0 ? '#FAF8F4' : '#C83E2B';
      ctx.beginPath();
      ctx.moveTo(capX + sx, capY);
      ctx.lineTo(capX + sx + 7, capY);
      ctx.lineTo(capX + sx + 2, capY + capH);
      ctx.lineTo(capX + sx - 5, capY + capH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Metallic bevel border & brass corner rivets
    ctx.strokeStyle = '#11100E';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(capX, capY, capW, capH, 4);
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(capX + 4, capY + capH / 2, 1.5, 0, Math.PI * 2);
    ctx.arc(capX + capW - 4, capY + capH / 2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawPickupModel(
  ctx: CanvasRenderingContext2D,
  kind: FlappyPickupKind,
  x: number,
  y: number,
  nowMs: number,
  index: number,
) {
  ctx.save();
  ctx.translate(x, y);

  // Radiant halo
  const haloColor =
    kind === 'coin' ? 'rgba(245, 158, 11, 0.32)' : kind === 'shield' ? 'rgba(15, 118, 110, 0.30)' : 'rgba(37, 99, 235, 0.30)';
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
  halo.addColorStop(0, haloColor);
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'coin') {
    // 3D spinning golden cinema ticket
    const spin = Math.max(0.32, Math.abs(Math.cos(nowMs * 0.0038 + index)));
    ctx.scale(spin, 1);

    const gold = ctx.createLinearGradient(-12, -8, 12, 8);
    gold.addColorStop(0, '#FDE68A');
    gold.addColorStop(0.45, '#F59E0B');
    gold.addColorStop(1, '#B45309');

    ctx.fillStyle = gold;
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-12, -8, 24, 16, 3);
    ctx.fill();
    ctx.stroke();

    // Inner dashed ticket border
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.65)';
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(-9, -5, 18, 10);
    ctx.setLineDash([]);

    ctx.fillStyle = '#451A03';
    ctx.font = '800 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ +3', 0, 0.5);
  } else if (kind === 'shield') {
    // Emerald faceted stunt shield badge
    const grad = ctx.createLinearGradient(0, -11, 0, 12);
    grad.addColorStop(0, '#34D399');
    grad.addColorStop(0.5, '#0F766E');
    grad.addColorStop(1, '#064E3B');

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(10, -7);
    ctx.quadraticCurveTo(10, 4, 0, 12);
    ctx.quadraticCurveTo(-10, 4, -10, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner shine
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.lineTo(0, -8);
    ctx.lineTo(6, -5);
    ctx.stroke();
  } else {
    // Brass pocket stopwatch (Slow-Mo)
    ctx.strokeStyle = '#1E3A8A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -12, 3, 0, Math.PI * 2);
    ctx.stroke();

    const dialGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 11);
    dialGrad.addColorStop(0, '#FFFFFF');
    dialGrad.addColorStop(0.75, '#DBEAFE');
    dialGrad.addColorStop(1, '#1D4ED8');
    ctx.fillStyle = dialGrad;
    ctx.strokeStyle = '#1E3A8A';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Moving hands
    const handAngle = (nowMs * 0.008) % (Math.PI * 2);
    ctx.strokeStyle = '#1E3A8A';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -6);
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(handAngle) * 5.5, Math.sin(handAngle) * 5.5);
    ctx.stroke();
  }

  ctx.restore();
}

function drawRivals(
  ctx: CanvasRenderingContext2D,
  state: FlappyGameState,
  rivals: FlappyRivalState[],
  flapImpulseMs: number,
  nowMs: number,
) {
  for (const rival of rivals) {
    const relX = Math.max(26, Math.min(FLAPPY_WIDTH - 26, FLAPPY_BIRD_X + (rival.distanceX - state.distanceX)));
    ctx.save();
    ctx.globalAlpha = rival.alive ? 0.8 : 0.34;
    drawBirdSculpted(ctx, relX, rival.y, rival.velocityY, rival.color, rival.hasShield, false, flapImpulseMs, nowMs);

    ctx.font = '600 9.5px sans-serif';
    const tag = `${rival.playerName} · ${rival.score}`;
    const tw = ctx.measureText(tag).width + 12;
    const pillY = Math.max(FLAPPY_CEILING_Y + 4, rival.y - 31);
    ctx.fillStyle = 'rgba(20, 19, 17, 0.82)';
    ctx.beginPath();
    ctx.roundRect(relX - tw / 2, pillY, tw, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, relX, pillY + 7.5);
    ctx.restore();
  }
}

function drawHeroCharacter(
  ctx: CanvasRenderingContext2D,
  state: FlappyGameState,
  flapImpulseMs: number,
  playerName: string,
  playerColor: string,
  showNameTag: boolean,
  nowMs: number,
) {
  const bobY = state.phase === 'ready' ? state.birdY + Math.sin(nowMs * 0.0055) * 4.5 : state.birdY;
  const blinking = nowMs < state.invulnerableUntilMs && Math.floor(nowMs / 90) % 2 === 0;

  // Soft shadow cast toward floor
  const heightNorm = Math.max(0.25, 1 - (FLAPPY_FLOOR_Y - bobY) / 240);
  ctx.fillStyle = `rgba(20, 19, 17, ${(0.12 * heightNorm).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(FLAPPY_BIRD_X, FLAPPY_FLOOR_Y - 2, 13 * heightNorm, 3.2 * heightNorm, 0, 0, Math.PI * 2);
  ctx.fill();

  drawBirdSculpted(ctx, FLAPPY_BIRD_X, bobY, state.velocityY, playerColor, state.hasShield, blinking, flapImpulseMs, nowMs);

  if (showNameTag) {
    ctx.font = '700 10px sans-serif';
    const tw = ctx.measureText(playerName).width + 12;
    const pillY = Math.max(FLAPPY_CEILING_Y + 4, bobY - 31);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeStyle = 'rgba(20, 19, 17, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(FLAPPY_BIRD_X - tw / 2, pillY, tw, 15, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#141311';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(playerName, FLAPPY_BIRD_X, pillY + 7.5);
  }
}

function drawBirdSculpted(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  velocityY: number,
  primaryColor: string,
  hasShield: boolean,
  blinking: boolean,
  flapImpulseMs: number,
  nowMs: number,
) {
  ctx.save();
  ctx.translate(x, y);
  if (blinking) ctx.globalAlpha = 0.45;

  // Flowing cinema aviator scarf trailing behind neck
  const scarfWave = Math.sin(nowMs * 0.014) * 3.5;
  ctx.save();
  ctx.strokeStyle = '#FAF8F4';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 2);
  ctx.quadraticCurveTo(-15, 2 + scarfWave * 0.5, -26, 5 - scarfWave + Math.max(-4, velocityY * -0.015));
  ctx.stroke();
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  const pitch = Math.max(-0.46, Math.min(0.68, velocityY / 420));
  ctx.rotate(pitch);

  // Shield orbital crystal ring
  if (hasShield) {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, FLAPPY_BIRD_RADIUS + 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(nowMs * 0.003);
    ctx.strokeStyle = '#0F766E';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, FLAPPY_BIRD_RADIUS + 6.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Layered tail feathers
  ctx.fillStyle = shadeColor(primaryColor, -28);
  for (let i = -1; i <= 1; i++) {
    ctx.save();
    ctx.rotate(i * 0.28);
    ctx.beginPath();
    ctx.ellipse(-FLAPPY_BIRD_RADIUS - 3, 0, 6.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sculpted radially-shaded body
  const bodyGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, FLAPPY_BIRD_RADIUS + 3);
  bodyGrad.addColorStop(0, shadeColor(primaryColor, 38));
  bodyGrad.addColorStop(0.58, primaryColor);
  bodyGrad.addColorStop(1, shadeColor(primaryColor, -34));

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = shadeColor(primaryColor, -52);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 0, FLAPPY_BIRD_RADIUS + 2, FLAPPY_BIRD_RADIUS - 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Warm cream chest patch
  const bellyGrad = ctx.createLinearGradient(0, 2, 0, FLAPPY_BIRD_RADIUS);
  bellyGrad.addColorStop(0, 'rgba(255, 250, 240, 0.92)');
  bellyGrad.addColorStop(1, 'rgba(255, 238, 214, 0.4)');
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(3, 5.5, 8.5, 5.5, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Soft crest tuft on head
  ctx.fillStyle = shadeColor(primaryColor, 18);
  ctx.beginPath();
  ctx.moveTo(-2, -FLAPPY_BIRD_RADIUS + 1);
  ctx.quadraticCurveTo(-8, -FLAPPY_BIRD_RADIUS - 5, -1, -FLAPPY_BIRD_RADIUS - 2);
  ctx.quadraticCurveTo(3, -FLAPPY_BIRD_RADIUS - 6, 4, -FLAPPY_BIRD_RADIUS);
  ctx.closePath();
  ctx.fill();

  // Aviator goggles strap & lens resting on brow
  ctx.fillStyle = '#78350F';
  ctx.fillRect(-10, -8.5, 15, 2.2);
  ctx.fillStyle = '#F59E0B';
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(1.5, -8.8, 4.4, 3.1, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#BAE6FD';
  ctx.beginPath();
  ctx.ellipse(1.5, -8.8, 2.9, 1.9, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Glossy eye with iris + specular catchlight
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(20, 19, 17, 0.25)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(6.5, -2.8, 4.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#141311';
  ctx.beginPath();
  ctx.arc(7.6, -2.8, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(8.4, -3.7, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Two-tone sculpted beak
  const beakGrad = ctx.createLinearGradient(FLAPPY_BIRD_RADIUS - 2, -3, FLAPPY_BIRD_RADIUS + 9, 4);
  beakGrad.addColorStop(0, '#FBBF24');
  beakGrad.addColorStop(1, '#D97706');
  ctx.fillStyle = beakGrad;
  ctx.strokeStyle = '#92400E';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(FLAPPY_BIRD_RADIUS - 1, -3);
  ctx.quadraticCurveTo(FLAPPY_BIRD_RADIUS + 9, -1.5, FLAPPY_BIRD_RADIUS + 8.5, 1.2);
  ctx.lineTo(FLAPPY_BIRD_RADIUS - 1, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lower jaw
  ctx.fillStyle = '#D97706';
  ctx.beginPath();
  ctx.moveTo(FLAPPY_BIRD_RADIUS - 1, 1.8);
  ctx.lineTo(FLAPPY_BIRD_RADIUS + 6.5, 1.8);
  ctx.quadraticCurveTo(FLAPPY_BIRD_RADIUS + 3, 4.8, FLAPPY_BIRD_RADIUS - 1, 4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Articulated layered wing driven by flap impulse
  const flapAge = Math.max(0, (nowMs - flapImpulseMs) / 240);
  const flapAngle = flapAge < 1 ? Math.sin(flapAge * Math.PI) * 0.72 : Math.sin(nowMs * 0.012) * 0.14;
  ctx.save();
  ctx.translate(-3, 1);
  ctx.rotate(-0.18 - flapAngle);

  const wingGrad = ctx.createLinearGradient(0, -4, 0, 6);
  wingGrad.addColorStop(0, '#FFFFFF');
  wingGrad.addColorStop(1, '#E7E2D8');
  ctx.fillStyle = wingGrad;
  ctx.strokeStyle = shadeColor(primaryColor, -42);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(-2, 1.5, 8.2, 4.5, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawParticlesAndLabels(ctx: CanvasRenderingContext2D, fx: FlappyVisualEffects) {
  for (const p of fx.particles) {
    const t = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);

    if (p.kind === 'ring') {
      const r = (1 - t) * p.size + 6;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.2 * t;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'feather') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const lbl of fx.floatingTexts) {
    const t = Math.max(0, lbl.life / lbl.maxLife);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.35);
    ctx.font = '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FAF8F4';
    ctx.strokeText(lbl.text, lbl.x, lbl.y);
    ctx.fillStyle = lbl.color;
    ctx.fillText(lbl.text, lbl.x, lbl.y);
    ctx.restore();
  }
}

function drawFilmStripFrame(ctx: CanvasRenderingContext2D, distanceX: number) {
  // Top strip
  drawStrip(ctx, 0, FLAPPY_CEILING_Y, distanceX, false);
  // Bottom strip with frame numbers
  drawStrip(ctx, FLAPPY_FLOOR_Y, FLAPPY_HEIGHT - FLAPPY_FLOOR_Y, distanceX, true);
}

function drawStrip(ctx: CanvasRenderingContext2D, y: number, height: number, distanceX: number, withNumbers: boolean) {
  const grad = ctx.createLinearGradient(0, y, 0, y + height);
  grad.addColorStop(0, '#1D1B18');
  grad.addColorStop(0.5, '#141311');
  grad.addColorStop(1, '#0E0D0B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, FLAPPY_WIDTH, height);

  // Metallic rail edge
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, withNumbers ? y : y + height - 1, FLAPPY_WIDTH, 1);

  const step = 26;
  const firstIdx = Math.floor(distanceX / step) - 1;
  const offset = -(distanceX % step);
  ctx.fillStyle = '#F8F7F4';

  for (let i = 0; i <= Math.ceil(FLAPPY_WIDTH / step) + 2; i++) {
    const x = offset + (i - 1) * step;
    const holeH = withNumbers ? 7 : 8;
    const holeY = withNumbers ? y + 4 : y + 5;
    ctx.beginPath();
    ctx.roundRect(x, holeY, 12, holeH, 2);
    ctx.fill();

    if (withNumbers && (firstIdx + i) % 3 === 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(248, 247, 244, 0.45)';
      ctx.font = '600 6.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.abs(firstIdx + i)}A`, x + 6, y + height - 3.5);
      ctx.restore();
    }
  }
}

function shadeColor(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = Number.parseInt(clean, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  const r = clamp(((num >> 16) & 0xff) + amount);
  const g = clamp(((num >> 8) & 0xff) + amount);
  const b = clamp((num & 0xff) + amount);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
