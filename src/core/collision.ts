import {
  applyOrientation,
  buildSocketBaseOrientation,
  localBoxToWorldBox3D,
  multiplyOrientation,
  ORIENTATION_IDENTITY,
  rotateOrientationWorld,
  type Orientation3D,
} from './orientation';
import type {
  AdapterDefinition,
  AdapterPortDefinition,
  Box3D,
  CableExit,
  DeviceDefinition,
  DevicePlacementState,
  LocalBox,
  ObstacleBox,
  PinType,
  PlugVariant,
  PortType,
  PowerStripDefinition,
  RotationStep,
  SocketDefinition,
  Vec3,
} from './types';

/** Small tolerance so exact face-touching does not trigger false overlap. */
export const COLLISION_EPSILON = 0.015;

/** Implicit obstacle IDs generated for the power strip housing, supply cord, and desk/floor plane. */
export const STRIP_BODY_OBSTACLE_ID = '__strip-body__';
export const STRIP_CORD_OBSTACLE_ID = '__strip-cord__';
export const DESK_SURFACE_OBSTACLE_ID = '__desk-surface__';

/** Built-in switch obstacle IDs generated across stages and daily strips. */
const BUILTIN_SWITCH_OBSTACLE_IDS = new Set([
  'power-switch',
  'center-switch',
  'cube-switch',
]);

/** Return true if the obstacle ID is one of the built-in power strip switches. */
export function isSwitchObstacleId(obstacleId: string | undefined): boolean {
  return obstacleId !== undefined && BUILTIN_SWITCH_OBSTACLE_IDS.has(obstacleId);
}

/** Local Z offset of the two vertical AC blade slots inside grounded 3-pin NEMA 5-15R sockets. */
export const AC_3PIN_BLADE_SLOT_Z = -0.06;

const DEFAULT_CABLE_SOLID_LENGTH = 1.6;
const DEFAULT_CABLE_FADE_LENGTH = 0.75;
const DEFAULT_CABLE_RADIUS = 0.055;

/** Resolve the solid (opaque) and fade lengths of a cable exit; both parts collide. */
export function resolveCableMetrics(cableExit: CableExit): {
  solidLength: number;
  fadeLength: number;
  radius: number;
  collidable: boolean;
} {
  const solidLength = cableExit.solidLength ?? cableExit.length ?? DEFAULT_CABLE_SOLID_LENGTH;
  const fadeLength = cableExit.fadeLength ?? DEFAULT_CABLE_FADE_LENGTH;
  const radius = cableExit.radius ?? DEFAULT_CABLE_RADIUS;
  const collidable = cableExit.collidable !== false && solidLength > 0.01;
  return { solidLength, fadeLength, radius, collidable };
}

/** Build the local-space axis-aligned box for a straight cable, including its faded tail. */
export function getCableLocalBox(cableExit: CableExit): LocalBox | null {
  const { solidLength, fadeLength, radius, collidable } = resolveCableMetrics(cableExit);
  if (!collidable) return null;
  const length = solidLength + fadeLength;

  const mag = Math.hypot(cableExit.dirX, cableExit.dirY, cableExit.dirZ);
  if (mag < 1e-6) return null;
  const dx = cableExit.dirX / mag;
  const dy = cableExit.dirY / mag;
  const dz = cableExit.dirZ / mag;

  const thickness = radius * 2;
  const w = Math.abs(dx) > 0.5 ? length : thickness;
  const h = Math.abs(dy) > 0.5 ? length : thickness;
  const d = Math.abs(dz) > 0.5 ? length : thickness;

  return {
    cx: cableExit.x + dx * (length / 2),
    cy: cableExit.y + dy * (length / 2),
    cz: cableExit.z + dz * (length / 2),
    w,
    h,
    d,
    part: 'cable',
    collidable: true,
  };
}

/** Get all collidable world-space 3D boxes (body + strain relief + solid cable segment) for a plug variant. */
export function getPlugWorldBoxes(
  variant: PlugVariant,
  anchor: Vec3,
  orientation: Orientation3D
): Box3D[] {
  const result: Box3D[] = [];
  for (const box of variant.boxes) {
    if (box.collidable === false) continue;
    result.push(localBoxToWorldBox3D(box, anchor, orientation));
  }
  const cableBox = getCableLocalBox(variant.cableExit);
  if (cableBox) {
    result.push(localBoxToWorldBox3D(cableBox, anchor, orientation));
  }
  return result;
}

/** Get collidable world-space boxes for an AC adapter brick at an anchor & 3D orientation. */
export function getAdapterWorldBoxes(
  adapter: AdapterDefinition,
  anchor: Vec3,
  orientation: Orientation3D
): Box3D[] {
  const result: Box3D[] = [];
  for (const box of adapter.boxes) {
    if (box.collidable === false) continue;
    result.push(localBoxToWorldBox3D(box, anchor, orientation));
  }
  return result;
}

