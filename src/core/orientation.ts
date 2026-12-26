import * as THREE from 'three';
import type { Box3D, LocalBox, RotationStep, Vec3 } from './types';

/**
 * Exact 3x3 integer rotation matrix (row-major) from the 24-element 3D cube rotation group (det = +1).
 * Entries are strictly -1, 0, or 1 — zero floating-point drift and zero gimbal lock!
 */
export type Orientation3D = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
];

export type CardinalAxis = 'x' | 'y' | 'z';

export const ORIENTATION_IDENTITY: Orientation3D = [
  1, 0, 0,
  0, 1, 0,
  0, 0, 1,
];

/** Exact +90° (ccw = +1) or -90° (ccw = -1) right-handed rotation around a world cardinal axis. */
export function axisRotation90(axis: CardinalAxis, dir: 1 | -1): Orientation3D {
  const s = dir; // sin(±90°) = ±1, cos(±90°) = 0
  switch (axis) {
    case 'x':
      return [
        1, 0, 0,
        0, 0, -s,
        0, s, 0,
      ];
    case 'y':
      return [
        0, 0, s,
        0, 1, 0,
        -s, 0, 0,
      ];
    case 'z':
      return [
        0, -s, 0,
        s, 0, 0,
        0, 0, 1,
      ];
  }
}

/** Multiply two 3x3 integer rotation matrices: returns A * B. */
export function multiplyOrientation(a: Orientation3D, b: Orientation3D): Orientation3D {
  const out: number[] = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        a[r * 3 + 0] * b[0 * 3 + c] +
        a[r * 3 + 1] * b[1 * 3 + c] +
        a[r * 3 + 2] * b[2 * 3 + c];
    }
  }
  return out as unknown as Orientation3D;
}

/** Transpose (= exact inverse) of an orthogonal 3x3 integer rotation matrix. */
export function transposeOrientation(m: Orientation3D): Orientation3D {
  return [
    m[0], m[3], m[6],
    m[1], m[4], m[7],
    m[2], m[5], m[8],
  ];
}

/** Build the reference Orientation3D of a socket/port given its outward normal and 90° baseRotation. */
export function buildSocketBaseOrientation(
  normal: Vec3 = { x: 0, y: 1, z: 0 },
  baseRotation: RotationStep = 0
): Orientation3D {
  const aligned = alignOrientationToNormal(ORIENTATION_IDENTITY, normal);
  return multiplyOrientation(aligned, orientationFromYStep(baseRotation));
}

/** Rotate `current` by ±90° around the given outward cardinal normal (for spinning a plug in-socket). */
export function rotateOrientationAroundNormal(
  current: Orientation3D,
  normal: Vec3 = { x: 0, y: 1, z: 0 },
  dir: 1 | -1 = -1
): Orientation3D {
  if (normal.x !== 0) {
    return rotateOrientationWorld(current, 'x', (normal.x > 0 ? dir : -dir) as 1 | -1);
  }
  if (normal.z !== 0) {
    return rotateOrientationWorld(current, 'z', (normal.z > 0 ? dir : -dir) as 1 | -1);
  }
  return rotateOrientationWorld(current, 'y', (normal.y >= 0 ? dir : -dir) as 1 | -1);
}

/** Apply a world-space ±90° rotation around a cardinal axis to an existing Orientation3D. */
export function rotateOrientationWorld(
  current: Orientation3D,
  axis: CardinalAxis,
  dir: 1 | -1
): Orientation3D {
  return multiplyOrientation(axisRotation90(axis, dir), current);
}

/** Build an upright Orientation3D rotated clockwise by `step * 90°` around world Y. */
export function orientationFromYStep(step: RotationStep): Orientation3D {
  let m: Orientation3D = ORIENTATION_IDENTITY;
  for (let i = 0; i < step; i++) {
    // Clockwise looking down from +Y is -90° around +Y
    m = rotateOrientationWorld(m, 'y', -1);
  }
  return m;
}

