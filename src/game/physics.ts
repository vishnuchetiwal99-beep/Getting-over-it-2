import type {
  ContactEvent,
  DifficultyMode,
  InputState,
  LevelData,
  MaterialType,
  PlatformBox,
  PhysicsState,
} from './types';

export const BODY_RADIUS = 26;
export const HAMMER_RADIUS = 15;
export const HAMMER_MIN_LEN = 32;
export const HAMMER_MAX_LEN = 142;

export function createInitialPhysicsState(level: LevelData): PhysicsState {
  const startX = level.spawn.x;
  const startY = level.spawn.y;
  return {
    bodyX: startX,
    bodyY: startY,
    bodyVx: 0,
    bodyVy: 0,
    bodyAngle: 0,
    bodyAngularVel: 0,
    bodyRadius: BODY_RADIUS,

    hammerX: startX + 76,
    hammerY: startY - 22,
    hammerVx: 0,
    hammerVy: 0,
    hammerAngle: -0.28,
    hammerRadius: HAMMER_RADIUS,
    hammerLength: 80,

    bodyGrounded: false,
    hammerTouching: false,
    hammerMaterial: null,
    hammerNormalX: 0,
    hammerNormalY: -1,

    altitudeMeters: 0,
    maxAltitudeMeters: 0,
    highestCheckpointIndex: 0,
    unlockedCheckpointIds: [level.checkpoints[0]?.id ?? 'cp-0'],
    falls: 0,
    elapsedSeconds: 0,
    reachedSummit: false,
    peakYBeforeFall: startY,
    assistCooldown: 0,
    coyoteTimer: 0,
    squashX: 1,
    squashY: 1,
    hammerFlash: 0,
    trauma: 0,
  };
}

interface CollisionResult {
  hit: boolean;
  nx: number;
  ny: number;
  depth: number;
  cx: number;
  cy: number;
  material: MaterialType;
}

/**
 * Resolves a circle against a possibly rotated oriented bounding box (OBB).
 * Returns push normal pointing from box toward circle center.
 */
export function collideCircleBox(
  cx: number,
  cy: number,
  r: number,
  box: PlatformBox
): CollisionResult {
  const halfW = box.w * 0.5;
  const halfH = box.h * 0.5;
  const centerX = box.x + halfW;
  const centerY = box.y + halfH;
  const angle = box.angle ?? 0;

  const cosA = Math.cos(-angle);
  const sinA = Math.sin(-angle);
  const dx = cx - centerX;
  const dy = cy - centerY;

  // Transform circle center into box local space
  const localX = dx * cosA - dy * sinA;
  const localY = dx * sinA + dy * cosA;

  // Closest point inside box
  const clampedX = Math.max(-halfW, Math.min(halfW, localX));
  const clampedY = Math.max(-halfH, Math.min(halfH, localY));

  let diffX = localX - clampedX;
  let diffY = localY - clampedY;
  let distSq = diffX * diffX + diffY * diffY;

  if (distSq >= r * r) {
    return { hit: false, nx: 0, ny: -1, depth: 0, cx: 0, cy: 0, material: box.material };
  }

  let lnx = 0;
  let lny = -1;
  let depth = 0;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    lnx = diffX / dist;
    lny = diffY / dist;
    depth = r - dist;
  } else {
    // Circle center is inside the box; push out along minimum penetration axis
    const penX = halfW - Math.abs(localX);
    const penY = halfH - Math.abs(localY);
    if (penX < penY) {
      lnx = localX >= 0 ? 1 : -1;
      lny = 0;
      depth = penX + r;
    } else {
      lnx = 0;
      lny = localY >= 0 ? 1 : -1;
      depth = penY + r;
    }
  }

  // Transform normal and contact point back to world space
  const cosB = Math.cos(angle);
  const sinB = Math.sin(angle);
  const wnx = lnx * cosB - lny * sinB;
  const wny = lnx * sinB + lny * cosB;
  const wcx = centerX + clampedX * cosB - clampedY * sinB;
  const wcy = centerY + clampedX * sinB + clampedY * cosB;

  return {
    hit: true,
    nx: wnx,
    ny: wny,
    depth,
    cx: wcx,
    cy: wcy,
    material: box.material,
  };
}