/** Compute the world-space insertion point of a specific port on an adapter brick. */
export function getAdapterPortWorldAnchor(
  port: AdapterPortDefinition,
  brickAnchor: Vec3,
  brickOrientation: Orientation3D
): Vec3 {
  const off = applyOrientation(brickOrientation, port.localOffset);
  return {
    x: brickAnchor.x + off.x,
    y: brickAnchor.y + off.y,
    z: brickAnchor.z + off.z,
  };
}

/** Compute the world-space outward normal of a specific port on an adapter brick. */
export function getAdapterPortWorldNormal(
  port: AdapterPortDefinition,
  brickOrientation: Orientation3D
): Vec3 {
  return applyOrientation(brickOrientation, port.normal ?? { x: 0, y: 1, z: 0 });
}

/** Compute the exact reference Orientation3D expected by a specific port on an adapter brick. */
export function getAdapterPortExpectedOrientation(
  port: AdapterPortDefinition,
  brickOrientation: Orientation3D
): Orientation3D {
  const localPortBase = buildSocketBaseOrientation(
    port.normal ?? { x: 0, y: 1, z: 0 },
    port.baseRotation ?? 0
  );
  return multiplyOrientation(brickOrientation, localPortBase);
}

/**
 * Return implicit physical environment obstacles for a power strip:
 * 1. The power strip's own chassis body (prevents plugs/cables piercing into the strip housing).
 * 2. The desk tabletop surface (prevents downward-protruding plugs/cables penetrating the desk).
 */
export function getStripEnvironmentObstacles(strip: PowerStripDefinition): ObstacleBox[] {
  const deskY = strip.deskY ?? -strip.height;
  const endX = strip.centerX - strip.width / 2;
  const cordY = -strip.height * 0.55;
  const cordExitX = endX - 0.22;
  return [
    {
      id: STRIP_BODY_OBSTACLE_ID,
      label: 'Power strip body',
      box: {
        minX: strip.centerX - strip.width / 2,
        maxX: strip.centerX + strip.width / 2,
        minY: -strip.height,
        maxY: 0,
        minZ: strip.centerZ - strip.depth / 2,
        maxZ: strip.centerZ + strip.depth / 2,
      },
    },
    {
      // Strain-relief collar at -X end (matches powerStripBuilder.ts)
      id: STRIP_CORD_OBSTACLE_ID,
      label: 'Power cord',
      box: {
        minX: endX - 0.26,
        maxX: endX + 0.02,
        minY: cordY - 0.14,
        maxY: cordY + 0.14,
        minZ: strip.centerZ - 0.15,
        maxZ: strip.centerZ + 0.15,
      },
    },
    {
      // Solid supply cord shaft exiting -X end (matches powerStripBuilder.ts)
      id: STRIP_CORD_OBSTACLE_ID,
      label: 'Power cord',
      box: {
        minX: cordExitX - 1.0,
        maxX: cordExitX,
        minY: cordY - 0.095,
        maxY: cordY + 0.095,
        minZ: strip.centerZ - 0.095,
        maxZ: strip.centerZ + 0.095,
      },
    },
    {
      id: DESK_SURFACE_OBSTACLE_ID,
      label: 'Desk surface',
      box: {
        minX: -50,
        maxX: 50,
        minY: deskY - 10,
        maxY: deskY,
        minZ: -50,
        maxZ: 50,
      },
    },
  ];
}

/** Return ALL obstacles for a strip (explicit stage obstacles + strip body + desk surface). */
export function getAllStripObstacles(strip: PowerStripDefinition): ObstacleBox[] {
  return [...strip.obstacles, ...getStripEnvironmentObstacles(strip)];
}

/** Exact 3D AABB overlap test with epsilon shrink so touching edges do not collide. */
export function boxesIntersect(a: Box3D, b: Box3D, epsilon = COLLISION_EPSILON): boolean {
  return (
    a.minX < b.maxX - epsilon &&
    a.maxX > b.minX + epsilon &&
    a.minY < b.maxY - epsilon &&
    a.maxY > b.minY + epsilon &&
    a.minZ < b.maxZ - epsilon &&
    a.maxZ > b.minZ + epsilon
  );
}

