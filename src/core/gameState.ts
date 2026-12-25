import {
  boxListsIntersect,
  boxesIntersect,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterPortSeatedAnchor,
  getAdapterPortWorldNormal,
  getAdapterWorldBoxes,
  getAllStripObstacles,
  getPlacedDeviceBoxes,
  getPlugWorldBoxes,
  getSocketSeatedAnchor,
} from './collision';
import {
  alignOrientationToNormal,
  buildSocketBaseOrientation,
  getOrientationAxes,
  multiplyOrientation,
  ORIENTATION_IDENTITY,
  orientationFromYStep,
  rotateOrientationAroundNormal,
  rotateOrientationWorld,
  transposeOrientation,
  vec3Equal,
  type CardinalAxis,
  type Orientation3D,
} from './orientation';
import type {
  AdapterDefinition,
  AdapterPlacementState,
  AdapterPortDefinition,
  BoardEvaluation,
  Box3D,
  ClearRank,
  DeviceDefinition,
  DeviceEvaluation,
  DevicePlacementState,
  IssueCode,
  PinType,
  SocketDefinition,
  StageDefinition,
  Vec3,
} from './types';

export interface AdapterEvaluation {
  adapterId: string;
  status: 'unplugged' | 'valid' | 'conflict' | 'wrong_orientation';
  collidingWith: string[];
  issueCode?: IssueCode;
  obstacleId?: string;
  reason?: string;
}

export interface ExtendedBoardEvaluation extends BoardEvaluation {
  adapters: Record<string, AdapterEvaluation>;
}

export interface GameSnapshot {
  stage: StageDefinition;
  placements: Record<string, DevicePlacementState>;
  adapters: Record<string, AdapterPlacementState>;
  selectedDeviceId: string | null;
  selectedAdapterId: string | null;
  evaluation: ExtendedBoardEvaluation;
  timerRunning: boolean;
  elapsedMs: number;
  moveCount: number;
  tapCount: number;
  dragCount: number;
  isCleared: boolean;
  clearTimeMs: number | null;
  rank: ClearRank | null;
  resetCount: number;
  interferenceEvents: number;
}

export type GameEvent =
  | { type: 'placed'; deviceId: string; socketId: string; valid: boolean; wrongOrientation?: boolean }
  | { type: 'placed_on_adapter'; deviceId: string; adapterId: string; portId: string; valid: boolean; wrongOrientation?: boolean }
  | { type: 'unplugged'; deviceId: string }
  | { type: 'rotated'; deviceId: string; orientation: Orientation3D; valid: boolean; wrongOrientation?: boolean }
  | { type: 'adapter_placed'; adapterId: string; socketId: string; valid: boolean }
  | { type: 'adapter_placed_on_adapter'; adapterId: string; hostAdapterId: string; hostPortId: string; valid: boolean }
  | { type: 'adapter_unplugged'; adapterId: string }
  | { type: 'adapter_rotated'; adapterId: string; orientation: Orientation3D; valid: boolean }
  | { type: 'selected'; deviceId: string | null; adapterId: string | null }
  | { type: 'reset' }
  | { type: 'cleared'; clearTimeMs: number; rank: ClearRank };

export interface SocketOccupant {
  id: string;
  kind: 'device' | 'adapter';
}

export interface ResolvedWorldPose {
  attached: boolean;
  rootSocketId: string | null;
  anchor: Vec3 | null;
  orientation: Orientation3D;
}

export class GameStateManager {
  private stage: StageDefinition;
  private placements: Record<string, DevicePlacementState> = {};
  private adapters: Record<string, AdapterPlacementState> = {};
  private selectedDeviceId: string | null = null;
  private selectedAdapterId: string | null = null;
  private timerRunning = false;
  private elapsedMs = 0;
  private moveCount = 0;
  private tapCount = 0;
  private dragCount = 0;
  private isCleared = false;
  private clearSuppressed = false;
  private clearTimeMs: number | null = null;
  private resetCount = 0;
  private interferenceEvents = 0;
  private listeners = new Set<(snapshot: GameSnapshot, event?: GameEvent) => void>();

  constructor(stage: StageDefinition) {
    this.stage = stage;
    this.initPlacements();
  }

  private initPlacements(): void {
    this.placements = {};
    this.adapters = {};

    const initialHostByDevice = new Map<string, { adapter: AdapterDefinition; port: AdapterPortDefinition }>();
    const initialHostByAdapter = new Map<string, { adapter: AdapterDefinition; port: AdapterPortDefinition }>();

    for (const ad of this.stage.adapters) {
      this.adapters[ad.id] = {
        adapterId: ad.id,
        orientation: orientationFromYStep(ad.initialRotation ?? 0),
        socketId: null,
        hostAdapterId: null,
        hostPortId: null,
      };
      for (const port of ad.ports) {
        if (port.initialDeviceId) {
          initialHostByDevice.set(port.initialDeviceId, { adapter: ad, port });
        }
        if (port.initialAdapterId) {
          initialHostByAdapter.set(port.initialAdapterId, { adapter: ad, port });
        }
      }
    }

    // Apply initial nested adapter hosts (supporting daisy-chained starting states)
    for (const ad of this.stage.adapters) {
      const host = initialHostByAdapter.get(ad.id);
      if (host && host.adapter.id !== ad.id) {
        const expectedOri = getAdapterPortExpectedOrientation(
          host.port,
          this.adapters[host.adapter.id].orientation
        );
        this.adapters[ad.id].hostAdapterId = host.adapter.id;
        this.adapters[ad.id].hostPortId = host.port.id;
        this.adapters[ad.id].orientation = expectedOri;
      }
    }

    for (const dev of this.stage.devices) {
      const host = initialHostByDevice.get(dev.id);
      const variant = getActiveVariant(dev, dev.defaultMode);
      const orientation = host
        ? getAdapterPortExpectedOrientation(host.port, this.adapters[host.adapter.id].orientation)
        : orientationFromYStep(variant.initialRotation ?? variant.allowedRotations[0] ?? 0);

      this.placements[dev.id] = {
        deviceId: dev.id,
        mode: dev.defaultMode,
        orientation,
        socketId: null,
        hostAdapterId: host?.adapter.id ?? null,
        hostPortId: host?.port.id ?? null,
      };
    }

    this.selectedDeviceId = null;
    this.selectedAdapterId = null;
  }

