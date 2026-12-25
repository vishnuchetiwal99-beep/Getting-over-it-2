import test from 'node:test';
import assert from 'node:assert/strict';
import { createAlpineLevel, extendLevelUpward } from './level';
import {
  createInitialPhysicsState,
  stepPhysics,
  collideCircleBox,
  respawnAtCheckpoint,
  computeAltitudeMeters,
} from './physics';
import type { InputState } from './types';

function neutralInput(): InputState {
  return {
    targetWorldX: 40,
    targetWorldY: -66,
    hasPointer: false,
    left: false,
    right: false,
    up: false,
    assistJustPressed: false,
    pointerDown: false,
  };
}

test('player stays stably grounded at Base Camp with no input', () => {
  const level = createAlpineLevel();
  const state = createInitialPhysicsState(level);
  const input = neutralInput();

  for (let i = 0; i < 120; i++) {
    stepPhysics(state, level, input, 1 / 60, 'easy');
  }

  assert.equal(state.bodyGrounded, true, 'climber should rest grounded on Base Camp floor');
  assert.ok(state.bodyY > -40 && state.bodyY < 0, `expected resting bodyY near ground, got ${state.bodyY}`);
  assert.ok(Math.abs(state.bodyVy) < 5, `expected zero vertical jitter, got ${state.bodyVy}`);
  assert.equal(state.reachedSummit, false);
});

test('collideCircleBox resolves upward push normal on top surface', () => {
  const res = collideCircleBox(50, -10, 20, {
    id: 'floor',
    x: 0,
    y: 0,
    w: 200,
    h: 50,
    material: 'rock',
  });
  assert.equal(res.hit, true);
  assert.ok(res.ny < -0.9, `normal should point upward, got ${res.ny}`);
  assert.ok(Math.abs(res.depth - 10) < 0.01, `depth should be 10, got ${res.depth}`);
});

test('pushing hammer into floor launches cauldron upward', () => {
  const level = createAlpineLevel();
  const state = createInitialPhysicsState(level);
  const input = neutralInput();

  for (let i = 0; i < 30; i++) {
    stepPhysics(state, level, input, 1 / 60, 'easy');
  }
  const restY = state.bodyY;

  input.hasPointer = true;
  input.pointerDown = true;
  input.targetWorldX = state.bodyX;
  input.targetWorldY = state.bodyY + 120;

  let minY = restY;
  for (let i = 0; i < 35; i++) {
    stepPhysics(state, level, input, 1 / 60, 'easy');
    if (state.bodyY < minY) minY = state.bodyY;
  }

  assert.ok(minY < restY - 12, `hammer push should lift body above ${restY}, reached ${minY}`);
});

test('hooking hammer onto rowboat hull and sweeping down vaults climber upward', () => {
  const level = createAlpineLevel();
  const state = createInitialPhysicsState(level);
  const input = neutralInput();

  // step-1-crate is the dark rowboat at x: 34..238, y: -62
  state.bodyX = 2;
  state.bodyY = -44;
  state.hammerX = 74;
  state.hammerY = -78;
  state.bodyGrounded = false;

  const startX = state.bodyX;
  const startY = state.bodyY;

  let minY = startY;
  let maxX = startX;
  input.hasPointer = true;
  input.pointerDown = true;
  for (let i = 0; i < 20; i++) {
    input.targetWorldX = 74 - i * 0.4;
    input.targetWorldY = -42 + i * 2.2;
    stepPhysics(state, level, input, 1 / 60, 'easy');
    if (state.bodyY < minY) minY = state.bodyY;
    if (state.bodyX > maxX) maxX = state.bodyX;
  }

  assert.ok(minY < startY - 40, `expected strong upward vault from ${startY}, got minY=${minY}`);
  assert.ok(maxX >= startX, `climber should pull toward/above boat (startX=${startX}, maxX=${maxX})`);
});

test('checkpoint unlocks when climber approaches and respawn restores position', () => {
  const level = createAlpineLevel();
  const state = createInitialPhysicsState(level);
  const cp1 = level.checkpoints[1];

  state.bodyX = cp1.x;
  state.bodyY = cp1.y - 35;
  state.hammerX = cp1.x + 50;
  state.hammerY = cp1.y - 45;
  stepPhysics(state, level, neutralInput(), 1 / 60, 'easy');

  assert.ok(state.unlockedCheckpointIds.includes(cp1.id));
  assert.equal(state.highestCheckpointIndex, 1);

  state.bodyX = -200;
  state.bodyY = -10;
  respawnAtCheckpoint(state, level);
  assert.equal(state.bodyX, cp1.x);
  assert.ok(state.bodyY < cp1.y);
});

