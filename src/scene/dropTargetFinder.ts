/** Pure drop-target selection logic (zero DOM / Three.js dependencies). */

export interface DropTargetResult {
  socketId: string | null;
  adapterId: string | null;
  portId: string | null;
}

export interface SocketCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface AdapterPortCandidate {
  adapterId: string;
  portId: string;
  x: number;
  y: number;
  z: number;
  normalY: number;
}

export interface DropTargetQuery {
  worldX: number;
  worldZ: number;
  deskY: number;
  useScreen: boolean;
  screenSnapRadius: number;
  xzSocketSnapRadius: number;
  xzAdapterSnapRadius: number;
  projectDist: (wx: number, wy: number, wz: number) => number;
  sockets: SocketCandidate[];
  adapterPorts: AdapterPortCandidate[];
}

/**
 * Selects the nearest valid strip socket or adapter port.
 * Uses camera-projected screen-space pixel distance when `useScreen` is true so
 * stacked multi-story towers never steal snaps from each other.
 */
export function selectNearestDropTarget(query: DropTargetQuery): DropTargetResult {
  let bestSocketId: string | null = null;
  let bestSocketDist = query.useScreen ? query.screenSnapRadius : query.xzSocketSnapRadius;

  for (const sock of query.sockets) {
    const dist = query.useScreen
      ? query.projectDist(sock.x, sock.y, sock.z)
      : Math.hypot(query.worldX - sock.x, query.worldZ - sock.z);
    if (dist < bestSocketDist) {
      bestSocketDist = dist;
      bestSocketId = sock.id;
    }
  }

  let bestAdapterId: string | null = null;
  let bestPortId: string | null = null;
  let bestAdapterDist = query.useScreen ? query.screenSnapRadius : query.xzAdapterSnapRadius;

  for (const port of query.adapterPorts) {
    // Skip hidden ports pointing straight down into the desk surface to prevent accidental buried snaps
    if (port.y < query.deskY + 0.08 && port.normalY < -0.5) continue;
    const dist = query.useScreen
      ? query.projectDist(port.x, port.y, port.z)
      : Math.hypot(query.worldX - port.x, query.worldZ - port.z);
    if (dist < bestAdapterDist) {
      bestAdapterDist = dist;
      bestAdapterId = port.adapterId;
      bestPortId = port.portId;
    }
  }

  if (bestAdapterId && bestPortId && (!bestSocketId || bestAdapterDist < bestSocketDist)) {
    return { socketId: null, adapterId: bestAdapterId, portId: bestPortId };
  }
  return { socketId: bestSocketId, adapterId: null, portId: null };
}
