import { createAlpineLevel, extendLevelUpward } from './level';
import {
  createInitialPhysicsState,
  getZoneName,
  respawnAtCheckpoint,
  stepPhysics,
} from './physics';
import { AlpineRenderer } from './renderer';
import { AlpineAudio } from './audio';
import type {
  DifficultyMode,
  GamePhase,
  HudSnapshot,
  InputState,
  LevelData,
  PhysicsState,
} from './types';

const BEST_TIME_KEY = 'summit_climb_best_time_v1';
const BEST_ALT_KEY = 'summit_climb_best_alt_v1';

export class SummitGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private level: LevelData;
  private state: PhysicsState;
  private renderer: AlpineRenderer;
  private audio: AlpineAudio;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private phase: GamePhase = 'title';
  private difficulty: DifficultyMode = 'easy';
  private bestTimeSeconds: number | null = null;
  private bestAltitudeMeters = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private hudTimer = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private toastId = 0;
  private prevUnlockedCount = 1;
  private hitstopTimer = 0;
  private menuPaused = false;

  private viewportW = 1280;
  private viewportH = 720;
  private resizeObserver: ResizeObserver | null = null;

  private input: InputState = {
    targetWorldX: 40,
    targetWorldY: -66,
    hasPointer: false,
    left: false,
    right: false,
    up: false,
    assistJustPressed: false,
    pointerDown: false,
  };
  private pointerScreenX = 0;
  private pointerScreenY = 0;
  private hasScreenPointer = false;
  private activePointerId: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    backdropUrl: string,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    autoStart = false
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    this.level = createAlpineLevel();
    this.state = createInitialPhysicsState(this.level);
    this.renderer = new AlpineRenderer(backdropUrl);
    this.audio = new AlpineAudio();
    this.bestTimeSeconds = this.loadBestTime();
    this.bestAltitudeMeters = this.loadBestAltitude();

    this.updateCanvasSize();
    this.bindEvents();
    this.renderer.snapCamera(this.state);

    if (autoStart) {
      this.startClimb(undefined, false);
    } else {
      this.syncBodyState();
      this.pushHudSnapshot();
    }

    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private loadBestTime(): number | null {
    try {
      const raw = window.localStorage.getItem(BEST_TIME_KEY);
      if (!raw) return null;
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? val : null;
    } catch {
      return null;
    }
  }

  private saveBestTime(seconds: number): void {
    try {
      const rounded = Math.round(seconds * 10) / 10;
      if (this.bestTimeSeconds === null || rounded < this.bestTimeSeconds) {
        this.bestTimeSeconds = rounded;
        window.localStorage.setItem(BEST_TIME_KEY, String(rounded));
      }
    } catch {
      // Ignore storage errors in sandboxed iframes
    }
  }

  private loadBestAltitude(): number {
    try {
      const raw = window.localStorage.getItem(BEST_ALT_KEY);
      if (!raw) return 0;
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
    } catch {
      return 0;
    }
  }

  private saveBestAltitude(meters: number): void {
    const rounded = Math.round(meters);
    if (rounded > this.bestAltitudeMeters) {
      this.bestAltitudeMeters = rounded;
      try {
        window.localStorage.setItem(BEST_ALT_KEY, String(rounded));
      } catch {
        // Ignore storage errors
      }
    }
  }

  private syncBodyState(): void {
    const bodyState = this.phase === 'victory' ? 'gameover' : this.phase;
    document.body.dataset.state = bodyState;
  }

  private showToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 2.4;
    this.toastId += 1;
    this.pushHudSnapshot();
  }

  startClimb(difficulty?: DifficultyMode, unlockAudio = true): void {
    if (difficulty) {
      this.difficulty = difficulty;
    }
    if (unlockAudio) {
      this.audio.unlock();
    }
    this.clearHeldInputs();
    this.menuPaused = false;
    this.level = createAlpineLevel();
    this.state = createInitialPhysicsState(this.level);
    this.prevUnlockedCount = this.state.unlockedCheckpointIds.length;
    this.phase = 'playing';
    this.renderer.snapCamera(this.state);
    this.syncBodyState();
    this.showToast('Unlimited climb! Houses, cars, trees & plastic ahead');
    this.pushHudSnapshot();
  }

  restartClimb(): void {
    this.audio.unlock();
    this.clearHeldInputs();
    this.menuPaused = false;
    this.level = createAlpineLevel();
    this.state = createInitialPhysicsState(this.level);
    this.prevUnlockedCount = this.state.unlockedCheckpointIds.length;
    this.phase = 'playing';
    this.renderer.snapCamera(this.state);
    this.syncBodyState();
    this.showToast('Back at Base Camp');
    this.pushHudSnapshot();
  }

  returnToTitle(): void {
    this.clearHeldInputs();
    this.menuPaused = false;
    this.phase = 'title';
    this.level = createAlpineLevel();
    this.state = createInitialPhysicsState(this.level);
    this.renderer.snapCamera(this.state);
    this.syncBodyState();
    this.pushHudSnapshot();
  }

  togglePause(): void {
    this.menuPaused = false;
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.clearHeldInputs();
      this.syncBodyState();
      this.pushHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.clearHeldInputs();
      this.syncBodyState();
      this.pushHudSnapshot();
    }
  }

  setMenuPaused(paused: boolean): void {
    if (this.menuPaused === paused) return;
    this.menuPaused = paused;
    this.clearHeldInputs();
    this.pushHudSnapshot();
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  pauseForSystem(): void {
    if (this.phase === 'playing') {
      this.menuPaused = false;
      this.phase = 'paused';
      this.clearHeldInputs();
      this.syncBodyState();
      this.pushHudSnapshot();
    }
  }

  returnToCheckpoint(): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.audio.unlock();
    respawnAtCheckpoint(this.state, this.level);
    this.menuPaused = false;
    this.phase = 'playing';
    this.clearHeldInputs();
    this.renderer.snapCamera(this.state);
    this.syncBodyState();
    const cp = this.level.checkpoints[this.state.highestCheckpointIndex];
    this.showToast(`Returned to ${cp?.name ?? 'Base Camp'}`);
    this.pushHudSnapshot();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.pushHudSnapshot();
  }

  setDifficulty(mode: DifficultyMode): void {
    this.difficulty = mode;
    this.pushHudSnapshot();
  }

  private clearHeldInputs(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.up = false;
    this.input.assistJustPressed = false;
    this.input.pointerDown = false;
  }

  private updateCanvasSize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect?.width ?? window.innerWidth));
    const h = Math.max(240, Math.round(rect?.height ?? window.innerHeight));
    const dpr = Math.min(w > 1200 ? 1.5 : 2, window.devicePixelRatio || 1);

    this.viewportW = w;
    this.viewportH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.menuPaused) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerScreenX = e.clientX - rect.left;
    this.pointerScreenY = e.clientY - rect.top;
    this.hasScreenPointer = true;
    const world = this.renderer.screenToWorld(
      this.pointerScreenX,
      this.pointerScreenY,
      this.viewportW,
      this.viewportH
    );
    this.input.targetWorldX = world.x;
    this.input.targetWorldY = world.y;
    this.input.hasPointer = true;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || this.menuPaused) return;
    this.audio.unlock();
    this.activePointerId = e.pointerId;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/unsupported pointer capture environments
    }
    this.handlePointerMove(e);
    this.input.pointerDown = true;
  };

  private handlePointerUp = (e?: PointerEvent): void => {
    if (e && this.activePointerId === e.pointerId) {
      try {
        if (this.canvas.hasPointerCapture(e.pointerId)) {
          this.canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
      this.activePointerId = null;
    }
    this.input.pointerDown = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startClimb();
      }
      return;
    }

    if (code === 'Escape' && this.menuPaused) {
      e.preventDefault();
      this.setMenuPaused(false);
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyM') {
      e.preventDefault();
      this.toggleMute();
      return;
    }

    if (code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused')) {
      e.preventDefault();
      this.restartClimb();
      return;
    }

    if (code === 'KeyC' && (this.phase === 'playing' || this.phase === 'paused')) {
      e.preventDefault();
      this.returnToCheckpoint();
      return;
    }

    if (this.phase !== 'playing' || this.menuPaused) return;
    this.audio.unlock();

    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.input.left = true;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this.input.right = true;
    } else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      if (!e.repeat) {
        this.input.assistJustPressed = true;
      }
      this.input.up = true;
      e.preventDefault();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.input.left = false;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this.input.right = false;
    } else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      this.input.up = false;
    }
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleBlur);

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.updateCanvasSize());
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', () => this.updateCanvasSize());
    }
  }

  private pushHudSnapshot(): void {
    const cp = this.level.checkpoints[this.state.highestCheckpointIndex] ?? this.level.checkpoints[0];
    const isEndless = Boolean(this.level.endlessMode);
    const progressPercent = isEndless
      ? Math.min(100, Math.round(((this.state.altitudeMeters % 24) / 24) * 100))
      : Math.max(
          0,
          Math.min(100, Math.round((this.state.altitudeMeters / this.level.summit.altitudeMeters) * 100))
        );
    this.onHudUpdate({
      phase: this.phase,
      altitudeMeters: Math.round(this.state.altitudeMeters),
      summitMeters: this.level.summit.altitudeMeters,
      maxAltitudeMeters: Math.round(this.state.maxAltitudeMeters),
      zoneName: getZoneName(this.level, this.state.altitudeMeters),
      progressPercent,
      elapsedSeconds: this.state.elapsedSeconds,
      bestTimeSeconds: this.bestTimeSeconds,
      checkpointIndex: this.state.highestCheckpointIndex + 1,
      totalCheckpoints: this.level.checkpoints.length,
      checkpointName: cp.name,
      hammerTouching: this.state.hammerTouching,
      bodyGrounded: this.state.bodyGrounded,
      falls: this.state.falls,
      muted: this.audio.isMuted(),
      difficulty: this.difficulty,
      toastText: this.toastText,
      toastId: this.toastId,
      isEndless,
      bestAltitudeMeters: this.bestAltitudeMeters,
      menuPaused: this.menuPaused,
    });
  }

  private loop = (nowMs: number): void => {
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.max(0.001, Math.min(0.05, rawDt));

    // Reproject stored screen pointer into moving camera world space every frame
    if (this.hasScreenPointer && this.phase === 'playing' && !this.menuPaused) {
      const world = this.renderer.screenToWorld(
        this.pointerScreenX,
        this.pointerScreenY,
        this.viewportW,
        this.viewportH
      );
      this.input.targetWorldX = world.x;
      this.input.targetWorldY = world.y;
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastText = null;
        this.pushHudSnapshot();
      }
    }

    if (this.phase === 'title') {
      // Gentle resting settle so climber breathes solidly at Base Camp
      stepPhysics(this.state, this.level, { ...this.input, hasPointer: false, left: false, right: false, assistJustPressed: false }, dt, this.difficulty);
      this.state.elapsedSeconds = 0;
    } else if (this.phase === 'playing' && !this.menuPaused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        const events = stepPhysics(this.state, this.level, this.input, dt, this.difficulty);
        this.input.assistJustPressed = false;

        // Dynamically generate unlimited steps ahead of the climber!
        if (this.level.endlessMode) {
          extendLevelUpward(this.level, this.state.bodyY - 1800);
          if (this.state.maxAltitudeMeters > this.bestAltitudeMeters) {
            this.saveBestAltitude(this.state.maxAltitudeMeters);
          }
        }

        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          this.renderer.spawnImpactParticles(ev);
          this.audio.playImpact(ev.material, ev.intensity, ev.source);
          if (ev.source === 'hammer' && ev.intensity > 0.72) {
            this.hitstopTimer = 0.028;
          }
        }

        // Notify on newly unlocked checkpoint flag
        if (this.state.unlockedCheckpointIds.length > this.prevUnlockedCount) {
          this.prevUnlockedCount = this.state.unlockedCheckpointIds.length;
          const cp = this.level.checkpoints[this.state.highestCheckpointIndex];
          this.audio.playCheckpoint();
          this.renderer.spawnCelebrationBurst(cp.x, cp.y - 68);
          this.showToast(`Checkpoint saved · ${cp.name}`);
        }

        // Summit reached! (Only applies if not in endless mode)
        if (!this.level.endlessMode && this.state.reachedSummit) {
          this.phase = 'victory';
          this.saveBestTime(this.state.elapsedSeconds);
          this.audio.playVictory();
          this.renderer.spawnCelebrationBurst(this.level.summit.x, this.level.summit.y - 40);
          this.renderer.spawnCelebrationBurst(this.state.bodyX, this.state.bodyY - 24);
          this.syncBodyState();
          this.pushHudSnapshot();
        }
      }
    }

    const altRatio = this.level.endlessMode
      ? 1 - Math.exp(-this.state.altitudeMeters / 130)
      : Math.max(0, Math.min(1, this.state.altitudeMeters / this.level.summit.altitudeMeters));
    this.audio.updateWind(altRatio, this.phase === 'playing' && !this.menuPaused);

    this.renderer.render(
      this.ctx,
      this.viewportW,
      this.viewportH,
      this.level,
      this.state,
      dt,
      this.phase,
      this.input.targetWorldX,
      this.input.targetWorldY,
      this.input.hasPointer
    );

    // Throttle HUD React updates to ~10Hz
    this.hudTimer += dt;
    if (this.hudTimer >= 0.1 && this.phase === 'playing' && !this.menuPaused) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  dispose(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleBlur);
    this.resizeObserver?.disconnect();
    this.audio.dispose();
  }
}
