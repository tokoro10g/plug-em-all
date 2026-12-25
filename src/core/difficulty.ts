import {
  boxListsIntersect,
  boxesIntersect,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterPortWorldAnchor,
  getAdapterWorldBoxes,
  getAllStripObstacles,
  getPlugWorldBoxes,
  getSeatedAnchorOffset,
} from './collision';
import {
  buildSocketBaseOrientation,
  multiplyOrientation,
  orientationFromYStep,
  type Orientation3D,
} from './orientation';
import { GameStateManager } from './gameState';
import type { Box3D, PortType, RotationStep, StageDefinition, Vec3 } from './types';

export type DifficultyStars = 1 | 2 | 3 | 4 | 5;

/** Map an exact solver solution rate in [0, 1] to a 1–5 star difficulty rating. */
export function solutionRateToStars(rate: number): DifficultyStars {
  if (rate <= 0.02) return 5;
  if (rate <= 0.06) return 4;
  if (rate <= 0.14) return 3;
  if (rate <= 0.3) return 2;
  return 1;
}

/**
 * Map a Monte-Carlo average-placement ratio from `estimateStageDifficultyRate()` to 1–5 stars.
 * Calibrated against campaign stages (Stage 1: ~0.50 -> ★1, Stage 2: ~0.33 -> ★2,
 * Stage 3: ~0.26 -> ★3, Stage 4: ~0.17 -> ★4, Stage 5 (stage-6): ~0.12 -> ★5).
 */
export function estimatedRateToStars(placedRatio: number): DifficultyStars {
  if (placedRatio <= 0.13) return 5;
  if (placedRatio <= 0.18) return 4;
  if (placedRatio <= 0.27) return 3;
  if (placedRatio <= 0.38) return 2;
  return 1;
}

/** Render a 1–5 star rating as crisp unicode stars (`★★★☆☆`). */
export function formatDifficultyStars(stars: DifficultyStars): string {
  return '★'.repeat(stars) + '☆'.repeat(5 - stars);
}

/** Tiny deterministic mulberry32 PRNG keyed by a string seed. */
function makeSeededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SampleSlot {
  type: PortType;
  supports3Pin: boolean;
  anchor: Vec3;
  baseOri: Orientation3D;
}

/**
 * Ultra-fast Monte-Carlo difficulty estimator (typically 2–10ms, zero large Set allocations).
 * Samples random pin-aligned placements of adapters + devices and returns the fraction that
 * fit cleanly without obstacle or plug-to-plug collisions.
 */
