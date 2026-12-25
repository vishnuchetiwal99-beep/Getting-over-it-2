import type {
  Checkpoint,
  LevelData,
  LevelZone,
  MaterialType,
  PlatformBox,
  PlatformDetail,
  WorldProp,
} from './types';

export const PIXELS_PER_METER = 22;
export const BASE_GROUND_Y = 0;

interface ObjectTemplate {
  detail: PlatformDetail;
  material: MaterialType;
  minW: number;
  maxW: number;
  h: number;
  colors?: string[];
  hasTopCap?: boolean;
  capStyle?: 'moss' | 'grass' | 'snow' | 'trim';
  /** Maximum crooked tilt angle in radians for this asset type. */
  maxTilt?: number;
}

const ENDLESS_CATALOG: ObjectTemplate[] = [
  {
    detail: 'house',
    material: 'masonry',
    minW: 190,
    maxW: 235,
    h: 72,
    colors: ['#9e5340', '#b88b58', '#6d7a82', '#a86b54'],
  },
  {
    detail: 'car',
    material: 'metal',
    minW: 165,
    maxW: 205,
    h: 58,
    colors: ['#b84b39', '#c99335', '#3d787b', '#5d734f', '#466a8f'],
  },
  {
    detail: 'plastic_crate',
    material: 'wood',
    minW: 145,
    maxW: 185,
    h: 46,
    colors: ['#2b7cb3', '#d97329', '#b83c32', '#c9a630'],
  },
  {
    detail: 'log',
    material: 'wood',
    minW: 175,
    maxW: 220,
    h: 34,
  },
  {
    detail: 'boulder',
    material: 'moss_rock',
    minW: 180,
    maxW: 235,
    h: 48,
    hasTopCap: true,
    capStyle: 'moss',
  },
  {
    detail: 'barrel',
    material: 'metal',
    minW: 155,
    maxW: 195,
    h: 48,
    colors: ['#2669a3', '#cc562f', '#3d8047', '#b8352e'],
  },
  {
    detail: 'water_tank',
    material: 'metal',
    minW: 150,
    maxW: 185,
    h: 52,
    colors: ['#326b91', '#4b5e6b', '#2b5878'],
  },
  {
    detail: 'container',
    material: 'metal',
    minW: 195,
    maxW: 245,
    h: 56,
    colors: ['#8c3c2f', '#2f6a6e', '#365880', '#96682f'],
  },
  {
    detail: 'tire_stack',
    material: 'rock',
    minW: 145,
    maxW: 180,
    h: 48,
  },
  {
    detail: 'crate',
    material: 'wood',
    minW: 150,
    maxW: 190,
    h: 46,
  },
  {
    detail: 'girder',
    material: 'metal',
    minW: 175,
    maxW: 220,
    h: 32,
  },
  {
    detail: 'ruin',
    material: 'masonry',
    minW: 185,
    maxW: 235,
    h: 52,
    hasTopCap: true,
    capStyle: 'trim',
  },
  {
    detail: 'boat',
    material: 'metal',
    minW: 188,
    maxW: 225,
    h: 54,
  },
  {
    detail: 'oak_barrel',
    material: 'wood',
    minW: 155,
    maxW: 205,
    h: 56,
  },
  {
    detail: 'golden_rock',
    material: 'rock',
    minW: 155,
    maxW: 215,
    h: 46,
    colors: ['#d4a644', '#c99338', '#e0b654'],
  },
  {
    detail: 'ladder',
    material: 'wood',
    minW: 160,
    maxW: 210,
    h: 34,
  },
  {
    detail: 'moss_crag',
    material: 'moss_rock',
    minW: 165,
    maxW: 215,
    h: 48,
  },
  {
    detail: 'oar_rock',
    material: 'rock',
    minW: 165,
    maxW: 210,
    h: 44,
  },
  {
    detail: 'dead_branch',
    material: 'wood',
    minW: 170,
    maxW: 225,
    h: 34,
  },
  {
    detail: 'hut_roof',
    material: 'wood',
    minW: 185,
    maxW: 235,
    h: 56,
    maxTilt: 0.11,
  },
  {
    detail: 'scrap_pile',
    material: 'metal',
    minW: 180,
    maxW: 230,
    h: 58,
    colors: ['#326b91', '#b85b35', '#4c7a49', '#9e7438'],
    maxTilt: 0.19,
  },
  {
    detail: 'furniture_stack',
    material: 'wood',
    minW: 170,
    maxW: 215,
    h: 58,
    colors: ['#8c5b37', '#6c5848', '#4c686e', '#996d46'],
    maxTilt: 0.21,
  },
  {
    detail: 'mixed_crates',
    material: 'wood',
    minW: 182,
    maxW: 232,
    h: 54,
    colors: ['#2b7cb3', '#d46c2c', '#3c7a52', '#b83c32'],
    maxTilt: 0.22,
  },
  {
    detail: 'car_wreck',
    material: 'metal',
    minW: 190,
    maxW: 240,
    h: 62,
    colors: ['#9e4637', '#3f6e72', '#a88438', '#5c6e4b'],
    maxTilt: 0.18,
  },
  {
    detail: 'jagged_rock',
    material: 'rock',
    minW: 165,
    maxW: 215,
    h: 48,
    colors: ['#85775e', '#6f6c64', '#a68b52', '#645c4c'],
    maxTilt: 0.22,
  },
];

