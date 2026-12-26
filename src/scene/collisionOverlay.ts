import * as THREE from 'three';
import {
  DESK_SURFACE_OBSTACLE_ID,
  getAllStripObstacles,
  getCableLocalBox,
} from '../core/collision';
import type {
  AdapterDefinition,
  Box3D,
  LocalBox,
  PlugVariant,
  PowerStripDefinition,
} from '../core/types';

const COLOR_PLUG_BODY = 0x06b6d4;
const COLOR_PLUG_CABLE = 0xf97316;
const COLOR_ADAPTER = 0x10b981;
const COLOR_OBSTACLE = 0xef4444;
const COLOR_STRIP_ENV = 0x64748b;

const noopRaycast = (): void => {};

function addBoxMesh(
  parent: THREE.Group,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  color: number,
  fillOpacity: number,
  lineOpacity: number
): void {
  const geo = new THREE.BoxGeometry(w, h, d);
  const fillMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: fillOpacity,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, fillMat);
  mesh.position.set(cx, cy, cz);
  mesh.renderOrder = 30;
  mesh.raycast = noopRaycast;
  parent.add(mesh);

  const edgesGeo = new THREE.EdgesGeometry(geo);
  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: lineOpacity,
    depthWrite: false,
    depthTest: true,
  });
  const lines = new THREE.LineSegments(edgesGeo, lineMat);
  lines.position.set(cx, cy, cz);
  lines.renderOrder = 31;
  lines.raycast = noopRaycast;
  parent.add(lines);
}

function addLocalBox(parent: THREE.Group, box: LocalBox, color: number): void {
  if (box.collidable === false) return;
  addBoxMesh(parent, box.cx, box.cy, box.cz, box.w, box.h, box.d, color, 0.16, 0.92);
}

function addWorldBox(
  parent: THREE.Group,
  box: Box3D,
  color: number,
  fillOpacity: number,
  lineOpacity: number
): void {
  addBoxMesh(
    parent,
    (box.minX + box.maxX) / 2,
    (box.minY + box.maxY) / 2,
    (box.minZ + box.maxZ) / 2,
    box.maxX - box.minX,
    box.maxY - box.minY,
    box.maxZ - box.minZ,
    color,
    fillOpacity,
    lineOpacity
  );
}

/** Build a local-space collision overlay group for a plug variant (body + strain relief + solid cable). */
export function buildPlugCollisionOverlay(variant: PlugVariant): THREE.Group {
  const group = new THREE.Group();
  group.name = 'collision-overlay-plug';
  for (const box of variant.boxes) {
    addLocalBox(group, box, box.part === 'cable' ? COLOR_PLUG_CABLE : COLOR_PLUG_BODY);
  }
  const cableBox = getCableLocalBox(variant.cableExit);
  if (cableBox) {
    addLocalBox(group, cableBox, COLOR_PLUG_CABLE);
  }
  return group;
}

/** Build a local-space collision overlay group for an AC adapter. */
export function buildAdapterCollisionOverlay(adapter: AdapterDefinition): THREE.Group {
  const group = new THREE.Group();
  group.name = 'collision-overlay-adapter';
  for (const box of adapter.boxes) {
    addLocalBox(group, box, COLOR_ADAPTER);
  }
  return group;
}

/** Build a world-space collision overlay group for a power strip's body, supply cord, and obstacles. */
export function buildStripCollisionOverlay(strip: PowerStripDefinition): THREE.Group {
  const group = new THREE.Group();
  group.name = 'collision-overlay-strip';
  const explicitIds = new Set(strip.obstacles.map((o) => o.id));
  for (const obs of getAllStripObstacles(strip)) {
    if (obs.id === DESK_SURFACE_OBSTACLE_ID) continue;
    const isExplicit = explicitIds.has(obs.id);
    addWorldBox(
      group,
      obs.box,
      isExplicit ? COLOR_OBSTACLE : COLOR_STRIP_ENV,
      isExplicit ? 0.2 : 0.08,
      isExplicit ? 0.95 : 0.65
    );
  }
  return group;
}

/** Dispose all geometries and materials owned by a collision overlay group. */
export function disposeCollisionOverlayGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else {
        mat.dispose();
      }
    }
  });
}
