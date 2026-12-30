import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  boxesIntersect, DESK_SURFACE_OBSTACLE_ID, getAllStripObstacles, getRestingGroundOffset,
  getSeatedAnchorOffset,
} from '../core/collision';
import { GameStateManager } from '../core/gameState';
import { buildSocketBaseOrientation, multiplyOrientation } from '../core/orientation';
import { STAGES } from '../core/stages';
import type { LocalBox } from '../core/types';
import { arrangeDeskAssembly, deskDeviceBoxes, deskPartBoxes, getDeskBounds, type DeskLayoutPart } from './deskLayout';
import { composeWorldQuat, getAdapterRestingQuat, RESTING_BLANK_SIDE_QUAT } from './restingPose';

const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const box = (w: number, h: number, d: number): LocalBox =>
  ({ cx: 0, cy: 0, cz: 0, w, h, d, part: 'body' });
const part = (x: number, y: number, z: number, shape: LocalBox): DeskLayoutPart => ({
  position: new THREE.Vector3(x, y, z),
  quaternion: new THREE.Quaternion(),
  boxes: [shape],
});

describe('desk arrangement', () => {
  it('moves a loose piece away from an obstacle while keeping it on the desk', () => {
    const obstacle = { minX: -0.5, maxX: 0.5, minY: 0, maxY: 1, minZ: -0.5, maxZ: 0.5 };
    const result = arrangeDeskAssembly([part(0, 0, 0, box(1, 1, 1))], new THREE.Vector3(), 0, [obstacle], bounds);
    expect(result.boxes.every((b) => !boxesIntersect(b, obstacle, 0))).toBe(true);
    expect(result.boxes[0].minY).toBeCloseTo(0.004);
    expect(result.position.length()).toBeGreaterThan(0.5);
  });

  it('moves straight away from a long strip instead of diagonally', () => {
    const strip = { minX: -10, maxX: 10, minY: 0, maxY: 1, minZ: -2, maxZ: 0.5 };
    const result = arrangeDeskAssembly([part(0, 0, 0, box(1, 1, 1))], new THREE.Vector3(), 0, [strip], bounds);
    expect(result.position.x).toBe(0);
    expect(result.position.z).toBeCloseTo(1);
    expect(result.boxes.every((b) => !boxesIntersect(b, strip, 0))).toBe(true);
  });

  it('checks later rings when a straight move is shorter than an earlier diagonal', () => {
    const obstacles = [
      { minX: -10, maxX: 1, minY: 0, maxY: 1, minZ: -0.7, maxZ: 0.7 },
      { minX: -0.7, maxX: 0.7, minY: 0, maxY: 1, minZ: -10, maxZ: 0.9 },
    ];
    const result = arrangeDeskAssembly([part(0, 0, 0, box(0.1, 0.1, 0.1))], new THREE.Vector3(), 0, obstacles, bounds);
    expect(result.position.x).toBe(0);
    expect(result.position.z).toBeCloseTo(0.95);
    expect(result.boxes.every((b) => obstacles.every((o) => !boxesIntersect(b, o, 0)))).toBe(true);
  });

  it('uses the nearest diagonal collision edges when straight paths are blocked', () => {
    const obstacles = [
      { minX: -0.1, maxX: 0.1, minY: 0, maxY: 1, minZ: -0.4, maxZ: 0.4 },
      { minX: -0.4, maxX: 0.4, minY: 0, maxY: 1, minZ: -0.1, maxZ: 0.1 },
    ];
    const result = arrangeDeskAssembly([part(0, 0, 0, box(0.1, 0.1, 0.1))], new THREE.Vector3(), 0, obstacles, bounds);
    expect(Math.abs(result.position.x)).toBeCloseTo(0.15);
    expect(Math.abs(result.position.z)).toBeCloseTo(0.15);
    expect(result.boxes.every((b) => obstacles.every((o) => !boxesIntersect(b, o, 0)))).toBe(true);
  });

  it('keeps a manual drop inside when only a narrow diagonal gap is clear', () => {
    const area = { minX: -0.21, maxX: 0.21, minZ: -0.21, maxZ: 0.21 };
    const obstacles = [
      { minX: -0.1, maxX: 0.1, minY: 0, maxY: 1, minZ: -0.4, maxZ: 0.4 },
      { minX: -0.4, maxX: 0.4, minY: 0, maxY: 1, minZ: -0.1, maxZ: 0.1 },
    ];
    const result = arrangeDeskAssembly(
      [part(0, 0, 0, box(0.1, 0.1, 0.1))], new THREE.Vector3(), 0, obstacles, area,
      () => new THREE.Vector3(),
    );
    expect(result.boxes.every((b) =>
      b.minX >= area.minX && b.maxX <= area.maxX && b.minZ >= area.minZ && b.maxZ <= area.maxZ &&
      obstacles.every((obstacle) => !boxesIntersect(b, obstacle, 0))
    )).toBe(true);
  });

  it('turns an assembly as a rigid unit rather than burying its child', () => {
    const parts = [part(0, 0, 0, box(1, 1, 1)), part(0, -1, 0, box(0.5, 1, 0.5))];
    const result = arrangeDeskAssembly(parts, new THREE.Vector3(), 0, [], bounds);
    expect(result.rotation.equals(new THREE.Quaternion())).toBe(false);
    expect(Math.min(...result.boxes.map((b) => b.minY))).toBeCloseTo(0.004);
    const root = parts[0].position.clone();
    const movedChild = {
      ...parts[1],
      position: parts[1].position.clone().sub(root).applyQuaternion(result.rotation).add(result.position),
      quaternion: result.rotation.clone().multiply(parts[1].quaternion),
    };
    expect(deskPartBoxes(movedChild)[0].minY).toBeGreaterThanOrEqual(0.0039);
    expect(movedChild.position.distanceTo(result.position)).toBeCloseTo(1);
  });

  it.each([false, true])('tries other resting rotations before expanding (manual: %s)', (manual) => {
    const area = { minX: -1.5, maxX: 1.5, minZ: -0.6, maxZ: 0.6 };
    const parts = [part(0, 0, 0, box(1, 1, 1)), part(0, -1, 0, box(0.5, 1, 0.5))];
    const result = arrangeDeskAssembly(
      parts, new THREE.Vector3(), 0, [], area,
      manual ? () => new THREE.Vector3() : undefined,
    );
    expect(result.boxes.every((b) =>
      b.minX >= area.minX && b.maxX <= area.maxX && b.minZ >= area.minZ && b.maxZ <= area.maxZ
    )).toBe(true);
    expect(result.boxes[0].minY).toBeCloseTo(0.004);
  });

  it('chooses the nearest clear placement across allowed rotations', () => {
    const obstacle = { minX: -0.5, maxX: 10, minY: 0, maxY: 10, minZ: -10, maxZ: 10 };
    const result = arrangeDeskAssembly(
      [part(0, 0, 0, box(2, 0.4, 0.4))], new THREE.Vector3(), 0, [obstacle], bounds,
    );
    expect(result.rotation.equals(new THREE.Quaternion())).toBe(false);
    expect(result.position.x).toBeCloseTo(-0.7);
    expect(result.position.z).toBeCloseTo(0);
    expect(result.boxes.every((b) => !boxesIntersect(b, obstacle, 0))).toBe(true);
  });

  it('keeps an unobstructed preferred position and resting orientation', () => {
    const preferred = new THREE.Vector3(2, 0, -3);
    const result = arrangeDeskAssembly([part(0, 0, 0, box(1, 1, 1))], preferred, -1, [], bounds);
    expect(result.position.x).toBe(2);
    expect(result.position.z).toBe(-3);
    expect(result.rotation.equals(new THREE.Quaternion())).toBe(true);
    expect(result.boxes[0].minY).toBeCloseTo(-0.996);
  });

  it('clamps a manually requested position so the entire assembly stays inside', () => {
    const area = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
    const parts = [part(0, 0, 0, box(1, 1, 1)), part(1, 0, 0, box(1, 1, 1))];
    const result = arrangeDeskAssembly(parts, new THREE.Vector3(100, 0, -100), 0, [], area);
    expect(result.position.x).toBeCloseTo(0.5);
    expect(result.position.z).toBeCloseTo(-1.5);
    expect(result.boxes.every((b) =>
      b.minX >= area.minX && b.maxX <= area.maxX && b.minZ >= area.minZ && b.maxZ <= area.maxZ
    )).toBe(true);
  });

  it('resolves a preferred drop using the complete assembly footprint', () => {
    const area = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
    const parts = [part(0, 0, 0, box(1, 1, 1)), part(1, 0, 0, box(1, 1, 1))];
    let resolved = false;
    const result = arrangeDeskAssembly(parts, new THREE.Vector3(), 0, [], area, (anchorBounds, _rotation, y) => {
      resolved = true;
      expect(anchorBounds.maxX).toBeCloseTo(0.5);
      return new THREE.Vector3(anchorBounds.maxX, y, anchorBounds.minZ);
    });
    expect(resolved).toBe(true);
    expect(result.position.x).toBeCloseTo(0.5);
    expect(result.position.z).toBeCloseTo(-1.5);
    expect(result.boxes.every((b) =>
      b.minX >= area.minX && b.maxX <= area.maxX && b.minZ >= area.minZ && b.maxZ <= area.maxZ
    )).toBe(true);
  });

  it('searches inside the area before expanding to avoid an obstacle', () => {
    const area = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
    const obstacle = { minX: 0.5, maxX: 2, minY: 0, maxY: 1, minZ: -2, maxZ: 2 };
    const result = arrangeDeskAssembly([part(0, 0, 0, box(0.4, 0.4, 0.4))], new THREE.Vector3(5, 0, 0), 0, [obstacle], area);
    expect(result.boxes[0].maxX).toBeLessThanOrEqual(area.maxX);
    expect(result.boxes.every((b) => !boxesIntersect(b, obstacle, 0))).toBe(true);
  });

  it('can move straight to an in-bounds collision edge between grid points', () => {
    const area = { minX: -3, maxX: 3, minZ: -3, maxZ: 1.65 };
    const strip = { minX: -1.25, maxX: 1.25, minY: 0, maxY: 1, minZ: -2, maxZ: 0.5 };
    const result = arrangeDeskAssembly([part(0, 0, 0, box(1, 1, 1))], new THREE.Vector3(), 0, [strip], area);
    expect(result.position.x).toBeCloseTo(0);
    expect(result.position.z).toBeCloseTo(1);
    expect(result.boxes[0].maxZ).toBeLessThanOrEqual(area.maxZ);
    expect(result.boxes.every((b) => !boxesIntersect(b, strip, 0))).toBe(true);
  });

  it('uses a clear gap narrower than the grid before expanding', () => {
    const area = { minX: -1, maxX: 1, minZ: -0.3, maxZ: 0.3 };
    const obstacles = [
      { minX: -1, maxX: 0.11, minY: 0, maxY: 1, minZ: -1, maxZ: 1 },
      { minX: 0.29, maxX: 1, minY: 0, maxY: 1, minZ: -1, maxZ: 1 },
    ];
    const result = arrangeDeskAssembly([part(0, 0, 0, box(0.1, 0.1, 0.1))], new THREE.Vector3(), 0, obstacles, area);
    expect(result.boxes[0].minX).toBeGreaterThanOrEqual(area.minX);
    expect(result.boxes[0].maxX).toBeLessThanOrEqual(area.maxX);
    expect(result.boxes.every((b) => obstacles.every((o) => !boxesIntersect(b, o, 0)))).toBe(true);
  });

  it.each([false, true])('expands when no clear position fits (manual: %s)', (manual) => {
    const area = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
    const obstacle = { minX: -1, maxX: 1, minY: 0, maxY: 1, minZ: -1, maxZ: 1 };
    const result = arrangeDeskAssembly(
      [part(0, 0, 0, box(0.4, 0.4, 0.4))], new THREE.Vector3(), 0, [obstacle], area,
      manual ? () => new THREE.Vector3() : undefined,
    );
    expect(result.boxes.every((b) => !boxesIntersect(b, obstacle, 0))).toBe(true);
    expect(result.boxes.some((b) =>
      b.minX < area.minX || b.maxX > area.maxX || b.minZ < area.minZ || b.maxZ > area.maxZ
    )).toBe(true);
  });

  it('sizes the normal area around the stage strip and starting parts', () => {
    const stage = STAGES.find((item) => item.id === 'stage-4')!;
    const area = getDeskBounds(stage);
    expect(area.minZ).toBeLessThan(stage.strip.centerZ - stage.strip.depth / 2);
    expect(area.maxZ).toBeGreaterThan(stage.strip.centerZ + stage.strip.depth / 2);
    for (const item of [...stage.adapters, ...stage.devices]) {
      expect(item.homePosition.x).toBeGreaterThan(area.minX);
      expect(item.homePosition.x).toBeLessThan(area.maxX);
      expect(item.homePosition.z).toBeGreaterThan(area.minZ);
      expect(item.homePosition.z).toBeLessThan(area.maxZ);
    }
  });

  it('keeps the Stage 4 grounded-plug assembly clear without moving sideways', () => {
    const stage = STAGES.find((item) => item.id === 'stage-4')!;
    const game = new GameStateManager(stage);
    expect(game.placeDeviceOnAdapter('monitor', 'conv-3p', 'ac-3p')).toBe(true);
    const snapshot = game.getSnapshot();
    const adapter = game.getAdapter('conv-3p')!;
    const device = game.getDevice('monitor')!;
    const port = adapter.ports[0];
    const adapterState = snapshot.adapters[adapter.id];
    const deviceState = snapshot.placements[device.id];
    const variant = device.variants[deviceState.mode]!;
    const prefix = getAdapterRestingQuat(adapter.ports);
    const rootQuat = composeWorldQuat(adapterState.orientation, prefix);
    const rootPos = new THREE.Vector3(
      adapter.homePosition.x,
      adapter.homePosition.y + 0.004 + getRestingGroundOffset(
        adapter.boxes, adapterState.orientation, prefix === RESTING_BLANK_SIDE_QUAT ? 'x' : 'z',
      ),
      adapter.homePosition.z,
    );
    const offset = getSeatedAnchorOffset(
      port.type, port.supports3Pin,
      multiplyOrientation(adapterState.orientation, buildSocketBaseOrientation(port.normal, port.baseRotation)),
      variant.pinType,
    );
    const childPos = new THREE.Vector3(port.localOffset.x, port.localOffset.y, port.localOffset.z)
      .applyQuaternion(rootQuat).add(rootPos)
      .add(new THREE.Vector3(offset.x, offset.y, offset.z).applyQuaternion(prefix));
    const pins: LocalBox = { cx: 0, cy: -0.17, cz: 0, w: 0.35, h: 0.34, d: 0.35, part: 'accent' };
    const parts = [
      { position: rootPos, quaternion: rootQuat, boxes: [...adapter.boxes, pins] },
      { position: childPos, quaternion: composeWorldQuat(deviceState.orientation, prefix), boxes: deskDeviceBoxes(variant, true) },
    ];
    const occupied = getAllStripObstacles(stage.strip)
      .filter((obstacle) => obstacle.id !== DESK_SURFACE_OBSTACLE_ID)
      .map((obstacle) => obstacle.box);
    const area = getDeskBounds(stage);
    const result = arrangeDeskAssembly(parts, rootPos, stage.strip.deskY!, occupied, area);
    expect(result.position.x).toBeCloseTo(rootPos.x);
    expect(result.position.z).toBeGreaterThanOrEqual(rootPos.z);
    expect(result.boxes.every((b) =>
      b.minX >= area.minX && b.maxX <= area.maxX && b.minZ >= area.minZ && b.maxZ <= area.maxZ &&
      occupied.every((obstacle) => !boxesIntersect(b, obstacle, 0))
    )).toBe(true);
  });
});
