export type GamePhase = 'title' | 'playing' | 'paused' | 'victory';

export type MaterialType = 'rock' | 'wood' | 'moss_rock' | 'metal' | 'masonry';

export interface Vec2 {
  x: number;
  y: number;
}

export type PlatformDetail =
  | 'crate'
  | 'beam'
  | 'girder'
  | 'ruin'
  | 'boulder'
  | 'house'
  | 'car'
  | 'log'
  | 'plastic_crate'
  | 'barrel'
  | 'container'
  | 'tire_stack'
  | 'water_tank'
  | 'boat'
  | 'oak_barrel'
  | 'golden_rock'
  | 'ladder'
  | 'moss_crag'
  | 'oar_rock'
  | 'dead_branch'
  | 'hut_roof'
  | 'scrap_pile'
  | 'furniture_stack'
  | 'mixed_crates'
  | 'car_wreck'
  | 'scrap_mountain'
  | 'jagged_rock';

export interface PlatformBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation in radians around center of box (optional for ramps). */
  angle?: number;
  material: MaterialType;
  /** Optional subtle moss/snow cap on top edge. */
  hasTopCap?: boolean;
  capStyle?: 'moss' | 'grass' | 'snow' | 'trim';
  /** Decorative object style drawn on/as the platform. */
  detail?: PlatformDetail;
  /** Optional paint/plastic accent color (for cars, crates, barrels, containers, houses). */
  accentColor?: string;
}

export interface Checkpoint {
  id: string;
  index: number;
  name: string;
  x: number;
  /** Surface Y coordinate where the flag pole stands. */
  y: number;
  altitudeMeters: number;
}

export interface WorldProp {
  kind:
    | 'pine'
    | 'sign'
    | 'lantern'
    | 'boulder_bg'
    | 'cable'
    | 'beacon'
    | 'lighthouse'
    | 'water_pond'
    | 'mixed_cluster'
    | 'tall_mountain';
  x: number;
  y: number;
  scale?: number;
  label?: string;
  /** For cable props */
  x2?: number;
  y2?: number;
  /** Optional width for pond / wide props */
  w?: number;
  /** Optional tilt angle in radians for crooked props */
  angle?: number;
  /** Optional visual seed variant for mixed clusters */
  variant?: number;
}

export interface LevelZone {
  name: string;
  minMeters: number;
  maxMeters: number;
  ambientHint: string;
}

export interface LevelData {
  platforms: PlatformBox[];
  checkpoints: Checkpoint[];
  props: WorldProp[];
  zones: LevelZone[];
  spawn: Vec2;
  summit: {
    x: number;
    y: number;
    radius: number;
    altitudeMeters: number;
  };
  worldBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  pixelsPerMeter: number;
  /** Enables infinite upward procedural climbing. */
  endlessMode?: boolean;
  /** Highest (most negative) Y coordinate already generated. */
  generatedTopY?: number;
  /** Internal generator state for deterministic endless climbing. */
  generator?: {
    seed: number;
    stepCount: number;
    lastX: number;
    lastY: number;
    lastW: number;
    dir: number;
    nextCheckpointY: number;
    nextWallY: number;
    lastCpX: number;
    lastCpY: number;
  };
}

export type DifficultyMode = 'easy' | 'classic';

export interface InputState {
  /** Desired pointer position in world coordinates */
  targetWorldX: number;
  targetWorldY: number;
  /** Whether the user has actively moved the pointer */
  hasPointer: boolean;
  /** Held keyboard assists */
  left: boolean;
  right: boolean;
  up: boolean;
  /** Edge-triggered jump assist pulse */
  assistJustPressed: boolean;
  /** Whether mouse/touch is held down (boosts grip / swing firmness) */
  pointerDown: boolean;
}

export interface ContactEvent {
  x: number;
  y: number;
  nx: number;
  ny: number;
  intensity: number;
  material: MaterialType;
  source: 'hammer' | 'body';
}

export interface PhysicsState {
  bodyX: number;
  bodyY: number;
  bodyVx: number;
  bodyVy: number;
  bodyAngle: number;
  bodyAngularVel: number;
  bodyRadius: number;

  /** Hammer head position and velocity in world space */
  hammerX: number;
  hammerY: number;
  hammerVx: number;
  hammerVy: number;
  hammerAngle: number;
  hammerRadius: number;
  /** Effective hammer reach length */
  hammerLength: number;

  /** Contact / grounded flags */
  bodyGrounded: boolean;
  hammerTouching: boolean;
  hammerMaterial: MaterialType | null;
  hammerNormalX: number;
  hammerNormalY: number;

  /** Tracking progress */
  altitudeMeters: number;
  maxAltitudeMeters: number;
  highestCheckpointIndex: number;
  unlockedCheckpointIds: string[];
  falls: number;
  elapsedSeconds: number;
  reachedSummit: boolean;
  peakYBeforeFall: number;
  /** Assist cooldown timer */
  assistCooldown: number;
  /** Coyote timer for easy assist jump */
  coyoteTimer: number;
  /** Subtle squash & stretch for cauldron impact juice */
  squashX: number;
  squashY: number;
  /** Visual hit flash on hammer head on hard strike */
  hammerFlash: number;
  /** Camera trauma (0..1) */
  trauma: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  altitudeMeters: number;
  summitMeters: number;
  maxAltitudeMeters: number;
  zoneName: string;
  progressPercent: number;
  elapsedSeconds: number;
  bestTimeSeconds: number | null;
  checkpointIndex: number;
  totalCheckpoints: number;
  checkpointName: string;
  hammerTouching: boolean;
  bodyGrounded: boolean;
  falls: number;
  muted: boolean;
  difficulty: DifficultyMode;
  toastText: string | null;
  toastId: number;
  isEndless: boolean;
  bestAltitudeMeters: number;
  menuPaused?: boolean;
}
