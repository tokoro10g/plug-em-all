import type { Orientation3D } from './orientation';

export type PortType = 'ac' | 'usb-a' | 'usb-c';

/** 90-degree clockwise steps around the vertical Y axis (0 = 0°, 1 = 90°, 2 = 180°, 3 = 270°). */
export type RotationStep = 0 | 1 | 2 | 3;

export type PinType = 'ac-2pin' | 'ac-3pin' | 'usb-a' | 'usb-c';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LocalBox {
  /** Center position relative to the plug's socket insertion point (0, 0, 0) at rotation 0. */
  cx: number;
  cy: number;
  cz: number;
  /** Dimensions along local X, Y, Z axes. */
  w: number;
  h: number;
  d: number;
  part: 'body' | 'cable' | 'accent';
  color?: string;
  collidable?: boolean;
}

export interface Box3D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CableExit {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  /** Opaque cable length from the exit point. */
  solidLength?: number;
  /** Fade-out tail length drawn beyond solidLength (also collides). */
  fadeLength?: number;
  /** Cable cross-section radius for both rendering and collision box. */
  radius?: number;
  /** Legacy total length fallback if solidLength is omitted. */
  length?: number;
  /** Whether the cable participates in collision detection (default true). */
  collidable?: boolean;
}

export interface PlugVariant {
  mode: PortType;
  pinType: PinType;
  label: string;
  /** Valid physical orientations this connector can be turned to (e.g. [0] for 3-pin, [0, 2] for 2-pin/USB-A). */
  allowedRotations: RotationStep[];
  /** Starting rotation when switching into or initializing this variant (e.g. 2 for upside-down USB-A!). */
  initialRotation?: RotationStep;
  boxes: LocalBox[];
  cableExit: CableExit;
}

export interface DeviceDefinition {
  id: string;
  name: string;
  shortName: string;
  color: string;
  accentColor: string;
  /** Optional explicit jacket color for the cable (defaults to light/dark derived from body color). */
  cableColor?: string;
  /** Optional surface finish for the cable jacket. */
  cableStyle?: 'smooth' | 'braided';
  defaultMode: PortType;
  /** Fixed staging home position on the desk surface when unplugged. */
  homePosition: Vec3;
  variants: Partial<Record<PortType, PlugVariant>>;
}

export interface SocketDefinition {
  id: string;
  label: string;
  type: PortType;
  x: number;
  y: number;
  z: number;
  /** Outward surface normal of the socket (default top-facing {0, 1, 0}). */
  normal?: Vec3;
  /** Base orientation of this socket in 90° clockwise steps (0 = 0°, 1 = 90°). Defaults to 0. */
  baseRotation?: RotationStep;
  /** Whether this AC socket has a 3rd ground hole (defaults to true for AC sockets). */
  supports3Pin?: boolean;
  /** Optional explicit override of accepted Y-rotations (legacy convenience). */
  acceptedRotations?: RotationStep[];
}

export interface ObstacleBox {
  id: string;
  label: string;
  box: Box3D;
}

export interface PowerStripDefinition {
  centerX: number;
  centerZ: number;
  width: number;
  height: number;
  depth: number;
  /** Optional housing color override (defaults to matte off-white #f8fafc). */
  bodyColor?: string;
  /** Optional base plate / seam color override (defaults to #cbd5e1). */
  seamColor?: string;
  /** Optional socket faceplate color override (defaults to #f1f5f9). */
  plateColor?: string;
  /** Optional supply cord color override (defaults to #27272a). */
  cordColor?: string;
  /** Optional lightweight procedural surface theme for the desk/floor background. */
  surfaceTheme?:
    | 'desk-light'
    | 'desk-wood'
    | 'desk-walnut'
    | 'desk-linen'
    | 'desk-sage'
    | 'desk-charcoal'
    | 'desk-slate'
    | 'floor-tile'
    | 'floor-grass'
    | 'warehouse';
  /** Y coordinate of the desk surface supporting the strip (defaults to -height). */
  deskY?: number;
  sockets: SocketDefinition[];
  obstacles: ObstacleBox[];
}

/** Stored base cutoffs in milliseconds; S and A use 1.5x, and B uses 2.25x. */
interface StageRankThresholds {
  S: number; // ms
  A: number; // ms
  B: number; // ms
}

