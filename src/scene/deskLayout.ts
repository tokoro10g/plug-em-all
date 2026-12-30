import * as THREE from 'three';
import { boxesIntersect, DESK_SURFACE_OBSTACLE_ID, getAllStripObstacles, getCableLocalBox } from '../core/collision';
import type { Box3D, LocalBox, PlugVariant, StageDefinition } from '../core/types';
import { COMPACT_CABLE_SCALE } from './plugGeometry';

export interface DeskLayoutPart {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  boxes: LocalBox[];
}

export interface DeskBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function getDeskBounds(stage: StageDefinition): DeskBounds {
  const obstacles = getAllStripObstacles(stage.strip)
    .filter((obstacle) => obstacle.id !== DESK_SURFACE_OBSTACLE_ID);
  const positions = [...stage.adapters, ...stage.devices].map((part) => part.homePosition);
  const margin = 3;
  return {
    minX: Math.min(...obstacles.map((obstacle) => obstacle.box.minX), ...positions.map((p) => p.x)) - margin,
    maxX: Math.max(...obstacles.map((obstacle) => obstacle.box.maxX), ...positions.map((p) => p.x)) + margin,
    minZ: Math.min(...obstacles.map((obstacle) => obstacle.box.minZ), ...positions.map((p) => p.z)) - margin,
    maxZ: Math.max(...obstacles.map((obstacle) => obstacle.box.maxZ), ...positions.map((p) => p.z)) + margin,
  };
}

export function deskDeviceBoxes(variant: PlugVariant, compact: boolean): LocalBox[] {
  const boxes = variant.boxes.filter((box) => box.collidable !== false);
  const cable = getCableLocalBox(variant.cableExit);
  if (!cable) return boxes;
  if (!compact) return [...boxes, cable];
  const exit = variant.cableExit;
  const scale = COMPACT_CABLE_SCALE;
  const x = Math.abs(exit.dirX) > 0.5;
  const y = Math.abs(exit.dirY) > 0.5;
  const z = Math.abs(exit.dirZ) > 0.5;
  return [...boxes, {
    ...cable,
    cx: x ? exit.x + (cable.cx - exit.x) * scale : cable.cx,
    cy: y ? exit.y + (cable.cy - exit.y) * scale : cable.cy,
    cz: z ? exit.z + (cable.cz - exit.z) * scale : cable.cz,
    w: x ? cable.w * scale : cable.w,
    h: y ? cable.h * scale : cable.h,
    d: z ? cable.d * scale : cable.d,
  }];
}

export function deskPartBoxes(part: DeskLayoutPart): Box3D[] {
  const matrix = new THREE.Matrix4().compose(
    part.position,
    part.quaternion,
    new THREE.Vector3(1, 1, 1),
  );
  return part.boxes.map((box) => {
    const bounds = new THREE.Box3(
      new THREE.Vector3(box.cx - box.w / 2, box.cy - box.h / 2, box.cz - box.d / 2),
      new THREE.Vector3(box.cx + box.w / 2, box.cy + box.h / 2, box.cz + box.d / 2),
    ).applyMatrix4(matrix);
    return {
      minX: bounds.min.x, maxX: bounds.max.x,
      minY: bounds.min.y, maxY: bounds.max.y,
      minZ: bounds.min.z, maxZ: bounds.max.z,
    };
  });
}

const rotations = [
  new THREE.Quaternion(),
  ...(['x', 'z'] as const).flatMap((axis) => [1, -1, 2].map((step) =>
    new THREE.Quaternion().setFromAxisAngle(
      axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1),
      step * Math.PI / 2,
    )
  )),
];