function nextRand(gen: NonNullable<LevelData['generator']>): number {
  // Fast deterministic LCG
  gen.seed = (gen.seed * 1664525 + 1013904223) >>> 0;
  return gen.seed / 4294967296;
}

const bagByGen = new WeakMap<NonNullable<LevelData['generator']>, number[]>();

function nextTemplateIndex(
  gen: NonNullable<LevelData['generator']>,
  avoidIndices: number[]
): number {
  let bag = bagByGen.get(gen);
  if (!bag || bag.length === 0) {
    bag = ENDLESS_CATALOG.map((_, i) => i);
    // Fisher-Yates shuffle for maximum step-by-step variety!
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand(gen) * (i + 1));
      const tmp = bag[i];
      bag[i] = bag[j];
      bag[j] = tmp;
    }
    bagByGen.set(gen, bag);
  }
  // Pick the first item from the end of the bag that is NOT in avoidIndices
  for (let i = bag.length - 1; i >= 0; i--) {
    if (!avoidIndices.includes(bag[i])) {
      const [picked] = bag.splice(i, 1);
      return picked;
    }
  }
  return bag.pop()!;
}

/**
 * Generates endless climbable steps upward past `targetTopY` so the climb never ends.
 * Every generated step maintains clean open gaps, fair vertical rise (64-82px), and
 * mixes broken houses, cars, mossy boulders, tree logs, plastic crates, barrels,
 * containers, water tanks, tire stacks, crates, girders, and ruins.
 */
