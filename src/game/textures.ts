import type { MaterialType } from './types';

export interface ProceduralTextureSet {
  patterns: Record<MaterialType, CanvasPattern | null>;
  sandstone: CanvasPattern | null;
  fineGrain: CanvasPattern | null;
}

/** Deterministic pseudo-random helper so textures look consistent across runs */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an organic seamless granite/slate cliff texture with layered geological strata,
 * angular fractured faces, fine mineral speckle, and zero obvious circular tiling blobs.
 */
function createGraniteCanvas(mossy: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(mossy ? 4219 : 1087);

  ctx.fillStyle = mossy ? '#424741' : '#4a4f52';
  ctx.fillRect(0, 0, 256, 256);

  // Seamless horizontal geological rock strata bands
  for (let y = 0; y < 256; y += 6) {
    const tone = (rand() - 0.5) * 18;
    const warm = mossy ? 2 : 5;
    const r = Math.max(24, Math.min(115, 70 + tone + warm));
    const g = Math.max(24, Math.min(115, 72 + tone + (mossy ? 5 : 2)));
    const b = Math.max(24, Math.min(115, 68 + tone));
    ctx.fillStyle = `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${0.22 + rand() * 0.24})`;
    ctx.fillRect(0, y, 256, 4 + rand() * 8);
  }

  // Tile-wrapped angular fractured rock facets (crisp flat stone planes instead of dots!)
  for (let i = 0; i < 42; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 24 + rand() * 52;
    const h = 12 + rand() * 28;
    const bright = rand() > 0.52;
    const p1y = (rand() - 0.5) * 8;
    const p2x = w * (0.72 + rand() * 0.34);
    const p3x = -rand() * 10;
    const p3y = h * (0.7 + rand() * 0.38);

    const drawFacet = (ox: number, oy: number) => {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + w, y + oy + p1y);
      ctx.lineTo(x + ox + p2x, y + oy + h);
      ctx.lineTo(x + ox + p3x, y + oy + p3y);
      ctx.closePath();
      ctx.fillStyle = bright
        ? `rgba(214, 206, 186, ${0.04 + rand() * 0.055})`
        : `rgba(16, 19, 20, ${0.08 + rand() * 0.12})`;
      ctx.fill();
      ctx.strokeStyle = bright
        ? 'rgba(235, 224, 196, 0.05)'
        : 'rgba(12, 15, 16, 0.14)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    };

    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        if (x + ox + w + 12 < 0 || x + ox - 12 > 256 || y + oy + h + 12 < 0 || y + oy - 12 > 256) continue;
        drawFacet(ox, oy);
      }
    }
  }

  // Fine mineral grain & weathered grit
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const s = 1 + rand() * 1.4;
    ctx.fillStyle = rand() > 0.48
      ? `rgba(232, 226, 208, ${0.03 + rand() * 0.075})`
      : `rgba(12, 14, 15, ${0.08 + rand() * 0.14})`;
    ctx.fillRect(x, y, s, s);
  }

  // Subtle fractured hairline crevices
  ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    let px = rand() * 256;
    let py = rand() * 256;
    ctx.strokeStyle = `rgba(14, 16, 17, ${0.22 + rand() * 0.2})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    const steps = 4 + Math.floor(rand() * 4);
    for (let s = 0; s < steps; s++) {
      px += (rand() - 0.35) * 28;
      py += 6 + rand() * 16;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  if (mossy) {
    // Organic lichen streaks clinging inside horizontal crevices
    for (let i = 0; i < 36; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 8 + rand() * 26;
      ctx.fillStyle = `rgba(104, 128, 66, ${0.07 + rand() * 0.1})`;
      ctx.fillRect(x, y, w, 2 + rand() * 4);
    }
  }

  return c;
}

/** Warm fine weathered sandstone/grain overlay for golden cliff rocks & mossy crags. */
function createSandstoneCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(3191);

  ctx.clearRect(0, 0, 160, 160);

  // Subtle sediment striations
  for (let y = 0; y < 160; y += 3) {
    ctx.fillStyle = rand() > 0.5
      ? `rgba(255, 240, 200, ${0.03 + rand() * 0.06})`
      : `rgba(38, 24, 10, ${0.05 + rand() * 0.08})`;
    ctx.fillRect(0, y, 160, 1 + rand() * 2.5);
  }

  // Craggy micro-pitting noise
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 160;
    const y = rand() * 160;
    const s = 1 + rand() * 1.4;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(255, 244, 214, ${0.06 + rand() * 0.08})`
      : `rgba(32, 20, 8, ${0.08 + rand() * 0.12})`;
    ctx.fillRect(x, y, s, s);
  }

  return c;
}