/** Place a rigid desk assembly near its preferred anchor without intersecting occupied boxes. */
export function arrangeDeskAssembly(
  parts: DeskLayoutPart[],
  preferred: THREE.Vector3,
  deskY: number,
  occupied: Box3D[],
  bounds: DeskBounds,
  resolvePreferred?: (anchorBounds: DeskBounds, rotation: THREE.Quaternion, y: number) => THREE.Vector3 | null,
): { position: THREE.Vector3; rotation: THREE.Quaternion; boxes: Box3D[] } {
  if (!parts.length || parts.some((part) => !part.boxes.length)) {
    throw new Error('Cannot arrange a desk assembly without collision boxes');
  }
  const root = parts[0].position;
  const candidates = rotations.map((rotation) => {
    const transformed = parts.map((part) => ({
      ...part,
      position: part.position.clone().sub(root).applyQuaternion(rotation),
      quaternion: rotation.clone().multiply(part.quaternion),
    }));
    const all = transformed.flatMap(deskPartBoxes);
    const rootBoxes = deskPartBoxes(transformed[0]);
    const minY = Math.min(...all.map((box) => box.minY));
    const rootMinY = Math.min(...rootBoxes.map((box) => box.minY));
    return { rotation, boxes: all, minY, overhang: rootMinY - minY };
  });
  const minimumOverhang = Math.min(...candidates.map((candidate) => candidate.overhang));
  const allowed = candidates.filter((item) => item.overhang <= minimumOverhang + 0.015);
  for (const withinBounds of [true, false]) {
    let closest: ReturnType<typeof searchDeskCandidate> = null;
    for (const candidate of allowed) {
      const next = searchDeskCandidate(candidate, withinBounds, preferred, deskY, occupied, bounds, resolvePreferred);
      if (next && (!closest || next.distance < closest.distance)) closest = next;
      if (closest?.distance === 0) return closest.result;
    }
    if (closest) return closest.result;
  }
  throw new Error('Could not find room for a desk assembly');
}