export function getZoneName(level: LevelData, altitudeMeters: number): string {
  for (let i = level.zones.length - 1; i >= 0; i--) {
    if (altitudeMeters >= level.zones[i].minMeters) {
      return level.zones[i].name;
    }
  }
  return level.zones[0]?.name ?? 'Base Camp';
}

export function computeAltitudeMeters(level: LevelData, bodyY: number): number {
  const raw = (-bodyY - 26) / level.pixelsPerMeter;
  const rounded = Math.max(0, Math.round(raw * 10) / 10);
  if (level.endlessMode) {
    return rounded;
  }
  return Math.max(0, Math.min(level.summit.altitudeMeters, rounded));
}

export function respawnAtCheckpoint(
  state: PhysicsState,
  level: LevelData,
  checkpointIndex?: number
): void {
  const idx = checkpointIndex !== undefined
    ? Math.max(0, Math.min(level.checkpoints.length - 1, checkpointIndex))
    : state.highestCheckpointIndex;
  const cp = level.checkpoints[idx] ?? level.checkpoints[0];
  state.bodyX = cp.x;
  state.bodyY = cp.y - state.bodyRadius - 6;
  state.bodyVx = 0;
  state.bodyVy = 0;
  state.bodyAngle = 0;
  state.bodyAngularVel = 0;
  state.hammerX = cp.x + 70;
  state.hammerY = state.bodyY - 18;
  state.hammerVx = 0;
  state.hammerVy = 0;
  state.hammerAngle = -0.25;
  state.hammerTouching = false;
  state.bodyGrounded = true;
  state.peakYBeforeFall = state.bodyY;
  state.squashX = 1.15;
  state.squashY = 0.85;
}

/**
 * Advances the simulation by `dt` seconds (clamped internally to <= 0.05s)
 * using 4 deterministic substeps for smooth, zero-tunneling ledge hooking.
 */