/** Check if two rounded boxes overlap while ignoring empty air outside rounded edges on XZ/XY/YZ. */
function plugBoxesOverlap(a: Box3D, b: Box3D, epsilon = COLLISION_EPSILON): boolean {
  if (!boxesIntersect(a, b, epsilon)) return false;
  const r = 0.09;
  const twoR = 2 * r;
  const twoRSq = twoR * twoR;
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  if (ox < r && oz < r && (twoR - ox) ** 2 + (twoR - oz) ** 2 >= twoRSq) return false;
  if (ox < r && oy < r && (twoR - ox) ** 2 + (twoR - oy) ** 2 >= twoRSq) return false;
  if (oy < r && oz < r && (twoR - oy) ** 2 + (twoR - oz) ** 2 >= twoRSq) return false;
  return true;
}

/** Check if any box in list A intersects any box in list B. */
export function boxListsIntersect(
  listA: Box3D[],
  listB: Box3D[],
  epsilon = COLLISION_EPSILON
): boolean {
  for (const a of listA) {
    for (const b of listB) {
      if (plugBoxesOverlap(a, b, epsilon)) return true;
    }
  }
  return false;
}

/** Retrieve the active PlugVariant for a device mode. */
export function getActiveVariant(device: DeviceDefinition, mode: PortType): PlugVariant {
  const variant = device.variants[mode];
  if (!variant) {
    const fallback = device.variants[device.defaultMode];
    if (!fallback) {
      throw new Error(`Device ${device.id} has no variant for mode ${mode}`);
    }
    return fallback;
  }
  return variant;
}

/**
 * Starting rotation of a loose plug. L-shaped USB cables (horizontal +Z exit) always start at 0 so the
 * cable end points up on the desk, including in pre-generated stages that stored another value.
 */
export function getInitialRotation(variant: PlugVariant): RotationStep {
  const isLShapedUsb =
    (variant.pinType === 'usb-a' || variant.pinType === 'usb-c') && variant.cableExit.dirZ === 1;
  return isLShapedUsb ? 0 : variant.initialRotation ?? variant.allowedRotations[0] ?? 0;
}

/**
 * Return the world-space offset where a child plug/adapter actually seats inside a host socket/port.
 * On grounded 3-pin AC sockets (`supports3Pin !== false`), the two blade slots sit at local `z = -0.06`,
 * so a 2-pin plug (`ac-2pin`) shifts along the host socket's local -Z axis to line up with the slots.
 */
export function getSeatedAnchorOffset(
  hostType: PortType,
  hostSupports3Pin: boolean | undefined,
  hostBaseOrientation: Orientation3D,
  childPinType: PinType
): Vec3 {
  if (hostType === 'ac' && hostSupports3Pin !== false && childPinType === 'ac-2pin') {
    return applyOrientation(hostBaseOrientation, { x: 0, y: 0, z: AC_3PIN_BLADE_SLOT_Z });
  }
  return { x: 0, y: 0, z: 0 };
}

/** World-space seated anchor of a plug/adapter inside a power strip socket. */
export function getSocketSeatedAnchor(socket: SocketDefinition, childPinType: PinType): Vec3 {
  const baseOri = buildSocketBaseOrientation(
    socket.normal ?? { x: 0, y: 1, z: 0 },
    socket.baseRotation ?? 0
  );
  const off = getSeatedAnchorOffset(socket.type, socket.supports3Pin, baseOri, childPinType);
  return { x: socket.x + off.x, y: socket.y + off.y, z: socket.z + off.z };
}

/** World-space seated anchor of a plug/adapter inside an adapter's output port. */
export function getAdapterPortSeatedAnchor(
  port: AdapterPortDefinition,
  brickAnchor: Vec3,
  brickOrientation: Orientation3D,
  childPinType: PinType
): Vec3 {
  const baseAnchor = getAdapterPortWorldAnchor(port, brickAnchor, brickOrientation);
  const portOri = getAdapterPortExpectedOrientation(port, brickOrientation);
  const off = getSeatedAnchorOffset(port.type, port.supports3Pin, portOri, childPinType);
  return { x: baseAnchor.x + off.x, y: baseAnchor.y + off.y, z: baseAnchor.z + off.z };
}

/**
 * Decide which local axis points straight down (-Y) when an adapter rests flat on the desk:
 * - `'x'` (rotate Z +90°): ±Z-only side-port adapters (e.g. triple taps, ext-l, y-split) keep side ports visible.
 * - `'z'` (rotate X -90°): all other adapters/devices rest sideways on their -Z face.
 */
export function getAdapterRestingDownAxis(
  ports: { normal?: { x: number; y: number; z: number } }[]
): 'x' | 'z' {
  const hasZPort = ports.some((p) => Math.abs(p.normal?.z ?? 0) > 0.5);
  const hasXPort = ports.some((p) => Math.abs(p.normal?.x ?? 0) > 0.5);
  return hasZPort && !hasXPort ? 'x' : 'z';
}

/**
 * Return the exact 3D desk-resting orientation prefix for an unplugged root adapter
 * (matching `getAdapterRestingQuat` in `src/scene/restingPose.ts`).
 */