  public subscribe(fn: (snapshot: GameSnapshot, event?: GameEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(event?: GameEvent): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap, event);
    }
  }

  public getStage(): StageDefinition {
    return this.stage;
  }

  public getDevice(deviceId: string): DeviceDefinition | undefined {
    return this.stage.devices.find((d) => d.id === deviceId);
  }

  public getAdapter(adapterId: string): AdapterDefinition | undefined {
    return this.stage.adapters.find((a) => a.id === adapterId);
  }

  public getAdapterPort(adapterId: string, portId?: string | null): AdapterPortDefinition | undefined {
    const ad = this.getAdapter(adapterId);
    if (!ad || ad.ports.length === 0) return undefined;
    if (!portId) return ad.ports[0];
    return ad.ports.find((p) => p.id === portId);
  }

  public getSocket(socketId: string): SocketDefinition | undefined {
    return this.stage.strip.sockets.find((s) => s.id === socketId);
  }

  public getPlacement(deviceId: string): DevicePlacementState | undefined {
    return this.placements[deviceId];
  }

  public getAdapterPlacement(adapterId: string): AdapterPlacementState | undefined {
    return this.adapters[adapterId];
  }

  /** Return the occupant (device or child adapter) plugged into a specific adapter port. */
  public getAdapterPortOccupant(adapterId: string, portId?: string | null): SocketOccupant | null {
    const port = this.getAdapterPort(adapterId, portId);
    if (!port) return null;
    for (const p of Object.values(this.placements)) {
      if (p.hostAdapterId === adapterId && p.hostPortId === port.id) {
        return { id: p.deviceId, kind: 'device' };
      }
    }
    for (const a of Object.values(this.adapters)) {
      if (a.hostAdapterId === adapterId && a.hostPortId === port.id) {
        return { id: a.adapterId, kind: 'adapter' };
      }
    }
    return null;
  }

  /** Convenience helper for 1-port adapters or checking the first hosted device on an adapter. */
  public getAdapterGuest(adapterId: string, portId?: string | null): string | null {
    const occ = this.getAdapterPortOccupant(adapterId, portId);
    return occ?.kind === 'device' ? occ.id : null;
  }

  /** Return all adapters and devices recursively hosted inside `adapterId` (including `adapterId` itself). */
  public getAdapterSubtree(adapterId: string): { adapters: string[]; devices: string[] } {
    const visitedAdapters = new Set<string>();
    const adaptersList: string[] = [];
    const devicesList: string[] = [];

    const visit = (id: string): void => {
      if (visitedAdapters.has(id)) return;
      visitedAdapters.add(id);
      adaptersList.push(id);

      for (const p of Object.values(this.placements)) {
        if (p.hostAdapterId === id) devicesList.push(p.deviceId);
      }
      for (const a of Object.values(this.adapters)) {
        if (a.hostAdapterId === id) visit(a.adapterId);
      }
    };

    visit(adapterId);
    return { adapters: adaptersList, devices: devicesList };
  }

  /** Check whether `candidateId` is equal to `ancestorId` or nested anywhere inside `ancestorId`. */
  public isDescendantAdapter(candidateId: string, ancestorId: string): boolean {
    if (candidateId === ancestorId) return true;
    const sub = this.getAdapterSubtree(ancestorId);
    return sub.adapters.includes(candidateId);
  }

  public getSocketOccupant(socketId: string): SocketOccupant | null {
    for (const p of Object.values(this.placements)) {
      if (p.socketId === socketId) return { id: p.deviceId, kind: 'device' };
    }
    for (const a of Object.values(this.adapters)) {
      if (a.socketId === socketId) return { id: a.adapterId, kind: 'adapter' };
    }
    return null;
  }

  /** Walk up an adapter's parent chain to resolve whether it is connected to the strip and its world anchor. */
  public resolveAdapterWorldPose(adapterId: string): ResolvedWorldPose {
    const visited = new Set<string>();
    const walk = (id: string): ResolvedWorldPose => {
      const state = this.adapters[id];
      if (!state || visited.has(id)) {
        return {
          attached: false,
          rootSocketId: null,
          anchor: null,
          orientation: state?.orientation ?? ORIENTATION_IDENTITY,
        };
      }
      visited.add(id);

      if (state.socketId) {
        const sock = this.getSocket(state.socketId);
        if (!sock) {
          return { attached: false, rootSocketId: null, anchor: null, orientation: state.orientation };
        }
        const adDef = this.getAdapter(id);
        return {
          attached: true,
          rootSocketId: sock.id,
          anchor: getSocketSeatedAnchor(sock, adDef?.pinType ?? 'ac-2pin'),
          orientation: state.orientation,
        };
      }

      if (state.hostAdapterId && state.hostPortId) {
        const parentPose = walk(state.hostAdapterId);
        const parentPort = this.getAdapterPort(state.hostAdapterId, state.hostPortId);
        if (!parentPose.attached || !parentPose.anchor || !parentPort) {
          return {
            attached: false,
            rootSocketId: null,
            anchor: null,
            orientation: state.orientation,
          };
        }
        const adDef = this.getAdapter(id);
        return {
          attached: true,
          rootSocketId: parentPose.rootSocketId,
          anchor: getAdapterPortSeatedAnchor(
            parentPort,
            parentPose.anchor,
            parentPose.orientation,
            adDef?.pinType ?? 'ac-2pin'
          ),
          orientation: state.orientation,
        };
      }

      return { attached: false, rootSocketId: null, anchor: null, orientation: state.orientation };
    };

    return walk(adapterId);
  }

  /** Resolve a device's exact world anchor & strip-connection state (direct or via adapter chain). */
  public resolveDeviceWorldPose(deviceId: string): ResolvedWorldPose {
    const p = this.placements[deviceId];
    if (!p) {
      return { attached: false, rootSocketId: null, anchor: null, orientation: ORIENTATION_IDENTITY };
    }
    if (p.socketId) {
      const sock = this.getSocket(p.socketId);
      if (!sock) {
        return { attached: false, rootSocketId: null, anchor: null, orientation: p.orientation };
      }
      const dev = this.getDevice(deviceId);
      const pinType = dev ? getActiveVariant(dev, p.mode).pinType : 'ac-2pin';
      return {
        attached: true,
        rootSocketId: sock.id,
        anchor: getSocketSeatedAnchor(sock, pinType),
        orientation: p.orientation,
      };
    }
    if (p.hostAdapterId && p.hostPortId) {
      const hostPose = this.resolveAdapterWorldPose(p.hostAdapterId);
      const port = this.getAdapterPort(p.hostAdapterId, p.hostPortId);
      if (!hostPose.attached || !hostPose.anchor || !port) {
        return { attached: false, rootSocketId: null, anchor: null, orientation: p.orientation };
      }
      const dev = this.getDevice(deviceId);
      const pinType = dev ? getActiveVariant(dev, p.mode).pinType : 'ac-2pin';
      return {
        attached: true,
        rootSocketId: hostPose.rootSocketId,
        anchor: getAdapterPortSeatedAnchor(port, hostPose.anchor, hostPose.orientation, pinType),
        orientation: p.orientation,
      };
    }
    return { attached: false, rootSocketId: null, anchor: null, orientation: p.orientation };
  }

  public tick(deltaMs: number): void {
    if (!this.timerRunning || this.isCleared) return;
    this.elapsedMs += deltaMs;
  }

  /** Fast O(1) elapsed time read for the 60fps HUD loop (avoids full board re-evaluation). */
  public getElapsedMs(): number {
    return this.elapsedMs;
  }

  /** Explicitly start the run timer (called immediately when the 3-2-1-GO countdown finishes). */
  public startRun(): void {
    if (!this.timerRunning && !this.isCleared) {
      this.timerRunning = true;
      this.emit();
    }
  }

  private startTimerIfNeeded(): void {
    if (!this.timerRunning && !this.isCleared) {
      this.timerRunning = true;
    }
  }

  private recordMove(kind: 'tap' | 'drag'): void {
    this.moveCount += 1;
    if (kind === 'tap') this.tapCount += 1;
    else this.dragCount += 1;
  }

  public selectDevice(deviceId: string | null): void {
    this.selectedDeviceId = deviceId;
    if (deviceId) this.selectedAdapterId = null;
    this.emit({ type: 'selected', deviceId: this.selectedDeviceId, adapterId: this.selectedAdapterId });
  }

  public selectAdapter(adapterId: string | null): void {
    this.selectedAdapterId = adapterId;
    if (adapterId) this.selectedDeviceId = null;
    this.emit({ type: 'selected', deviceId: this.selectedDeviceId, adapterId: this.selectedAdapterId });
  }

  /** Core physical pin-alignment test against any reference socket/port orientation. */
  public isOrientationAcceptedForBase(
    expectedBaseOri: Orientation3D,
    pinType: PinType,
    supports3Pin: boolean,
    orientation: Orientation3D
  ): boolean {
    const expectedAxes = getOrientationAxes(expectedBaseOri);
    const axes = getOrientationAxes(orientation);
    if (!vec3Equal(axes.up, expectedAxes.up)) return false;

    const oppositeRight: Vec3 = {
      x: -expectedAxes.right.x,
      y: -expectedAxes.right.y,
      z: -expectedAxes.right.z,
    };

    switch (pinType) {
      case 'ac-2pin':
      case 'usb-c':
        return vec3Equal(axes.right, expectedAxes.right) || vec3Equal(axes.right, oppositeRight);
      case 'ac-3pin':
        if (!supports3Pin) return false;
        return vec3Equal(axes.right, expectedAxes.right) && vec3Equal(axes.front, expectedAxes.front);
      case 'usb-a':
        return vec3Equal(axes.right, expectedAxes.right);
    }
  }

  /** Exact 3D physical alignment test between an Orientation3D and a power-strip socket. */
  public isOrientationAccepted3D(
    socket: SocketDefinition,
    pinType: PinType,
    orientation: Orientation3D
  ): boolean {
    const expectedBase = buildSocketBaseOrientation(
      socket.normal ?? { x: 0, y: 1, z: 0 },
      socket.baseRotation ?? 0
    );
    return this.isOrientationAcceptedForBase(
      expectedBase,
      pinType,
      socket.supports3Pin !== false,
      orientation
    );
  }

  /** Exact 3D physical alignment test between a plug/child-adapter and a parent adapter port. */
  public isOrientationAcceptedByAdapterPort(
    port: AdapterPortDefinition,
    hostAdapterOri: Orientation3D,
    pinType: PinType,
    childOri: Orientation3D
  ): boolean {
    const expectedBase = getAdapterPortExpectedOrientation(port, hostAdapterOri);
    return this.isOrientationAcceptedForBase(
      expectedBase,
      pinType,
      port.supports3Pin !== false,
      childOri
    );
  }

  private getMismatchInfoForBase(
    expectedBaseOri: Orientation3D,
    pinType: PinType,
    supports3Pin: boolean,
    orientation: Orientation3D,
    targetLabel: string
  ): { issueCode: IssueCode; reason: string } {
    const expectedAxes = getOrientationAxes(expectedBaseOri);
    const axes = getOrientationAxes(orientation);
    if (!vec3Equal(axes.up, expectedAxes.up)) {
      return {
        issueCode: 'wrong_orientation_plug',
        reason: `ピンの向きが${targetLabel}と合いません！回転してください`,
      };
    }

    const oppositeRight: Vec3 = {
      x: -expectedAxes.right.x,
      y: -expectedAxes.right.y,
      z: -expectedAxes.right.z,
    };

    if (pinType === 'usb-a') {
      const isFlipped = vec3Equal(axes.right, oppositeRight);
      return {
        issueCode: isFlipped ? 'wrong_orientation_usb_a' : 'wrong_orientation_plug',
        reason: isFlipped
          ? `USB-Aの裏表が${targetLabel}と逆です！タップで回転してください`
          : `USB-Aの向きが${targetLabel}と合いません！タップで回転してください`,
      };
    }
    if (pinType === 'ac-3pin') {
      if (!supports3Pin) {
        return {
          issueCode: 'no_ground_hole',
          reason: `この${targetLabel}にはアース穴がありません（2ピン専用）`,
        };
      }
      return {
        issueCode: 'wrong_orientation_3p',
        reason: `3ピンの向きが${targetLabel}と合いません！アース穴に合わせて回転してください`,
      };
    }
    return {
      issueCode: 'wrong_orientation_plug',
      reason: `プラグの向きが${targetLabel}と合いません！タップで回転してください`,
    };
  }

  /** Rotate all nested adapters and devices hosted inside `adapterId` by `deltaOri`. */
  private applyDeltaToDescendants(adapterId: string, deltaOri: Orientation3D): void {
    const sub = this.getAdapterSubtree(adapterId);
    for (const childAdId of sub.adapters) {
      if (childAdId === adapterId) continue;
      const st = this.adapters[childAdId];
      if (st) st.orientation = multiplyOrientation(deltaOri, st.orientation);
    }
    for (const devId of sub.devices) {
      const p = this.placements[devId];
      if (p) p.orientation = multiplyOrientation(deltaOri, p.orientation);
    }
  }

  /** Collect all world-space boxes of currently plugged entities excluding the given entity sets. */
  private collectOtherPluggedBoxes(
    excludeDeviceIds: Set<string>,
    excludeAdapterIds: Set<string>
  ): { id: string; kind: 'device' | 'adapter'; boxes: Box3D[] }[] {
    const list: { id: string; kind: 'device' | 'adapter'; boxes: Box3D[] }[] = [];

    for (const p of Object.values(this.placements)) {
      if (excludeDeviceIds.has(p.deviceId)) continue;
      const dev = this.getDevice(p.deviceId);
      if (!dev) continue;
      const pose = this.resolveDeviceWorldPose(p.deviceId);
      if (!pose.attached || !pose.anchor) continue;
      const variant = getActiveVariant(dev, p.mode);
      list.push({
        id: p.deviceId,
        kind: 'device',
        boxes: getPlugWorldBoxes(variant, pose.anchor, pose.orientation),
      });
    }

    for (const a of Object.values(this.adapters)) {
      if (excludeAdapterIds.has(a.adapterId)) continue;
      const def = this.getAdapter(a.adapterId);
      if (!def) continue;
      const pose = this.resolveAdapterWorldPose(a.adapterId);
      if (!pose.attached || !pose.anchor) continue;
      list.push({
        id: a.adapterId,
        kind: 'adapter',
        boxes: getAdapterWorldBoxes(def, pose.anchor, pose.orientation),
      });
    }

    return list;
  }

  /**
   * Compute all world-space boxes for an adapter AND its entire hosted subtree
   * if the adapter were moved to `(newRootAnchor, newRootOri)`.
   */
  private collectSubtreePreviewBoxes(
    adapterId: string,
    newRootAnchor: Vec3,
    newRootOri: Orientation3D
  ): Box3D[] {
    const rootState = this.adapters[adapterId];
    if (!rootState) return [];
    const deltaOri = multiplyOrientation(newRootOri, transposeOrientation(rootState.orientation));
    const boxes: Box3D[] = [];
    const visited = new Set<string>();

    const walk = (id: string, anchor: Vec3, ori: Orientation3D): void => {
      if (visited.has(id)) return;
      visited.add(id);
      const def = this.getAdapter(id);
      if (!def) return;
      boxes.push(...getAdapterWorldBoxes(def, anchor, ori));

      for (const port of def.ports) {
        const occ = this.getAdapterPortOccupant(id, port.id);
        if (!occ) continue;
        if (occ.kind === 'device') {
          const dev = this.getDevice(occ.id);
          const p = this.placements[occ.id];
          if (dev && p) {
            const nextDevOri = multiplyOrientation(deltaOri, p.orientation);
            const variant = getActiveVariant(dev, p.mode);
            const portAnchor = getAdapterPortSeatedAnchor(port, anchor, ori, variant.pinType);
            boxes.push(...getPlugWorldBoxes(variant, portAnchor, nextDevOri));
          }
        } else {
          const childState = this.adapters[occ.id];
          const childDef = this.getAdapter(occ.id);
          if (childState && childDef) {
            const nextChildOri = multiplyOrientation(deltaOri, childState.orientation);
            const portAnchor = getAdapterPortSeatedAnchor(port, anchor, ori, childDef.pinType);
            walk(occ.id, portAnchor, nextChildOri);
          }
        }
      }
    };

    walk(adapterId, newRootAnchor, newRootOri);
    return boxes;
  }

  private boxesHitAnyObstacle(boxes: Box3D[]): boolean {
    const obstacles = getAllStripObstacles(this.stage.strip);
    return obstacles.some((obs) => boxes.some((b) => boxesIntersect(b, obs.box)));
  }

  public previewDeviceOnSocket(
    deviceId: string,
    socketId: string,
    orientationOverride?: Orientation3D
  ): {
    canSnap: boolean;
    wouldCollide: boolean;
    wrongOrientation: boolean;
  } {
    const dev = this.getDevice(deviceId);
    const socket = this.getSocket(socketId);
    const current = this.placements[deviceId];
    if (!dev || !socket || !current || socket.type !== current.mode) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }

    const occ = this.getSocketOccupant(socketId);
    if (occ && !(occ.kind === 'device' && occ.id === deviceId)) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }

    const variant = getActiveVariant(dev, current.mode);
    const alignedOri = alignOrientationToNormal(
      orientationOverride ?? current.orientation,
      socket.normal ?? { x: 0, y: 1, z: 0 }
    );
    const wrongOrientation = !this.isOrientationAccepted3D(socket, variant.pinType, alignedOri);
    const boxes = getPlugWorldBoxes(
      variant,
      getSocketSeatedAnchor(socket, variant.pinType),
      alignedOri
    );

    let wouldCollide = this.boxesHitAnyObstacle(boxes);
    if (!wouldCollide) {
      const others = this.collectOtherPluggedBoxes(new Set([deviceId]), new Set());
      for (const other of others) {
        if (boxListsIntersect(boxes, other.boxes)) {
          wouldCollide = true;
          break;
        }
      }
    }

    return {
      canSnap: true,
      wouldCollide,
      wrongOrientation,
    };
  }

  public previewDeviceOnAdapter(
    deviceId: string,
    adapterId: string,
    portId?: string | null
  ): {
    canSnap: boolean;
    wouldCollide: boolean;
    wrongOrientation: boolean;
  } {
    const dev = this.getDevice(deviceId);
    const port = this.getAdapterPort(adapterId, portId);
    const placement = this.placements[deviceId];
    const adState = this.adapters[adapterId];
    if (!dev || !port || !placement || !adState) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }
    if (port.type !== placement.mode) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }
    const occ = this.getAdapterPortOccupant(adapterId, port.id);
    if (occ && !(occ.kind === 'device' && occ.id === deviceId)) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }

    const variant = getActiveVariant(dev, placement.mode);
    const portNormal = getAdapterPortWorldNormal(port, adState.orientation);
    const alignedOri = alignOrientationToNormal(placement.orientation, portNormal);
    const wrongOrientation = !this.isOrientationAcceptedByAdapterPort(
      port,
      adState.orientation,
      variant.pinType,
      alignedOri
    );

    let wouldCollide = false;
    const hostPose = this.resolveAdapterWorldPose(adapterId);
    if (hostPose.attached && hostPose.anchor) {
      const portAnchor = getAdapterPortSeatedAnchor(port, hostPose.anchor, hostPose.orientation, variant.pinType);
      const boxes = getPlugWorldBoxes(variant, portAnchor, alignedOri);
      wouldCollide = this.boxesHitAnyObstacle(boxes);
      if (!wouldCollide) {
        const others = this.collectOtherPluggedBoxes(new Set([deviceId]), new Set());
        for (const other of others) {
          if (boxListsIntersect(boxes, other.boxes)) {
            wouldCollide = true;
            break;
          }
        }
      }
    }

    return {
      canSnap: true,
      wouldCollide,
      wrongOrientation,
    };
  }

  public previewAdapterOnSocket(
    adapterId: string,
    socketId: string
  ): {
    canSnap: boolean;
    wouldCollide: boolean;
    wrongOrientation: boolean;
  } {
    const adapter = this.getAdapter(adapterId);
    const socket = this.getSocket(socketId);
    const adState = this.adapters[adapterId];
    if (!adapter || !socket || !adState || socket.type !== 'ac') {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }
    const occ = this.getSocketOccupant(socketId);
    if (occ && !(occ.kind === 'adapter' && occ.id === adapterId)) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }

    const alignedOri = alignOrientationToNormal(
      adState.orientation,
      socket.normal ?? { x: 0, y: 1, z: 0 }
    );
    const wrongOrientation = !this.isOrientationAccepted3D(socket, adapter.pinType, alignedOri);
    const subtreeBoxes = this.collectSubtreePreviewBoxes(
      adapterId,
      getSocketSeatedAnchor(socket, adapter.pinType),
      alignedOri
    );

    let wouldCollide = this.boxesHitAnyObstacle(subtreeBoxes);
    if (!wouldCollide) {
      const sub = this.getAdapterSubtree(adapterId);
      const others = this.collectOtherPluggedBoxes(new Set(sub.devices), new Set(sub.adapters));
      for (const other of others) {
        if (boxListsIntersect(subtreeBoxes, other.boxes)) {
          wouldCollide = true;
          break;
        }
      }
    }

    return { canSnap: true, wouldCollide, wrongOrientation };
  }

  /** Preview daisy-chaining an AC adapter into another adapter's AC port. */
  public previewAdapterOnAdapter(
    adapterId: string,
    hostAdapterId: string,
    hostPortId?: string | null
  ): {
    canSnap: boolean;
    wouldCollide: boolean;
    wrongOrientation: boolean;
  } {
    const adapter = this.getAdapter(adapterId);
    const hostPort = this.getAdapterPort(hostAdapterId, hostPortId);
    const adState = this.adapters[adapterId];
    const hostState = this.adapters[hostAdapterId];
    if (!adapter || !hostPort || !adState || !hostState || hostPort.type !== 'ac') {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }
    if (this.isDescendantAdapter(hostAdapterId, adapterId)) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }
    const occ = this.getAdapterPortOccupant(hostAdapterId, hostPort.id);
    if (occ && !(occ.kind === 'adapter' && occ.id === adapterId)) {
      return { canSnap: false, wouldCollide: false, wrongOrientation: false };
    }

    const portNormal = getAdapterPortWorldNormal(hostPort, hostState.orientation);
    const alignedOri = alignOrientationToNormal(adState.orientation, portNormal);
    const wrongOrientation = !this.isOrientationAcceptedByAdapterPort(
      hostPort,
      hostState.orientation,
      adapter.pinType,
      alignedOri
    );

    let wouldCollide = false;
    const hostPose = this.resolveAdapterWorldPose(hostAdapterId);
    if (hostPose.attached && hostPose.anchor) {
      const portAnchor = getAdapterPortSeatedAnchor(hostPort, hostPose.anchor, hostPose.orientation, adapter.pinType);
      const subtreeBoxes = this.collectSubtreePreviewBoxes(adapterId, portAnchor, alignedOri);
      wouldCollide = this.boxesHitAnyObstacle(subtreeBoxes);
      if (!wouldCollide) {
        const sub = this.getAdapterSubtree(adapterId);
        const others = this.collectOtherPluggedBoxes(new Set(sub.devices), new Set(sub.adapters));
        for (const other of others) {
          if (boxListsIntersect(subtreeBoxes, other.boxes)) {
            wouldCollide = true;
            break;
          }
        }
      }
    }

    return { canSnap: true, wouldCollide, wrongOrientation };
  }

  /** Plug a device directly into a power-strip socket. */
  public placeDevice(deviceId: string, socketId: string, countAsMove = true): boolean {
    if (this.isCleared) return false;
    const dev = this.getDevice(deviceId);
    const socket = this.getSocket(socketId);
    const placement = this.placements[deviceId];
    if (!dev || !socket || !placement || socket.type !== placement.mode) return false;

    const occ = this.getSocketOccupant(socketId);
    if (occ && !(occ.kind === 'device' && occ.id === deviceId)) return false;

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('drag');

    placement.hostAdapterId = null;
    placement.hostPortId = null;
    placement.socketId = socketId;
    placement.orientation = alignOrientationToNormal(
      placement.orientation,
      socket.normal ?? { x: 0, y: 1, z: 0 }
    );
    this.selectedDeviceId = deviceId;
    this.selectedAdapterId = null;

    const evaluation = this.evaluateBoard();
    const devEval = evaluation.devices[deviceId];
    const isValid = devEval.status === 'valid';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({
      type: 'placed',
      deviceId,
      socketId,
      valid: isValid,
      wrongOrientation: devEval.status === 'wrong_orientation',
    });
    this.checkClear(evaluation);
    return true;
  }

  /** Plug ANY compatible device plug/cable into ANY open port on a reusable adapter! */
  public placeDeviceOnAdapter(
    deviceId: string,
    adapterId: string,
    portId?: string | null,
    countAsMove = true
  ): boolean {
    if (this.isCleared) return false;
    const dev = this.getDevice(deviceId);
    const port = this.getAdapterPort(adapterId, portId);
    const placement = this.placements[deviceId];
    const adState = this.adapters[adapterId];
    if (!dev || !port || !placement || !adState) return false;
    if (port.type !== placement.mode) return false;

    const occ = this.getAdapterPortOccupant(adapterId, port.id);
    if (occ && !(occ.kind === 'device' && occ.id === deviceId)) return false;

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('drag');

    placement.socketId = null;
    placement.hostAdapterId = adapterId;
    placement.hostPortId = port.id;
    const portNormal = getAdapterPortWorldNormal(port, adState.orientation);
    placement.orientation = alignOrientationToNormal(placement.orientation, portNormal);
    this.selectedDeviceId = deviceId;
    this.selectedAdapterId = null;

    const evaluation = this.evaluateBoard();
    const devEval = evaluation.devices[deviceId];
    const isValid = devEval.status === 'valid' || devEval.status === 'unplugged';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({
      type: 'placed_on_adapter',
      deviceId,
      adapterId,
      portId: port.id,
      valid: isValid,
      wrongOrientation: devEval.status === 'wrong_orientation',
    });
    this.checkClear(evaluation);
    return true;
  }

  /** Unplug a device from either a strip socket or an adapter port back onto the desk. */
  public unplugDevice(deviceId: string, countAsMove = true): boolean {
    if (this.isCleared) return false;
    const placement = this.placements[deviceId];
    if (!placement || (placement.socketId === null && placement.hostAdapterId === null)) {
      return false;
    }

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('drag');
    placement.socketId = null;
    placement.hostAdapterId = null;
    placement.hostPortId = null;
    // Return to upright orientation so desk resting pose stays clean
    placement.orientation = alignOrientationToNormal(placement.orientation, { x: 0, y: 1, z: 0 });
    const evaluation = this.evaluateBoard();
    this.emit({ type: 'unplugged', deviceId });
    this.checkClear(evaluation);
    return true;
  }

  public rotateDeviceAxis(
    deviceId: string,
    axis: CardinalAxis,
    dir: 1 | -1,
    countAsMove = true
  ): boolean {
    if (this.isCleared) return false;
    const placement = this.placements[deviceId];
    if (!placement) return false;

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('tap');
    placement.orientation = rotateOrientationWorld(placement.orientation, axis, dir);
    this.selectedDeviceId = deviceId;
    this.selectedAdapterId = null;

    const evaluation = this.evaluateBoard();
    const devEval = evaluation.devices[deviceId];
    const isValid = devEval.status === 'valid' || devEval.status === 'unplugged';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({
      type: 'rotated',
      deviceId,
      orientation: placement.orientation,
      valid: isValid,
      wrongOrientation: devEval.status === 'wrong_orientation',
    });
    this.checkClear(evaluation);
    return true;
  }

  /** Rotate a device 90° clockwise around its current socket/port outward normal (or world Y on desk). */
  public rotateDevice(deviceId: string, countAsMove = true): boolean {
    if (this.isCleared) return false;
    const placement = this.placements[deviceId];
    if (!placement) return false;

    let spinNormal: Vec3 = { x: 0, y: 1, z: 0 };
    if (placement.socketId) {
      const sock = this.getSocket(placement.socketId);
      if (sock?.normal) spinNormal = sock.normal;
    } else if (placement.hostAdapterId && placement.hostPortId) {
      const port = this.getAdapterPort(placement.hostAdapterId, placement.hostPortId);
      const hostState = this.adapters[placement.hostAdapterId];
      if (port && hostState) {
        spinNormal = getAdapterPortWorldNormal(port, hostState.orientation);
      }
    }

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('tap');
    placement.orientation = rotateOrientationAroundNormal(placement.orientation, spinNormal, -1);
    this.selectedDeviceId = deviceId;
    this.selectedAdapterId = null;

    const evaluation = this.evaluateBoard();
    const devEval = evaluation.devices[deviceId];
    const isValid = devEval.status === 'valid' || devEval.status === 'unplugged';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({
      type: 'rotated',
      deviceId,
      orientation: placement.orientation,
      valid: isValid,
      wrongOrientation: devEval.status === 'wrong_orientation',
    });
    this.checkClear(evaluation);
    return true;
  }

  /** Plug a reusable AC adapter (carrying its entire hosted subtree!) into a strip AC socket. */
  public placeAdapter(adapterId: string, socketId: string, countAsMove = true): boolean {
    if (this.isCleared) return false;
    const adapter = this.getAdapter(adapterId);
    const socket = this.getSocket(socketId);
    const adState = this.adapters[adapterId];
    if (!adapter || !socket || !adState || socket.type !== 'ac') return false;

    const occ = this.getSocketOccupant(socketId);
    if (occ && !(occ.kind === 'adapter' && occ.id === adapterId)) return false;

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('drag');

    const oldOri = adState.orientation;
    const newOri = alignOrientationToNormal(oldOri, socket.normal ?? { x: 0, y: 1, z: 0 });
    const deltaOri = multiplyOrientation(newOri, transposeOrientation(oldOri));

    adState.hostAdapterId = null;
    adState.hostPortId = null;
    adState.socketId = socketId;
    adState.orientation = newOri;
    this.applyDeltaToDescendants(adapterId, deltaOri);

    this.selectedAdapterId = adapterId;
    this.selectedDeviceId = null;

    const evaluation = this.evaluateBoard();
    const adEval = evaluation.adapters[adapterId];
    const isValid = adEval.status === 'valid';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({ type: 'adapter_placed', adapterId, socketId, valid: isValid });
    this.checkClear(evaluation);
    return true;
  }

  /** Daisy-chain a reusable AC adapter into another adapter's AC port (carrying its entire subtree!). */
  public placeAdapterOnAdapter(
    adapterId: string,
    hostAdapterId: string,
    hostPortId?: string | null,
    countAsMove = true
  ): boolean {
    if (this.isCleared) return false;
    const adapter = this.getAdapter(adapterId);
    const hostPort = this.getAdapterPort(hostAdapterId, hostPortId);
    const adState = this.adapters[adapterId];
    const hostState = this.adapters[hostAdapterId];
    if (!adapter || !hostPort || !adState || !hostState || hostPort.type !== 'ac') return false;
    if (this.isDescendantAdapter(hostAdapterId, adapterId)) return false;

    const occ = this.getAdapterPortOccupant(hostAdapterId, hostPort.id);
    if (occ && !(occ.kind === 'adapter' && occ.id === adapterId)) return false;

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('drag');

    const oldOri = adState.orientation;
    const portNormal = getAdapterPortWorldNormal(hostPort, hostState.orientation);
    const newOri = alignOrientationToNormal(oldOri, portNormal);
    const deltaOri = multiplyOrientation(newOri, transposeOrientation(oldOri));

    adState.socketId = null;
    adState.hostAdapterId = hostAdapterId;
    adState.hostPortId = hostPort.id;
    adState.orientation = newOri;
    this.applyDeltaToDescendants(adapterId, deltaOri);

    this.selectedAdapterId = adapterId;
    this.selectedDeviceId = null;

    const evaluation = this.evaluateBoard();
    const adEval = evaluation.adapters[adapterId];
    const isValid = adEval.status === 'valid' || adEval.status === 'unplugged';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({
      type: 'adapter_placed_on_adapter',
      adapterId,
      hostAdapterId,
      hostPortId: hostPort.id,
      valid: isValid,
    });
    this.checkClear(evaluation);
    return true;
  }

  /** Pull a reusable AC adapter (carrying its entire hosted subtree!) back to the desk. */
  public unplugAdapter(adapterId: string, countAsMove = true): boolean {
    if (this.isCleared) return false;
    const adState = this.adapters[adapterId];
    if (!adState || (adState.socketId === null && adState.hostAdapterId === null)) return false;

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('drag');

    const oldOri = adState.orientation;
    const newOri = alignOrientationToNormal(oldOri, { x: 0, y: 1, z: 0 });
    const deltaOri = multiplyOrientation(newOri, transposeOrientation(oldOri));

    adState.socketId = null;
    adState.hostAdapterId = null;
    adState.hostPortId = null;
    adState.orientation = newOri;
    this.applyDeltaToDescendants(adapterId, deltaOri);

    const evaluation = this.evaluateBoard();
    this.emit({ type: 'adapter_unplugged', adapterId });
    this.checkClear(evaluation);
    return true;
  }

  /** Rotate a reusable AC adapter 90° clockwise around its seated normal — carries all descendants! */
  public rotateAdapter(adapterId: string, countAsMove = true): boolean {
    if (this.isCleared) return false;
    const adState = this.adapters[adapterId];
    if (!adState) return false;

    let spinNormal: Vec3 = { x: 0, y: 1, z: 0 };
    if (adState.socketId) {
      const sock = this.getSocket(adState.socketId);
      if (sock?.normal) spinNormal = sock.normal;
    } else if (adState.hostAdapterId && adState.hostPortId) {
      const port = this.getAdapterPort(adState.hostAdapterId, adState.hostPortId);
      const hostState = this.adapters[adState.hostAdapterId];
      if (port && hostState) {
        spinNormal = getAdapterPortWorldNormal(port, hostState.orientation);
      }
    }

    this.startTimerIfNeeded();
    if (countAsMove) this.recordMove('tap');

    const oldOri = adState.orientation;
    const newOri = rotateOrientationAroundNormal(oldOri, spinNormal, -1);
    const deltaOri = multiplyOrientation(newOri, transposeOrientation(oldOri));

    adState.orientation = newOri;
    this.applyDeltaToDescendants(adapterId, deltaOri);

    this.selectedAdapterId = adapterId;
    this.selectedDeviceId = null;

    const evaluation = this.evaluateBoard();
    const adEval = evaluation.adapters[adapterId];
    const isValid = adEval.status === 'valid' || adEval.status === 'unplugged';
    if (!isValid) this.interferenceEvents += 1;

    this.emit({
      type: 'adapter_rotated',
      adapterId,
      orientation: adState.orientation,
      valid: isValid,
    });
    this.checkClear(evaluation);
    return true;
  }

  public resetStage(countAsReset = true): void {
    if (countAsReset && (this.timerRunning || this.isCleared)) {
      this.resetCount += 1;
    }
    this.timerRunning = false;
    this.elapsedMs = 0;
    this.moveCount = 0;
    this.tapCount = 0;
    this.dragCount = 0;
    this.isCleared = false;
    this.clearTimeMs = null;
    this.interferenceEvents = 0;
    this.initPlacements();
    this.emit({ type: 'reset' });
  }

  public restartFresh(): void {
    this.resetCount = 0;
    this.resetStage(false);
  }

  public evaluateBoard(): ExtendedBoardEvaluation {
    const devicesEval: Record<string, DeviceEvaluation> = {};
    const adaptersEval: Record<string, AdapterEvaluation> = {};
    const boxesByEntity = new Map<string, { kind: 'device' | 'adapter'; id: string; boxes: Box3D[] }>();

    // Pass 1: Evaluate all reusable AC adapters (direct on strip OR daisy-chained inside another adapter)
    for (const ad of this.stage.adapters) {
      const adState = this.adapters[ad.id];
      if (!adState || (!adState.socketId && !adState.hostAdapterId)) {
        adaptersEval[ad.id] = { adapterId: ad.id, status: 'unplugged', collidingWith: [] };
        continue;
      }

      if (adState.socketId) {
        const sock = this.getSocket(adState.socketId);
        if (!sock || sock.type !== 'ac') {
          adaptersEval[ad.id] = {
            adapterId: ad.id,
            status: 'conflict',
            collidingWith: [],
            issueCode: 'wrong_port',
            reason: 'ACコンセントに挿してください',
          };
          continue;
        }
        const boxes = getAdapterWorldBoxes(ad, getSocketSeatedAnchor(sock, ad.pinType), adState.orientation);
        boxesByEntity.set(`adapter:${ad.id}`, { kind: 'adapter', id: ad.id, boxes });

        if (!this.isOrientationAccepted3D(sock, ad.pinType, adState.orientation)) {
          const expectedBase = buildSocketBaseOrientation(
            sock.normal ?? { x: 0, y: 1, z: 0 },
            sock.baseRotation ?? 0
          );
          const mismatch = this.getMismatchInfoForBase(
            expectedBase,
            ad.pinType,
            sock.supports3Pin !== false,
            adState.orientation,
            '穴'
          );
          adaptersEval[ad.id] = {
            adapterId: ad.id,
            status: 'wrong_orientation',
            collidingWith: [],
            issueCode: mismatch.issueCode,
            reason: mismatch.reason,
          };
        } else {
          adaptersEval[ad.id] = { adapterId: ad.id, status: 'valid', collidingWith: [] };
        }
      } else if (adState.hostAdapterId && adState.hostPortId) {
        const hostPort = this.getAdapterPort(adState.hostAdapterId, adState.hostPortId);
        const hostState = this.adapters[adState.hostAdapterId];
        if (!hostPort || !hostState || hostPort.type !== 'ac') {
          adaptersEval[ad.id] = {
            adapterId: ad.id,
            status: 'conflict',
            collidingWith: [],
            issueCode: 'wrong_port',
            reason: 'AC口に挿してください',
          };
          continue;
        }

        if (!this.isOrientationAcceptedByAdapterPort(hostPort, hostState.orientation, ad.pinType, adState.orientation)) {
          const expectedBase = getAdapterPortExpectedOrientation(hostPort, hostState.orientation);
          const mismatch = this.getMismatchInfoForBase(
            expectedBase,
            ad.pinType,
            hostPort.supports3Pin !== false,
            adState.orientation,
            'アダプター'
          );
          adaptersEval[ad.id] = {
            adapterId: ad.id,
            status: 'wrong_orientation',
            collidingWith: [],
            issueCode: mismatch.issueCode,
            reason: mismatch.reason,
          };
          continue;
        }

        const worldPose = this.resolveAdapterWorldPose(ad.id);
        if (!worldPose.attached || !worldPose.anchor) {
          adaptersEval[ad.id] = { adapterId: ad.id, status: 'unplugged', collidingWith: [] };
          continue;
        }

        const boxes = getAdapterWorldBoxes(ad, worldPose.anchor, worldPose.orientation);
        boxesByEntity.set(`adapter:${ad.id}`, { kind: 'adapter', id: ad.id, boxes });
        adaptersEval[ad.id] = { adapterId: ad.id, status: 'valid', collidingWith: [] };
      }
    }

    // Pass 2: Evaluate all devices (direct on strip socket OR hosted inside any adapter port)
    for (const dev of this.stage.devices) {
      const p = this.placements[dev.id];
      const variant = getActiveVariant(dev, p.mode);

      if (p.socketId) {
        const sock = this.getSocket(p.socketId);
        if (!sock || sock.type !== p.mode) {
          devicesEval[dev.id] = {
            deviceId: dev.id,
            status: 'wrong_port',
            collidingWith: [],
            issueCode: 'wrong_port',
            reason: '端子形状が一致しません',
          };
          continue;
        }
        const boxes = getPlacedDeviceBoxes(dev, p, sock);
        boxesByEntity.set(`device:${dev.id}`, { kind: 'device', id: dev.id, boxes });

        if (!this.isOrientationAccepted3D(sock, variant.pinType, p.orientation)) {
          const expectedBase = buildSocketBaseOrientation(
            sock.normal ?? { x: 0, y: 1, z: 0 },
            sock.baseRotation ?? 0
          );
          const mismatch = this.getMismatchInfoForBase(
            expectedBase,
            variant.pinType,
            sock.supports3Pin !== false,
            p.orientation,
            '穴'
          );
          devicesEval[dev.id] = {
            deviceId: dev.id,
            status: 'wrong_orientation',
            collidingWith: [],
            issueCode: mismatch.issueCode,
            reason: mismatch.reason,
          };
        } else {
          devicesEval[dev.id] = { deviceId: dev.id, status: 'valid', collidingWith: [] };
        }
      } else if (p.hostAdapterId && p.hostPortId) {
        const port = this.getAdapterPort(p.hostAdapterId, p.hostPortId);
        const hostState = this.adapters[p.hostAdapterId];
        if (!port || !hostState) {
          devicesEval[dev.id] = { deviceId: dev.id, status: 'unplugged', collidingWith: [] };
          continue;
        }

        if (!this.isOrientationAcceptedByAdapterPort(port, hostState.orientation, variant.pinType, p.orientation)) {
          const expectedBase = getAdapterPortExpectedOrientation(port, hostState.orientation);
          const mismatch = this.getMismatchInfoForBase(
            expectedBase,
            variant.pinType,
            port.supports3Pin !== false,
            p.orientation,
            '充電器'
          );
          devicesEval[dev.id] = {
            deviceId: dev.id,
            status: 'wrong_orientation',
            collidingWith: [],
            issueCode: mismatch.issueCode,
            reason: mismatch.reason,
          };
          continue;
        }

        const worldPose = this.resolveDeviceWorldPose(dev.id);
        if (!worldPose.attached || !worldPose.anchor) {
          devicesEval[dev.id] = { deviceId: dev.id, status: 'unplugged', collidingWith: [] };
          continue;
        }

        const boxes = getPlugWorldBoxes(variant, worldPose.anchor, worldPose.orientation);
        boxesByEntity.set(`device:${dev.id}`, { kind: 'device', id: dev.id, boxes });

        devicesEval[dev.id] = { deviceId: dev.id, status: 'valid', collidingWith: [] };
      } else {
        devicesEval[dev.id] = { deviceId: dev.id, status: 'unplugged', collidingWith: [] };
      }
    }

    // Pass 3: Check all attached entities against explicit obstacles + strip chassis body + desk surface!
    const allObstacles = getAllStripObstacles(this.stage.strip);
    for (const ent of boxesByEntity.values()) {
      for (const obs of allObstacles) {
        if (ent.boxes.some((b) => boxesIntersect(b, obs.box))) {
          if (ent.kind === 'device') {
            const ev = devicesEval[ent.id];
            ev.collidingWith.push(obs.id);
            ev.status = 'conflict';
            ev.issueCode = 'obstacle_collision';
            ev.obstacleId = obs.id;
            ev.reason = `${obs.label}に干渉しています`;
          } else {
            const ev = adaptersEval[ent.id];
            ev.collidingWith.push(obs.id);
            ev.status = 'conflict';
            ev.issueCode = 'obstacle_collision';
            ev.obstacleId = obs.id;
            ev.reason = `${obs.label}に干渉しています`;
          }
        }
      }
    }

    // Pass 4: Pairwise 3D interference between all attached entities (including cables & siblings!)
    const entities = Array.from(boxesByEntity.values());
    for (let i = 0; i < entities.length; i++) {
      const a = entities[i];
      for (let j = i + 1; j < entities.length; j++) {
        const b = entities[j];
        if (boxListsIntersect(a.boxes, b.boxes)) {
          if (a.kind === 'device') {
            devicesEval[a.id].collidingWith.push(b.id);
            devicesEval[a.id].status = 'conflict';
            devicesEval[a.id].issueCode = 'entity_overlap';
            devicesEval[a.id].reason = '隣のプラグ・ケーブルと物理的に干渉しています';
          } else {
            adaptersEval[a.id].collidingWith.push(b.id);
            adaptersEval[a.id].status = 'conflict';
            adaptersEval[a.id].issueCode = 'entity_overlap';
            adaptersEval[a.id].reason = '隣のプラグ・ケーブルと物理的に干渉しています';
          }
          if (b.kind === 'device') {
            devicesEval[b.id].collidingWith.push(a.id);
            devicesEval[b.id].status = 'conflict';
            devicesEval[b.id].issueCode = 'entity_overlap';
            devicesEval[b.id].reason = '隣のプラグ・ケーブルと物理的に干渉しています';
          } else {
            adaptersEval[b.id].collidingWith.push(a.id);
            adaptersEval[b.id].status = 'conflict';
            adaptersEval[b.id].issueCode = 'entity_overlap';
            adaptersEval[b.id].reason = '隣のプラグ・ケーブルと物理的に干渉しています';
          }
        }
      }
    }

    // Pass 5: Propagate host adapter failure down arbitrary adapter daisy-chains!
    let changed = true;
    let guard = 0;
    while (changed && guard < this.stage.adapters.length + 2) {
      changed = false;
      guard++;
      for (const ad of this.stage.adapters) {
        const st = this.adapters[ad.id];
        if (!st?.hostAdapterId) continue;
        const parentEval = adaptersEval[st.hostAdapterId];
        const selfEval = adaptersEval[ad.id];
        if (
          parentEval &&
          selfEval &&
          selfEval.status === 'valid' &&
          (parentEval.status === 'conflict' || parentEval.status === 'wrong_orientation')
        ) {
          selfEval.status = parentEval.status;
          selfEval.issueCode = parentEval.issueCode;
          selfEval.obstacleId = parentEval.obstacleId;
          selfEval.reason = parentEval.reason;
          changed = true;
        }
      }
    }

    for (const dev of this.stage.devices) {
      const p = this.placements[dev.id];
      if (!p.hostAdapterId) continue;
      const hostEval = adaptersEval[p.hostAdapterId];
      if (hostEval && (hostEval.status === 'conflict' || hostEval.status === 'wrong_orientation')) {
        const devEv = devicesEval[dev.id];
        if (devEv.status === 'valid') {
          devEv.status = hostEval.status;
          devEv.issueCode = hostEval.issueCode;
          devEv.obstacleId = hostEval.obstacleId;
          devEv.reason = hostEval.reason;
        }
      }
    }

    let poweredCount = 0;
    let conflictCount = 0;
    for (const ev of Object.values(devicesEval)) {
      if (ev.status === 'valid') poweredCount += 1;
      if (
        ev.status === 'conflict' ||
        ev.status === 'wrong_orientation'
      ) {
        conflictCount += 1;
      }
    }
    for (const ev of Object.values(adaptersEval)) {
      if (ev.status === 'conflict' || ev.status === 'wrong_orientation') {
        conflictCount += 1;
      }
    }

    const totalCount = this.stage.devices.length;
    return {
      devices: devicesEval,
      adapters: adaptersEval,
      poweredCount,
      totalCount,
      conflictCount,
      isCleared: poweredCount === totalCount && conflictCount === 0,
    };
  }

  /** Compute S / A / B / C clear rank strictly from clear time. */
  public computeRank(timeMs: number): ClearRank {
    const t = this.stage.rankThresholds;
    if (timeMs <= t.S) return 'S';
    if (timeMs <= t.A) return 'A';
    if (timeMs <= t.B) return 'B';
    return 'C';
  }

  public setClearSuppressed(suppressed: boolean): void {
    this.clearSuppressed = suppressed;
  }

  private checkClear(evaluation: ExtendedBoardEvaluation): void {
    if (this.clearSuppressed) return;
    if (!this.isCleared && evaluation.isCleared) {
      this.isCleared = true;
      this.timerRunning = false;
      this.clearTimeMs = this.elapsedMs;
      const rank = this.computeRank(this.clearTimeMs);
      this.emit({ type: 'cleared', clearTimeMs: this.clearTimeMs, rank });
    }
  }

  public getSnapshot(): GameSnapshot {
    const evaluation = this.evaluateBoard();
    return {
      stage: this.stage,
      placements: Object.fromEntries(
        Object.entries(this.placements).map(([k, v]) => [
          k,
          { ...v, orientation: [...v.orientation] as unknown as Orientation3D },
        ])
      ),
      adapters: Object.fromEntries(
        Object.entries(this.adapters).map(([k, v]) => [
          k,
          { ...v, orientation: [...v.orientation] as unknown as Orientation3D },
        ])
      ),
      selectedDeviceId: this.selectedDeviceId,
      selectedAdapterId: this.selectedAdapterId,
      evaluation,
      timerRunning: this.timerRunning,
      elapsedMs: this.elapsedMs,
      moveCount: this.moveCount,
      tapCount: this.tapCount,
      dragCount: this.dragCount,
      isCleared: this.isCleared,
      clearTimeMs: this.clearTimeMs,
      rank: this.clearTimeMs !== null ? this.computeRank(this.clearTimeMs) : null,
      resetCount: this.resetCount,
      interferenceEvents: this.interferenceEvents,
    };
  }
}

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export { ORIENTATION_IDENTITY };
