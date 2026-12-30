import * as THREE from 'three';
import type { DeskBounds } from './deskLayout';

interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Project the pointer onto a bounded horizontal plane, choosing the closest visible screen point. */
export function getBoundedPointerPosition(
  camera: THREE.PerspectiveCamera,
  rect: ViewportRect,
  clientX: number,
  clientY: number,
  y: number,
  bounds: DeskBounds,
): THREE.Vector3 | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  camera.updateMatrixWorld();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  const depth = (point: THREE.Vector3): number => -point.clone().applyMatrix4(camera.matrixWorldInverse).z;
  if (hit && hit.x >= bounds.minX && hit.x <= bounds.maxX &&
      hit.z >= bounds.minZ && hit.z <= bounds.maxZ &&
      depth(hit) >= camera.near && depth(hit) <= camera.far) {
    return hit;
  }

  let polygon = [
    new THREE.Vector3(bounds.minX, y, bounds.minZ),
    new THREE.Vector3(bounds.maxX, y, bounds.minZ),
    new THREE.Vector3(bounds.maxX, y, bounds.maxZ),
    new THREE.Vector3(bounds.minX, y, bounds.maxZ),
  ];
  const clip = (limit: number, keepGreater: boolean): void => {
    const result: THREE.Vector3[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const da = depth(a) - limit;
      const db = depth(b) - limit;
      const aInside = keepGreater ? da >= 0 : da <= 0;
      const bInside = keepGreater ? db >= 0 : db <= 0;
      if (aInside) result.push(a);
      if (aInside !== bInside) result.push(a.clone().lerp(b, da / (da - db)));
    }
    polygon = result;
  };
  clip(camera.near, true);
  clip(camera.far, false);
  if (!polygon.length) return null;

  let closest: THREE.Vector3 | null = null;
  let closestDistance = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const pa = a.clone().project(camera);
    const pb = b.clone().project(camera);
    const ax = rect.left + (pa.x + 1) * rect.width / 2;
    const ay = rect.top + (1 - pa.y) * rect.height / 2;
    const bx = rect.left + (pb.x + 1) * rect.width / 2;
    const by = rect.top + (1 - pb.y) * rect.height / 2;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : THREE.MathUtils.clamp(((clientX - ax) * dx + (clientY - ay) * dy) / lengthSq, 0, 1);
    const distance = (clientX - ax - t * dx) ** 2 + (clientY - ay - t * dy) ** 2;
    if (distance < closestDistance) {
      const da = depth(a);
      const db = depth(b);
      // Perspective projection is not linear in world-space distance.
      const worldT = (t * da) / ((1 - t) * db + t * da);
      closest = a.clone().lerp(b, worldT);
      closestDistance = distance;
    }
  }
  return closest;
}