/** Transform a 3D vector by Orientation3D. */
export function applyOrientation(m: Orientation3D, v: Vec3): Vec3 {
  return {
    x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
    y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
    z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
  };
}

/** Transform a LocalBox into an exact world-space 3D AABB under any of the 24 cube orientations. */
export function localBoxToWorldBox3D(
  local: LocalBox,
  anchor: Vec3,
  orientation: Orientation3D
): Box3D {
  const c = applyOrientation(orientation, { x: local.cx, y: local.cy, z: local.cz });
  // Because orientation is a signed permutation matrix, rotated extents are |M| * (w, h, d)!
  const rw = Math.abs(orientation[0]) * local.w + Math.abs(orientation[1]) * local.h + Math.abs(orientation[2]) * local.d;
  const rh = Math.abs(orientation[3]) * local.w + Math.abs(orientation[4]) * local.h + Math.abs(orientation[5]) * local.d;
  const rd = Math.abs(orientation[6]) * local.w + Math.abs(orientation[7]) * local.h + Math.abs(orientation[8]) * local.d;

  const wx = anchor.x + c.x;
  const wy = anchor.y + c.y;
  const wz = anchor.z + c.z;

  return {
    minX: wx - rw / 2,
    maxX: wx + rw / 2,
    minY: wy - rh / 2,
    maxY: wy + rh / 2,
    minZ: wz - rd / 2,
    maxZ: wz + rd / 2,
  };
}

/** Extract the world-space direction of plug-local +X, +Y (body up), and +Z (ground-pin side). */
export function getOrientationAxes(m: Orientation3D): { right: Vec3; up: Vec3; front: Vec3 } {
  return {
    right: { x: m[0], y: m[3], z: m[6] },
    up: { x: m[1], y: m[4], z: m[7] },
    front: { x: m[2], y: m[5], z: m[8] },
  };
}

export function vec3Equal(a: Vec3, b: Vec3): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

export function orientationsEqual(a: Orientation3D, b: Orientation3D): boolean {
  for (let i = 0; i < 9; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Rotate `current` by the shortest 90°/180° step so its plug-up axis (`local +Y`)
 * matches `targetNormal` (e.g. `{0, 1, 0}` for top sockets, `{0, 0, ±1}` for side sockets).
 * If already aligned, returns `current` unchanged.
 */
export function alignOrientationToNormal(
  current: Orientation3D,
  targetNormal: Vec3 = { x: 0, y: 1, z: 0 }
): Orientation3D {
  const axes = getOrientationAxes(current);
  if (vec3Equal(axes.up, targetNormal)) return current;

  // Cross product (axes.up x targetNormal) gives the exact world axis for a +90° alignment!
  const cx = axes.up.y * targetNormal.z - axes.up.z * targetNormal.y;
  const cy = axes.up.z * targetNormal.x - axes.up.x * targetNormal.z;
  const cz = axes.up.x * targetNormal.y - axes.up.y * targetNormal.x;

  if (cx !== 0) return rotateOrientationWorld(current, 'x', cx > 0 ? 1 : -1);
  if (cy !== 0) return rotateOrientationWorld(current, 'y', cy > 0 ? 1 : -1);
  if (cz !== 0) return rotateOrientationWorld(current, 'z', cz > 0 ? 1 : -1);

  // Opposite normal (180° flip needed): rotate 180° around an orthogonal cardinal axis
  const flipAxis: CardinalAxis = targetNormal.x === 0 ? 'x' : 'z';
  return rotateOrientationWorld(rotateOrientationWorld(current, flipAxis, 1), flipAxis, 1);
}

/** Convert exact integer Orientation3D to a Three.js Quaternion for smooth slerp rendering. */
export function orientationToQuaternion(m: Orientation3D, out = new THREE.Quaternion()): THREE.Quaternion {
  const mat4 = new THREE.Matrix4().set(
    m[0], m[1], m[2], 0,
    m[3], m[4], m[5], 0,
    m[6], m[7], m[8], 0,
    0, 0, 0, 1
  );
  return out.setFromRotationMatrix(mat4);
}


