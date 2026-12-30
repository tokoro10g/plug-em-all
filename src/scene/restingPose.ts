import * as THREE from 'three';
import { getAdapterRestingDownAxis } from '../core/collision';
import { orientationToQuaternion, type Orientation3D } from '../core/orientation';
import type { AdapterDefinition, AdapterPlacementState } from '../core/types';

export const RESTING_SIDEWAYS_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-Math.PI / 2, 0, 0, 'XYZ')
);

/** Lays blank -X face flat on the desk for adapters whose side ports are on ±Z (e.g. 3-way triple taps). */
export const RESTING_BLANK_SIDE_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(0, 0, Math.PI / 2, 'XYZ')
);

/** Choose the desk resting rotation for an adapter so side-facing ports stay visible above the floor. */
export function getAdapterRestingQuat(
  ports: { normal?: { x: number; y: number; z: number } }[]
): THREE.Quaternion {
  return getAdapterRestingDownAxis(ports) === 'x'
    ? RESTING_BLANK_SIDE_QUAT
    : RESTING_SIDEWAYS_QUAT;
}

/** Single source of truth for combining an optional desk-resting prefix quaternion with a logical 3D orientation. */
export function composeWorldQuat(ori: Orientation3D, prefixQuat?: THREE.Quaternion): THREE.Quaternion {
  const q = orientationToQuaternion(ori);
  return prefixQuat ? prefixQuat.clone().multiply(q) : q;
}

/** Walk a hosted adapter chain up to its root ancestor and return that root's desk-resting quaternion. */
export function resolveRootRestingQuat(
  adapterId: string,
  adapters: Record<string, AdapterPlacementState>,
  getAdapter: (id: string) => AdapterDefinition | undefined,
  deskRotations?: ReadonlyMap<string, THREE.Quaternion>
): THREE.Quaternion {
  let curr: string | null = adapterId;
  let rootId = adapterId;
  const visited = new Set<string>();
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    rootId = curr;
    const st: AdapterPlacementState | undefined = adapters[curr];
    if (!st || !st.hostAdapterId || st.socketId) break;
    curr = st.hostAdapterId;
  }
  const rootAd = getAdapter(rootId);
  const base = rootAd ? getAdapterRestingQuat(rootAd.ports) : RESTING_SIDEWAYS_QUAT;
  return deskRotations?.get(rootId)?.clone().multiply(base) ?? base;
}