/** Ultra-fine film/material micro-grain overlay to eliminate flat vector look on any object. */
function createFineGrainCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(8821);

  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 2200; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(255, 250, 236, ${0.025 + rand() * 0.04})`
      : `rgba(10, 12, 12, ${0.03 + rand() * 0.055})`;
    ctx.fillRect(x, y, 1, 1);
  }
  return c;
}

function createWoodCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(9931);

  ctx.fillStyle = '#805734';
  ctx.fillRect(0, 0, 160, 128);

  const plankH = 32;
  for (let p = 0; p < 4; p++) {
    const py = p * plankH;
    const toneShift = (rand() - 0.5) * 20;
    const r = Math.round(126 + toneShift);
    const g = Math.round(86 + toneShift * 0.72);
    const b = Math.round(48 + toneShift * 0.45);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, py, 160, plankH);

    // Subtle sunlit bevel along upper plank edge
    ctx.fillStyle = 'rgba(255, 226, 178, 0.14)';
    ctx.fillRect(0, py, 160, 2.5);

    // Rich organic wood fiber grain lines
    for (let i = 0; i < 24; i++) {
      const gy = py + 1 + rand() * (plankH - 2);
      ctx.strokeStyle = rand() > 0.36
        ? `rgba(50, 28, 12, ${0.11 + rand() * 0.16})`
        : `rgba(222, 178, 122, ${0.07 + rand() * 0.11})`;
      ctx.lineWidth = 0.7 + rand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const cpY = gy + (rand() - 0.5) * 4.5;
      ctx.quadraticCurveTo(80, cpY, 160, gy + (rand() - 0.5) * 2.5);
      ctx.stroke();
    }

    // Subtle dark wood knot
    if (rand() > 0.45) {
      const kx = 24 + rand() * 112;
      const ky = py + 8 + rand() * 16;
      ctx.fillStyle = 'rgba(42, 22, 10, 0.38)';
      ctx.beginPath();
      ctx.ellipse(kx, ky, 5 + rand() * 4, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(24, 14, 8, 0.62)';
    ctx.fillRect(0, py + plankH - 1.5, 160, 1.5);
  }

  return c;
}

function createMetalCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(7717);

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#5a6369');
  grad.addColorStop(0.5, '#41494f');
  grad.addColorStop(1, '#31373c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Fine brushed steel grain
  for (let i = 0; i < 240; i++) {
    const y = rand() * 128;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(220, 232, 240, ${0.03 + rand() * 0.055})`
      : `rgba(14, 18, 22, ${0.05 + rand() * 0.08})`;
    ctx.fillRect(rand() * 24, y, 50 + rand() * 100, 1);
  }

  // Weathered streaks & oxidized rust patina
  for (let i = 0; i < 22; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const w = 8 + rand() * 24;
    const h = 3 + rand() * 8;
    ctx.fillStyle = `rgba(138, 72, 34, ${0.06 + rand() * 0.12})`;
    ctx.fillRect(x, y, w, h);
  }

  return c;
}

function createMasonryCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(5503);

  ctx.fillStyle = '#333430';
  ctx.fillRect(0, 0, 160, 128);

  const rows = 4;
  const rowH = 128 / rows;
  const brickW = 40;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : brickW * 0.5;
    for (let x = -brickW; x < 160 + brickW; x += brickW) {
      const bx = x + offset;
      const by = r * rowH;
      const shade = Math.round(114 + (rand() - 0.5) * 28);
      const warm = Math.round((rand() - 0.35) * 16);
      ctx.fillStyle = `rgb(${shade + warm}, ${shade + Math.round(warm * 0.4)}, ${shade - 4})`;
      ctx.fillRect(bx + 1.5, by + 1.5, brickW - 3, rowH - 3);

      ctx.fillStyle = 'rgba(255, 246, 224, 0.14)';
      ctx.fillRect(bx + 2, by + 2, brickW - 4, 2);
      ctx.fillStyle = 'rgba(18, 20, 22, 0.25)';
      ctx.fillRect(bx + 2, by + rowH - 4, brickW - 4, 2);
    }
  }

  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,232,0.06)' : 'rgba(10,12,12,0.12)';
    ctx.fillRect(rand() * 160, rand() * 128, 1.5, 1.5);
  }

  return c;
}

export function createProceduralTextures(ctx: CanvasRenderingContext2D): ProceduralTextureSet {
  const rock = createGraniteCanvas(false);
  const mossRock = createGraniteCanvas(true);
  const wood = createWoodCanvas();
  const metal = createMetalCanvas();
  const masonry = createMasonryCanvas();
  const sandstone = createSandstoneCanvas();
  const fineGrain = createFineGrainCanvas();

  return {
    patterns: {
      rock: ctx.createPattern(rock, 'repeat'),
      moss_rock: ctx.createPattern(mossRock, 'repeat'),
      wood: ctx.createPattern(wood, 'repeat'),
      metal: ctx.createPattern(metal, 'repeat'),
      masonry: ctx.createPattern(masonry, 'repeat'),
    },
    sandstone: ctx.createPattern(sandstone, 'repeat'),
    fineGrain: ctx.createPattern(fineGrain, 'repeat'),
  };
}