export function extendLevelUpward(level: LevelData, targetTopY: number): void {
  const gen = level.generator;
  if (!level.endlessMode || !gen) return;

  const minWallX = -620;
  const maxWallX = 740;

  while (gen.lastY > targetTopY) {
    // Keep left & right safety cliff walls extending continuously upward
    while (gen.nextWallY > gen.lastY - 1200) {
      const wallTop = gen.nextWallY - 900;
      level.platforms.push(
        {
          id: `left-wall-${Math.abs(wallTop)}`,
          x: -780,
          y: wallTop,
          w: 140,
          h: 940,
          material: 'rock',
          detail: 'boulder',
        },
        {
          id: `right-wall-${Math.abs(wallTop)}`,
          x: 780,
          y: wallTop,
          w: 150,
          h: 940,
          material: 'rock',
          detail: 'boulder',
        }
      );
      gen.nextWallY = wallTop;
    }

    gen.stepCount += 1;
    const isCheckpointStep = gen.lastY - 76 <= gen.nextCheckpointY;

    // Gather the last 3 non-wall, non-pillar objects so adjacent/stacked tiers never repeat!
    const avoidIndices: number[] = [];
    for (let p = level.platforms.length - 1; p >= 0 && avoidIndices.length < 3; p--) {
      const plat = level.platforms[p];
      if (plat.id.startsWith('left-wall') || plat.id.startsWith('right-wall') || plat.id === 'cp1-pillar' || plat.id === 'base-ground') {
        continue;
      }
      if (plat.detail) {
        const dIdx = ENDLESS_CATALOG.findIndex((t) => t.detail === plat.detail);
        if (dIdx >= 0 && !avoidIndices.includes(dIdx)) avoidIndices.push(dIdx);
      }
    }
    const isSecondMountainPeak = isCheckpointStep && level.checkpoints.length === 5;
    const idx = isCheckpointStep
      ? (gen.stepCount % 2 === 0 ? 0 : 7) // Broken house or shipping container for rest platforms!
      : nextTemplateIndex(gen, avoidIndices);
    const tpl = ENDLESS_CATALOG[idx];

    let rise = Math.round(64 + nextRand(gen) * 14); // 64-78px — super easy (<26% of jump height!)
    const w = isSecondMountainPeak
      ? 244
      : isCheckpointStep
        ? Math.max(210, tpl.minW)
        : Math.round(tpl.minW + nextRand(gen) * (tpl.maxW - tpl.minW));
    const h = isSecondMountainPeak ? 66 : tpl.h;
    const gap = Math.round(66 + nextRand(gen) * 28); // Generous 66-94px open horizontal gap (>52px cauldron width!)

    // Flip direction gracefully near walls so the path sweeps cleanly across the wide valley
    let nextX: number;
    let bounced = false;
    if (gen.dir > 0) {
      nextX = gen.lastX + gen.lastW + gap;
      if (nextX + w > maxWallX) {
        gen.dir = -1;
        bounced = true;
        // Shift one clear slot inward from the right wall so it has generous sky clearance!
        nextX = gen.lastX - gap - w;
      }
    } else {
      nextX = gen.lastX - gap - w;
      if (nextX < minWallX) {
        gen.dir = 1;
        bounced = true;
        nextX = gen.lastX + gen.lastW + gap;
      }
    }
    nextX = Math.max(minWallX, Math.min(maxWallX - w, nextX));

    // Pick authentic crooked ("aade-tirche") tilt per asset type!
    let angle = 0;
    if (isCheckpointStep) {
      angle = (nextRand(gen) - 0.5) * 0.06; // Very gentle rest tilt (±1.7°)
    } else {
      const defaultMaxTilt =
        tpl.detail === 'ladder' ||
        tpl.detail === 'log' ||
        tpl.detail === 'girder' ||
        tpl.detail === 'dead_branch'
          ? 0.26
          : tpl.detail === 'house' || tpl.detail === 'ruin' || tpl.detail === 'hut_roof'
            ? 0.12
            : 0.2;
      const maxTilt = tpl.maxTilt ?? defaultMaxTilt;
      const minTilt = Math.min(0.06, maxTilt * 0.38);
      const sign = nextRand(gen) > 0.5 ? 1 : -1;
      const mag = minTilt + nextRand(gen) * (maxTilt - minTilt);
      angle = Math.round(sign * mag * 100) / 100;
    }

    // Keep generous vertical headroom over any previous platform directly underneath
    // (including the first step leaving the mountain peak and the lowest corner drop from any tilt!)
    let newY = gen.lastY - rise;
    const extraDrop = Math.ceil(Math.abs(Math.sin(angle)) * (w * 0.5));
    for (let p = level.platforms.length - 1; p >= Math.max(0, level.platforms.length - 6); p--) {
      const other = level.platforms[p];
      if (other.id.startsWith('left-wall') || other.id.startsWith('right-wall') || other.id === 'base-ground') {
        continue;
      }
      const xOverlap = nextX < other.x + other.w + 24 && nextX + w > other.x - 24;
      if (xOverlap) {
        const otherRise = Math.ceil(Math.abs(Math.sin(other.angle ?? 0)) * (other.w * 0.5));
        const minTop = other.y - otherRise - h - extraDrop - 84;
        if (newY > minTop) {
          newY = Math.max(gen.lastY - 95, minTop);
        }
      }
    }
    void bounced;
    const altMeters = Math.round(-newY / PIXELS_PER_METER);
    const accentColor = tpl.colors
      ? tpl.colors[Math.floor(nextRand(gen) * tpl.colors.length)]
      : undefined;

    const highSnow = altMeters > 95 && (tpl.detail === 'boulder' || tpl.detail === 'ruin');

    const box: PlatformBox = {
      id: isSecondMountainPeak
        ? `inf-${gen.stepCount}-scrap_mountain`
        : `inf-${gen.stepCount}-${tpl.detail}`,
      x: Math.round(nextX),
      y: newY,
      w,
      h,
      angle,
      material: isSecondMountainPeak ? 'rock' : tpl.material,
      detail: isSecondMountainPeak ? 'scrap_mountain' : tpl.detail,
      accentColor: isSecondMountainPeak ? '#c8602c' : accentColor,
      hasTopCap: isSecondMountainPeak ? false : highSnow ? true : tpl.hasTopCap,
      capStyle: isSecondMountainPeak ? undefined : highSnow ? 'snow' : tpl.capStyle,
    };
    level.platforms.push(box);

    // Decorative pines on wide mossy boulders or ruins
    if ((tpl.detail === 'boulder' || tpl.detail === 'ruin') && nextRand(gen) > 0.45) {
      level.props.push({
        kind: 'pine',
        x: box.x + Math.round(w * (0.25 + nextRand(gen) * 0.5)),
        y: box.y,
        scale: 0.62 + nextRand(gen) * 0.28,
      });
    }

    // Automatic Checkpoint Flag + sign + glowing lantern + suspension cable every ~24m!
    if (isCheckpointStep) {
      const cpIdx = level.checkpoints.length;
      const cpX = Math.round(box.x + box.w * 0.52);
      const cpY = box.y;
      const zoneNames = [
        'Broken Village',
        'Rust Yard',
        'Plastic Ridge',
        'Timber Ruins',
        'Car Graveyard',
        'Stone Outpost',
        'Sky Salvage',
        'Cloud Scrap',
      ];
      const name = isSecondMountainPeak
        ? `Iron Peak ${altMeters}m`
        : `${zoneNames[cpIdx % zoneNames.length]} ${altMeters}m`;
      level.checkpoints.push({
        id: `cp-${cpIdx}`,
        index: cpIdx,
        name,
        x: cpX,
        y: cpY,
        altitudeMeters: altMeters,
      });
      level.props.push(
        { kind: 'sign', x: box.x + 68, y: cpY, label: `${altMeters}m` },
        { kind: 'lantern', x: box.x + box.w - 38, y: cpY },
        { kind: 'cable', x: gen.lastCpX, y: gen.lastCpY, x2: cpX, y2: cpY }
      );
      if (cpIdx % 2 === 0) {
        level.props.push({
          kind: 'mixed_cluster',
          x: box.x + 34,
          y: cpY,
          scale: 0.62,
          variant: cpIdx % 3,
        });
      }
      // Spawn the SECOND (and final!) towering mixed-scrap mountain landmark only once at Checkpoint 5 (~120m)
      // so the app features strictly 2 giant climbable scrap mountains total!
      if (isSecondMountainPeak) {
        level.props.push({
          kind: 'tall_mountain',
          x: Math.round(box.x + box.w * 0.5),
          y: cpY + 420,
          w: 620,
          scale: 0.96,
          variant: 1,
        });
      }
      gen.lastCpX = cpX;
      gen.lastCpY = cpY;
      gen.nextCheckpointY = cpY - 528; // Every ~24 meters!
    }

    gen.lastX = box.x;
    gen.lastY = box.y;
    gen.lastW = box.w;
    level.generatedTopY = box.y;
    level.worldBounds.minY = Math.min(level.worldBounds.minY, box.y - 1200);
  }
}