export function stepPhysics(
  state: PhysicsState,
  level: LevelData,
  input: InputState,
  dt: number,
  difficulty: DifficultyMode = 'easy'
): ContactEvent[] {
  const clampedDt = Math.max(0, Math.min(0.05, dt));
  const events: ContactEvent[] = [];

  if (clampedDt === 0 || state.reachedSummit) {
    return events;
  }

  state.elapsedSeconds += clampedDt;
  state.assistCooldown = Math.max(0, state.assistCooldown - clampedDt);
  state.hammerFlash = Math.max(0, state.hammerFlash - clampedDt * 5);
  state.trauma = Math.max(0, state.trauma - clampedDt * 2.2);

  // Relax cauldron squash-and-stretch smoothly back to 1
  const squashLerp = Math.min(1, clampedDt * 14);
  state.squashX += (1 - state.squashX) * squashLerp;
  state.squashY += (1 - state.squashY) * squashLerp;

  const isEasy = difficulty === 'easy';
  const gravity = isEasy ? 840 : 1020;
  const substeps = 4;
  const subDt = clampedDt / substeps;

  // Extra-fast, high, super-snappy jumping! (Easy mode clears >300px with real drag!)
  const wantsHop = input.assistJustPressed || (isEasy && input.up && state.bodyGrounded);
  if (wantsHop && state.assistCooldown <= 0) {
    const canHop = state.bodyGrounded || state.coyoteTimer > 0 || state.hammerTouching;
    if (canHop) {
      const jumpVel = isEasy ? -780 : -580;
      state.bodyVy = Math.min(state.bodyVy, jumpVel);
      state.bodyGrounded = false;
      state.coyoteTimer = 0;
      state.assistCooldown = 0.11;
      state.squashX = 0.76;
      state.squashY = 1.32;
      events.push({
        x: state.bodyX,
        y: state.bodyY + state.bodyRadius,
        nx: 0,
        ny: -1,
        intensity: 0.62,
        material: state.hammerMaterial ?? 'rock',
        source: 'body',
      });
    }
  }

  for (let s = 0; s < substeps; s++) {
    // 1. Apply gravity and subtle air drag (keep vertical drag minimal so jumps stay super snappy & high!)
    state.bodyVy += gravity * subDt;
    const hDrag = isEasy ? 0.9975 : 0.9985;
    const vDrag = 0.9994;
    state.bodyVx *= hDrag;
    state.bodyVy *= vDrag;

    // Fast, responsive horizontal air & ground steering
    if (isEasy) {
      const nudgeAccel = state.bodyGrounded ? 1280 : 940;
      if (input.left) state.bodyVx -= nudgeAccel * subDt;
      if (input.right) state.bodyVx += nudgeAccel * subDt;
      state.bodyVx = Math.max(-520, Math.min(520, state.bodyVx));
    }

    // Limit extreme velocities for rock-solid stability
    state.bodyVx = Math.max(-980, Math.min(980, state.bodyVx));
    state.bodyVy = Math.max(-1100, Math.min(1100, state.bodyVy));

    // Integrate body position
    state.bodyX += state.bodyVx * subDt;
    state.bodyY += state.bodyVy * subDt;

    // 2. Compute desired hammer position relative to climber shoulder
    const shoulderX = state.bodyX;
    const shoulderY = state.bodyY - 12;

    let desiredAngle = state.hammerAngle;
    let desiredLen = state.hammerLength;

    if (input.hasPointer) {
      const dx = input.targetWorldX - shoulderX;
      const dy = input.targetWorldY - shoulderY;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        desiredAngle = Math.atan2(dy, dx);
        desiredLen = Math.max(HAMMER_MIN_LEN, Math.min(HAMMER_MAX_LEN, dist));
      }
    }

    const dirX = Math.cos(desiredAngle);
    const dirY = Math.sin(desiredAngle);
    const targetHX = shoulderX + dirX * desiredLen;
    const targetHY = shoulderY + dirY * desiredLen;

    // 3. First check if the hammer head is currently planted on a surface (true anchor leverage!)
    const prevHX = state.hammerX;
    const prevHY = state.hammerY;
    const followRate = isEasy ? 26 : 21;
    const alpha = Math.min(1, followRate * subDt);
    const candidateHX = prevHX + (targetHX - prevHX) * alpha;
    const candidateHY = prevHY + (targetHY - prevHY) * alpha;

    // Test candidate hammer position against world platforms
    let bestDepth = 0;
    let bestRes: CollisionResult | null = null;
    for (let i = 0; i < level.platforms.length; i++) {
      const res = collideCircleBox(
        candidateHX,
        candidateHY,
        state.hammerRadius,
        level.platforms[i]
      );
      if (res.hit && res.depth > bestDepth) {
        bestDepth = res.depth;
        bestRes = res;
      }
    }

    if (bestRes) {
      // Plant the hammer head cleanly ON the surface (prevents sinking & jitter!)
      const plantedHX = candidateHX + bestRes.nx * bestRes.depth;
      const plantedHY = candidateHY + bestRes.ny * bestRes.depth;

      // Keep slight sticky grip at previous contact point when pushing down/back onto a ledge
      const stickFactor = input.pointerDown ? (isEasy ? 0.55 : 0.42) : (isEasy ? 0.35 : 0.22);
      let finalHX = plantedHX;
      let finalHY = plantedHY;
      if (state.hammerTouching) {
        const slideX = plantedHX - prevHX;
        const slideY = plantedHY - prevHY;
        finalHX = prevHX + slideX * (1 - stickFactor);
        finalHY = prevHY + slideY * (1 - stickFactor);
        // Re-project out of surface so it stays flush
        let fixRes: CollisionResult | null = null;
        let fixDepth = 0;
        for (let i = 0; i < level.platforms.length; i++) {
          const r = collideCircleBox(finalHX, finalHY, state.hammerRadius, level.platforms[i]);
          if (r.hit && r.depth > fixDepth) {
            fixDepth = r.depth;
            fixRes = r;
          }
        }
        if (fixRes) {
          finalHX += fixRes.nx * fixRes.depth;
          finalHY += fixRes.ny * fixRes.depth;
          bestRes = fixRes;
        }
      }

      // Compute TRUE Getting Over It anchor-leverage position for the cauldron body!
      // When the hammer head is anchored at (finalHX, finalHY) and the player aims along
      // (dirX, dirY) at length desiredLen, the ideal shoulder position is:
      //   idealShoulder = plantedHammer - dir * desiredLen
      // Pushing the mouse DOWN beneath a floor/ledge lifts the shoulder UP cleanly!
      const idealShoulderX = finalHX - dirX * desiredLen;
      const idealShoulderY = finalHY - dirY * desiredLen;
      const deltaX = idealShoulderX - shoulderX;
      const deltaY = idealShoulderY - shoulderY;

      // Smooth spring-damper leverage pull (super responsive, zero explosive jitter!)
      const pullGain = input.pointerDown
        ? (isEasy ? 36 : 30)
        : (isEasy ? 28 : 22);
      const damp = isEasy ? 0.88 : 0.9;
      const maxAccel = isEasy ? 3200 : 2700;

      let ax = deltaX * pullGain;
      let ay = deltaY * pullGain;
      const aMag = Math.hypot(ax, ay);
      if (aMag > maxAccel) {
        ax = (ax / aMag) * maxAccel;
        ay = (ay / aMag) * maxAccel;
      }

      // Apply leverage velocity smoothly
      state.bodyVx = state.bodyVx * damp + ax * subDt;
      state.bodyVy = state.bodyVy * damp + ay * subDt;

      // Gentle direct position correction along surface normal so lifting feels immediate
      const liftBias = bestRes.ny < -0.25 ? 0.34 : 0.24;
      state.bodyX += Math.max(-10, Math.min(10, deltaX * liftBias));
      state.bodyY += Math.max(-10, Math.min(10, deltaY * liftBias));

      // Record hammer velocity & impact spark event
      const impactVx = (candidateHX - prevHX) / subDt;
      const impactVy = (candidateHY - prevHY) / subDt;
      state.hammerVx = (finalHX - prevHX) / subDt;
      state.hammerVy = (finalHY - prevHY) / subDt;
      state.hammerX = finalHX;
      state.hammerY = finalHY;

      const relImpact = -(impactVx * bestRes.nx + impactVy * bestRes.ny);
      if ((!state.hammerTouching || relImpact > 260) && s === 0) {
        const intensity = Math.min(1, Math.max(0.18, relImpact / 580));
        if (intensity > 0.34) {
          state.hammerFlash = Math.max(state.hammerFlash, intensity * 0.85);
          state.trauma = Math.min(1, state.trauma + intensity * 0.2);
        }
        events.push({
          x: bestRes.cx,
          y: bestRes.cy,
          nx: bestRes.nx,
          ny: bestRes.ny,
          intensity,
          material: bestRes.material,
          source: 'hammer',
        });
      }

      state.hammerTouching = true;
      state.hammerMaterial = bestRes.material;
      state.hammerNormalX = bestRes.nx;
      state.hammerNormalY = bestRes.ny;
    } else {
      state.hammerX = candidateHX;
      state.hammerY = candidateHY;
      state.hammerVx = (candidateHX - prevHX) / subDt;
      state.hammerVy = (candidateHY - prevHY) / subDt;
      state.hammerTouching = false;
      state.hammerNormalX = 0;
      state.hammerNormalY = -1;
    }

    // Recompute hammer angle/length cleanly from anchored shoulder
    const newShoulderX = state.bodyX;
    const newShoulderY = state.bodyY - 12;
    const hdx = state.hammerX - newShoulderX;
    const hdy = state.hammerY - newShoulderY;
    const hDist = Math.hypot(hdx, hdy);
    if (hDist > 4) {
      state.hammerAngle = Math.atan2(hdy, hdx);
      if (hDist > HAMMER_MAX_LEN) {
        if (state.hammerTouching) {
          const excess = Math.min(18, hDist - HAMMER_MAX_LEN);
          state.bodyX += (hdx / hDist) * excess * 0.65;
          state.bodyY += (hdy / hDist) * excess * 0.65;
        } else {
          state.hammerX = newShoulderX + (hdx / hDist) * HAMMER_MAX_LEN;
          state.hammerY = newShoulderY + (hdy / hDist) * HAMMER_MAX_LEN;
        }
        state.hammerLength = HAMMER_MAX_LEN;
      } else {
        state.hammerLength = Math.max(HAMMER_MIN_LEN, hDist);
      }
    }

    // 5. Resolve Cauldron Body vs World Platforms
    let groundedNow = false;
    for (let i = 0; i < level.platforms.length; i++) {
      const res = collideCircleBox(
        state.bodyX,
        state.bodyY,
        state.bodyRadius,
        level.platforms[i]
      );
      if (res.hit) {
        const impactVel = -(state.bodyVx * res.nx + state.bodyVy * res.ny);
        state.bodyX += res.nx * res.depth;
        state.bodyY += res.ny * res.depth;

        if (impactVel > 0) {
          const restitution = 0.08;
          state.bodyVx += res.nx * impactVel * (1 + restitution);
          state.bodyVy += res.ny * impactVel * (1 + restitution);

          if (impactVel > 180 && s === 0) {
            const intensity = Math.min(1, impactVel / 700);
            state.squashX = Math.min(1.28, 1 + intensity * 0.24);
            state.squashY = Math.max(0.76, 1 - intensity * 0.22);
            state.trauma = Math.min(1, state.trauma + intensity * 0.28);
            events.push({
              x: res.cx,
              y: res.cy,
              nx: res.nx,
              ny: res.ny,
              intensity,
              material: res.material,
              source: 'body',
            });
          }
        }

        // High ground friction so the cauldron doesn't slide off gentle ledges
        const tx = -res.ny;
        const ty = res.nx;
        const vDotT = state.bodyVx * tx + state.bodyVy * ty;
        const friction = res.ny < -0.5 ? 0.14 : 0.04;
        state.bodyVx -= tx * vDotT * friction;
        state.bodyVy -= ty * vDotT * friction;

        if (res.ny < -0.45) {
          groundedNow = true;
        }
      }
    }

    state.bodyGrounded = groundedNow;

    // Gentle upright stabilization for cauldron (subtle natural wobble on impact/swing)
    const targetTilt = Math.max(-0.26, Math.min(0.26, state.bodyVx * 0.0007));
    const tiltSpring = (targetTilt - state.bodyAngle) * 26 - state.bodyAngularVel * 6.5;
    state.bodyAngularVel += tiltSpring * subDt;
    state.bodyAngle += state.bodyAngularVel * subDt;
  }

  // Update coyote timer
  if (state.bodyGrounded || state.hammerTouching) {
    state.coyoteTimer = 0.14;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - clampedDt);
  }

  // World safety floor / boundary clamp
  if (state.bodyX < level.worldBounds.minX + state.bodyRadius) {
    state.bodyX = level.worldBounds.minX + state.bodyRadius;
    state.bodyVx = Math.max(0, state.bodyVx);
  }
  if (state.bodyX > level.worldBounds.maxX - state.bodyRadius) {
    state.bodyX = level.worldBounds.maxX - state.bodyRadius;
    state.bodyVx = Math.min(0, state.bodyVx);
  }

  // Track altitude & falls
  state.altitudeMeters = computeAltitudeMeters(level, state.bodyY);
  if (state.altitudeMeters > state.maxAltitudeMeters) {
    state.maxAltitudeMeters = state.altitudeMeters;
  }

  if (state.bodyY < state.peakYBeforeFall) {
    state.peakYBeforeFall = state.bodyY;
  } else if (state.bodyGrounded && state.bodyY - state.peakYBeforeFall > 240) {
    state.falls += 1;
    state.peakYBeforeFall = state.bodyY;
  }

  // Check checkpoints (generous horizontal/vertical activation zone)
  for (let i = 0; i < level.checkpoints.length; i++) {
    const cp = level.checkpoints[i];
    const dist = Math.hypot(state.bodyX - cp.x, state.bodyY - (cp.y - 38));
    if (dist < 110 && !state.unlockedCheckpointIds.includes(cp.id)) {
      state.unlockedCheckpointIds.push(cp.id);
      if (cp.index > state.highestCheckpointIndex) {
        state.highestCheckpointIndex = cp.index;
      }
    }
  }

  // Check Summit Victory (only in finite mode; endless mode climbs forever!)
  if (!level.endlessMode) {
    const summitDist = Math.hypot(state.bodyX - level.summit.x, state.bodyY - level.summit.y);
    if (summitDist <= level.summit.radius && !state.reachedSummit) {
      state.reachedSummit = true;
      state.altitudeMeters = level.summit.altitudeMeters;
      state.maxAltitudeMeters = level.summit.altitudeMeters;
    }
  }

  return events;
}
