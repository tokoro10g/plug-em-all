import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getBoundedPointerPosition } from './deskPointer';

const bounds = { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };
const rect = { left: 20, top: 10, width: 600, height: 400 };
const height = 0.48;

function project(point: THREE.Vector3, camera: THREE.PerspectiveCamera): THREE.Vector2 {
  const p = point.clone().project(camera);
  return new THREE.Vector2(rect.left + (p.x + 1) * rect.width / 2, rect.top + (1 - p.y) * rect.height / 2);
}

function cameraAt(position: THREE.Vector3, target: THREE.Vector3): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(40, rect.width / rect.height, 0.1, 80);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
}

describe('bounded desk pointer', () => {
  it('tracks the pointer exactly when its ray hits the permitted area', () => {
    const camera = cameraAt(new THREE.Vector3(8, 6, 9), new THREE.Vector3());
    const original = new THREE.Vector3(1, height, -0.5);
    const pointer = project(original, camera);
    const result = getBoundedPointerPosition(camera, rect, pointer.x, pointer.y, height, bounds);
    expect(result).not.toBeNull();
    expect(result!.distanceTo(original)).toBeLessThan(1e-8);
  });

  it('chooses the nearest screen position when the pointer is above the horizon', () => {
    const camera = cameraAt(new THREE.Vector3(9, 1.4, 2), new THREE.Vector3(0, 0, 0));
    const pointer = new THREE.Vector2(310, 5);
    const result = getBoundedPointerPosition(camera, rect, pointer.x, pointer.y, height, bounds);
    expect(result).not.toBeNull();
    expect(result!.x).toBeGreaterThanOrEqual(bounds.minX - 1e-8);
    expect(result!.x).toBeLessThanOrEqual(bounds.maxX + 1e-8);
    expect(result!.z).toBeGreaterThanOrEqual(bounds.minZ - 1e-8);
    expect(result!.z).toBeLessThanOrEqual(bounds.maxZ + 1e-8);
    const distance = project(result!, camera).distanceTo(pointer);
    for (let i = 0; i <= 500; i++) {
      const t = i / 500;
      const x = THREE.MathUtils.lerp(bounds.minX, bounds.maxX, t);
      const z = THREE.MathUtils.lerp(bounds.minZ, bounds.maxZ, t);
      for (const point of [
        new THREE.Vector3(x, height, bounds.minZ), new THREE.Vector3(x, height, bounds.maxZ),
        new THREE.Vector3(bounds.minX, height, z), new THREE.Vector3(bounds.maxX, height, z),
      ]) {
        expect(distance).toBeLessThanOrEqual(project(point, camera).distanceTo(pointer) + 1e-6);
      }
    }
  });

  it('handles desk boundaries that cross behind the camera', () => {
    const camera = cameraAt(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 0, -1));
    const result = getBoundedPointerPosition(camera, rect, 5000, 200, height, bounds);
    expect(result).not.toBeNull();
    expect(Number.isFinite(result!.x) && Number.isFinite(result!.z)).toBe(true);
    expect(result!.x).toBeGreaterThanOrEqual(bounds.minX - 1e-8);
    expect(result!.x).toBeLessThanOrEqual(bounds.maxX + 1e-8);
    expect(result!.z).toBeGreaterThanOrEqual(bounds.minZ - 1e-8);
    expect(result!.z).toBeLessThanOrEqual(bounds.maxZ + 1e-8);
    expect(-result!.clone().applyMatrix4(camera.matrixWorldInverse).z).toBeGreaterThanOrEqual(camera.near - 1e-8);
  });
});