function searchDeskCandidate(
  candidate: { rotation: THREE.Quaternion; boxes: Box3D[]; minY: number },
  withinBounds: boolean,
  preferred: THREE.Vector3,
  deskY: number,
  occupied: Box3D[],
  bounds: DeskBounds,
  resolvePreferred?: (anchorBounds: DeskBounds, rotation: THREE.Quaternion, y: number) => THREE.Vector3 | null,
) {
  const y = deskY + 0.004 - candidate.minY;
  const anchorBounds: DeskBounds = {
    minX: bounds.minX - Math.min(...candidate.boxes.map((box) => box.minX)),
    maxX: bounds.maxX - Math.max(...candidate.boxes.map((box) => box.maxX)),
    minZ: bounds.minZ - Math.min(...candidate.boxes.map((box) => box.minZ)),
    maxZ: bounds.maxZ - Math.max(...candidate.boxes.map((box) => box.maxZ)),
  };
  const fits = anchorBounds.minX <= anchorBounds.maxX && anchorBounds.minZ <= anchorBounds.maxZ;
  if (withinBounds && !fits) return null;
  const resolved = fits ? resolvePreferred?.(anchorBounds, candidate.rotation, y) : null;
  const startX = THREE.MathUtils.clamp(resolved?.x ?? preferred.x, fits ? anchorBounds.minX : bounds.minX, fits ? anchorBounds.maxX : bounds.maxX);
  const startZ = THREE.MathUtils.clamp(resolved?.z ?? preferred.z, fits ? anchorBounds.minZ : bounds.minZ, fits ? anchorBounds.maxZ : bounds.maxZ);
  const place = (x: number, z: number) => candidate.boxes.map((box) => ({
    minX: box.minX + x, maxX: box.maxX + x,
    minY: box.minY + y, maxY: box.maxY + y,
    minZ: box.minZ + z, maxZ: box.maxZ + z,
  }));
  const tryPosition = (x: number, z: number) => {
    const boxes = place(x, z);
    if (!boxes.some((box) => occupied.some((other) => boxesIntersect(box, other, 0)))) {
      return { position: new THREE.Vector3(x, y, z), rotation: candidate.rotation, boxes };
    }
    return null;
  };
  const ranked = (result: ReturnType<typeof tryPosition>) => result && ({
    result,
    distance: (result.position.x - startX) ** 2 + (result.position.z - startZ) ** 2,
  });
  const searchGrid = (withinBounds: boolean) => {
    const initial = tryPosition(startX, startZ);
    if (initial) return initial;
    let best: ReturnType<typeof tryPosition> = null;
    let bestDistanceSquared = Infinity;
    let bestMinorOffset = Infinity;
    const maxRing = withinBounds
      ? Math.min(200, Math.ceil(Math.max(
          startX - anchorBounds.minX, anchorBounds.maxX - startX,
          startZ - anchorBounds.minZ, anchorBounds.maxZ - startZ,
        ) / 0.3))
      : 200;
    for (let ring = 1; ring <= maxRing; ring++) {
      if (ring * ring > bestDistanceSquared) break;
      for (let step = -ring; step <= ring; step++) {
        for (const [dx, dz] of [[step, -ring], [step, ring], [-ring, step], [ring, step]]) {
          const x = startX + dx * 0.3;
          const z = startZ + dz * 0.3;
          if (withinBounds && (x < anchorBounds.minX || x > anchorBounds.maxX ||
              z < anchorBounds.minZ || z > anchorBounds.maxZ)) continue;
          const distanceSquared = dx * dx + dz * dz;
          const minorOffset = Math.min(Math.abs(dx), Math.abs(dz));
          if (distanceSquared > bestDistanceSquared ||
              (distanceSquared === bestDistanceSquared && minorOffset >= bestMinorOffset)) continue;
          const result = tryPosition(x, z);
          if (result) {
            best = result;
            bestDistanceSquared = distanceSquared;
            bestMinorOffset = minorOffset;
          }
        }
      }
    }
    return best;
  };
  if (withinBounds) {
    const bounded = searchGrid(true);
    if (bounded && bounded.position.x === startX && bounded.position.z === startZ) return ranked(bounded);

    // Collision edges preserve straight moves at the boundary and reveal gaps narrower than the grid.
    const xs = new Set([startX, anchorBounds.minX, anchorBounds.maxX]);
    const zs = new Set([startZ, anchorBounds.minZ, anchorBounds.maxZ]);
    for (const box of candidate.boxes) {
      for (const other of occupied) {
        if (box.minY + y >= other.maxY || box.maxY + y <= other.minY) continue;
        const left = other.minX - box.maxX;
        const right = other.maxX - box.minX;
        const near = other.minZ - box.maxZ;
        const far = other.maxZ - box.minZ;
        for (const x of [left, left - 1e-7, right, right + 1e-7]) {
          if (x >= anchorBounds.minX && x <= anchorBounds.maxX) xs.add(x);
        }
        for (const z of [near, near - 1e-7, far, far + 1e-7]) {
          if (z >= anchorBounds.minZ && z <= anchorBounds.maxZ) zs.add(z);
        }
      }
    }
    let closest = bounded;
    let distance = bounded
      ? (bounded.position.x - startX) ** 2 + (bounded.position.z - startZ) ** 2
      : Infinity;
    const consider = (x: number, z: number) => {
      const nextDistance = (x - startX) ** 2 + (z - startZ) ** 2;
      if (nextDistance >= distance) return;
      const result = tryPosition(x, z);
      if (result) { closest = result; distance = nextDistance; }
    };
    for (const x of xs) consider(x, startZ);
    for (const z of zs) consider(startX, z);
    const sortedX = [...xs].sort((a, b) => Math.abs(a - startX) - Math.abs(b - startX));
    const sortedZ = [...zs].sort((a, b) => Math.abs(a - startZ) - Math.abs(b - startZ));
    for (const x of sortedX) {
      const dxSquared = (x - startX) ** 2;
      if (dxSquared >= distance) break;
      for (const z of sortedZ) {
        if (dxSquared + (z - startZ) ** 2 >= distance) break;
        consider(x, z);
      }
    }
    return ranked(closest);
  }
  return ranked(searchGrid(false));
}
