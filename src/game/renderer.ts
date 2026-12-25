import type {
  Checkpoint,
  ContactEvent,
  LevelData,
  PhysicsState,
  PlatformBox,
  WorldProp,
} from './types';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  spark: boolean;
}

interface DustMote {
  x: number;
  y: number;
  r: number;
  speedX: number;
  speedY: number;
  alpha: number;
  phase: number;
}

interface Cloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

const PARTICLE_POOL_SIZE = 180;
const HAMMER_TRAIL_SIZE = 7;

export class AlpineRenderer {
  private textures: ProceduralTextureSet | null = null;
  private backdrop: HTMLImageElement | null = null;
  private backdropReady = false;
  private particles: Particle[] = [];
  private particleCursor = 0;
  private dustMotes: DustMote[] = [];
  private clouds: Cloud[] = [];
  private hammerTrail: Array<{ x: number; y: number }> = [];
  private camX = -20;
  private camY = -120;
  private initializedCam = false;
  private time = 0;
  private cloudSprite: HTMLCanvasElement | null = null;
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private vignetteW = 0;
  private vignetteH = 0;
  private vignettePhase = '';

  constructor(backdropUrl: string) {
    // Pre-allocate zero-GC particle pool
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 0.4,
        color: '#fff',
        gravity: 300,
        spark: false,
      });
    }

    // Floating golden-hour atmospheric motes
    for (let i = 0; i < 28; i++) {
      this.dustMotes.push({
        x: Math.random() * 1600,
        y: Math.random() * 900,
        r: 1 + Math.random() * 2.2,
        speedX: 8 + Math.random() * 14,
        speedY: -6 + Math.random() * 12,
        alpha: 0.16 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Subtle drifting high-altitude clouds
    for (let i = 0; i < 5; i++) {
      this.clouds.push({
        x: Math.random() * 1800 - 200,
        y: 40 + Math.random() * 240,
        w: 220 + Math.random() * 220,
        h: 48 + Math.random() * 44,
        speed: 4 + Math.random() * 7,
        alpha: 0.08 + Math.random() * 0.1,
      });
    }

    // Pre-bake soft radial cloud sprite once
    if (typeof document !== 'undefined') {
      const cc = document.createElement('canvas');
      cc.width = 256;
      cc.height = 128;
      const cctx = cc.getContext('2d');
      if (cctx) {
        const g = cctx.createRadialGradient(128, 64, 8, 128, 64, 120);
        g.addColorStop(0, 'rgba(255, 245, 224, 0.9)');
        g.addColorStop(0.5, 'rgba(255, 242, 214, 0.35)');
        g.addColorStop(1, 'rgba(255, 242, 214, 0)');
        cctx.fillStyle = g;
        cctx.beginPath();
        cctx.ellipse(128, 64, 124, 56, 0, 0, Math.PI * 2);
        cctx.fill();
      }
      this.cloudSprite = cc;
    }

    // Load generated golden-hour alpine matte painting backdrop
    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        this.backdrop = img;
        this.backdropReady = true;
      };
      img.src = backdropUrl;
    }
  }

  snapCamera(state: PhysicsState): void {
    this.camX = state.bodyX + 45;
    this.camY = state.bodyY - 110;
    this.initializedCam = true;
    this.hammerTrail.length = 0;
  }

  spawnImpactParticles(ev: ContactEvent): void {
    const count = ev.source === 'hammer' ? Math.round(6 + ev.intensity * 10) : Math.round(8 + ev.intensity * 10);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;

      const spread = (Math.random() - 0.5) * 1.9;
      const baseAngle = Math.atan2(ev.ny, ev.nx) + spread;
      const speed = (65 + Math.random() * 210) * (0.55 + ev.intensity * 0.8);

      p.active = true;
      p.x = ev.x + (Math.random() - 0.5) * 8;
      p.y = ev.y + (Math.random() - 0.5) * 6;
      p.vx = Math.cos(baseAngle) * speed;
      p.vy = Math.sin(baseAngle) * speed - 35;

      const isSpark = ev.source === 'hammer' && (ev.material === 'metal' || ev.material === 'rock' || ev.material === 'masonry') && i < count * 0.55;
      p.spark = isSpark;

      if (isSpark) {
        p.color = i % 2 === 0 ? '#ffe59d' : '#ffae52';
        p.size = 1.6 + Math.random() * 2.2;
        p.gravity = 540;
        p.maxLife = 0.22 + Math.random() * 0.24;
      } else if (ev.material === 'wood') {
        p.color = i % 2 === 0 ? '#c49664' : '#8a5d34';
        p.size = 2.4 + Math.random() * 3.4;
        p.gravity = 420;
        p.maxLife = 0.36 + Math.random() * 0.3;
      } else if (ev.material === 'moss_rock') {
        p.color = i % 3 === 0 ? '#7ea35a' : '#8e928b';
        p.size = 2.6 + Math.random() * 3.4;
        p.gravity = 420;
        p.maxLife = 0.38 + Math.random() * 0.32;
      } else {
        p.color = i % 2 === 0 ? '#c8c4b8' : '#7e8184';
        p.size = 2.4 + Math.random() * 3.4;
        p.gravity = 400;
        p.maxLife = 0.35 + Math.random() * 0.3;
      }
      p.life = p.maxLife;
    }
  }

  spawnCelebrationBurst(x: number, y: number): void {
    const colors = ['#f4c65c', '#e66c49', '#f7f2e3', '#79b86c', '#6fb1db'];
    for (let i = 0; i < 48; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const speed = 120 + Math.random() * 320;
      p.active = true;
      p.spark = false;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 180;
      p.size = 3.5 + Math.random() * 4;
      p.color = colors[i % colors.length];
      p.gravity = 240;
      p.maxLife = 1.2 + Math.random() * 1.1;
      p.life = p.maxLife;
    }
  }

  screenToWorld(
    screenX: number,
    screenY: number,
    viewportW: number,
    viewportH: number
  ): { x: number; y: number } {
    const zoom = this.getZoom(viewportW, viewportH);
    return {
      x: (screenX - viewportW * 0.5) / zoom + this.camX,
      y: (screenY - viewportH * 0.5) / zoom + this.camY,
    };
  }

  private getZoom(w: number, h: number): number {
    // Crisp scaling across desktop (1440x900) and mobile (390x844)
    const base = Math.min(w / 1080, h / 660);
    return Math.max(0.66, Math.min(1.18, base * 0.96));
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    level: LevelData,
    state: PhysicsState,
    dt: number,
    phase: 'title' | 'playing' | 'paused' | 'victory',
    targetWorldX: number,
    targetWorldY: number,
    hasPointer: boolean
  ): void {
    if (!this.textures) {
      this.textures = createProceduralTextures(ctx);
    }

    this.time += dt;

    // Smooth camera tracking
    const targetCamX = phase === 'title' ? state.bodyX + 125 : state.bodyX + state.bodyVx * 0.14;
    const targetCamY = phase === 'title' ? state.bodyY - 120 : state.bodyY - 96 + Math.max(-40, Math.min(40, state.bodyVy * 0.08));

    if (!this.initializedCam) {
      this.camX = targetCamX;
      this.camY = targetCamY;
      this.initializedCam = true;
    } else {
      const follow = 1 - Math.exp(-5.4 * Math.min(0.05, dt));
      this.camX += (targetCamX - this.camX) * follow;
      this.camY += (targetCamY - this.camY) * follow;
    }

    // Clamp camera horizontally; leave vertical upper bound unlimited for endless climbing!
    this.camX = Math.max(-420, Math.min(540, this.camX));
    this.camY = Math.min(-60, this.camY);

    // Trauma shake
    const shakeAmt = state.trauma * state.trauma * 10;
    const shakeX = shakeAmt > 0.1 ? (Math.random() - 0.5) * shakeAmt : 0;
    const shakeY = shakeAmt > 0.1 ? (Math.random() - 0.5) * shakeAmt : 0;

    // 1. Background sky & photorealistic alpine valley matte painting
    this.drawBackdrop(ctx, viewportW, viewportH, state, level);

    // 2. Soft drifting clouds and volumetric golden-hour rays
    this.drawAtmosphere(ctx, viewportW, viewportH, dt, state, level);

    // 3. Enter world camera space + compute visible frustum for fast culling
    const zoom = this.getZoom(viewportW, viewportH);
    const halfViewW = (viewportW * 0.5) / zoom + 180;
    const halfViewH = (viewportH * 0.5) / zoom + 180;
    const viewMinX = this.camX - halfViewW;
    const viewMaxX = this.camX + halfViewW;
    const viewMinY = this.camY - halfViewH;
    const viewMaxY = this.camY + halfViewH;

    ctx.save();
    ctx.translate(viewportW * 0.5 + shakeX, viewportH * 0.5 + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.camX, -this.camY);

    // 3.8. Towering background scrap-mountain landmarks ("Lamba Pahad") — culled with full spire height
    for (let i = 0; i < level.props.length; i++) {
      const prop = level.props[i];
      if (prop.kind === 'tall_mountain') {
        const s = prop.scale ?? 1;
        const spireH = 880 * s;
        if (prop.y < viewMinY - 120 || prop.y - spireH > viewMaxY + 140) continue;
        this.drawProp(ctx, prop);
      }
    }

    // 4. Far decorative props (cables, pines) — culled to visible vertical window
    for (let i = 0; i < level.props.length; i++) {
      const prop = level.props[i];
      if (prop.kind === 'cable') {
        const minY = Math.min(prop.y, prop.y2 ?? prop.y);
        const maxY = Math.max(prop.y, prop.y2 ?? prop.y);
        if (maxY < viewMinY - 120 || minY > viewMaxY + 120) continue;
        this.drawProp(ctx, prop);
      } else if (prop.kind === 'pine' || prop.kind === 'lighthouse') {
        if (prop.y < viewMinY - 40 || prop.y > viewMaxY + (prop.kind === 'lighthouse' ? 420 : 200)) continue;
        this.drawProp(ctx, prop);
      }
    }

    // 5. Platforms with realistic procedural textures & custom object art (culled with angle margin)
    for (let i = 0; i < level.platforms.length; i++) {
      const p = level.platforms[i];
      const pad = p.angle ? Math.abs(Math.sin(p.angle)) * p.w * 0.5 + 16 : 0;
      const bottomPad =
        p.detail === 'scrap_mountain' ? 88 : p.detail === 'jagged_rock' ? 36 : 0;
      if (
        p.x + p.w + pad < viewMinX ||
        p.x - pad > viewMaxX ||
        p.y + p.h + pad + bottomPad < viewMinY ||
        p.y - pad > viewMaxY
      ) {
        continue;
      }
      this.drawPlatform(ctx, p);
    }

    // 6. Mid/foreground props (signs, lanterns, summit beacon) — culled
    for (let i = 0; i < level.props.length; i++) {
      const prop = level.props[i];
      if (
        prop.kind !== 'cable' &&
        prop.kind !== 'pine' &&
        prop.kind !== 'lighthouse' &&
        prop.kind !== 'tall_mountain'
      ) {
        if (prop.y < viewMinY - 60 || prop.y > viewMaxY + 180) continue;
        this.drawProp(ctx, prop);
      }
    }

    // 7. Checkpoint flags — culled
    for (let i = 0; i < level.checkpoints.length; i++) {
      const cp = level.checkpoints[i];
      if (cp.y < viewMinY - 40 || cp.y > viewMaxY + 140) continue;
      const unlocked = state.unlockedCheckpointIds.includes(cp.id);
      this.drawCheckpoint(ctx, cp, unlocked);
    }

    // 8. Soft contact shadow underneath cauldron
    this.drawCauldronShadow(ctx, state, level);

    // 9. Update & draw hammer swing trail
    if (phase === 'playing') {
      this.hammerTrail.push({ x: state.hammerX, y: state.hammerY });
      if (this.hammerTrail.length > HAMMER_TRAIL_SIZE) {
        this.hammerTrail.shift();
      }
      this.drawHammerTrail(ctx);
    }

    // 10. Diegetic aiming / grip ring when playing
    if (phase === 'playing' && hasPointer) {
      this.drawAimCue(ctx, state, targetWorldX, targetWorldY);
    }

    // 11. Articulated climber & cast-iron cauldron & forged sledgehammer
    this.drawClimberAndHammer(ctx, state, phase, targetWorldX, targetWorldY);

    // 12. Pooled particles (sparks, dust, moss flecks, victory confetti)
    this.updateAndDrawParticles(ctx, dt);

    ctx.restore();

    // 13. Subtle sunlit dust motes in foreground screen space + soft vignette
    this.drawForegroundAtmosphere(ctx, viewportW, viewportH, dt, phase);
  }

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    state: PhysicsState,
    level: LevelData
  ): void {
    const altRatio = level.endlessMode
      ? 1 - Math.exp(-state.altitudeMeters / 130)
      : Math.max(0, Math.min(1, state.altitudeMeters / level.summit.altitudeMeters));

    // Base atmospheric gradient (matches generated alpine painting & serves as fallback)
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, altRatio > 0.65 ? '#5c7c9d' : '#7f9cb5');
    sky.addColorStop(0.5, altRatio > 0.65 ? '#a5b7c2' : '#c9c2b2');
    sky.addColorStop(1, '#585c49');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    if (this.backdropReady && this.backdrop) {
      const img = this.backdrop;
      const imgAspect = img.width / img.height;
      const viewAspect = w / h;
      let drawW = w * 1.18;
      let drawH = drawW / imgAspect;
      if (drawH < h * 1.24) {
        drawH = h * 1.24;
        drawW = drawH * imgAspect;
      }
      // Subtle vertical/horizontal parallax as player climbs!
      const parallaxX = ((this.camX + 420) / 960) * -(drawW - w) * 0.48;
      const parallaxY = -(1 - altRatio) * (drawH - h) * 0.78 - (viewAspect > 2 ? 20 : 0);
      ctx.drawImage(img, parallaxX, parallaxY, drawW, drawH);

      // Gentle atmospheric tint shift as altitude increases (golden warmth -> crisp alpine sun)
      ctx.fillStyle = `rgba(38, 60, 88, ${altRatio * 0.16})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle parallax distant mist ridge silhouette for extra depth layering
    ctx.save();
    const mistY = h * 0.76 + altRatio * 120;
    ctx.fillStyle = 'rgba(218, 214, 198, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, mistY);
    for (let x = 0; x <= w; x += w / 8) {
      const wave = Math.sin(x * 0.004 + this.camX * 0.0005) * 32;
      ctx.lineTo(x, mistY + wave);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawAtmosphere(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    state: PhysicsState,
    level: LevelData
  ): void {
    // Soft volumetric golden-hour sunbeams slanting from upper right valley peaks
    const altRatio = level.endlessMode
      ? 1 - Math.exp(-state.altitudeMeters / 130)
      : Math.max(0, Math.min(1, state.altitudeMeters / level.summit.altitudeMeters));
    const beamAlpha = 0.048 + altRatio * 0.025;
    for (let i = 0; i < 4; i++) {
      const sway = Math.sin(this.time * 0.18 + i * 1.7) * 18;
      const xStart = w * (0.48 + i * 0.15) + sway;
      const beamW = 72 + i * 48;
      const bGrad = ctx.createLinearGradient(xStart, 0, xStart - h * 0.34, h * 0.92);
      bGrad.addColorStop(0, `rgba(255, 232, 178, ${beamAlpha * 1.6})`);
      bGrad.addColorStop(0.55, `rgba(255, 224, 158, ${beamAlpha * 0.7})`);
      bGrad.addColorStop(1, 'rgba(255, 224, 158, 0)');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(xStart, 0);
      ctx.lineTo(xStart + beamW, 0);
      ctx.lineTo(xStart - h * 0.38 + beamW * 1.55, h);
      ctx.lineTo(xStart - h * 0.38, h);
      ctx.closePath();
      ctx.fill();
    }

    // Drifting low valley mist haze layer for lush atmospheric separation
    const mistDrift = (this.time * 8) % (w * 0.8);
    const mistGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.88);
    mistGrad.addColorStop(0, 'rgba(232, 226, 206, 0)');
    mistGrad.addColorStop(0.55, `rgba(222, 218, 198, ${0.11 - altRatio * 0.04})`);
    mistGrad.addColorStop(1, 'rgba(196, 198, 178, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(-mistDrift * 0.1, h * 0.42, w + 80, h * 0.46);

    // Subtle drifting high clouds using pre-baked sprite
    if (this.cloudSprite) {
      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        c.x += c.speed * dt;
        if (c.x - c.w > w + 200) c.x = -c.w - 100;
        const cy = c.y + Math.sin(this.time * 0.15 + i) * 6;
        ctx.globalAlpha = c.alpha * 1.45;
        ctx.drawImage(this.cloudSprite, c.x - c.w * 0.5, cy - c.h * 0.5, c.w, c.h);
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawPlatform(ctx: CanvasRenderingContext2D, p: PlatformBox): void {
    const cx = p.x + p.w * 0.5;
    const cy = p.y + p.h * 0.5;
    const angle = p.angle ?? 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    const hw = p.w * 0.5;
    const hh = p.h * 0.5;

    // Specialized recognizable climbable objects (*Getting Over It* style!)
    if (
      p.detail === 'house' ||
      p.detail === 'car' ||
      p.detail === 'log' ||
      p.detail === 'plastic_crate' ||
      p.detail === 'barrel' ||
      p.detail === 'container' ||
      p.detail === 'tire_stack' ||
      p.detail === 'water_tank' ||
      p.detail === 'boat' ||
      p.detail === 'oak_barrel' ||
      p.detail === 'golden_rock' ||
      p.detail === 'ladder' ||
      p.detail === 'moss_crag' ||
      p.detail === 'oar_rock' ||
      p.detail === 'dead_branch' ||
      p.detail === 'hut_roof' ||
      p.detail === 'scrap_pile' ||
      p.detail === 'furniture_stack' ||
      p.detail === 'mixed_crates' ||
      p.detail === 'car_wreck' ||
      p.detail === 'scrap_mountain' ||
      p.detail === 'jagged_rock'
    ) {
      const organicSilhouette =
        p.detail === 'oak_barrel' ||
        p.detail === 'boat' ||
        p.detail === 'scrap_pile' ||
        p.detail === 'furniture_stack' ||
        p.detail === 'mixed_crates' ||
        p.detail === 'car_wreck' ||
        p.detail === 'scrap_mountain' ||
        p.detail === 'jagged_rock';

      // Multi-layered soft ambient occlusion drop shadow (skip rectangular box for organic/mixed silhouettes!)
      if (!organicSilhouette) {
        ctx.fillStyle = 'rgba(8, 12, 12, 0.16)';
        this.roundRect(ctx, -hw + 3, -hh + 10, p.w + 4, p.h + 4, 9);
        ctx.fill();
        ctx.fillStyle = 'rgba(8, 12, 12, 0.2)';
        this.roundRect(ctx, -hw + 2, -hh + 6, p.w, p.h, 6);
        ctx.fill();
      }

      switch (p.detail) {
        case 'house':
          this.drawBrokenHouse(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#9e5340');
          break;
        case 'car':
          this.drawAbandonedCar(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#b84b39');
          break;
        case 'log':
          this.drawFallenLog(ctx, hw, hh, p.w, p.h);
          break;
        case 'plastic_crate':
          this.drawPlasticCrate(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#2b7cb3');
          break;
        case 'barrel':
          this.drawBarrels(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#d97329');
          break;
        case 'container':
          this.drawShippingContainer(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#2f6a6e');
          break;
        case 'tire_stack':
          this.drawTireStack(ctx, hw, hh, p.w, p.h);
          break;
        case 'water_tank':
          this.drawWaterTank(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#326b91');
          break;
        case 'boat':
          this.drawRowboat(ctx, hw, hh, p.w, p.h);
          break;
        case 'oak_barrel':
          this.drawOakBarrels(ctx, hw, hh, p.w, p.h);
          break;
        case 'golden_rock':
          this.drawGoldenRock(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#d4a644');
          break;
        case 'ladder':
          this.drawWoodenLadder(ctx, hw, hh, p.w, p.h);
          break;
        case 'moss_crag':
          this.drawMossCrag(ctx, hw, hh, p.w, p.h);
          break;
        case 'oar_rock':
          this.drawOarRock(ctx, hw, hh, p.w, p.h);
          break;
        case 'dead_branch':
          this.drawDeadBranch(ctx, hw, hh, p.w, p.h);
          break;
        case 'hut_roof':
          this.drawHutRoof(ctx, hw, hh, p.w, p.h);
          break;
        case 'scrap_pile':
          this.drawScrapPile(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#326b91');
          break;
        case 'furniture_stack':
          this.drawFurnitureStack(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#8c5b37');
          break;
        case 'mixed_crates':
          this.drawMixedCrates(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#d46c2c');
          break;
        case 'car_wreck':
          this.drawCarWreck(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#9e4637');
          break;
        case 'scrap_mountain':
          this.drawScrapMountain(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#2b78b5');
          break;
        case 'jagged_rock':
          this.drawJaggedRock(ctx, hw, hh, p.w, p.h, p.accentColor ?? '#85775e');
          break;
      }

      // Photorealistic micro-texture & directional golden sunlight pass (skip rectangle wash on open silhouettes)
      if (!organicSilhouette) {
        ctx.save();
        ctx.beginPath();
        this.roundRect(ctx, -hw + 1, -hh + 1, p.w - 2, p.h - 2, 5);
        ctx.clip();
        const isMineral =
          p.detail === 'golden_rock' ||
          p.detail === 'moss_crag' ||
          p.detail === 'oar_rock' ||
          p.detail === 'house' ||
          p.detail === 'hut_roof';
        const overlayPat = isMineral ? this.textures?.sandstone : this.textures?.fineGrain;
        if (overlayPat) {
          ctx.globalAlpha = isMineral ? 0.56 : 0.42;
          ctx.fillStyle = overlayPat;
          ctx.fillRect(-hw, -hh, p.w, p.h);
          ctx.globalAlpha = 1;
        }
        // Subtle top-right sunlight sheen & soft bottom ambient occlusion
        const rimGrad = ctx.createLinearGradient(-hw, -hh, hw * 0.2, hh);
        rimGrad.addColorStop(0, 'rgba(255, 240, 198, 0.14)');
        rimGrad.addColorStop(0.28, 'rgba(255, 232, 178, 0)');
        rimGrad.addColorStop(0.76, 'rgba(10, 12, 12, 0)');
        rimGrad.addColorStop(1, 'rgba(8, 10, 10, 0.26)');
        ctx.fillStyle = rimGrad;
        ctx.fillRect(-hw, -hh, p.w, p.h);
        ctx.restore();
      }

      ctx.restore();
      return;
    }

    const radius = p.material === 'wood' || p.material === 'metal' ? 4 : 8;

    // Grounded contact drop shadow underneath platform
    ctx.fillStyle = 'rgba(10, 14, 15, 0.34)';
    this.roundRect(ctx, -hw + 5, -hh + 8, p.w, p.h, radius);
    ctx.fill();

    // Textured material fill
    const pattern = this.textures?.patterns[p.material];
    ctx.fillStyle = pattern ?? '#555b5e';
    this.roundRect(ctx, -hw, -hh, p.w, p.h, radius);
    ctx.fill();

    // Subtle directional lighting shading (sun from top-right)
    const shade = ctx.createLinearGradient(-hw, -hh, -hw * 0.4, hh);
    shade.addColorStop(0, 'rgba(255, 240, 206, 0.14)');
    shade.addColorStop(0.28, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(12, 16, 18, 0.38)');
    ctx.fillStyle = shade;
    this.roundRect(ctx, -hw, -hh, p.w, p.h, radius);
    ctx.fill();

    // Material-specific structural details
    if (p.detail === 'crate') {
      ctx.strokeStyle = 'rgba(42, 24, 10, 0.65)';
      ctx.lineWidth = 4;
      ctx.strokeRect(-hw + 4, -hh + 4, p.w - 8, p.h - 8);
      // Cross brace
      ctx.beginPath();
      ctx.moveTo(-hw + 8, -hh + 8);
      ctx.lineTo(hw - 8, hh - 8);
      ctx.moveTo(hw - 8, -hh + 8);
      ctx.lineTo(-hw + 8, hh - 8);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(64, 38, 16, 0.45)';
      ctx.stroke();
      // Corner iron bolts
      const bx = hw - 9;
      const by = hh - 9;
      ctx.fillStyle = '#2d3133';
      for (const [rx, ry] of [[-bx, -by], [bx, -by], [-bx, by], [bx, by]]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.detail === 'beam') {
      // Riveted iron end brackets
      ctx.fillStyle = 'rgba(34, 38, 40, 0.72)';
      ctx.fillRect(-hw + 6, -hh + 2, 10, p.h - 4);
      ctx.fillRect(hw - 16, -hh + 2, 10, p.h - 4);
      ctx.fillStyle = '#8b9296';
      for (const rx of [-hw + 11, hw - 11]) {
        ctx.beginPath();
        ctx.arc(rx, -hh + 9, 2, 0, Math.PI * 2);
        ctx.arc(rx, hh - 9, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.detail === 'girder') {
      // Steel I-beam flanges & truss diagonals
      ctx.fillStyle = '#6c7780';
      ctx.fillRect(-hw, -hh, p.w, 6);
      ctx.fillStyle = '#23282c';
      ctx.fillRect(-hw, hh - 6, p.w, 6);
      ctx.strokeStyle = 'rgba(20, 24, 28, 0.48)';
      ctx.lineWidth = 2.5;
      const step = 30;
      ctx.beginPath();
      for (let x = -hw + 8; x < hw - step; x += step) {
        ctx.moveTo(x, -hh + 6);
        ctx.lineTo(x + step * 0.5, hh - 6);
        ctx.lineTo(x + step, -hh + 6);
      }
      ctx.stroke();
      // Amber safety stripe edge on left/right end
      ctx.fillStyle = 'rgba(224, 169, 76, 0.78)';
      ctx.fillRect(-hw + 2, -hh + 6, 6, p.h - 12);
      ctx.fillRect(hw - 8, -hh + 6, 6, p.h - 12);
    }

    // Deep atmospheric rock depth fade on massive valley floor & side canyon cliffs
    if (p.id === 'base-ground') {
      const groundDepth = ctx.createLinearGradient(0, -hh, 0, hh);
      groundDepth.addColorStop(0, 'rgba(32, 30, 18, 0.34)'); // rich topsoil shadow under grass
      groundDepth.addColorStop(0.14, 'rgba(18, 22, 20, 0.14)');
      groundDepth.addColorStop(0.42, 'rgba(12, 16, 15, 0.42)');
      groundDepth.addColorStop(1, 'rgba(6, 9, 9, 0.86)');
      ctx.fillStyle = groundDepth;
      ctx.fillRect(-hw, -hh, p.w, p.h);

      // Subtle embedded pebble band under turf edge
      ctx.fillStyle = 'rgba(180, 174, 154, 0.16)';
      for (let sx = -hw + 28; sx < hw - 28; sx += 58) {
        const py = -hh + 18 + Math.sin(sx * 0.17) * 6;
        ctx.beginPath();
        ctx.ellipse(sx, py, 6 + (Math.abs(sx) % 5), 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.id.startsWith('left-wall') || p.id.startsWith('right-wall')) {
      const isLeft = p.id.startsWith('left-wall');
      const wallLight = ctx.createLinearGradient(isLeft ? -hw : hw, 0, isLeft ? hw : -hw, 0);
      wallLight.addColorStop(0, 'rgba(8, 10, 10, 0.72)');
      wallLight.addColorStop(0.75, 'rgba(14, 16, 14, 0.18)');
      wallLight.addColorStop(1, isLeft ? 'rgba(232, 204, 142, 0.16)' : 'rgba(196, 198, 186, 0.1)');
      ctx.fillStyle = wallLight;
      ctx.fillRect(-hw, -hh, p.w, p.h);
    }

    // Subtle natural edge occlusion instead of heavy cartoon border
    ctx.strokeStyle = 'rgba(12, 15, 14, 0.42)';
    ctx.lineWidth = 1.3;
    this.roundRect(ctx, -hw, -hh, p.w, p.h, radius);
    ctx.stroke();

    // Sunlit top cap (grass / moss / snow / stone trim)
    if (p.hasTopCap) {
      this.drawTopCap(ctx, -hw, -hh, p.w, p.capStyle ?? 'moss');
    } else if (p.material === 'wood') {
      // Subtle warm sunlight catch on top plank
      ctx.fillStyle = 'rgba(255, 225, 168, 0.28)';
      ctx.fillRect(-hw + 3, -hh + 1.5, p.w - 6, 3.5);
    }

    ctx.restore();
  }

  private drawBrokenHouse(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    roofColor: string
  ): void {
    // Weathered stucco/brick main house body
    const wallGrad = ctx.createLinearGradient(-hw, -hh, -hw, hh);
    wallGrad.addColorStop(0, '#c8bca6');
    wallGrad.addColorStop(0.55, '#a89a84');
    wallGrad.addColorStop(1, '#7c705e');
    ctx.fillStyle = wallGrad;
    this.roundRect(ctx, -hw + 2, -hh + 10, w - 4, h - 10, 3);
    ctx.fill();

    // Subtle exposed brick patches
    ctx.fillStyle = 'rgba(138, 72, 52, 0.45)';
    for (let i = 0; i < 4; i++) {
      const bx = -hw + 18 + (i * (w - 50)) / 3;
      const by = -hh + 26 + (i % 2) * 20;
      ctx.fillRect(bx, by, 16, 7);
      ctx.fillRect(bx + 7, by + 8, 14, 7);
    }

    // Broken flat/eave terracotta roof slab along top collision surface
    const rGrad = ctx.createLinearGradient(0, -hh, 0, -hh + 18);
    rGrad.addColorStop(0, roofColor);
    rGrad.addColorStop(1, '#4f281e');
    ctx.fillStyle = rGrad;
    this.roundRect(ctx, -hw - 3, -hh, w + 6, 17, 3);
    ctx.fill();
    ctx.strokeStyle = '#241812';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Shingle tile notches
    ctx.strokeStyle = 'rgba(30, 14, 10, 0.35)';
    ctx.lineWidth = 1.4;
    for (let x = -hw + 12; x < hw - 10; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, -hh + 2);
      ctx.lineTo(x, -hh + 16);
      ctx.stroke();
    }

    // Tilted brick chimney stub poking cleanly near left corner
    ctx.fillStyle = '#754135';
    ctx.fillRect(-hw + 20, -hh - 6, 18, 12);
    ctx.strokeStyle = '#241812';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-hw + 20, -hh - 6, 18, 12);

    // Dark doorway & shattered windows
    const doorW = Math.min(34, w * 0.16);
    const doorH = Math.min(44, h * 0.56);
    ctx.fillStyle = '#261f1a';
    ctx.fillRect(-doorW * 0.5, hh - doorH, doorW, doorH);
    ctx.strokeStyle = '#5a3d27';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-doorW * 0.5, hh - doorH, doorW, doorH);

    // Two cracked windows with boarded wood plank
    for (const wx of [-hw + w * 0.22, hw - w * 0.22 - 26]) {
      ctx.fillStyle = '#1e282e';
      ctx.fillRect(wx, -hh + 28, 26, 22);
      ctx.strokeStyle = '#63432b';
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, -hh + 28, 26, 22);
      // Cracked glass highlight
      ctx.strokeStyle = 'rgba(205, 224, 232, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(wx + 4, -hh + 30);
      ctx.lineTo(wx + 16, -hh + 44);
      ctx.lineTo(wx + 10, -hh + 49);
      ctx.stroke();
      // Diagonal wooden board nailed over broken pane
      ctx.fillStyle = '#8b5e36';
      ctx.save();
      ctx.translate(wx + 13, -hh + 39);
      ctx.rotate(wx < 0 ? -0.22 : 0.18);
      ctx.fillRect(-16, -3, 32, 6);
      ctx.restore();
    }

    // Wall crack lightning line
    ctx.strokeStyle = 'rgba(38, 30, 24, 0.6)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(hw * 0.42, -hh + 17);
    ctx.lineTo(hw * 0.36, -hh + 34);
    ctx.lineTo(hw * 0.44, -hh + 48);
    ctx.lineTo(hw * 0.38, hh - 4);
    ctx.stroke();

    // Outer contour
    ctx.strokeStyle = 'rgba(20, 18, 16, 0.72)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw + 2, -hh + 10, w - 4, h - 10, 3);
    ctx.stroke();
  }

  private drawAbandonedCar(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    paint: string
  ): void {
    const wheelR = Math.min(18, h * 0.25);
    const cabinH = h * 0.38;
    const bodyTop = -hh + cabinH - 4;
    const bodyH = h - cabinH - wheelR * 0.35;

    // Upper cabin frame & rusted roof rack (clean flat top for landing!)
    const cabGrad = ctx.createLinearGradient(0, -hh, 0, bodyTop);
    cabGrad.addColorStop(0, paint);
    cabGrad.addColorStop(1, '#3b241f');
    ctx.fillStyle = cabGrad;
    ctx.strokeStyle = '#1b1d1d';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw * 0.68, -hh + 2, w * 0.68, cabinH, 8);
    ctx.fill();
    ctx.stroke();

    // Roof luggage bar (makes top landing surface unmistakable)
    ctx.fillStyle = '#2d3133';
    ctx.fillRect(-hw * 0.56, -hh, w * 0.56, 4.5);

    // Cracked windshield & side windows
    ctx.fillStyle = '#4e6773';
    this.roundRect(ctx, -hw * 0.56, -hh + 7, w * 0.24, cabinH - 10, 3);
    ctx.fill();
    this.roundRect(ctx, -hw * 0.04, -hh + 7, w * 0.28, cabinH - 10, 3);
    ctx.fill();
    // Window diagonal glare & crack
    ctx.strokeStyle = 'rgba(220, 238, 244, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.48, -hh + 9);
    ctx.lineTo(-hw * 0.38, -hh + cabinH - 6);
    ctx.moveTo(hw * 0.02, -hh + 9);
    ctx.lineTo(hw * 0.14, -hh + cabinH - 6);
    ctx.stroke();

    // Main lower steel car chassis
    const chassisGrad = ctx.createLinearGradient(0, bodyTop, 0, bodyTop + bodyH);
    chassisGrad.addColorStop(0, paint);
    chassisGrad.addColorStop(0.65, paint);
    chassisGrad.addColorStop(1, '#2f1e1a');
    ctx.fillStyle = chassisGrad;
    this.roundRect(ctx, -hw, bodyTop, w, bodyH, 8);
    ctx.fill();
    ctx.stroke();

    // Rust patches along fenders
    ctx.fillStyle = 'rgba(110, 52, 24, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-hw * 0.55, bodyTop + bodyH - 8, 18, 7, 0.1, 0, Math.PI * 2);
    ctx.ellipse(hw * 0.48, bodyTop + bodyH - 10, 22, 6, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Chrome bumpers
    ctx.fillStyle = '#9ea6ab';
    ctx.fillRect(-hw - 3, bodyTop + bodyH - 12, 10, 8);
    ctx.fillRect(hw - 7, bodyTop + bodyH - 12, 10, 8);

    // Headlight (warm amber) & taillight (red)
    ctx.fillStyle = '#f2dca0';
    ctx.fillRect(hw - 7, bodyTop + 6, 7, 9);
    ctx.fillStyle = '#d94538';
    ctx.fillRect(-hw, bodyTop + 6, 6, 9);

    // Door line & handle
    ctx.strokeStyle = 'rgba(20, 20, 20, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.08, bodyTop + 3);
    ctx.lineTo(-hw * 0.08, bodyTop + bodyH - 4);
    ctx.stroke();
    ctx.fillStyle = '#26292a';
    ctx.fillRect(-hw * 0.24, bodyTop + 9, 10, 3);

    // Rubber tires + steel hubcaps
    for (const wx of [-hw + wheelR + 14, hw - wheelR - 14]) {
      const wy = hh - wheelR;
      ctx.fillStyle = '#1b1e1f';
      ctx.strokeStyle = '#0c0e0e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7e868a';
      ctx.beginPath();
      ctx.arc(wx, wy, wheelR * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#33383b';
      ctx.beginPath();
      ctx.arc(wx, wy, wheelR * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFallenLog(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Rich cedar bark trunk cylinder
    const barkGrad = ctx.createLinearGradient(0, -hh, 0, hh);
    barkGrad.addColorStop(0, '#855a36');
    barkGrad.addColorStop(0.35, '#644023');
    barkGrad.addColorStop(1, '#332011');
    ctx.fillStyle = barkGrad;
    this.roundRect(ctx, -hw, -hh, w, h, h * 0.45);
    ctx.fill();

    // Organic horizontal bark ridges
    ctx.strokeStyle = 'rgba(32, 18, 8, 0.52)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const ry = -hh + 7 + i * ((h - 14) / 3);
      ctx.beginPath();
      ctx.moveTo(-hw + 14, ry);
      ctx.quadraticCurveTo(0, ry + (i % 2 === 0 ? 3 : -3), hw - 14, ry);
      ctx.stroke();
    }

    // Cut wood-grain ring face on right end
    ctx.fillStyle = '#cca26e';
    ctx.strokeStyle = '#3b2412';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(hw - 10, 0, 10, h * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110, 68, 32, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(hw - 10, 0, 5.5, h * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Small broken branch stub sticking gently off top-left
    ctx.fillStyle = '#5c3a1f';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.35, -hh + 3);
    ctx.lineTo(-hw * 0.44, -hh - 10);
    ctx.lineTo(-hw * 0.29, -hh - 8);
    ctx.lineTo(-hw * 0.24, -hh + 3);
    ctx.closePath();
    ctx.fill();

    // Sunlit green moss patch on top surface
    ctx.fillStyle = '#65853d';
    this.roundRect(ctx, -hw * 0.58, -hh - 1.5, w * 0.34, 8, 4);
    ctx.fill();

    // Outer contour
    ctx.strokeStyle = 'rgba(20, 14, 10, 0.72)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw, -hh, w, h, h * 0.45);
    ctx.stroke();
  }

  private drawPlasticCrate(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    color: string
  ): void {
    // Glossy molded plastic crate body
    const pGrad = ctx.createLinearGradient(0, -hh, 0, hh);
    pGrad.addColorStop(0, color);
    pGrad.addColorStop(0.75, color);
    pGrad.addColorStop(1, '#1a2229');
    ctx.fillStyle = pGrad;
    this.roundRect(ctx, -hw, -hh, w, h, 4);
    ctx.fill();

    // Subtle dark interior visible through vent slots
    ctx.fillStyle = 'rgba(12, 16, 20, 0.48)';
    const cols = Math.max(4, Math.floor((w - 24) / 22));
    const slotW = (w - 26 - (cols - 1) * 6) / cols;
    for (let i = 0; i < cols; i++) {
      const sx = -hw + 13 + i * (slotW + 6);
      this.roundRect(ctx, sx, -hh + 13, slotW, Math.max(10, h - 22), 2);
      ctx.fill();
    }

    // Top thick molded plastic lip & glossy highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(-hw + 3, -hh + 2, w - 6, 4);
    ctx.strokeStyle = 'rgba(16, 20, 24, 0.72)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw, -hh, w, h, 4);
    ctx.stroke();

    // Broken diagonal plastic crack line ("tuta plastic"!)
    ctx.strokeStyle = 'rgba(15, 18, 22, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hw * 0.25, -hh + 1);
    ctx.lineTo(hw * 0.14, -hh + h * 0.42);
    ctx.lineTo(hw * 0.28, -hh + h * 0.72);
    ctx.lineTo(hw * 0.18, hh - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hw * 0.25 + 2, -hh + 2);
    ctx.lineTo(hw * 0.14 + 2, -hh + h * 0.42);
    ctx.stroke();
  }

  private drawBarrels(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    color: string
  ): void {
    const count = Math.max(2, Math.floor(w / 46));
    const bw = (w - 8) / count;
    const altColor = color === '#2669a3' ? '#cc562f' : '#2669a3';

    for (let i = 0; i < count; i++) {
      const bx = -hw + 4 + i * bw;
      const c = i % 2 === 0 ? color : altColor;
      const g = ctx.createLinearGradient(bx, -hh, bx + bw, -hh);
      g.addColorStop(0, 'rgba(18, 20, 22, 0.55)');
      g.addColorStop(0.28, c);
      g.addColorStop(0.65, c);
      g.addColorStop(1, 'rgba(18, 20, 22, 0.6)');
      ctx.fillStyle = c;
      this.roundRect(ctx, bx + 1, -hh + 2, bw - 2, h - 2, 4);
      ctx.fill();
      ctx.fillStyle = g;
      this.roundRect(ctx, bx + 1, -hh + 2, bw - 2, h - 2, 4);
      ctx.fill();

      // Horizontal corrugated ribs
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(bx + 2, -hh + h * 0.3, bw - 4, 3);
      ctx.fillRect(bx + 2, -hh + h * 0.66, bw - 4, 3);
      ctx.strokeStyle = 'rgba(18, 20, 22, 0.72)';
      ctx.lineWidth = 1.8;
      this.roundRect(ctx, bx + 1, -hh + 2, bw - 2, h - 2, 4);
      ctx.stroke();
    }

    // Flat top plank strap tying drums cleanly into one climbable step
    ctx.fillStyle = '#4a3d31';
    ctx.strokeStyle = '#1b1815';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-hw, -hh, w, 7);
    ctx.strokeRect(-hw, -hh, w, 7);
  }

  private drawShippingContainer(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    this.roundRect(ctx, -hw, -hh, w, h, 3);
    ctx.fill();

    // Vertical corrugated steel ribs
    for (let x = -hw + 12; x < hw - 12; x += 14) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
      ctx.fillRect(x, -hh + 6, 4, h - 12);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(x + 4, -hh + 6, 3, h - 12);
    }

    // Safety accent stripe
    ctx.fillStyle = 'rgba(240, 202, 118, 0.68)';
    ctx.fillRect(-hw + 8, -hh + 12, w - 16, 4);

    // Corner castings & border
    ctx.fillStyle = '#25292b';
    for (const [cx, cy] of [[-hw, -hh], [hw - 9, -hh], [-hw, hh - 9], [hw - 9, hh - 9]]) {
      ctx.fillRect(cx, cy, 9, 9);
    }
    ctx.strokeStyle = 'rgba(18, 20, 22, 0.78)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw, -hh, w, h, 3);
    ctx.stroke();
  }

  private drawTireStack(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    const layers = 3;
    const lh = h / layers;
    for (let i = 0; i < layers; i++) {
      const ty = -hh + i * lh;
      const offset = (i % 2 === 0 ? -4 : 4);
      const tGrad = ctx.createLinearGradient(0, ty, 0, ty + lh);
      tGrad.addColorStop(0, '#3a3e40');
      tGrad.addColorStop(0.5, '#1d2022');
      tGrad.addColorStop(1, '#101213');
      ctx.fillStyle = tGrad;
      this.roundRect(ctx, -hw + 6 + offset, ty + 1, w - 12, lh - 2, lh * 0.42);
      ctx.fill();
      ctx.strokeStyle = '#090a0b';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Tread notches
      ctx.strokeStyle = 'rgba(140, 146, 150, 0.25)';
      ctx.lineWidth = 2;
      for (let x = -hw + 22 + offset; x < hw - 22 + offset; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, ty + 4);
        ctx.lineTo(x + 5, ty + lh - 4);
        ctx.stroke();
      }
    }
  }

  private drawWaterTank(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    color: string
  ): void {
    // Ribbed rooftop plastic water tank
    const g = ctx.createLinearGradient(-hw, -hh, hw, -hh);
    g.addColorStop(0, '#1c3b50');
    g.addColorStop(0.32, color);
    g.addColorStop(0.7, color);
    g.addColorStop(1, '#172f40');
    ctx.fillStyle = g;
    this.roundRect(ctx, -hw + 6, -hh + 6, w - 12, h - 6, 8);
    ctx.fill();

    // Horizontal strength ribs
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let ry = -hh + 18; ry < hh - 6; ry += 12) {
      ctx.fillRect(-hw + 8, ry, w - 16, 3.5);
    }

    // Flat top collar + lid hatch
    ctx.fillStyle = '#244b66';
    this.roundRect(ctx, -hw + 2, -hh, w - 4, 10, 4);
    ctx.fill();
    ctx.fillStyle = '#18242e';
    this.roundRect(ctx, -20, -hh - 4, 40, 7, 2);
    ctx.fill();

    // Side PVC outlet pipe stub
    ctx.fillStyle = '#9aa3a8';
    ctx.fillRect(hw - 8, hh - 16, 12, 6);

    ctx.strokeStyle = 'rgba(14, 22, 28, 0.78)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw + 6, -hh + 6, w - 12, h - 6, 8);
    ctx.stroke();
  }

  /** Dark riveted steel-and-wood rowboat ("nau") inspired by the iconic cliff poster. */
  private drawRowboat(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Pale grey-wood inner floor planks visible near top gunwale
    ctx.fillStyle = '#aeb3aa';
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 22);
    ctx.lineTo(hw - 12, -hh + 10);
    ctx.lineTo(hw - 26, hh - 10);
    ctx.lineTo(-hw + 14, hh - 8);
    ctx.closePath();
    ctx.fill();

    // Inner cross bench seats (thwarts) & floor ribs
    ctx.strokeStyle = 'rgba(54, 58, 52, 0.52)';
    ctx.lineWidth = 2;
    const ribCount = 5;
    for (let i = 1; i <= ribCount; i++) {
      const rx = -hw + 20 + (i / (ribCount + 1)) * (w - 46);
      ctx.beginPath();
      ctx.moveTo(rx, -hh + 16);
      ctx.lineTo(rx + 4, hh - 10);
      ctx.stroke();
    }

    // Outer curved dark hull (flat transom left, sharp prow right)
    const hullGrad = ctx.createLinearGradient(-hw, -hh, -hw + 18, hh);
    hullGrad.addColorStop(0, '#3e484d');
    hullGrad.addColorStop(0.55, '#262d31');
    hullGrad.addColorStop(1, '#14191c');
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 2, -hh + 10);
    ctx.lineTo(hw, -hh + 2);
    ctx.quadraticCurveTo(hw - 14, hh - 4, hw - 44, hh);
    ctx.lineTo(-hw + 12, hh);
    ctx.lineTo(-hw + 2, -hh + 10);
    ctx.closePath();
    ctx.fill();

    // Bright upper inner edge highlight (gives convincing hollowed boat depth)
    ctx.fillStyle = '#8b928b';
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 10);
    ctx.lineTo(hw - 10, -hh + 3);
    ctx.lineTo(hw - 22, -hh + 16);
    ctx.lineTo(-hw + 10, -hh + 22);
    ctx.closePath();
    ctx.fill();

    // Inner wooden bench slats across top opening
    ctx.fillStyle = '#c2c1b4';
    for (let i = 0; i < 4; i++) {
      const bx = -hw + 32 + i * ((w - 86) / 3);
      ctx.fillRect(bx, -hh + 9, 10, 11);
    }

    // Bold dark gunwale rim & waterline sheen
    ctx.strokeStyle = '#6c7c85';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-hw + 6, hh - 6);
    ctx.lineTo(hw - 42, hh - 5);
    ctx.quadraticCurveTo(hw - 18, hh - 8, hw - 4, -hh + 4);
    ctx.stroke();

    // Transom handle / stern rim
    ctx.fillStyle = '#181d20';
    ctx.fillRect(-hw, -hh + 8, 8, h - 10);

    // Subtle natural edge occlusion + sunlit bow catchlight
    ctx.strokeStyle = 'rgba(14, 18, 20, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-hw + 2, -hh + 10);
    ctx.lineTo(hw, -hh + 2);
    ctx.quadraticCurveTo(hw - 14, hh - 4, hw - 44, hh);
    ctx.lineTo(-hw + 12, hh);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 224, 198, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-hw + 6, -hh + 9);
    ctx.lineTo(hw - 2, -hh + 2);
    ctx.stroke();
  }

  /** Slatted wooden oak barrels ("Diram") with dark iron hoops sitting on mossy limestone. */
  private drawOakBarrels(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Low mossy stone base slab carrying the oak barrels
    const baseH = Math.max(16, Math.round(h * 0.34));
    const baseY = hh - baseH;
    const stoneGrad = ctx.createLinearGradient(-hw, baseY, hw, hh);
    stoneGrad.addColorStop(0, '#969c7f');
    stoneGrad.addColorStop(0.55, '#686e56');
    stoneGrad.addColorStop(1, '#444839');
    ctx.fillStyle = stoneGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, baseY + 2);
    ctx.lineTo(hw - 6, baseY);
    ctx.lineTo(hw - 14, hh);
    ctx.lineTo(-hw + 12, hh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#26291f';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Draw 2 or 3 bulging oak barrels depending on width
    const count = w >= 175 ? 3 : 2;
    const bH = Math.max(32, baseY - (-hh) + 2);
    const bW = Math.min(44, Math.floor((w - 28) / count) - 10);
    const spacing = w / (count + 1);

    for (let i = 0; i < count; i++) {
      const cx = -hw + spacing * (i + 1);
      const topY = -hh;
      const botY = baseY + 2;
      const midY = (topY + botY) * 0.5;
      const halfEnd = bW * 0.42;
      const halfBulge = bW * 0.54;

      const woodGrad = ctx.createLinearGradient(cx - halfBulge, topY, cx + halfBulge, topY);
      woodGrad.addColorStop(0, '#4f3016');
      woodGrad.addColorStop(0.32, '#996532');
      woodGrad.addColorStop(0.62, '#c28b4d');
      woodGrad.addColorStop(1, '#3d2410');

      ctx.fillStyle = woodGrad;
      ctx.beginPath();
      ctx.moveTo(cx - halfEnd, topY);
      ctx.quadraticCurveTo(cx - halfBulge, midY, cx - halfEnd, botY);
      ctx.lineTo(cx + halfEnd, botY);
      ctx.quadraticCurveTo(cx + halfBulge, midY, cx + halfEnd, topY);
      ctx.closePath();
      ctx.fill();

      // Vertical stave seams
      ctx.strokeStyle = 'rgba(38, 20, 8, 0.52)';
      ctx.lineWidth = 1.2;
      for (let s = -2; s <= 2; s++) {
        const sx = cx + s * (halfEnd * 0.38);
        ctx.beginPath();
        ctx.moveTo(sx, topY + 2);
        ctx.quadraticCurveTo(cx + s * (halfBulge * 0.42), midY, sx, botY - 2);
        ctx.stroke();
      }

      // Twin dark forged-iron barrel hoops + top rim
      ctx.fillStyle = '#202224';
      for (const hy of [topY + bH * 0.2, botY - bH * 0.25]) {
        const t = Math.abs(hy - midY) / (bH * 0.5);
        const rw = halfBulge - (halfBulge - halfEnd) * t * t;
        ctx.fillRect(cx - rw, hy - 2.2, rw * 2, 4.4);
      }
      ctx.fillRect(cx - halfEnd, topY, halfEnd * 2, 3.2);
      ctx.fillRect(cx - halfEnd, botY - 3, halfEnd * 2, 3);

      // Barrel outline
      ctx.strokeStyle = 'rgba(20, 12, 6, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - halfEnd, topY);
      ctx.quadraticCurveTo(cx - halfBulge, midY, cx - halfEnd, botY);
      ctx.lineTo(cx + halfEnd, botY);
      ctx.quadraticCurveTo(cx + halfBulge, midY, cx + halfEnd, topY);
      ctx.closePath();
      ctx.stroke();
    }
  }

  /** Faceted golden-ochre low-poly alpine rock ("pahad") straight out of the poster! */
  private drawGoldenRock(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    baseColor: string
  ): void {
    // Crisp flat-ish climbable top ridge with chiseled angular mountain facets
    const ridgeL = -hw + 8;
    const ridgeR = hw - 8;
    const midX = (w * 0.08) * (Math.sin(w * 0.13) > 0 ? 1 : -1);
    const splitY = -hh + h * 0.44;

    // Outer base rock silhouette
    ctx.fillStyle = '#5c411d';
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh + 6);
    ctx.lineTo(ridgeL + 10, -hh);
    ctx.lineTo(ridgeR - 10, -hh);
    ctx.lineTo(hw - 2, -hh + 8);
    ctx.lineTo(hw - 8, hh);
    ctx.lineTo(-hw + 8, hh);
    ctx.closePath();
    ctx.fill();

    // Sunlit top plane facet (bright golden-yellow sandstone)
    ctx.fillStyle = '#f1cf6f';
    ctx.beginPath();
    ctx.moveTo(ridgeL + 10, -hh);
    ctx.lineTo(ridgeR - 10, -hh);
    ctx.lineTo(midX + hw * 0.34, splitY - 6);
    ctx.lineTo(midX - hw * 0.25, splitY);
    ctx.closePath();
    ctx.fill();

    // Left warm amber facet
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh + 6);
    ctx.lineTo(ridgeL + 10, -hh);
    ctx.lineTo(midX - hw * 0.25, splitY);
    ctx.lineTo(-hw + 8, hh);
    ctx.closePath();
    ctx.fill();

    // Center bold sunlit ochre plane
    ctx.fillStyle = '#d9a443';
    ctx.beginPath();
    ctx.moveTo(midX - hw * 0.25, splitY);
    ctx.lineTo(midX + hw * 0.34, splitY - 6);
    ctx.lineTo(hw * 0.24, hh);
    ctx.lineTo(-hw * 0.22, hh);
    ctx.closePath();
    ctx.fill();

    // Right deep umber shadow facet
    ctx.fillStyle = '#755324';
    ctx.beginPath();
    ctx.moveTo(ridgeR - 10, -hh);
    ctx.lineTo(hw - 2, -hh + 8);
    ctx.lineTo(hw - 8, hh);
    ctx.lineTo(hw * 0.24, hh);
    ctx.lineTo(midX + hw * 0.34, splitY - 6);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp dark facet creases + border
    ctx.strokeStyle = 'rgba(42, 28, 10, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ridgeL + 10, -hh);
    ctx.lineTo(midX - hw * 0.25, splitY);
    ctx.lineTo(midX + hw * 0.34, splitY - 6);
    ctx.lineTo(ridgeR - 10, -hh);
    ctx.moveTo(midX - hw * 0.25, splitY);
    ctx.lineTo(-hw * 0.22, hh);
    ctx.moveTo(midX + hw * 0.34, splitY - 6);
    ctx.lineTo(hw * 0.24, hh);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(32, 22, 8, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh + 6);
    ctx.lineTo(ridgeL + 10, -hh);
    ctx.lineTo(ridgeR - 10, -hh);
    ctx.lineTo(hw - 2, -hh + 8);
    ctx.lineTo(hw - 8, hh);
    ctx.lineTo(-hw + 8, hh);
    ctx.closePath();
    ctx.stroke();
    // Golden sunlit crest highlight
    ctx.strokeStyle = 'rgba(255, 240, 188, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ridgeL + 10, -hh + 0.5);
    ctx.lineTo(ridgeR - 10, -hh + 0.5);
    ctx.stroke();

    // Small tufts of moss/grass tucked along left corner
    ctx.fillStyle = '#4c6632';
    for (const gx of [-hw + 14, -hw + 20, hw - 22]) {
      ctx.beginPath();
      ctx.moveTo(gx, -hh + 2);
      ctx.lineTo(gx - 3, -hh - 6);
      ctx.lineTo(gx + 3, -hh + 2);
      ctx.fill();
    }
  }

  /** Rustic wooden ladder / stairs bridge ("shrdi") with thick timber rungs & rails. */
  private drawWoodenLadder(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Back timber rail (recessed slightly)
    ctx.fillStyle = '#4f3520';
    this.roundRect(ctx, -hw, hh - 10, w, 9, 3);
    ctx.fill();

    // Evenly spaced heavy wooden rungs / stair planks
    const rungCount = Math.max(5, Math.floor(w / 24));
    const stepW = (w - 20) / rungCount;
    for (let i = 0; i < rungCount; i++) {
      const rx = -hw + 10 + i * stepW + 3;
      const rw = stepW - 6;
      const rGrad = ctx.createLinearGradient(rx, -hh, rx, hh);
      rGrad.addColorStop(0, '#c7975f');
      rGrad.addColorStop(0.55, '#8f6134');
      rGrad.addColorStop(1, '#543519');
      ctx.fillStyle = rGrad;
      this.roundRect(ctx, rx, -hh, rw, h - 2, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 18, 8, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Iron nail dots on each rung
      ctx.fillStyle = '#252627';
      ctx.beginPath();
      ctx.arc(rx + rw * 0.5, -hh + 6, 1.5, 0, Math.PI * 2);
      ctx.arc(rx + rw * 0.5, hh - 8, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Front timber rail binding the steps
    const railGrad = ctx.createLinearGradient(-hw, -hh, -hw, -hh + 10);
    railGrad.addColorStop(0, '#b5844c');
    railGrad.addColorStop(1, '#63401f');
    ctx.fillStyle = railGrad;
    this.roundRect(ctx, -hw, -hh + 1, w, 9, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 18, 8, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  /** Rugged pale mossy stone crag with iconic forked dry tree twigs jutting upward! */
  private drawMossCrag(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Iconic dry forked branches jutting out left/top from the crag (purely visual)
    ctx.strokeStyle = '#6c5a44';
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-hw + 32, -hh + 4);
    ctx.lineTo(-hw + 2, -hh - 26);
    ctx.moveTo(-hw + 26, -hh + 2);
    ctx.lineTo(-hw + 12, -hh - 32);
    ctx.moveTo(hw - 36, -hh + 4);
    ctx.lineTo(hw - 12, -hh - 18);
    ctx.stroke();
    ctx.strokeStyle = '#a8967c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-hw + 31, -hh + 2);
    ctx.lineTo(-hw + 3, -hh - 26);
    ctx.stroke();

    // Pale green-grey mossy limestone rock facets
    const stoneGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    stoneGrad.addColorStop(0, '#c4cfb0');
    stoneGrad.addColorStop(0.5, '#869470');
    stoneGrad.addColorStop(1, '#48523d');
    ctx.fillStyle = stoneGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 2);
    ctx.lineTo(hw - 10, -hh);
    ctx.lineTo(hw, -hh + 14);
    ctx.lineTo(hw - 12, hh);
    ctx.lineTo(-hw + 14, hh);
    ctx.lineTo(-hw, -hh + 16);
    ctx.closePath();
    ctx.fill();

    // Rugged angular chiseled facets across crag face
    ctx.fillStyle = 'rgba(226, 236, 188, 0.38)';
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 2);
    ctx.lineTo(w * 0.12, -hh);
    ctx.lineTo(-w * 0.04, -hh + h * 0.56);
    ctx.lineTo(-hw + 14, hh);
    ctx.lineTo(-hw, -hh + 16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(42, 52, 34, 0.32)';
    ctx.beginPath();
    ctx.moveTo(w * 0.12, -hh);
    ctx.lineTo(hw - 10, -hh);
    ctx.lineTo(hw, -hh + 14);
    ctx.lineTo(hw - 12, hh);
    ctx.lineTo(w * 0.08, hh);
    ctx.lineTo(-w * 0.04, -hh + h * 0.56);
    ctx.closePath();
    ctx.fill();

    // Mottled olive moss lip + grass tufts along top edge
    ctx.fillStyle = '#5a7538';
    ctx.fillRect(-hw + 10, -hh, w - 22, 8);
    ctx.fillStyle = '#4c6632';
    for (const gx of [-hw + 22, -w * 0.08, hw - 26]) {
      ctx.beginPath();
      ctx.moveTo(gx, -hh + 2);
      ctx.lineTo(gx - 4, -hh - 6);
      ctx.lineTo(gx + 3, -hh + 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(42, 52, 34, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(w * 0.12, -hh);
    ctx.lineTo(-w * 0.04, -hh + h * 0.56);
    ctx.lineTo(w * 0.08, hh);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(24, 30, 22, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 2);
    ctx.lineTo(hw - 10, -hh);
    ctx.lineTo(hw, -hh + 14);
    ctx.lineTo(hw - 12, hh);
    ctx.lineTo(-hw + 14, hh);
    ctx.lineTo(-hw, -hh + 16);
    ctx.closePath();
    ctx.stroke();
    // Soft mossy sunlit rim catchlight
    ctx.strokeStyle = 'rgba(232, 242, 198, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-hw + 10, -hh + 1);
    ctx.lineTo(hw - 10, -hh + 0.5);
    ctx.stroke();
  }

  /** Golden cliff rock with the iconic red-and-white striped wooden rowing oar embedded in its side! */
  private drawOarRock(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Draw horizontal oar sticking out cleanly to the left BEFORE rock covers the base socket
    const oarY = -hh + h * 0.36;
    ctx.strokeStyle = '#6c391b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-hw - 76, oarY + 4);
    ctx.lineTo(-hw + 14, oarY);
    ctx.stroke();
    // Red-and-white rowing paddle blade
    ctx.fillStyle = '#c43e25';
    ctx.beginPath();
    ctx.moveTo(-hw - 42, oarY - 2);
    ctx.lineTo(-hw - 78, oarY - 7);
    ctx.quadraticCurveTo(-hw - 88, oarY + 3, -hw - 78, oarY + 11);
    ctx.lineTo(-hw - 42, oarY + 6);
    ctx.closePath();
    ctx.fill();
    // Crisp white stripes on blade
    ctx.fillStyle = '#f2ede0';
    ctx.fillRect(-hw - 80, oarY - 4, 8, 13);
    ctx.fillRect(-hw - 62, oarY - 3, 4, 11);
    ctx.strokeStyle = 'rgba(26, 14, 8, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Faceted amber mountain rock block holding the oar
    this.drawGoldenRock(ctx, hw, hh, w, h, '#c99338');
  }

  /** Gnarled crooked driftwood branch with forked twigs across the platform. */
  private drawDeadBranch(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    // Secondary upward crooked fork twig
    ctx.strokeStyle = '#5c4b3b';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-w * 0.14, -hh + 6);
    ctx.lineTo(-w * 0.02, -hh - 22);
    ctx.moveTo(w * 0.06, -hh + 8);
    ctx.lineTo(w * 0.18, -hh - 14);
    ctx.stroke();

    // Main horizontal weathered timber limb
    const bark = ctx.createLinearGradient(-hw, -hh, -hw, hh);
    bark.addColorStop(0, '#9e8870');
    bark.addColorStop(0.42, '#695442');
    bark.addColorStop(1, '#3b2e23');
    ctx.fillStyle = bark;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 4);
    ctx.lineTo(hw - 6, -hh);
    ctx.lineTo(hw, -hh + h * 0.45);
    ctx.lineTo(hw - 10, hh);
    ctx.lineTo(-hw + 12, hh - 2);
    ctx.lineTo(-hw, -hh + h * 0.52);
    ctx.closePath();
    ctx.fill();

    // Dry wood grain lines
    ctx.strokeStyle = 'rgba(30, 22, 14, 0.5)';
    ctx.lineWidth = 1.4;
    for (let gy = -hh + 9; gy < hh - 6; gy += 7) {
      ctx.beginPath();
      ctx.moveTo(-hw + 10, gy);
      ctx.quadraticCurveTo(0, gy + 2, hw - 14, gy - 1);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(28, 20, 14, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 4);
    ctx.lineTo(hw - 6, -hh);
    ctx.lineTo(hw, -hh + h * 0.45);
    ctx.lineTo(hw - 10, hh);
    ctx.lineTo(-hw + 12, hh - 2);
    ctx.lineTo(-hw, -hh + h * 0.52);
    ctx.closePath();
    ctx.stroke();
  }

  /** Weathered slate-shingle hut roof slab inspired by the upper-right building in the poster. */
  private drawHutRoof(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number
  ): void {
    const roofH = Math.max(28, Math.round(h * 0.66));
    // Timber wall base beneath eave with vertical wood slats
    ctx.fillStyle = '#5c5548';
    this.roundRect(ctx, -hw + 6, -hh + roofH - 4, w - 12, h - roofH + 4, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 24, 18, 0.5)';
    ctx.lineWidth = 1.2;
    for (let px = -hw + 22; px < hw - 12; px += 18) {
      ctx.beginPath();
      ctx.moveTo(px, -hh + roofH - 2);
      ctx.lineTo(px, hh);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(22, 20, 16, 0.76)';
    ctx.lineWidth = 1.8;
    this.roundRect(ctx, -hw + 6, -hh + roofH - 4, w - 12, h - roofH + 4, 3);
    ctx.stroke();

    // Shingled slate-taupe roof covering top portion
    const roofGrad = ctx.createLinearGradient(-hw, -hh, hw, -hh + roofH);
    roofGrad.addColorStop(0, '#9c957e');
    roofGrad.addColorStop(0.55, '#6e6a59');
    roofGrad.addColorStop(1, '#47453a');
    ctx.fillStyle = roofGrad;
    this.roundRect(ctx, -hw, -hh, w, roofH, 4);
    ctx.fill();

    // Horizontal shingle courses with offset vertical joints
    const rowH = 9;
    ctx.strokeStyle = 'rgba(30, 28, 22, 0.46)';
    ctx.lineWidth = 1.2;
    for (let r = 0, ry = -hh + rowH; ry < -hh + roofH; r++, ry += rowH) {
      ctx.beginPath();
      ctx.moveTo(-hw + 2, ry);
      ctx.lineTo(hw - 2, ry);
      ctx.stroke();
      const offset = r % 2 === 0 ? 0 : 9;
      for (let sx = -hw + 14 + offset; sx < hw - 8; sx += 18) {
        ctx.beginPath();
        ctx.moveTo(sx, ry - rowH);
        ctx.lineTo(sx, ry);
        ctx.stroke();
      }
    }

    // Crisp outline & sunlit top ridge
    ctx.fillStyle = '#c4bc9f';
    ctx.fillRect(-hw + 2, -hh, w - 4, 4);
    ctx.strokeStyle = 'rgba(22, 20, 16, 0.8)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -hw, -hh, w, roofH, 4);
    ctx.stroke();
  }

  /** Crooked mixed scrapyard pile: rusted corrugated sheet, tilted tire, plastic drum, timber plank & rebar. */
  private drawScrapPile(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    drumColor: string
  ): void {
    // Soft organic AO cloud under heap
    ctx.fillStyle = 'rgba(8, 12, 12, 0.28)';
    ctx.beginPath();
    ctx.ellipse(2, hh - 2, hw * 0.96, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base weathered stone & dirt slab anchoring the heap
    const rockGrad = ctx.createLinearGradient(-hw, 0, hw, hh);
    rockGrad.addColorStop(0, '#787163');
    rockGrad.addColorStop(0.55, '#595349');
    rockGrad.addColorStop(1, '#39352e');
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 6, hh);
    ctx.lineTo(-hw + 14, -hh + 26);
    ctx.lineTo(-hw * 0.2, -hh + 18);
    ctx.lineTo(hw * 0.45, -hh + 22);
    ctx.lineTo(hw - 8, hh - 6);
    ctx.lineTo(hw - 2, hh);
    ctx.closePath();
    ctx.fill();

    // Back protruding rusted rebar rods
    ctx.strokeStyle = '#5c311f';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.65, hh - 8);
    ctx.lineTo(-hw * 0.88, -hh - 9);
    ctx.moveTo(hw * 0.5, hh - 10);
    ctx.lineTo(hw * 0.84, -hh - 6);
    ctx.stroke();

    // Crooked corrugated iron roofing sheet leaning right
    ctx.save();
    ctx.translate(hw * 0.12, -hh + 24);
    ctx.rotate(0.11);
    const sheetGrad = ctx.createLinearGradient(-64, -18, 64, 18);
    sheetGrad.addColorStop(0, '#8d9294');
    sheetGrad.addColorStop(0.5, '#686b6c');
    sheetGrad.addColorStop(1, '#4c3428');
    ctx.fillStyle = sheetGrad;
    this.roundRect(ctx, -64, -18, 128, 36, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 22, 18, 0.55)';
    ctx.lineWidth = 1.4;
    for (let sx = -54; sx <= 54; sx += 12) {
      ctx.beginPath();
      ctx.moveTo(sx, -17);
      ctx.lineTo(sx, 17);
      ctx.stroke();
    }
    // Rust patches on sheet
    ctx.fillStyle = 'rgba(138, 62, 32, 0.48)';
    ctx.beginPath();
    ctx.ellipse(-28, 6, 18, 7, 0.2, 0, Math.PI * 2);
    ctx.ellipse(34, -4, 16, 6, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Tilted rubber tire wedged on left side
    ctx.save();
    ctx.translate(-hw * 0.56, 4);
    ctx.rotate(-0.24);
    ctx.fillStyle = '#1b1d1f';
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#333638';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#484b4d';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Tilted weathered wooden crate corner peeking mid-left
    ctx.save();
    ctx.translate(-hw * 0.16, 0);
    ctx.rotate(-0.14);
    const woodGrad = ctx.createLinearGradient(0, -20, 0, 20);
    woodGrad.addColorStop(0, '#ab8050');
    woodGrad.addColorStop(1, '#5e4022');
    ctx.fillStyle = woodGrad;
    this.roundRect(ctx, -28, -20, 56, 40, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 26, 12, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-24, -16);
    ctx.lineTo(24, 16);
    ctx.stroke();
    ctx.restore();

    // Crushed plastic/metal drum leaning across the right side
    ctx.save();
    ctx.translate(hw * 0.44, 0);
    ctx.rotate(0.28);
    const drumGrad = ctx.createLinearGradient(-22, 0, 22, 0);
    drumGrad.addColorStop(0, '#1e2529');
    drumGrad.addColorStop(0.35, drumColor);
    drumGrad.addColorStop(0.75, drumColor);
    drumGrad.addColorStop(1, '#181c1f');
    ctx.fillStyle = drumGrad;
    this.roundRect(ctx, -21, -24, 42, 48, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 20, 22, 0.62)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-21, -10);
    ctx.lineTo(21, -10);
    ctx.moveTo(-21, 10);
    ctx.lineTo(21, 10);
    ctx.stroke();
    ctx.restore();

    // Sunlit timber bridge plank resting crookedly across the top collision edge
    ctx.save();
    ctx.rotate(-0.04);
    const plankGrad = ctx.createLinearGradient(0, -hh, 0, -hh + 13);
    plankGrad.addColorStop(0, '#c49660');
    plankGrad.addColorStop(1, '#6e4b28');
    ctx.fillStyle = plankGrad;
    this.roundRect(ctx, -hw + 2, -hh + 2, w - 4, 12, 2.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(38, 24, 12, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  /** Crooked abandoned furniture stack: vintage wooden cabinet, chair, stool & retro CRT TV. */
  private drawFurnitureStack(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    cabinetColor: string
  ): void {
    // Soft ambient shadow
    ctx.fillStyle = 'rgba(8, 12, 12, 0.25)';
    ctx.beginPath();
    ctx.ellipse(3, hh - 1, hw * 0.92, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tilted vintage wooden dresser / cabinet on the left
    ctx.save();
    ctx.translate(-hw * 0.34, 4);
    ctx.rotate(-0.08);
    const cabGrad = ctx.createLinearGradient(-44, -26, 44, 26);
    cabGrad.addColorStop(0, cabinetColor);
    cabGrad.addColorStop(1, '#3d2819');
    ctx.fillStyle = cabGrad;
    this.roundRect(ctx, -44, -24, 88, 48, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 18, 10, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Drawers with brass pulls
    for (const dy of [-14, 2]) {
      ctx.fillStyle = 'rgba(255, 224, 184, 0.1)';
      ctx.fillRect(-38, dy, 76, 13);
      ctx.strokeStyle = 'rgba(24, 14, 8, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-38, dy, 76, 13);
      ctx.fillStyle = '#c89b4b';
      ctx.beginPath();
      ctx.arc(0, dy + 6.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Leaning retro wooden chair on the right
    ctx.save();
    ctx.translate(hw * 0.42, 0);
    ctx.rotate(0.16);
    ctx.strokeStyle = '#5c3b20';
    ctx.lineWidth = 5;
    // Chair back posts & legs
    ctx.beginPath();
    ctx.moveTo(-16, -26);
    ctx.lineTo(-16, 26);
    ctx.moveTo(16, -2);
    ctx.lineTo(16, 26);
    ctx.moveTo(-16, -12);
    ctx.lineTo(0, -12);
    ctx.stroke();
    // Sunlit wooden seat
    ctx.fillStyle = '#b07f4d';
    ctx.fillRect(-20, -4, 40, 8);
    ctx.restore();

    // Cracked vintage CRT TV perched crookedly in the middle-top
    ctx.save();
    ctx.translate(hw * 0.04, -8);
    ctx.rotate(0.06);
    ctx.fillStyle = '#3b3c3b';
    this.roundRect(ctx, -26, -20, 52, 38, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 20, 20, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Tinted glass screen with crack
    const tvGrad = ctx.createLinearGradient(-20, -14, 14, 14);
    tvGrad.addColorStop(0, '#5a7878');
    tvGrad.addColorStop(1, '#202b2d');
    ctx.fillStyle = tvGrad;
    this.roundRect(ctx, -21, -14, 34, 26, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(218, 236, 238, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-14, -10);
    ctx.lineTo(-2, 4);
    ctx.lineTo(6, 9);
    ctx.stroke();
    // Knobs
    ctx.fillStyle = '#9aa0a2';
    ctx.beginPath();
    ctx.arc(19, -7, 3, 0, Math.PI * 2);
    ctx.arc(19, 3, 3, 0, Math.PI * 2);
    ctx.fill();
    // Bent rabbit-ear antenna
    ctx.strokeStyle = '#7e8488';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(-14, -34);
    ctx.moveTo(2, -20);
    ctx.lineTo(18, -32);
    ctx.stroke();
    ctx.restore();

    // Long weathered board tying the furniture stack top edge together
    ctx.fillStyle = '#9c7344';
    this.roundRect(ctx, -hw + 2, -hh, w - 4, 9, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(32, 20, 10, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    void h;
  }

  /** Jumbled crooked cluster of timber crates, bright plastic milk crate, gas drum & diagonal plank. */
  private drawMixedCrates(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    accent: string
  ): void {
    // Organic shadow under cluster
    ctx.fillStyle = 'rgba(8, 12, 12, 0.25)';
    ctx.beginPath();
    ctx.ellipse(2, hh - 1, hw * 0.94, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // 1. Tilted wooden shipping crate (left)
    ctx.save();
    ctx.translate(-hw * 0.48, 2);
    ctx.rotate(-0.12);
    const wGrad = ctx.createLinearGradient(-34, -22, 34, 22);
    wGrad.addColorStop(0, '#c2935c');
    wGrad.addColorStop(1, '#6b4724');
    ctx.fillStyle = wGrad;
    this.roundRect(ctx, -34, -22, 68, 44, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 24, 12, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-28, -16);
    ctx.lineTo(28, 16);
    ctx.moveTo(28, -16);
    ctx.lineTo(-28, 16);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(56, 34, 16, 0.55)';
    ctx.stroke();
    ctx.restore();

    // 2. Bright crooked plastic slatted milk crate (center)
    ctx.save();
    ctx.translate(hw * 0.04, 4);
    ctx.rotate(0.14);
    ctx.fillStyle = accent;
    this.roundRect(ctx, -28, -22, 56, 42, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(18, 24, 28, 0.42)';
    for (let sx = -20; sx <= 12; sx += 11) {
      ctx.fillRect(sx, -13, 7, 25);
    }
    ctx.strokeStyle = 'rgba(20, 22, 24, 0.62)';
    ctx.lineWidth = 1.6;
    this.roundRect(ctx, -28, -22, 56, 42, 4);
    ctx.stroke();
    ctx.restore();

    // 3. Small leaning gas barrel (right)
    ctx.save();
    ctx.translate(hw * 0.56, 0);
    ctx.rotate(-0.18);
    const bGrad = ctx.createLinearGradient(-22, 0, 22, 0);
    bGrad.addColorStop(0, '#1e2426');
    bGrad.addColorStop(0.35, '#2b6f9e');
    bGrad.addColorStop(0.75, '#3b82b5');
    bGrad.addColorStop(1, '#1a242b');
    ctx.fillStyle = bGrad;
    this.roundRect(ctx, -21, -24, 42, 46, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 24, 28, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-21, -9);
    ctx.lineTo(21, -9);
    ctx.moveTo(-21, 9);
    ctx.lineTo(21, 9);
    ctx.stroke();
    ctx.restore();

    // 4. Crooked timber plank wedged flat across top surface for fair landing
    ctx.save();
    ctx.rotate(0.02);
    const pGrad = ctx.createLinearGradient(0, -hh, 0, -hh + 12);
    pGrad.addColorStop(0, '#d2a66e');
    pGrad.addColorStop(1, '#78522b');
    ctx.fillStyle = pGrad;
    this.roundRect(ctx, -hw + 2, -hh + 1, w - 4, 11, 2.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(38, 22, 10, 0.56)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // Nails
    ctx.fillStyle = '#2d3033';
    for (const nx of [-hw + 14, -18, 28, hw - 14]) {
      ctx.beginPath();
      ctx.arc(nx, -hh + 6.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    void h;
  }

  /** Crooked wrecked car hull perched atop mossy rocks, spare tire & leaning wooden plank. */
  private drawCarWreck(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    paint: string
  ): void {
    // Organic AO shadow
    ctx.fillStyle = 'rgba(8, 12, 12, 0.28)';
    ctx.beginPath();
    ctx.ellipse(2, hh - 1, hw * 0.96, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Jagged mossy boulder pedestal underneath car wreck
    const stoneGrad = ctx.createLinearGradient(-hw, 0, hw, hh);
    stoneGrad.addColorStop(0, '#857e6d');
    stoneGrad.addColorStop(0.55, '#59554a');
    stoneGrad.addColorStop(1, '#34312b');
    ctx.fillStyle = stoneGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 8, hh);
    ctx.lineTo(-hw + 20, 4);
    ctx.lineTo(-hw * 0.1, -2);
    ctx.lineTo(hw * 0.48, 2);
    ctx.lineTo(hw - 10, hh);
    ctx.closePath();
    ctx.fill();
    // Moss tufts on boulder rim
    ctx.fillStyle = '#607d3b';
    ctx.beginPath();
    ctx.ellipse(-hw * 0.56, 4, 24, 6, -0.1, 0, Math.PI * 2);
    ctx.ellipse(hw * 0.54, 4, 20, 5, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Tilted battered car body perched slightly sideways on the stone
    ctx.save();
    ctx.translate(0, -10);
    ctx.rotate(-0.07);
    this.drawAbandonedCar(ctx, hw * 0.84, hh * 0.72, w * 0.84, h * 0.72, paint);
    ctx.restore();

    // Crooked spare tire leaning beside right boulder face
    ctx.save();
    ctx.translate(hw * 0.68, 10);
    ctx.rotate(0.28);
    ctx.fillStyle = '#191b1c';
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7b8286';
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Wedged wooden plank propped diagonally on left edge
    ctx.save();
    ctx.translate(-hw * 0.7, 6);
    ctx.rotate(-0.34);
    ctx.fillStyle = '#a87c4b';
    ctx.fillRect(-34, -4, 68, 8);
    ctx.strokeStyle = 'rgba(34, 20, 10, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-34, -4, 68, 8);
    ctx.restore();
  }

  /** Decorative crooked mixed ground cluster prop (barrels, tire, crate, plank, leaning stool). */
  private drawMixedCluster(
    ctx: CanvasRenderingContext2D,
    scale: number,
    variant: number
  ): void {
    ctx.scale(scale, scale);

    // Grounded soft ambient shadow
    ctx.fillStyle = 'rgba(10, 14, 12, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 54, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    if (variant % 3 === 0) {
      // Leaning oak barrel + tilted blue crate + plank
      ctx.save();
      ctx.translate(-22, -18);
      ctx.rotate(-0.18);
      ctx.fillStyle = '#78502e';
      this.roundRect(ctx, -13, -18, 26, 36, 4);
      ctx.fill();
      ctx.strokeStyle = '#241a12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-13, -8);
      ctx.lineTo(13, -8);
      ctx.moveTo(-13, 8);
      ctx.lineTo(13, 8);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(16, -12);
      ctx.rotate(0.22);
      ctx.fillStyle = '#2a6f9e';
      this.roundRect(ctx, -15, -12, 30, 24, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(16, 22, 26, 0.4)';
      ctx.fillRect(-9, -6, 6, 12);
      ctx.fillRect(2, -6, 6, 12);
      ctx.restore();

      ctx.save();
      ctx.translate(2, -22);
      ctx.rotate(-0.28);
      ctx.fillStyle = '#b58652';
      ctx.fillRect(-26, -3.5, 52, 7);
      ctx.restore();
    } else if (variant % 3 === 1) {
      // Tire + orange drum + crooked broken chair
      ctx.save();
      ctx.translate(-20, -14);
      ctx.rotate(0.26);
      ctx.fillStyle = '#1b1d1f';
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4c5052';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(14, -18);
      ctx.rotate(0.14);
      ctx.fillStyle = '#cc5b2e';
      this.roundRect(ctx, -12, -18, 24, 36, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(26, 16, 12, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, -6);
      ctx.lineTo(12, -6);
      ctx.moveTo(-12, 6);
      ctx.lineTo(12, 6);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(34, -14);
      ctx.rotate(-0.24);
      ctx.strokeStyle = '#5c3b20';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-8, -14);
      ctx.lineTo(-8, 12);
      ctx.moveTo(8, -2);
      ctx.lineTo(8, 12);
      ctx.stroke();
      ctx.fillStyle = '#b07f4d';
      ctx.fillRect(-10, -4, 20, 5);
      ctx.restore();
    } else {
      // Wooden shipping crate + leaning boulder + rusty pipe
      ctx.save();
      ctx.translate(-14, -14);
      ctx.rotate(-0.15);
      ctx.fillStyle = '#a87c4b';
      this.roundRect(ctx, -18, -14, 36, 28, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(38, 22, 10, 0.6)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-14, -10);
      ctx.lineTo(14, 10);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(18, -11);
      ctx.rotate(0.18);
      ctx.fillStyle = '#6f6a5c';
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#6b3b24';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-34, -2);
      ctx.lineTo(36, -24);
      ctx.stroke();
    }
  }

  /** Climbable jagged scrap mountain ledge with iron girders, plastic crate/drum, wooden chair (kursi), tire & rocks hanging beneath. */
  private drawScrapMountain(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    plasticColor: string
  ): void {
    // Soft deep cliff shadow behind hanging spire
    ctx.fillStyle = 'rgba(8, 12, 12, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 8);
    ctx.lineTo(hw - 6, -hh + 10);
    ctx.lineTo(hw * 0.62, hh + 72);
    ctx.lineTo(4, hh + 90);
    ctx.lineTo(-hw * 0.56, hh + 62);
    ctx.closePath();
    ctx.fill();

    // Jagged rocky spire extending dramatically below collision cap
    const bodyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh + 70);
    bodyGrad.addColorStop(0, '#968a73');
    bodyGrad.addColorStop(0.35, '#6a6354');
    bodyGrad.addColorStop(0.7, '#4a473e');
    bodyGrad.addColorStop(1, '#2c2b26');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 6);
    ctx.lineTo(hw - 4, -hh + 6);
    ctx.lineTo(hw - 8, hh + 8);
    ctx.lineTo(hw * 0.72, hh + 42);
    ctx.lineTo(hw * 0.36, hh + 28);
    ctx.lineTo(hw * 0.14, hh + 72);
    ctx.lineTo(-hw * 0.24, hh + 46);
    ctx.lineTo(-hw * 0.54, hh + 56);
    ctx.lineTo(-hw * 0.78, hh + 18);
    ctx.closePath();
    ctx.fill();

    // Faceted golden-hour rock highlight planes
    ctx.fillStyle = 'rgba(218, 188, 126, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, -hh + 8);
    ctx.lineTo(hw - 8, -hh + 8);
    ctx.lineTo(hw * 0.62, hh + 24);
    ctx.lineTo(hw * 0.16, hh + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(18, 22, 22, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-hw + 6, -hh + 8);
    ctx.lineTo(0, -hh + 8);
    ctx.lineTo(-hw * 0.24, hh + 46);
    ctx.lineTo(-hw * 0.76, hh + 16);
    ctx.closePath();
    ctx.fill();

    // Subtle sandstone mineral texture overlay
    if (this.textures?.sandstone) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -hh + 6);
      ctx.lineTo(hw - 4, -hh + 6);
      ctx.lineTo(hw - 8, hh + 8);
      ctx.lineTo(hw * 0.14, hh + 72);
      ctx.lineTo(-hw * 0.78, hh + 18);
      ctx.closePath();
      ctx.clip();
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = this.textures.sandstone;
      ctx.fillRect(-hw, -hh, w, h + 80);
      ctx.restore();
    }

    // Protruding rusted iron rebar rods & pipe (loha)
    ctx.strokeStyle = '#5c311f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.62, hh + 18);
    ctx.lineTo(-hw * 0.96, hh + 42);
    ctx.moveTo(hw * 0.5, hh + 12);
    ctx.lineTo(hw * 0.88, hh + 38);
    ctx.moveTo(-hw * 0.18, hh + 36);
    ctx.lineTo(-hw * 0.34, hh + 74);
    ctx.stroke();

    // Embedded steel I-beam girder sticking diagonally through rock
    ctx.save();
    ctx.translate(-hw * 0.12, 8);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#485056';
    ctx.fillRect(-hw * 0.68, -6, w * 0.68, 12);
    ctx.fillStyle = '#737d85';
    ctx.fillRect(-hw * 0.68, -6, w * 0.68, 3);
    ctx.fillStyle = '#252a2d';
    ctx.fillRect(-hw * 0.68, 3, w * 0.68, 3);
    ctx.restore();

    // Embedded corrugated rusted iron sheet on right face
    ctx.save();
    ctx.translate(hw * 0.48, 14);
    ctx.rotate(0.24);
    ctx.fillStyle = '#745241';
    ctx.fillRect(-26, -16, 52, 32);
    ctx.strokeStyle = 'rgba(28, 18, 14, 0.5)';
    ctx.lineWidth = 1.4;
    for (let sx = -20; sx <= 20; sx += 8) {
      ctx.beginPath();
      ctx.moveTo(sx, -16);
      ctx.lineTo(sx, 16);
      ctx.stroke();
    }
    ctx.restore();

    // Embedded bright plastic milk crate (plastic!)
    ctx.save();
    ctx.translate(-hw * 0.44, -2);
    ctx.rotate(-0.2);
    ctx.fillStyle = plasticColor;
    this.roundRect(ctx, -20, -16, 40, 32, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(18, 22, 26, 0.42)';
    for (let sx = -13; sx <= 8; sx += 8) {
      ctx.fillRect(sx, -10, 5, 20);
    }
    ctx.restore();

    // Embedded tilted plastic drum / jerrycan on lower slope
    ctx.save();
    ctx.translate(hw * 0.16, hh + 12);
    ctx.rotate(0.28);
    ctx.fillStyle = '#d16a2c';
    this.roundRect(ctx, -14, -18, 28, 36, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 16, 10, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(14, -6);
    ctx.moveTo(-14, 6);
    ctx.lineTo(14, 6);
    ctx.stroke();
    ctx.restore();

    // Crooked wooden chair ("kursi") wedged into the left cliff face!
    ctx.save();
    ctx.translate(hw * 0.08, -6);
    ctx.rotate(-0.22);
    ctx.strokeStyle = '#5c3b20';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-11, -20);
    ctx.lineTo(-11, 18);
    ctx.moveTo(11, -2);
    ctx.lineTo(11, 18);
    ctx.moveTo(-11, -10);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.fillStyle = '#b58450';
    ctx.fillRect(-14, -4, 28, 6);
    ctx.restore();

    // Embedded rubber tire hanging beneath right crag
    ctx.save();
    ctx.translate(-hw * 0.28, hh + 16);
    ctx.rotate(0.18);
    ctx.fillStyle = '#181a1b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#525658';
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Sunlit stone & moss ledge across top collision surface
    const capGrad = ctx.createLinearGradient(0, -hh, 0, -hh + 14);
    capGrad.addColorStop(0, '#c2b086');
    capGrad.addColorStop(0.55, '#827862');
    capGrad.addColorStop(1, '#4f4a3f');
    ctx.fillStyle = capGrad;
    this.roundRect(ctx, -hw + 2, -hh, w - 4, 13, 3);
    ctx.fill();
    // Moss tufts
    ctx.fillStyle = '#5c7a38';
    ctx.beginPath();
    ctx.ellipse(-hw * 0.52, -hh + 2, 24, 4.5, -0.04, 0, Math.PI * 2);
    ctx.ellipse(hw * 0.42, -hh + 2, 28, 4.5, 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Towering cinematic backdrop scrap mountain ("Lamba Pahad") packed from base to summit with
   * embedded iron girders/sheets/rebar, colorful plastic crates & drums, wooden chairs (kursi),
   * weathered boulders (pathar), rubber tires, timber planks, broken ladder, TV, and car fender.
   */
  private drawTallMountain(
    ctx: CanvasRenderingContext2D,
    w: number,
    scale: number,
    variant: number
  ): void {
    ctx.scale(scale, scale);
    const hw = w * 0.5;
    const peakH = 840;

    // Slight atmospheric tint so foreground climbable platforms pop cleanly in front
    ctx.save();
    ctx.globalAlpha = 0.92;

    // 1. Massive faceted jagged mountain body with sharp spires ("nukile pathar"!)
    const rockGrad = ctx.createLinearGradient(-hw, -peakH, hw, 0);
    if (variant === 1) {
      // Mountain #2 (Iron Peak): weathered slate-steel & rust-amber granite
      rockGrad.addColorStop(0, '#7c848a');
      rockGrad.addColorStop(0.32, '#535b61');
      rockGrad.addColorStop(0.68, '#3b4045');
      rockGrad.addColorStop(1, '#202427');
    } else {
      // Mountain #1 (Scrap Mountain): sunlit golden-ochre & warm limestone
      rockGrad.addColorStop(0, '#968a73');
      rockGrad.addColorStop(0.32, '#696254');
      rockGrad.addColorStop(0.68, '#4a473f');
      rockGrad.addColorStop(1, '#262724');
    }
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.moveTo(-hw, 24);
    ctx.lineTo(-hw * 0.92, -96);
    ctx.lineTo(-hw * 0.78, -148);
    ctx.lineTo(-hw * 0.88, -226); // Sharp left horn spike!
    ctx.lineTo(-hw * 0.62, -296);
    ctx.lineTo(-hw * 0.72, -378); // Sharp mid-left crag spike!
    ctx.lineTo(-hw * 0.48, -445);
    ctx.lineTo(-hw * 0.54, -545); // Sharp upper-left fang!
    ctx.lineTo(-hw * 0.28, -622);
    ctx.lineTo(-hw * 0.34, -718); // Sharp shoulder peak!
    ctx.lineTo(-14, -peakH - 22); // Razor main summit spire!
    ctx.lineTo(18, -peakH + 54);
    ctx.lineTo(hw * 0.19, -736); // Sharp east needle peak!
    ctx.lineTo(hw * 0.14, -648);
    ctx.lineTo(hw * 0.44, -578); // Sharp upper-right crag!
    ctx.lineTo(hw * 0.34, -490);
    ctx.lineTo(hw * 0.66, -402); // Sharp mid-right spike!
    ctx.lineTo(hw * 0.54, -312);
    ctx.lineTo(hw * 0.86, -214); // Sharp lower-right tooth!
    ctx.lineTo(hw * 0.76, -124);
    ctx.lineTo(hw, 24);
    ctx.closePath();
    ctx.fill();

    // Right sunlit golden alpine ridge facets
    const sunFace = ctx.createLinearGradient(0, -peakH, hw, -120);
    sunFace.addColorStop(0, 'rgba(232, 202, 138, 0.34)');
    sunFace.addColorStop(0.55, 'rgba(182, 152, 98, 0.16)');
    sunFace.addColorStop(1, 'rgba(92, 82, 62, 0.05)');
    ctx.fillStyle = sunFace;
    ctx.beginPath();
    ctx.moveTo(-14, -peakH);
    ctx.lineTo(28, -peakH + 42);
    ctx.lineTo(hw * 0.24, -670);
    ctx.lineTo(hw * 0.42, -520);
    ctx.lineTo(hw * 0.58, -370);
    ctx.lineTo(hw * 0.78, -195);
    ctx.lineTo(hw, 24);
    ctx.lineTo(26, 24);
    ctx.lineTo(-6, -260);
    ctx.lineTo(18, -510);
    ctx.closePath();
    ctx.fill();

    // Deep shadowed cliff crevasses on left side
    ctx.fillStyle = 'rgba(16, 20, 22, 0.34)';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.84, -140);
    ctx.lineTo(-hw * 0.54, -420);
    ctx.lineTo(-hw * 0.22, -695);
    ctx.lineTo(-14, -peakH);
    ctx.lineTo(-22, -480);
    ctx.lineTo(-42, -160);
    ctx.lineTo(-hw * 0.28, 24);
    ctx.lineTo(-hw, 24);
    ctx.closePath();
    ctx.fill();

    // Subtle geological strata lines & mineral grain overlay
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-hw, 24);
    ctx.lineTo(-hw * 0.84, -140);
    ctx.lineTo(-hw * 0.54, -420);
    ctx.lineTo(-hw * 0.22, -695);
    ctx.lineTo(-14, -peakH);
    ctx.lineTo(hw * 0.24, -670);
    ctx.lineTo(hw * 0.58, -370);
    ctx.lineTo(hw * 0.78, -195);
    ctx.lineTo(hw, 24);
    ctx.closePath();
    ctx.clip();
    if (this.textures?.sandstone) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = this.textures.sandstone;
      ctx.fillRect(-hw, -peakH, w, peakH + 24);
      ctx.globalAlpha = 0.92;
    }
    ctx.strokeStyle = 'rgba(26, 24, 20, 0.28)';
    ctx.lineWidth = 2.4;
    for (let sy = -740; sy < -40; sy += 76) {
      ctx.beginPath();
      ctx.moveTo(-hw, sy + 24);
      ctx.lineTo(-20, sy - 8);
      ctx.lineTo(hw, sy + 32);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Embedded Mixed Debris Layers (from base to high summit!)
    const drawEmbeddedChair = (cx: number, cy: number, ang: number, s: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.scale(s, s);
      // Soft contact AO
      ctx.fillStyle = 'rgba(10, 12, 12, 0.34)';
      ctx.beginPath();
      ctx.ellipse(2, 16, 18, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5c3b20';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(-14, -28);
      ctx.lineTo(-14, 24);
      ctx.moveTo(14, -4);
      ctx.lineTo(14, 24);
      ctx.moveTo(-14, -14);
      ctx.lineTo(2, -14);
      ctx.moveTo(-14, -22);
      ctx.lineTo(0, -22);
      ctx.stroke();
      ctx.fillStyle = '#bd8b54';
      ctx.fillRect(-18, -5, 36, 7);
      ctx.restore();
    };

    const drawEmbeddedGirder = (gx: number, gy: number, len: number, ang: number) => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(ang);
      ctx.fillStyle = '#485056';
      ctx.fillRect(-len * 0.5, -9, len, 18);
      ctx.fillStyle = '#78848d';
      ctx.fillRect(-len * 0.5, -9, len, 4);
      ctx.fillStyle = '#25292c';
      ctx.fillRect(-len * 0.5, 5, len, 4);
      // Rivets & rust streak
      ctx.fillStyle = 'rgba(138, 62, 32, 0.45)';
      ctx.fillRect(-len * 0.18, -5, len * 0.34, 10);
      ctx.fillStyle = '#9aa3a8';
      for (let rx = -len * 0.4; rx <= len * 0.4; rx += 22) {
        ctx.beginPath();
        ctx.arc(rx, 0, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawEmbeddedPlasticCrate = (px: number, py: number, ang: number, color: string) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = color;
      this.roundRect(ctx, -26, -20, 52, 40, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(14, 20, 24, 0.44)';
      for (let sx = -18; sx <= 10; sx += 9.5) {
        ctx.fillRect(sx, -12, 6, 24);
      }
      ctx.strokeStyle = 'rgba(20, 22, 24, 0.52)';
      ctx.lineWidth = 1.6;
      this.roundRect(ctx, -26, -20, 52, 40, 4);
      ctx.stroke();
      ctx.restore();
    };

    const drawEmbeddedDrum = (dx: number, dy: number, ang: number, color: string) => {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(ang);
      const dg = ctx.createLinearGradient(-20, 0, 20, 0);
      dg.addColorStop(0, '#1e2426');
      dg.addColorStop(0.35, color);
      dg.addColorStop(0.75, color);
      dg.addColorStop(1, '#181c1e');
      ctx.fillStyle = dg;
      this.roundRect(ctx, -20, -25, 40, 50, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 22, 24, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-20, -10);
      ctx.lineTo(20, -10);
      ctx.moveTo(-20, 10);
      ctx.lineTo(20, 10);
      ctx.stroke();
      ctx.restore();
    };

    const drawEmbeddedTire = (tx: number, ty: number, r: number, ang: number) => {
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(ang);
      ctx.fillStyle = '#181a1c';
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#333638';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#5a5f61';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.42, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawEmbeddedBoulder = (bx: number, by: number, bw: number, bh: number, color: string) => {
      ctx.save();
      ctx.translate(bx, by);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.5, bh * 0.3);
      ctx.lineTo(-bw * 0.34, -bh * 0.45);
      ctx.lineTo(bw * 0.16, -bh * 0.5);
      ctx.lineTo(bw * 0.5, -bh * 0.08);
      ctx.lineTo(bw * 0.38, bh * 0.46);
      ctx.lineTo(-bw * 0.28, bh * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(22, 20, 16, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };

    // --- Lower tier (y: -60 to -260) ---
    drawEmbeddedBoulder(-hw * 0.44, -95, 96, 64, '#7d7564');
    drawEmbeddedBoulder(hw * 0.38, -110, 110, 70, '#6a6558');
    // Corrugated rusted tin sheet (loha)
    ctx.save();
    ctx.translate(-hw * 0.18, -155);
    ctx.rotate(0.22);
    ctx.fillStyle = '#75503f';
    ctx.fillRect(-58, -28, 116, 56);
    ctx.strokeStyle = 'rgba(28, 18, 14, 0.45)';
    ctx.lineWidth = 1.8;
    for (let sx = -48; sx <= 48; sx += 12) {
      ctx.beginPath();
      ctx.moveTo(sx, -28);
      ctx.lineTo(sx, 28);
      ctx.stroke();
    }
    ctx.restore();
    drawEmbeddedGirder(hw * 0.26, -198, 190, -0.32);
    drawEmbeddedPlasticCrate(-hw * 0.52, -196, -0.24, '#2a78b0');
    drawEmbeddedDrum(hw * 0.48, -135, 0.28, '#cf652b');
    drawEmbeddedChair(-hw * 0.06, -125, -0.18, 1.05); // Wooden chair (kursi)!
    drawEmbeddedTire(-hw * 0.28, -82, 28, 0.22);

    // --- Mid tier (y: -260 to -520) ---
    drawEmbeddedBoulder(hw * 0.12, -320, 92, 62, '#8b816b');
    // Crooked wooden ladder emerging from cliff
    ctx.save();
    ctx.translate(-hw * 0.38, -345);
    ctx.rotate(-0.42);
    ctx.fillStyle = '#7c532e';
    ctx.fillRect(-16, -68, 7, 136);
    ctx.fillRect(9, -68, 7, 136);
    for (let ry = -54; ry <= 54; ry += 22) {
      ctx.fillStyle = '#a87c4b';
      ctx.fillRect(-16, ry, 32, 6);
    }
    ctx.restore();
    // Red rusted car door / fender panel embedded in rock
    ctx.save();
    ctx.translate(hw * 0.3, -365);
    ctx.rotate(0.28);
    ctx.fillStyle = '#9c4335';
    this.roundRect(ctx, -44, -28, 88, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#4c616c';
    this.roundRect(ctx, -30, -20, 44, 24, 3);
    ctx.fill();
    ctx.restore();
    drawEmbeddedGirder(-hw * 0.12, -412, 210, 0.24);
    drawEmbeddedPlasticCrate(hw * 0.22, -462, 0.18, '#3d804c');
    drawEmbeddedDrum(-hw * 0.26, -478, -0.34, '#2b6f9e');
    drawEmbeddedTire(hw * 0.08, -280, 26, -0.2);
    // Cracked retro CRT TV stuck inside mid cliff!
    ctx.save();
    ctx.translate(-hw * 0.02, -365);
    ctx.rotate(-0.14);
    ctx.fillStyle = '#383a39';
    this.roundRect(ctx, -26, -20, 52, 40, 5);
    ctx.fill();
    ctx.fillStyle = '#4a6b6b';
    this.roundRect(ctx, -20, -14, 32, 28, 4);
    ctx.fill();
    ctx.restore();
    // Moss tufts
    ctx.fillStyle = '#5c7838';
    ctx.beginPath();
    ctx.ellipse(-hw * 0.3, -295, 34, 8, -0.1, 0, Math.PI * 2);
    ctx.ellipse(hw * 0.34, -440, 28, 7, 0.14, 0, Math.PI * 2);
    ctx.fill();

    // --- Upper tier (y: -520 to -770) ---
    drawEmbeddedBoulder(-hw * 0.14, -560, 88, 58, '#968b72');
    drawEmbeddedChair(hw * 0.16, -590, 0.26, 0.96); // Second wooden chair (kursi) perched high!
    drawEmbeddedPlasticCrate(-hw * 0.16, -638, -0.18, '#d46c2c');
    drawEmbeddedDrum(hw * 0.08, -680, 0.24, '#2c76ad');
    drawEmbeddedTire(-hw * 0.04, -525, 23, 0.34);
    drawEmbeddedGirder(0, -695, 164, -0.44);

    // Protruding bent iron rebar rods & steel pipes bursting out of edges
    ctx.strokeStyle = '#5d301e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.56, -300);
    ctx.lineTo(-hw * 0.84, -334);
    ctx.moveTo(hw * 0.42, -510);
    ctx.lineTo(hw * 0.68, -546);
    ctx.moveTo(-hw * 0.24, -670);
    ctx.lineTo(-hw * 0.48, -718);
    ctx.moveTo(hw * 0.18, -720);
    ctx.lineTo(hw * 0.42, -772);
    // Peak antenna pole & fluttering tattered flag
    ctx.moveTo(-14, -peakH);
    ctx.lineTo(-8, -peakH - 58);
    ctx.stroke();

    const wave = Math.sin(this.time * 2.4 + variant) * 6;
    ctx.fillStyle = '#c94c38';
    ctx.beginPath();
    ctx.moveTo(-9, -peakH - 54);
    ctx.lineTo(28, -peakH - 44 + wave);
    ctx.lineTo(-10, -peakH - 34);
    ctx.closePath();
    ctx.fill();

    // Subtle valley mist fade wrapping base so the mountain feels monumental in distance
    const baseMist = ctx.createLinearGradient(0, -220, 0, 24);
    baseMist.addColorStop(0, 'rgba(208, 206, 188, 0)');
    baseMist.addColorStop(1, 'rgba(182, 188, 168, 0.22)');
    ctx.fillStyle = baseMist;
    ctx.fillRect(-hw, -220, w, 244);

    // Anchor stone/steel shelf corbels visually fusing Mountain #1's climbable ledges into the cliff face!
    if (variant === 0) {
      const anchors: Array<{ wx: number; wy: number; w: number; side: number }> = [
        { wx: 406, wy: -124, w: 140, side: 1 },
        { wx: 146, wy: -190, w: 140, side: -1 },
        { wx: -110, wy: -256, w: 150, side: -1 },
        { wx: 155, wy: -322, w: 150, side: 1 },
        { wx: 421, wy: -386, w: 146, side: 1 },
        { wx: 159, wy: -452, w: 140, side: -1 },
        { wx: -120, wy: -518, w: 180, side: -1 },
      ];
      for (const a of anchors) {
        const lx = (a.wx - 90) / scale;
        const ly = (a.wy - 12) / scale;
        // Carved rock corbel shelf anchoring the ledge back toward the mountain spine
        ctx.fillStyle = 'rgba(46, 42, 34, 0.72)';
        ctx.beginPath();
        ctx.moveTo(lx - a.w * 0.42, ly + 18);
        ctx.lineTo(lx + a.w * 0.42, ly + 18);
        ctx.lineTo(lx * 0.55 + a.side * 12, ly + 92);
        ctx.lineTo(lx * 0.35 - a.side * 28, ly + 78);
        ctx.closePath();
        ctx.fill();
        // Diagonal riveted iron brace strut holding ledge onto mountain cliff
        ctx.strokeStyle = 'rgba(72, 78, 82, 0.8)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(lx, ly + 24);
        ctx.lineTo(lx * 0.42, ly + 82);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(138, 88, 54, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx, ly + 22);
        ctx.lineTo(lx * 0.42, ly + 80);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /** Sharp, pointed alpine rock crag ("nukila pathar") with crisp sunlit facets & protruding iron rebar spikes. */
  private drawJaggedRock(
    ctx: CanvasRenderingContext2D,
    hw: number,
    hh: number,
    w: number,
    h: number,
    baseColor: string
  ): void {
    // Soft deep cliff shadow beneath jagged teeth
    ctx.fillStyle = 'rgba(8, 12, 12, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 6);
    ctx.lineTo(hw - 4, -hh + 6);
    ctx.lineTo(hw + 6, hh + 8);
    ctx.lineTo(hw * 0.42, hh + 30);
    ctx.lineTo(-2, hh + 38);
    ctx.lineTo(-hw * 0.48, hh + 24);
    ctx.lineTo(-hw - 6, hh + 8);
    ctx.closePath();
    ctx.fill();

    // Main jagged pointed rock silhouette with sharp downward & side fangs
    const g = ctx.createLinearGradient(-hw, -hh, hw, hh + 28);
    g.addColorStop(0, '#c7b48b');
    g.addColorStop(0.28, baseColor);
    g.addColorStop(0.68, '#4e493e');
    g.addColorStop(1, '#292722');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-hw - 8, 2); // Left sharp spur
    ctx.lineTo(-hw + 12, -hh);
    ctx.lineTo(-hw * 0.25, -hh + 1);
    ctx.lineTo(0, -hh - 5); // Subtle central peak ridge
    ctx.lineTo(hw * 0.28, -hh + 1);
    ctx.lineTo(hw - 10, -hh);
    ctx.lineTo(hw + 10, 4); // Right sharp spur
    ctx.lineTo(hw * 0.66, hh + 12);
    ctx.lineTo(hw * 0.42, hh + 28); // Sharp tooth 1
    ctx.lineTo(hw * 0.14, hh + 6);
    ctx.lineTo(-6, hh + 32); // Main sharp central fang
    ctx.lineTo(-hw * 0.34, hh + 8);
    ctx.lineTo(-hw * 0.56, hh + 24); // Sharp tooth 2
    ctx.lineTo(-hw * 0.78, hh + 4);
    ctx.closePath();
    ctx.fill();

    // Crisp angular sunlit golden planes & shadowed cleft planes
    ctx.fillStyle = 'rgba(238, 214, 152, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, -hh - 5);
    ctx.lineTo(hw - 10, -hh);
    ctx.lineTo(hw + 10, 4);
    ctx.lineTo(hw * 0.42, hh + 28);
    ctx.lineTo(hw * 0.14, hh + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(18, 20, 20, 0.34)';
    ctx.beginPath();
    ctx.moveTo(-hw - 8, 2);
    ctx.lineTo(-hw + 12, -hh);
    ctx.lineTo(0, -hh - 5);
    ctx.lineTo(-6, hh + 32);
    ctx.lineTo(-hw * 0.56, hh + 24);
    ctx.closePath();
    ctx.fill();

    // Diagonal sharp fracture ridge lines
    ctx.strokeStyle = 'rgba(24, 22, 18, 0.48)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -hh - 5);
    ctx.lineTo(-6, hh + 32);
    ctx.moveTo(hw * 0.28, -hh + 1);
    ctx.lineTo(hw * 0.42, hh + 28);
    ctx.moveTo(-hw * 0.25, -hh + 1);
    ctx.lineTo(-hw * 0.56, hh + 24);
    ctx.stroke();

    // Subtle mineral texture
    if (this.textures?.sandstone) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-hw - 8, 2);
      ctx.lineTo(-hw + 12, -hh);
      ctx.lineTo(hw - 10, -hh);
      ctx.lineTo(hw + 10, 4);
      ctx.lineTo(-6, hh + 32);
      ctx.closePath();
      ctx.clip();
      ctx.globalAlpha = 0.46;
      ctx.fillStyle = this.textures.sandstone;
      ctx.fillRect(-hw - 10, -hh - 6, w + 20, h + 42);
      ctx.restore();
    }

    // Protruding bent iron rebar rods sticking out of the sharp stone ("loha + nukila pathar")
    ctx.strokeStyle = '#633320';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.6, 2);
    ctx.lineTo(-hw * 0.86, hh + 18);
    ctx.moveTo(hw * 0.54, 4);
    ctx.lineTo(hw * 0.84, hh + 16);
    ctx.stroke();

    // Tiny sunlit moss cushion on upper right corner
    ctx.fillStyle = '#5e7c38';
    ctx.beginPath();
    ctx.ellipse(hw * 0.36, -hh + 3, 20, 4, 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTopCap(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    style: 'moss' | 'grass' | 'snow' | 'trim'
  ): void {
    const capH = style === 'snow' ? 12 : style === 'grass' ? 15 : style === 'moss' ? 11 : 9;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 6);
    ctx.quadraticCurveTo(x + 2, y - 2, x + 10, y - 2);
    ctx.lineTo(x + w - 10, y - 2);
    ctx.quadraticCurveTo(x + w - 2, y - 2, x + w - 2, y + 6);

    // Organic scalloped hanging edge
    const segs = Math.max(4, Math.floor(w / 26));
    for (let i = segs; i >= 0; i--) {
      const px = x + (i / segs) * w;
      const hang = capH + Math.sin(i * 2.1 + x * 0.05) * 3.5;
      ctx.lineTo(px, y + hang);
    }
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, y - 2, 0, y + capH + 4);
    if (style === 'snow') {
      grad.addColorStop(0, '#f4f7f9');
      grad.addColorStop(0.6, '#d9e3eb');
      grad.addColorStop(1, '#b5c5d4');
    } else if (style === 'grass') {
      grad.addColorStop(0, '#8ba659');
      grad.addColorStop(0.5, '#5f7a38');
      grad.addColorStop(1, '#3e5222');
    } else if (style === 'moss') {
      grad.addColorStop(0, '#78944f');
      grad.addColorStop(0.6, '#4f6934');
      grad.addColorStop(1, '#344722');
    } else {
      grad.addColorStop(0, '#d2c9b4');
      grad.addColorStop(1, '#8c8370');
    }
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle dark edge under overhang
    ctx.strokeStyle = 'rgba(20, 26, 20, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Small grass blades for Base Camp warmth
    if (style === 'grass') {
      ctx.strokeStyle = '#9db866';
      ctx.lineWidth = 1.5;
      for (let gx = x + 16; gx < x + w - 16; gx += 34) {
        const sway = Math.sin(this.time * 1.8 + gx * 0.04) * 2.5;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx - 3 + sway, y - 8);
        ctx.moveTo(gx + 5, y);
        ctx.lineTo(gx + 7 + sway * 1.2, y - 10);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, prop: WorldProp): void {
    ctx.save();
    if (prop.kind === 'cable' && prop.x2 !== undefined && prop.y2 !== undefined) {
      const midX = (prop.x + prop.x2) * 0.5;
      const midY = (prop.y + prop.y2) * 0.5 + 38;
      ctx.strokeStyle = 'rgba(38, 42, 44, 0.58)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(prop.x, prop.y);
      ctx.quadraticCurveTo(midX, midY, prop.x2, prop.y2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (prop.kind === 'pine') {
      const s = prop.scale ?? 1;
      const sway = Math.sin(this.time * 0.85 + prop.x * 0.03) * 3 * s;
      ctx.translate(prop.x, prop.y);

      // Grounded root shadow
      ctx.fillStyle = 'rgba(14, 20, 14, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 24 * s, 5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Textured bark trunk tapering upward
      const trunkGrad = ctx.createLinearGradient(-5 * s, 0, 5 * s, 0);
      trunkGrad.addColorStop(0, '#2c1d11');
      trunkGrad.addColorStop(0.6, '#4d3521');
      trunkGrad.addColorStop(1, '#68482d');
      ctx.fillStyle = trunkGrad;
      ctx.beginPath();
      ctx.moveTo(-6 * s, 2);
      ctx.lineTo(-2 * s, -88 * s);
      ctx.lineTo(2 * s, -88 * s);
      ctx.lineTo(6 * s, 2);
      ctx.closePath();
      ctx.fill();

      // Organic multi-tiered alpine spruce needle boughs
      const tiers = [
        { y: -22, w: 34, h: 24 },
        { y: -38, w: 31, h: 25 },
        { y: -54, w: 27, h: 24 },
        { y: -70, w: 22, h: 23 },
        { y: -85, w: 16, h: 22 },
        { y: -98, w: 10, h: 19 },
      ];
      tiers.forEach((t, i) => {
        const off = sway * ((i + 1) / tiers.length);
        const topY = (t.y - t.h) * s;
        const botY = t.y * s;
        const g = ctx.createLinearGradient(-t.w * s, botY, t.w * s, topY);
        g.addColorStop(0, '#182819');
        g.addColorStop(0.55, '#2b4328');
        g.addColorStop(1, '#557242');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(off, topY);
        ctx.lineTo(t.w * 0.45 * s + off * 0.65, (t.y - t.h * 0.46) * s);
        ctx.lineTo(t.w * 0.85 * s + off * 0.4, botY - 2 * s);
        ctx.quadraticCurveTo(t.w * 0.45 * s + off * 0.35, botY + 5 * s, t.w * 0.2 * s + off * 0.3, botY);
        ctx.quadraticCurveTo(0 + off * 0.3, botY + 6 * s, -t.w * 0.2 * s + off * 0.3, botY);
        ctx.quadraticCurveTo(-t.w * 0.45 * s + off * 0.35, botY + 5 * s, -t.w * 0.85 * s + off * 0.4, botY - 2 * s);
        ctx.lineTo(-t.w * 0.45 * s + off * 0.65, (t.y - t.h * 0.46) * s);
        ctx.closePath();
        ctx.fill();
      });
    } else if (prop.kind === 'lighthouse') {
      const s = prop.scale ?? 1;
      ctx.translate(prop.x, prop.y);
      ctx.globalAlpha = 0.38;

      // Soft misty lighthouse tower silhouette
      const towerH = 340 * s;
      const topW = 24 * s;
      const botW = 46 * s;
      const tGrad = ctx.createLinearGradient(-botW, -towerH, botW, 0);
      tGrad.addColorStop(0, '#44524a');
      tGrad.addColorStop(0.6, '#2a362f');
      tGrad.addColorStop(1, '#1a231e');
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.moveTo(-botW, 0);
      ctx.lineTo(-topW, -towerH);
      ctx.lineTo(topW, -towerH);
      ctx.lineTo(botW, 0);
      ctx.closePath();
      ctx.fill();

      // Subtle window slits
      ctx.fillStyle = '#0e1411';
      for (const wy of [-80, -165, -245]) {
        ctx.fillRect(-4 * s, wy * s, 8 * s, 16 * s);
      }

      // Balcony rim + lantern room + dome
      ctx.fillRect(-topW - 10 * s, -towerH - 6 * s, (topW + 10 * s) * 2, 10 * s);
      ctx.fillStyle = '#dce6c8';
      ctx.fillRect(-16 * s, -towerH - 36 * s, 32 * s, 30 * s);
      ctx.fillStyle = '#1f2822';
      ctx.beginPath();
      ctx.moveTo(-22 * s, -towerH - 36 * s);
      ctx.quadraticCurveTo(0, -towerH - 62 * s, 22 * s, -towerH - 36 * s);
      ctx.closePath();
      ctx.fill();

      // Gentle misty beam sweeping softly rightward
      const beam = ctx.createLinearGradient(0, -towerH - 22 * s, 240 * s, -towerH + 30 * s);
      beam.addColorStop(0, 'rgba(235, 242, 198, 0.25)');
      beam.addColorStop(1, 'rgba(235, 242, 198, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(14 * s, -towerH - 28 * s);
      ctx.lineTo(240 * s, -towerH - 72 * s);
      ctx.lineTo(240 * s, -towerH + 26 * s);
      ctx.lineTo(14 * s, -towerH - 12 * s);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (prop.kind === 'water_pond') {
      const pw = prop.w ?? 260;
      ctx.translate(prop.x, prop.y);
      const wave = Math.sin(this.time * 2.1) * 1.8;

      // Reflective olive-emerald pond body with dark murky base
      const wGrad = ctx.createLinearGradient(0, -14, 0, 12);
      wGrad.addColorStop(0, 'rgba(164, 196, 108, 0.68)');
      wGrad.addColorStop(0.32, 'rgba(84, 114, 52, 0.62)');
      wGrad.addColorStop(1, 'rgba(16, 26, 14, 0.84)');
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.moveTo(0, -8 + wave);
      ctx.quadraticCurveTo(pw * 0.25, -13 - wave, pw * 0.5, -8 + wave);
      ctx.quadraticCurveTo(pw * 0.75, -4 - wave, pw, -9 + wave);
      ctx.lineTo(pw, 10);
      ctx.lineTo(0, 10);
      ctx.closePath();
      ctx.fill();

      // Animated golden sunlight specular ripple streaks on water surface
      ctx.fillStyle = 'rgba(246, 238, 194, 0.42)';
      for (let i = 0; i < 6; i++) {
        const rx = 24 + i * ((pw - 52) / 5) + Math.sin(this.time * 1.4 + i) * 6;
        const rw = 16 + (i % 3) * 8;
        ctx.fillRect(rx, -6 + wave * 0.6 + (i % 2) * 3, rw, 1.4);
      }

      // Soft meniscus highlight line along water crest
      ctx.strokeStyle = 'rgba(218, 240, 162, 0.62)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(4, -7 + wave);
      ctx.quadraticCurveTo(pw * 0.25, -12 - wave, pw * 0.5, -7 + wave);
      ctx.quadraticCurveTo(pw * 0.75, -3 - wave, pw - 4, -8 + wave);
      ctx.stroke();
    } else if (prop.kind === 'sign') {
      ctx.translate(prop.x, prop.y);
      // Wooden post
      ctx.fillStyle = '#5a3b22';
      ctx.fillRect(-4, -56, 8, 56);
      // Plaque board
      ctx.fillStyle = '#8b5e36';
      ctx.strokeStyle = '#382311';
      ctx.lineWidth = 2;
      this.roundRect(ctx, -28, -68, 56, 26, 3);
      ctx.fill();
      ctx.stroke();
      // Stamped altitude numeral
      ctx.fillStyle = '#f4ebd4';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prop.label ?? '0m', 0, -54.5);
    } else if (prop.kind === 'lantern') {
      ctx.translate(prop.x, prop.y);
      ctx.fillStyle = '#2d3234';
      ctx.fillRect(-3, -64, 6, 64);
      ctx.fillRect(-3, -66, 22, 4);
      // Lantern glow
      const pulse = 0.85 + Math.sin(this.time * 4.2 + prop.x) * 0.15;
      const glow = ctx.createRadialGradient(16, -54, 2, 16, -54, 34 * pulse);
      glow.addColorStop(0, 'rgba(255, 206, 114, 0.52)');
      glow.addColorStop(1, 'rgba(255, 168, 68, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(16, -54, 34 * pulse, 0, Math.PI * 2);
      ctx.fill();
      // Glass body
      ctx.fillStyle = '#ffe199';
      ctx.strokeStyle = '#222628';
      ctx.lineWidth = 1.8;
      this.roundRect(ctx, 11, -60, 10, 13, 2);
      ctx.fill();
      ctx.stroke();
    } else if (prop.kind === 'beacon') {
      ctx.translate(prop.x, prop.y);
      // Stone lighthouse / summit cairn monument
      const stoneGrad = ctx.createLinearGradient(-32, -110, 32, 0);
      stoneGrad.addColorStop(0, '#c8c0ad');
      stoneGrad.addColorStop(0.55, '#8f8776');
      stoneGrad.addColorStop(1, '#585348');
      ctx.fillStyle = stoneGrad;
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.lineTo(-22, -96);
      ctx.lineTo(22, -96);
      ctx.lineTo(36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2e2b26';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Golden beacon dome
      const pulse = 0.88 + Math.sin(this.time * 3.1) * 0.12;
      const aura = ctx.createRadialGradient(0, -116, 6, 0, -116, 105 * pulse);
      aura.addColorStop(0, 'rgba(255, 226, 138, 0.65)');
      aura.addColorStop(0.45, 'rgba(244, 178, 66, 0.22)');
      aura.addColorStop(1, 'rgba(244, 178, 66, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -116, 105 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Iron lantern frame
      ctx.fillStyle = '#ffe59c';
      ctx.strokeStyle = '#26292a';
      ctx.lineWidth = 2.5;
      ctx.fillRect(-14, -126, 28, 28);
      ctx.strokeRect(-14, -126, 28, 28);

      // Copper roof cap
      ctx.fillStyle = '#3d6358';
      ctx.beginPath();
      ctx.moveTo(-22, -126);
      ctx.lineTo(0, -148);
      ctx.lineTo(22, -126);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Summit banner text plaque
      ctx.fillStyle = '#1f2324';
      ctx.strokeStyle = '#e0a94c';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, -38, -56, 76, 22, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5dfb2';
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SUMMIT', 0, -45);
    } else if (prop.kind === 'mixed_cluster') {
      ctx.translate(prop.x, prop.y);
      this.drawMixedCluster(ctx, prop.scale ?? 1, prop.variant ?? 0);
    } else if (prop.kind === 'tall_mountain') {
      ctx.translate(prop.x, prop.y);
      this.drawTallMountain(ctx, prop.w ?? 520, prop.scale ?? 1, prop.variant ?? 0);
    }

    ctx.restore();
  }

  private drawCheckpoint(ctx: CanvasRenderingContext2D, cp: Checkpoint, unlocked: boolean): void {
    ctx.save();
    ctx.translate(cp.x, cp.y);

    // Pole
    ctx.fillStyle = '#383d3f';
    ctx.fillRect(-2.5, -78, 5, 78);
    // Brass finial
    ctx.fillStyle = unlocked ? '#f2c15f' : '#777e80';
    ctx.beginPath();
    ctx.arc(0, -80, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Fluttering cloth flag
    const wave = Math.sin(this.time * 4.5 + cp.x * 0.05) * 4;
    const flagY = unlocked ? -75 : -46;
    ctx.fillStyle = unlocked ? '#d9693b' : '#6c7375';
    ctx.strokeStyle = unlocked ? '#7a3318' : '#3a3f41';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(2.5, flagY);
    ctx.quadraticCurveTo(22, flagY - 4 + wave, 42, flagY + 2 + wave * 0.8);
    ctx.lineTo(35, flagY + 12 + wave * 0.7);
    ctx.lineTo(42, flagY + 22 + wave);
    ctx.quadraticCurveTo(22, flagY + 18 + wave * 0.6, 2.5, flagY + 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Small warm halo if unlocked
    if (unlocked && cp.index > 0) {
      const g = ctx.createRadialGradient(0, -78, 2, 0, -78, 28);
      g.addColorStop(0, 'rgba(244, 198, 92, 0.36)');
      g.addColorStop(1, 'rgba(244, 198, 92, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -78, 28, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawCauldronShadow(
    ctx: CanvasRenderingContext2D,
    state: PhysicsState,
    level: LevelData
  ): void {
    // Raycast down for a crisp contact shadow on nearest horizontal surface
    let closestDist = 140;
    let shadowY: number | null = null;
    for (let i = 0; i < level.platforms.length; i++) {
      const p = level.platforms[i];
      if (p.angle) continue;
      if (state.bodyX >= p.x - 10 && state.bodyX <= p.x + p.w + 10) {
        const dist = p.y - (state.bodyY + state.bodyRadius);
        if (dist >= -6 && dist < closestDist) {
          closestDist = dist;
          shadowY = p.y;
        }
      }
    }
    if (shadowY !== null) {
      const alpha = Math.max(0.08, 0.44 - closestDist / 260);
      const radX = Math.max(14, 30 - closestDist * 0.1);
      ctx.fillStyle = `rgba(10, 14, 12, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(state.bodyX, shadowY + 2, radX, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawHammerTrail(ctx: CanvasRenderingContext2D): void {
    if (this.hammerTrail.length < 2) return;
    ctx.save();
    for (let i = 1; i < this.hammerTrail.length; i++) {
      const a = this.hammerTrail[i - 1];
      const b = this.hammerTrail[i];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist < 6) continue;
      const ratio = i / this.hammerTrail.length;
      ctx.strokeStyle = `rgba(255, 240, 200, ${ratio * 0.24})`;
      ctx.lineWidth = ratio * 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAimCue(
    ctx: CanvasRenderingContext2D,
    state: PhysicsState,
    targetX: number,
    targetY: number
  ): void {
    ctx.save();
    // Subtle diegetic grip ring on hammer head when hooked to a surface
    if (state.hammerTouching) {
      ctx.strokeStyle = 'rgba(244, 198, 92, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(state.hammerX, state.hammerY, state.hammerRadius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle crosshair dot at cursor position in world space
    ctx.strokeStyle = 'rgba(244, 232, 204, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(targetX, targetY, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawClimberAndHammer(
    ctx: CanvasRenderingContext2D,
    state: PhysicsState,
    phase: 'title' | 'playing' | 'paused' | 'victory',
    targetX: number,
    targetY: number
  ): void {
    const breath = Math.sin(this.time * 2.2) * 1.1;
    const hx = state.hammerX;
    const hy = state.hammerY;
    const hAngle = state.hammerAngle;
    const hDirX = Math.cos(hAngle);
    const hDirY = Math.sin(hAngle);
    const facing = hDirX >= -0.05 ? 1 : -1;

    // World-space shoulder pivot anchored to torso center
    const cosB = Math.cos(state.bodyAngle);
    const sinB = Math.sin(state.bodyAngle);
    const localToWorld = (lx: number, ly: number) => ({
      x: state.bodyX + (lx * state.squashX) * cosB - (ly * state.squashY) * sinB,
      y: state.bodyY + (lx * state.squashX) * sinB + (ly * state.squashY) * cosB,
    });

    // Two distinct shoulder sockets positioned naturally on the climber's torso
    const backShoulder = localToWorld(-facing * 7, -17 + breath * 0.4);
    const frontShoulder = localToWorld(facing * 6, -15 + breath * 0.4);
    const pivotCenter = localToWorld(0, -13 + breath * 0.4);

    // Handle grip points kept within natural human arm reach so both gloved hands sit clearly on the shaft
    const shaftLen = Math.hypot(hx - pivotCenter.x, hy - pivotCenter.y);
    const backGripDist = Math.max(12, Math.min(22, shaftLen * 0.22));
    const frontGripDist = Math.max(28, Math.min(40, shaftLen * 0.44));

    // Anchor handle end cleanly behind the rear gloved hand (never stabbing down into the cauldron!)
    const handleStartX = pivotCenter.x + hDirX * (backGripDist - 12);
    const handleStartY = pivotCenter.y + hDirY * (backGripDist - 12);
    const backHandX = pivotCenter.x + hDirX * backGripDist;
    const backHandY = pivotCenter.y + hDirY * backGripDist;
    const frontHandX = pivotCenter.x + hDirX * frontGripDist;
    const frontHandY = pivotCenter.y + hDirY * frontGripDist;

    // Determine natural elbow bend so elbows hang downward/backward cleanly (never crossing neck!)
    const elbowBend = facing > 0 ? 1 : -1;

    // --- LAYER 1: BACK ARM (drawn behind torso & head) ---
    this.drawArmIK(
      ctx,
      backShoulder.x,
      backShoulder.y,
      backHandX,
      backHandY,
      20,
      19,
      elbowBend,
      '#2c3229',
      '#a87b59',
      '#472e1b',
      hAngle,
      true
    );

    // --- LAYER 2: CLIMBER TORSO, HEAD & CAULDRON ---
    ctx.save();
    ctx.translate(state.bodyX, state.bodyY);
    ctx.rotate(state.bodyAngle);
    ctx.scale(state.squashX, state.squashY);

    // Rugged outdoor jacket / alpine fleece torso leaning slightly toward hammer
    const torsoLean = facing * 2.2;
    const torsoGrad = ctx.createLinearGradient(-15, -24, 15, 4);
    torsoGrad.addColorStop(0, '#626c5b');
    torsoGrad.addColorStop(0.55, '#434b3e');
    torsoGrad.addColorStop(1, '#262b23');
    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = '#181c17';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-14, 1);
    ctx.quadraticCurveTo(-16 + torsoLean * 0.4, -18, -8 + torsoLean, -24 + breath * 0.5);
    ctx.lineTo(8 + torsoLean, -24 + breath * 0.5);
    ctx.quadraticCurveTo(16 + torsoLean * 0.4, -18, 14, 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle jacket collar & strap detail
    ctx.fillStyle = '#2d332a';
    this.roundRect(ctx, -7 + torsoLean, -26 + breath * 0.5, 14, 5, 2);
    ctx.fill();
    ctx.strokeStyle = '#242921';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(facing * 3 + torsoLean * 0.6, -22 + breath * 0.5);
    ctx.lineTo(facing * 1, -2);
    ctx.stroke();

    // Climber Head & Knit Beanie (clean 3/4 profile facing toward hammer!)
    const lookAngle = phase === 'playing'
      ? Math.atan2(targetY - state.bodyY, targetX - state.bodyX)
      : Math.atan2(hDirY, hDirX);
    const headPitch = Math.max(-0.26, Math.min(0.24, Math.sin(lookAngle) * 0.22 * facing));

    ctx.save();
    ctx.translate(torsoLean, -32 + breath * 0.6);
    ctx.rotate(headPitch);
    ctx.scale(facing, 1);

    // Neck
    ctx.fillStyle = '#cb9a76';
    ctx.fillRect(-3.8, 3, 7.6, 8);

    // Cranium / face profile
    const skinGrad = ctx.createRadialGradient(2, -3, 1.5, 0, -2, 11);
    skinGrad.addColorStop(0, '#edc39f');
    skinGrad.addColorStop(1, '#bd8962');
    ctx.fillStyle = skinGrad;
    ctx.strokeStyle = '#472f1e';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, -3, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle nose profile
    ctx.fillStyle = '#d9a882';
    ctx.beginPath();
    ctx.moveTo(8.5, -3.5);
    ctx.lineTo(12, -0.5);
    ctx.lineTo(8.5, 1.2);
    ctx.closePath();
    ctx.fill();

    // Trimmed beard along jawline
    ctx.fillStyle = '#4c3626';
    ctx.beginPath();
    ctx.moveTo(-4.5, 2.2);
    ctx.quadraticCurveTo(2.2, 9, 9.6, 2.2);
    ctx.lineTo(8.6, 0.2);
    ctx.quadraticCurveTo(2.5, 4.2, -3.2, 0.2);
    ctx.closePath();
    ctx.fill();

    // Ear
    ctx.fillStyle = '#c99772';
    ctx.beginPath();
    ctx.ellipse(-4.5, -1.8, 2.3, 3.2, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Focused eye + brow clearly visible BELOW the beanie cuff!
    ctx.fillStyle = '#f8f2e8';
    ctx.beginPath();
    ctx.ellipse(4.8, -2.5, 2.1, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b140e';
    ctx.beginPath();
    ctx.arc(5.4, -2.5, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b281c';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(2.4, -5);
    ctx.lineTo(7.4, -4.4);
    ctx.stroke();

    // Warm rust-wool alpine beanie perched cleanly above brow
    const beanieGrad = ctx.createLinearGradient(-10, -18, 10, -6);
    beanieGrad.addColorStop(0, '#8d3b20');
    beanieGrad.addColorStop(0.6, '#c45b36');
    beanieGrad.addColorStop(1, '#d9764c');
    ctx.fillStyle = beanieGrad;
    ctx.strokeStyle = '#4e1f0f';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-0.5, -8.5, 10.6, Math.PI * 0.96, Math.PI * 0.04, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ribbed cuff sitting neatly above eyebrows
    ctx.fillStyle = '#9e4425';
    this.roundRect(ctx, -11.2, -11.2, 21.8, 4.6, 2.2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Heavy Cast-Iron Cauldron
    const rimY = -3;
    const bodyGrad = ctx.createRadialGradient(-9, 4, 4, 0, 10, 30);
    bodyGrad.addColorStop(0, '#555c5e');
    bodyGrad.addColorStop(0.5, '#2b2f30');
    bodyGrad.addColorStop(1, '#141718');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#0d0f0f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-25, rimY);
    ctx.bezierCurveTo(-29, 14, -22, 26, 0, 26);
    ctx.bezierCurveTo(22, 26, 29, 14, 25, rimY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rolled cast-iron cauldron lip
    const rimGrad = ctx.createLinearGradient(-27, rimY, 27, rimY);
    rimGrad.addColorStop(0, '#3a4042');
    rimGrad.addColorStop(0.35, '#788184');
    rimGrad.addColorStop(0.65, '#42484a');
    rimGrad.addColorStop(1, '#24282a');
    ctx.fillStyle = rimGrad;
    this.roundRect(ctx, -27, rimY - 3, 54, 7.5, 3.5);
    ctx.fill();
    ctx.stroke();

    // Side forged ring handle
    ctx.strokeStyle = '#606769';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-facing * 24, 9, 5, facing > 0 ? Math.PI * 0.4 : -Math.PI * 0.6, facing > 0 ? Math.PI * 1.6 : Math.PI * 0.6);
    ctx.stroke();

    // Specular metallic highlight streak on cauldron curve
    ctx.strokeStyle = 'rgba(235, 224, 198, 0.24)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-4, 7, 17, Math.PI * 0.72, Math.PI * 1.08);
    ctx.stroke();

    ctx.restore();

    // --- LAYER 3: WOODEN HICKORY HAMMER SHAFT & FORGED HEAD ---
    ctx.save();
    ctx.strokeStyle = '#26170b';
    ctx.lineWidth = 8.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(handleStartX, handleStartY);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    const shaftGrad = ctx.createLinearGradient(handleStartX, handleStartY, hx, hy);
    shaftGrad.addColorStop(0, '#4f331c');
    shaftGrad.addColorStop(0.28, '#9f6c3d');
    shaftGrad.addColorStop(1, '#c9945d');
    ctx.strokeStyle = shaftGrad;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(handleStartX, handleStartY);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.restore();

    // Forged steel sledgehammer head
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(hAngle);
    const headGrad = ctx.createLinearGradient(-11, -20, 11, 20);
    if (state.hammerFlash > 0.15) {
      headGrad.addColorStop(0, '#fff2c2');
      headGrad.addColorStop(1, '#b8a98a');
    } else {
      headGrad.addColorStop(0, '#96a0a6');
      headGrad.addColorStop(0.45, '#4c5459');
      headGrad.addColorStop(1, '#262b2f');
    }
    ctx.fillStyle = headGrad;
    ctx.strokeStyle = '#141719';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -10, -21, 20, 42, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b4bcc2';
    ctx.fillRect(-8, -20, 16, 4);
    ctx.fillRect(-8, 16, 16, 4);
    ctx.fillStyle = '#b98552';
    ctx.fillRect(-2.5, -5, 5, 10);
    ctx.restore();

    // --- LAYER 4: FRONT ARM (drawn over hammer shaft with detailed glove gripping shaft!) ---
    this.drawArmIK(
      ctx,
      frontShoulder.x,
      frontShoulder.y,
      frontHandX,
      frontHandY,
      21,
      20,
      elbowBend,
      '#4d5646',
      '#d9aa84',
      '#6b4528',
      hAngle,
      false
    );
  }

  private drawArmIK(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    l1: number,
    l2: number,
    bendDir: number,
    sleeveColor: string,
    skinColor: string,
    gloveColor: string,
    gripAngle: number,
    isBackArm: boolean
  ): void {
    const dx = tx - sx;
    const dy = ty - sy;
    const maxReach = l1 + l2 - 0.8;
    const minReach = Math.abs(l1 - l2) + 4;
    const dist = Math.max(minReach, Math.min(maxReach, Math.hypot(dx, dy)));
    const baseAngle = Math.atan2(dy, dx);
    const cosElbow = Math.max(
      -0.96,
      Math.min(0.96, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))
    );
    const elbowAngle = baseAngle + bendDir * Math.acos(cosElbow);
    const ex = sx + Math.cos(elbowAngle) * l1;
    const ey = sy + Math.sin(elbowAngle) * l1;

    // Clamped wrist end exactly on handle
    const endX = tx;
    const endY = ty;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark outline behind upper arm + sleeve
    ctx.strokeStyle = '#181c17';
    ctx.lineWidth = isBackArm ? 10.5 : 11.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Jacket sleeve upper arm
    ctx.strokeStyle = sleeveColor;
    ctx.lineWidth = isBackArm ? 7.6 : 8.6;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Rolled jacket cuff at elbow
    ctx.fillStyle = isBackArm ? '#22261f' : '#333a2f';
    ctx.beginPath();
    ctx.arc(ex, ey, isBackArm ? 4.4 : 4.9, 0, Math.PI * 2);
    ctx.fill();

    // Dark outline behind forearm
    ctx.strokeStyle = '#3b281a';
    ctx.lineWidth = isBackArm ? 8.2 : 9;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Forearm skin
    ctx.strokeStyle = skinColor;
    ctx.lineWidth = isBackArm ? 5.6 : 6.4;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Detailed leather climbing glove wrapped around the wooden handle
    ctx.save();
    ctx.translate(endX, endY);
    ctx.rotate(gripAngle);
    ctx.fillStyle = gloveColor;
    ctx.strokeStyle = '#24160b';
    ctx.lineWidth = 1.4;
    this.roundRect(ctx, -5.5, -5.2, 11, 10.4, 3.2);
    ctx.fill();
    ctx.stroke();
    // Knuckle/finger wraps
    ctx.strokeStyle = 'rgba(24, 14, 7, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2, -4.5);
    ctx.lineTo(-2, 4.5);
    ctx.moveTo(1.5, -4.5);
    ctx.lineTo(1.5, 4.5);
    ctx.stroke();
    // Highlight on leather cuff
    ctx.fillStyle = 'rgba(245, 210, 170, 0.16)';
    ctx.fillRect(-4.5, -3.8, 9, 2.5);
    ctx.restore();

    ctx.restore();
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.spark) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.7;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.024, p.y - p.vy * 0.024);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawForegroundAtmosphere(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    phase: string
  ): void {
    // Soft warm golden-hour sunlight bloom spilling from upper right
    const sunBloom = ctx.createRadialGradient(w * 0.86, h * 0.08, 12, w * 0.86, h * 0.08, Math.max(w, h) * 0.62);
    sunBloom.addColorStop(0, 'rgba(255, 232, 172, 0.16)');
    sunBloom.addColorStop(0.45, 'rgba(248, 206, 128, 0.05)');
    sunBloom.addColorStop(1, 'rgba(248, 206, 128, 0)');
    ctx.fillStyle = sunBloom;
    ctx.fillRect(0, 0, w, h);

    // Subtle drifting golden sunlit pollen/dust motes
    for (let i = 0; i < this.dustMotes.length; i++) {
      const m = this.dustMotes[i];
      m.x += m.speedX * dt;
      m.y += (m.speedY + Math.sin(this.time + m.phase) * 6) * dt;
      if (m.x > w + 20) m.x = -20;
      if (m.y > h + 20) m.y = -20;
      if (m.y < -20) m.y = h + 20;

      ctx.fillStyle = `rgba(255, 238, 196, ${m.alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cached cinematic edge vignette (rebuilt only on resize or phase change)
    if (
      !this.vignetteCanvas ||
      this.vignetteW !== w ||
      this.vignetteH !== h ||
      this.vignettePhase !== phase
    ) {
      const vc = this.vignetteCanvas ?? document.createElement('canvas');
      vc.width = w;
      vc.height = h;
      const vctx = vc.getContext('2d');
      if (vctx) {
        const vig = vctx.createRadialGradient(
          w * 0.52,
          h * 0.44,
          Math.min(w, h) * 0.34,
          w * 0.5,
          h * 0.5,
          Math.max(w, h) * 0.78
        );
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, phase === 'title' ? 'rgba(10, 14, 14, 0.44)' : 'rgba(10, 14, 14, 0.32)');
        vctx.clearRect(0, 0, w, h);
        vctx.fillStyle = vig;
        vctx.fillRect(0, 0, w, h);
      }
      this.vignetteCanvas = vc;
      this.vignetteW = w;
      this.vignetteH = h;
      this.vignettePhase = phase;
    }
    ctx.drawImage(this.vignetteCanvas, 0, 0, w, h);
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const cr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + cr, y);
    ctx.lineTo(x + w - cr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
    ctx.lineTo(x + w, y + h - cr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
    ctx.lineTo(x + cr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
    ctx.lineTo(x, y + cr);
    ctx.quadraticCurveTo(x, y, x + cr, y);
    ctx.closePath();
  }
}