export function getAdapterRestingOrientation(
  ports: { normal?: { x: number; y: number; z: number } }[]
): Orientation3D {
  return getAdapterRestingDownAxis(ports) === 'x'
    ? rotateOrientationWorld(ORIENTATION_IDENTITY, 'z', 1)
    : rotateOrientationWorld(ORIENTATION_IDENTITY, 'x', -1);
}

/**
 * Compute an item's local X span `[minX, maxX]` when resting flat on the desk
 * matching `getAdapterRestingQuat()` / `getRestingGroundOffset()`.
 */
export function getRestingXSpan(
  boxes: LocalBox[],
  orientation: Orientation3D,
  downAxis: 'x' | 'z' = 'z'
): { minX: number; maxX: number } {
  const useAll = downAxis === 'x';
  const src = useAll ? boxes : boxes.filter((b) => b.part === 'body');
  const effective = src.length > 0 ? src : boxes;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const b of effective) {
    const wb = localBoxToWorldBox3D(b, { x: 0, y: 0, z: 0 }, orientation);
    const bMinX = useAll ? -wb.maxY : wb.minX;
    const bMaxX = useAll ? -wb.minY : wb.maxX;
    if (bMinX < minX) minX = bMinX;
    if (bMaxX > maxX) maxX = bMaxX;
  }
  // When lying on a blank side (rotate Z +90°), metallic prongs (local y = -0.34..0) protrude along +X.
  if (useAll && 0.34 > maxX) maxX = 0.34;
  return minX <= maxX ? { minX, maxX } : { minX: -0.35, maxX: 0.35 };
}

/**
 * Compute an adapter's resting X span including any child devices initially seated on its ports
 * (e.g. a USB charger with a cable pre-plugged into a side port).
 */
export function getCompositeAdapterRestingXSpan(
  adapter: AdapterDefinition,
  orientation: Orientation3D,
  devicesById: Map<string, DeviceDefinition>
): { minX: number; maxX: number } {
  const downAxis = getAdapterRestingDownAxis(adapter.ports);
  const identity: Orientation3D = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const combined: LocalBox[] = [...adapter.boxes];

  for (const port of adapter.ports) {
    if (!port.initialDeviceId) continue;
    const childDev = devicesById.get(port.initialDeviceId);
    if (!childDev) continue;
    const variant = getActiveVariant(childDev, port.type);
    const portAnchor = getAdapterPortSeatedAnchor(port, { x: 0, y: 0, z: 0 }, identity, variant.pinType);
    const portOri = getAdapterPortExpectedOrientation(port, identity);
    for (const box of variant.boxes) {
      if (box.collidable === false) continue;
      const wb = localBoxToWorldBox3D(box, portAnchor, portOri);
      combined.push({
        cx: (wb.minX + wb.maxX) / 2,
        cy: (wb.minY + wb.maxY) / 2,
        cz: (wb.minZ + wb.maxZ) / 2,
        w: wb.maxX - wb.minX,
        h: wb.maxY - wb.minY,
        d: wb.maxZ - wb.minZ,
        part: box.part,
      });
    }
  }

  return getRestingXSpan(combined, orientation, downAxis);
}

/**
 * Return the vertical offset needed so a sideways-resting part's lowest body face sits flush on the desk.
 * - `downAxis = 'z'` (`RESTING_SIDEWAYS_QUAT`, rotateX(-90°)): maps (x, y, z) -> (x, z, -y), so world minY = minZ.
 * - `downAxis = 'x'` (`RESTING_BLANK_SIDE_QUAT`, rotateZ(+90°)): maps (x, y, z) -> (-y, x, z), so world minY = minX.
 */
export function getRestingGroundOffset(
  boxes: LocalBox[],
  orientation: Orientation3D,
  downAxis: 'z' | 'x' = 'z'
): number {
  const source = boxes.filter((b) => b.collidable !== false);
  if (source.length === 0) return 0;
  let minCoord = Infinity;
  for (const box of source) {
    const wb = localBoxToWorldBox3D(box, { x: 0, y: 0, z: 0 }, orientation);
    const val = downAxis === 'x' ? wb.minX : wb.minZ;
    if (val < minCoord) minCoord = val;
  }
  return -minCoord;
}

/** Compute world-space collidable boxes for a device directly plugged into a strip socket. */
export function getPlacedDeviceBoxes(
  device: DeviceDefinition,
  placement: DevicePlacementState,
  socket: SocketDefinition
): Box3D[] {
  const variant = getActiveVariant(device, placement.mode);
  return getPlugWorldBoxes(
    variant,
    getSocketSeatedAnchor(socket, variant.pinType),
    placement.orientation
  );
}