export function estimateStageDifficultyRate(
  stage: StageDefinition,
  seedKey: string = stage.id,
  maxTrials = 240
): number {
  if (maxTrials <= 0) return 0;
  const rng = makeSeededRng(`diff-est-v1:${seedKey}`);
  const checker = new GameStateManager(stage);
  const obstacles = getAllStripObstacles(stage.strip);
  const steps: RotationStep[] = [0, 1, 2, 3];

  const baseSlots: SampleSlot[] = stage.strip.sockets.map((s) => ({
    type: s.type,
    supports3Pin: s.supports3Pin !== false,
    anchor: { x: s.x, y: s.y, z: s.z },
    baseOri: buildSocketBaseOrientation(s.normal ?? { x: 0, y: 1, z: 0 }, s.baseRotation ?? 0),
  }));

  let successes = 0;
  let totalPlacedRatio = 0;
  const totalDevices = Math.max(1, stage.devices.length);
  for (let trial = 0; trial < maxTrials; trial++) {
    const openSlots: SampleSlot[] = baseSlots.slice();
    const placedBoxes: Box3D[][] = [];

    // Randomly mount a subset of adapters onto open AC ports
    const adapterOrder = stage.adapters.slice();
    for (let i = adapterOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = adapterOrder[i];
      adapterOrder[i] = adapterOrder[j];
      adapterOrder[j] = tmp;
    }

    for (const ad of adapterOrder) {
      if (rng() < 0.3) continue;
      const acIndices: number[] = [];
      for (let i = 0; i < openSlots.length; i++) {
        if (openSlots[i].type === 'ac') acIndices.push(i);
      }
      if (acIndices.length === 0) break;

      const pickIdx = acIndices[Math.floor(rng() * acIndices.length)];
      const slot = openSlots[pickIdx];
      const validOris: Orientation3D[] = [];
      for (const step of steps) {
        const ori = multiplyOrientation(slot.baseOri, orientationFromYStep(step));
        if (checker.isOrientationAcceptedForBase(slot.baseOri, ad.pinType, slot.supports3Pin, ori)) {
          validOris.push(ori);
        }
      }
      if (validOris.length === 0) continue;

      const adOri = validOris[Math.floor(rng() * validOris.length)];
      const off = getSeatedAnchorOffset(slot.type, slot.supports3Pin, slot.baseOri, ad.pinType);
      const adAnchor = {
        x: slot.anchor.x + off.x,
        y: slot.anchor.y + off.y,
        z: slot.anchor.z + off.z,
      };
      const adBoxes = getAdapterWorldBoxes(ad, adAnchor, adOri);
      if (obstacles.some((obs) => adBoxes.some((b) => boxesIntersect(b, obs.box)))) continue;
      if (placedBoxes.some((prev) => boxListsIntersect(prev, adBoxes))) continue;

      placedBoxes.push(adBoxes);
      openSlots.splice(pickIdx, 1);
      for (const p of ad.ports) {
        openSlots.push({
          type: p.type,
          supports3Pin: p.supports3Pin !== false,
          anchor: getAdapterPortWorldAnchor(p, adAnchor, adOri),
          baseOri: getAdapterPortExpectedOrientation(p, adOri),
        });
      }
    }

    // Try placing every device onto a random open matching-type port
    const devOrder = stage.devices.slice();
    for (let i = devOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = devOrder[i];
      devOrder[i] = devOrder[j];
      devOrder[j] = tmp;
    }

    let ok = true;
    let placedCount = 0;
    for (const dev of devOrder) {
      const matchIndices: number[] = [];
      for (let i = 0; i < openSlots.length; i++) {
        if (dev.variants[openSlots[i].type]) matchIndices.push(i);
      }
      if (matchIndices.length === 0) {
        ok = false;
        break;
      }

      const pickIdx = matchIndices[Math.floor(rng() * matchIndices.length)];
      const slot = openSlots[pickIdx];
      const variant = getActiveVariant(dev, slot.type);
      const validOris: Orientation3D[] = [];
      for (const step of steps) {
        const ori = multiplyOrientation(slot.baseOri, orientationFromYStep(step));
        if (
          checker.isOrientationAcceptedForBase(
            slot.baseOri,
            variant.pinType,
            slot.supports3Pin,
            ori
          )
        ) {
          validOris.push(ori);
        }
      }
      if (validOris.length === 0) {
        ok = false;
        break;
      }

      const devOri = validOris[Math.floor(rng() * validOris.length)];
      const off = getSeatedAnchorOffset(slot.type, slot.supports3Pin, slot.baseOri, variant.pinType);
      const devAnchor = {
        x: slot.anchor.x + off.x,
        y: slot.anchor.y + off.y,
        z: slot.anchor.z + off.z,
      };
      const devBoxes = getPlugWorldBoxes(variant, devAnchor, devOri);
      if (obstacles.some((obs) => devBoxes.some((b) => boxesIntersect(b, obs.box)))) {
        ok = false;
        break;
      }
      if (placedBoxes.some((prev) => boxListsIntersect(prev, devBoxes))) {
        ok = false;
        break;
      }
      placedBoxes.push(devBoxes);
      openSlots.splice(pickIdx, 1);
      placedCount += 1;
    }

    totalPlacedRatio += placedCount / totalDevices;
    if (ok) successes += 1;
  }

  void successes;
  return totalPlacedRatio / maxTrials;
}