/**
 * Builds the endless climbing course starting from Base Camp (0m) with clean open gaps
 * between steps, immediately showcasing broken houses, vintage cars, fallen tree logs,
 * mossy boulders, and broken plastic crates/barrels/water tanks — then extends infinitely!
 */
export function createAlpineLevel(seed = 20261218): LevelData {
  const platforms: PlatformBox[] = [
    // === BASE CAMP (0m) ===
    {
      id: 'base-ground',
      x: -780,
      y: 0,
      w: 1740,
      h: 560,
      material: 'moss_rock',
      hasTopCap: true,
      capStyle: 'grass',
    },
    {
      id: 'left-wall-low',
      x: -780,
      y: -900,
      w: 140,
      h: 920,
      material: 'rock',
      detail: 'boulder',
    },
    {
      id: 'right-wall-low',
      x: 780,
      y: -900,
      w: 150,
      h: 920,
      material: 'rock',
      detail: 'boulder',
    },

    // === CLIMBABLE JAGGED SCRAP MOUNTAIN ("NUKILA LAMBA PAHAD", 0m - 24m) ===
    // Every step climbs directly up the face of the towering mountain; normal steps begin AFTER Checkpoint 1!
    // 0. Foothill sharp rock ("nukila pathar") — ultra-low 38px starter step!
    {
      id: 'starter-step-0',
      x: -162,
      y: -38,
      w: 128,
      h: 38,
      angle: -0.09,
      material: 'rock',
      detail: 'jagged_rock',
      accentColor: '#9e8450',
    },
    // 1. Dark steel-and-wood rowboat ("nau") moored right at the foot of the sharp mountain!
    {
      id: 'step-1-crate',
      x: 34,
      y: -62,
      w: 204,
      h: 62,
      angle: 0.05,
      material: 'metal',
      detail: 'boat',
    },
    // 2. Right mountain shoulder — scrap mountain rock packed with iron girder, blue plastic crate, wooden chair & tire!
    {
      id: 'step-2-mtn-scrap',
      x: 308,
      y: -124,
      w: 196,
      h: 56,
      angle: -0.14,
      material: 'rock',
      detail: 'scrap_mountain',
      accentColor: '#2b78b5',
    },
    // 3. Lower-mid sharp crag ("nukila pathar") sticking out of the mountain face!
    {
      id: 'step-3-mtn-sharp',
      x: 54,
      y: -190,
      w: 184,
      h: 48,
      angle: 0.13,
      material: 'rock',
      detail: 'jagged_rock',
      accentColor: '#85775e',
    },
    // 4. Left mountain shoulder — crooked scrap pile (corrugated rusted iron, orange plastic drum, tire, rebar)!
    {
      id: 'step-4-mtn-mix',
      x: -206,
      y: -256,
      w: 192,
      h: 56,
      angle: -0.12,
      material: 'metal',
      detail: 'scrap_pile',
      accentColor: '#c95c2b',
    },
    // 5. Mid-upper mountain crag — sharp stone fused with green plastic crate, wooden chair (kursi) & rebar!
    {
      id: 'step-5-mtn-sharp',
      x: 56,
      y: -322,
      w: 198,
      h: 52,
      angle: 0.14,
      material: 'rock',
      detail: 'scrap_mountain',
      accentColor: '#3d7d52',
    },
    // 6. Upper-right mountain ledge — crooked furniture stack (chair, wooden cabinet, cracked TV)!
    {
      id: 'step-6-mtn-furn',
      x: 324,
      y: -386,
      w: 194,
      h: 56,
      angle: -0.13,
      material: 'wood',
      detail: 'furniture_stack',
      accentColor: '#8c5b37',
    },
    // 7. High sharp pinnacle ("nukila pathar") just below the mountain summit!
    {
      id: 'step-7-mtn-rock',
      x: 64,
      y: -452,
      w: 190,
      h: 48,
      angle: 0.11,
      material: 'rock',
      detail: 'jagged_rock',
      accentColor: '#a68b52',
    },
    // 8. Checkpoint 1: Mountain Summit Crest (~24m) — normal endless steps sweep outward AFTER here!
    {
      id: 'cp1-terrace',
      x: -234,
      y: -518,
      w: 228,
      h: 66,
      angle: -0.02,
      material: 'rock',
      detail: 'scrap_mountain',
      accentColor: '#c94c38',
    },
  ];

  const checkpoints: Checkpoint[] = [
    {
      id: 'cp-0',
      index: 0,
      name: 'Base Camp',
      x: -348,
      y: 0,
      altitudeMeters: 0,
    },
    {
      id: 'cp-1',
      index: 1,
      name: 'Mountain Peak 24m',
      x: -120,
      y: -518,
      altitudeMeters: Math.round(518 / PIXELS_PER_METER),
    },
  ];

  const props: WorldProp[] = [
    // Colossal jagged "Nukila Lamba Pahad" directly behind the climbable mountain ledges (0m - 24m+)!
    { kind: 'tall_mountain', x: 90, y: 12, w: 680, scale: 1.04, variant: 0 },
    // Far atmospheric lighthouse silhouette echoing the iconic cliff poster
    { kind: 'lighthouse', x: -375, y: 0, scale: 1.08 },
    // Shallow green reflective pond right beneath the rowboat ("nau")
    { kind: 'water_pond', x: 4, y: -4, w: 266 },
    // Base Camp trailhead scenery + crooked mixed scrap clusters!
    { kind: 'pine', x: -555, y: 0, scale: 1.38 },
    { kind: 'pine', x: -460, y: 0, scale: 1.08 },
    { kind: 'pine', x: -600, y: 0, scale: 1.54 },
    { kind: 'pine', x: 744, y: 0, scale: 1.08 },
    { kind: 'mixed_cluster', x: -502, y: 0, scale: 1.04, variant: 0 },
    { kind: 'mixed_cluster', x: 356, y: 0, scale: 1.12, variant: 1 },
    { kind: 'mixed_cluster', x: 586, y: 0, scale: 1.08, variant: 2 },
    { kind: 'sign', x: -412, y: 0, label: '0m' },
    { kind: 'lantern', x: -304, y: 0 },
    // Summit crest accents at Mountain Peak (24m)
    { kind: 'mixed_cluster', x: -206, y: -518, scale: 0.56, variant: 1 },
    { kind: 'sign', x: -178, y: -518, label: '24m' },
    { kind: 'lantern', x: -52, y: -518 },
  ];

  const zones: LevelZone[] = [
    { name: 'Scrap Mountain', minMeters: 0, maxMeters: 24, ambientHint: 'Jagged Peak & Debris' },
    { name: 'Broken Village', minMeters: 24, maxMeters: 52, ambientHint: 'Cabins & Cars' },
    { name: 'Plastic Ridge', minMeters: 52, maxMeters: 88, ambientHint: 'Barrels & Tanks' },
    { name: 'Rust Highway', minMeters: 88, maxMeters: 145, ambientHint: 'Shipping Containers' },
    { name: 'Cloud Scrapyard', minMeters: 145, maxMeters: 225, ambientHint: 'Endless Ascent' },
    { name: 'Sky Ruins', minMeters: 225, maxMeters: 999999, ambientHint: 'Unlimited Climb' },
  ];

  const level: LevelData = {
    platforms,
    checkpoints,
    props,
    zones,
    spawn: { x: -242, y: -44 },
    summit: {
      x: -120,
      y: -999999,
      radius: 82,
      altitudeMeters: 999999,
    },
    worldBounds: {
      minX: -720,
      maxX: 860,
      minY: -3000,
      maxY: 220,
    },
    pixelsPerMeter: PIXELS_PER_METER,
    endlessMode: true,
    generatedTopY: -518,
    generator: {
      seed: seed >>> 0,
      stepCount: 0,
      lastX: -234,
      lastY: -518,
      lastW: 228,
      dir: 1, // Normal endless steps sweep rightward into open sky AFTER the mountain peak!
      nextCheckpointY: -1046,
      nextWallY: -900,
      lastCpX: -120,
      lastCpY: -518,
    },
  };

  // Pre-generate the first ~2600px (~120m) right away so the climb is immediately rich & seamless!
  extendLevelUpward(level, -2600);
  return level;
}