test('unlimited climb generates diverse objects (house, car, boulder, tree log, plastic, more) forever with fair steps', () => {
  const level = createAlpineLevel();
  assert.equal(level.endlessMode, true);

  // Extend far past old 90m limit (to ~450m = -10,000px!)
  extendLevelUpward(level, -10000);
  assert.ok((level.generatedTopY ?? 0) <= -10000, 'should generate past -10000px (~450m)');
  assert.ok(level.checkpoints.length >= 15, `expected many auto-checkpoints, got ${level.checkpoints.length}`);

  const seenDetails = new Set(level.platforms.map((p) => p.detail).filter(Boolean));
  for (const required of [
    'house',
    'car',
    'boulder',
    'log',
    'plastic_crate',
    'barrel',
    'water_tank',
    'container',
    'tire_stack',
    'crate',
    'girder',
    'ruin',
    'boat',
    'oak_barrel',
    'golden_rock',
    'ladder',
    'moss_crag',
    'oar_rock',
    'dead_branch',
    'hut_roof',
    'scrap_pile',
    'furniture_stack',
    'mixed_crates',
    'car_wreck',
    'scrap_mountain',
    'jagged_rock',
  ]) {
    assert.ok(seenDetails.has(required as never), `missing object variety: ${required}`);
  }

  const tallMountains = level.props.filter((p) => p.kind === 'tall_mountain');
  assert.equal(
    tallMountains.length,
    2,
    `expected strictly 2 giant scrap mountains across the entire climb, got ${tallMountains.length}`
  );
  const endlessScrapMountains = level.platforms.filter(
    (p) => p.detail === 'scrap_mountain' && p.y < -518
  );
  assert.equal(
    endlessScrapMountains.length,
    1,
    `expected exactly 1 endless scrap_mountain peak (Mountain #2), got ${endlessScrapMountains.length}`
  );

  // Most climbable steps should be genuinely crooked/tilted ("aade-tirche")
  const tiltedSteps = level.platforms.filter(
    (p) => !p.id.includes('wall') && p.id !== 'base-ground' && Math.abs(p.angle ?? 0) >= 0.05
  );
  assert.ok(
    tiltedSteps.length >= 80,
    `expected abundant crooked/tilted steps, got ${tiltedSteps.length}`
  );

  // Every climbable step must stay fair, easy, and leave passable horizontal & vertical gaps
  const climbSteps = level.platforms
    .filter((p) => !p.id.includes('wall') && p.id !== 'cp1-pillar')
    .sort((a, b) => b.y - a.y);

  for (let i = 1; i < climbSteps.length; i++) {
    const prev = climbSteps[i - 1];
    const curr = climbSteps[i];
    const rise = prev.y - curr.y;
    const maxRise = curr.y >= -518 ? 68 : 96;
    assert.ok(
      rise > 0 && rise <= maxRise,
      `step ${prev.id} -> ${curr.id} rise ${rise}px should be easy (<=${maxRise}px)`
    );

    // Adjacent steps must leave a passable horizontal gap (> 52px cauldron width) so climber never pinches
    if (prev.id !== 'base-ground') {
      const hGap = Math.max(curr.x - (prev.x + prev.w), prev.x - (curr.x + curr.w));
      assert.ok(
        hGap >= 60,
        `step ${prev.id} -> ${curr.id} horizontal gap ${hGap}px should exceed cauldron width (>=60px)`
      );
    }

    // Any vertically overlapping step below must leave generous vertical headroom (>=75px)
    for (let j = i - 1; j >= Math.max(1, i - 6); j--) {
      const below = climbSteps[j];
      const overlapsX = curr.x < below.x + below.w && curr.x + curr.w > below.x;
      if (overlapsX) {
        const vGap = below.y - (curr.y + curr.h);
        assert.ok(
          vGap >= 75,
          `step ${curr.id} directly over ${below.id} leaves cramped headroom ${vGap}px (<75px)`
        );
      }
    }
  }
});

test('altitude climbs freely past 90m and 250m without ending the game', () => {
  const level = createAlpineLevel();
  extendLevelUpward(level, -6500);
  const state = createInitialPhysicsState(level);

  assert.equal(computeAltitudeMeters(level, -26), 0);
  const highAlt = computeAltitudeMeters(level, -5526);
  assert.ok(highAlt >= 249 && highAlt <= 251, `expected ~250m altitude, got ${highAlt}`);

  state.bodyX = 0;
  state.bodyY = -5526;
  state.hammerX = 60;
  state.hammerY = -5536;
  stepPhysics(state, level, neutralInput(), 1 / 60, 'easy');

  assert.equal(state.reachedSummit, false, 'endless climb must never end prematurely');
  assert.ok(state.altitudeMeters >= 249, `expected altitude >= 249m, got ${state.altitudeMeters}`);
});

test('boosted jump launches climber over 300px high in open sky', () => {
  const level = createAlpineLevel();
  const state = createInitialPhysicsState(level);
  state.bodyX = -460;
  state.hammerX = -384;
  const input = neutralInput();

  for (let i = 0; i < 25; i++) {
    stepPhysics(state, level, input, 1 / 60, 'easy');
  }
  const groundY = state.bodyY;

  let minY = groundY;
  input.up = true;
  for (let i = 0; i < 65; i++) {
    input.assistJustPressed = i === 0;
    stepPhysics(state, level, input, 1 / 60, 'easy');
    if (state.bodyY < minY) minY = state.bodyY;
  }

  const gainedHeight = groundY - minY;
  assert.ok(gainedHeight > 300, `expected boosted jump height > 300px, got ${gainedHeight.toFixed(1)}px`);
});