export interface AdapterPortDefinition {
  /** Unique port ID within this adapter (e.g. 'usb-1', 'usb-2', 'ac-1'). */
  id: string;
  type: PortType;
  /** Local offset of the port insertion face relative to the adapter's AC pin anchor (0,0,0). */
  localOffset: Vec3;
  /** Outward surface normal of this port in adapter-local space (defaults to {0, 1, 0}). */
  normal?: Vec3;
  /** Port's internal orientation offset relative to the adapter (e.g. 2 = 180° flipped USB-A tongue). */
  baseRotation?: RotationStep;
  /** For AC output ports, whether this port accepts 3-pin grounded plugs (defaults to true). */
  supports3Pin?: boolean;
  /** Optional device ID whose cable starts plugged into this port at stage start. */
  initialDeviceId?: string;
  /** Optional child adapter ID that starts plugged into this AC port at stage start. */
  initialAdapterId?: string;
}

/** A reusable physical AC adapter (e.g. 1-port/multi-port USB wall charger, 2P-3P converter, corner tap). */
export interface AdapterDefinition {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  pinType: PinType;
  /** Optional initial Y-rotation step when resting on the desk (default 0). */
  initialRotation?: RotationStep;
  homePosition: Vec3;
  boxes: LocalBox[];
  /** One or more output ports hosted by this adapter. */
  ports: AdapterPortDefinition[];
}

export interface StageDefinition {
  id: string;
  number: number;
  title: string;
  /** Optional English stage title for EN localization. */
  titleEn?: string;
  /** Optional short flavor-text quip flashed for ~2s before the 3-2-1 countdown. */
  introLineJa?: string;
  introLineEn?: string;
  /** Optional follow-up intro quips shown sequentially after introLineJa/introLineEn. */
  extraIntroLines?: Array<{ ja: string; en: string }>;
  /** Optional localized difficulty label shown on Daily/Random clear screens & SNS shares. */
  difficultyLabelJa?: string;
  difficultyLabelEn?: string;
  strip: PowerStripDefinition;
  devices: DeviceDefinition[];
  /** Reusable physical adapters (e.g. detachable AC-to-USB wall chargers, multi-taps, 2P-3P converters). */
  adapters: AdapterDefinition[];
  rankThresholds: StageRankThresholds;
  /** Target par move count for full move score (5,000 pt). */
  parMoves: number;
}

export interface AdapterPlacementState {
  adapterId: string;
  orientation: Orientation3D;
  /** Power-strip AC socket where this adapter is directly plugged (null if on desk or inside another adapter). */
  socketId: string | null;
  /** Parent adapter ID if daisy-chained into another adapter's AC port (mutually exclusive with socketId). */
  hostAdapterId: string | null;
  /** Specific port ID on `hostAdapterId` where this adapter is plugged. */
  hostPortId: string | null;
}

export interface DevicePlacementState {
  deviceId: string;
  mode: PortType;
  /** Exact 3D discrete orientation (24 cube orientations) of this plug/cable. */
  orientation: Orientation3D;
  /** Power-strip socket where this device is directly plugged (null if on desk or inside an adapter). */
  socketId: string | null;
  /** Reusable adapter ID where this plug/cable is currently plugged (mutually exclusive with socketId). */
  hostAdapterId: string | null;
  /** Specific port ID on `hostAdapterId` where this plug/cable is currently plugged. */
  hostPortId: string | null;
}

export type IssueCode =
  | 'no_ground_hole'
  | 'wrong_orientation_3p'
  | 'wrong_orientation_usb_a'
  | 'wrong_orientation_plug'
  | 'wrong_port'
  | 'obstacle_collision'
  | 'entity_overlap';

type DeviceValidationStatus =
  | 'unplugged'
  | 'valid'
  | 'conflict'
  | 'wrong_port'
  | 'wrong_orientation';

export interface DeviceEvaluation {
  deviceId: string;
  status: DeviceValidationStatus;
  collidingWith: string[];
  issueCode?: IssueCode;
  obstacleId?: string;
  reason?: string;
}

export interface BoardEvaluation {
  devices: Record<string, DeviceEvaluation>;
  poweredCount: number;
  totalCount: number;
  conflictCount: number;
  isCleared: boolean;
}

export type ClearRank = 'S' | 'A' | 'B' | 'C';
