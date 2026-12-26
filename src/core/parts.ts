import type { AdapterDefinition, DeviceDefinition, RotationStep, Vec3 } from './types';

export interface PartPlacementOptions {
  id: string;
  homePosition: Vec3;
  color?: string;
  accentColor?: string;
  initialRotation?: RotationStep;
}

/** Plain slim 2-pin AC plug (JIS Type A straight molded plug). */
export function createPlain2PinPlug(
  opts: PartPlacementOptions & { name?: string; shortName?: string }
): DeviceDefinition {
  const color = opts.color ?? '#f4f4f5';
  const isLight = color.toLowerCase().startsWith('#f') || color.toLowerCase().startsWith('#e');
  return {
    id: opts.id,
    name: opts.name ?? '2ピンプラグ',
    shortName: opts.shortName ?? '2P',
    color,
    accentColor: opts.accentColor ?? (isLight ? '#d4d4d8' : '#3f3f46'),
    defaultMode: 'ac',
    homePosition: opts.homePosition,
    variants: {
      ac: {
        mode: 'ac',
        pinType: 'ac-2pin',
        label: '標準2ピンプラグ',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: 0, cy: 0.3, cz: -0.04, w: 0.44, h: 0.6, d: 0.4, part: 'body' },
          {
            cx: 0,
            cy: 0.72,
            cz: -0.04,
            w: 0.15,
            h: 0.26,
            d: 0.15,
            part: 'cable',
            color: isLight ? '#e5e7eb' : '#18181b',
          },
        ],
        cableExit: {
          x: 0,
          y: 0.84,
          z: -0.04,
          dirX: 0,
          dirY: 1,
          dirZ: 0,
          solidLength: 1.5,
          fadeLength: 0.75,
          radius: 0.042,
        },
      },
    },
  };
}

/** Bulky matte wall-wart AC adapter with configurable cable exit ('side' | 'top') and blade orientation ('normal' | 'cross'). */
export function createLargeWallWart(
  opts: PartPlacementOptions & {
    name?: string;
    shortName?: string;
    width?: number;
    depth?: number;
    height?: number;
    cableExitSide?: 'side' | 'top';
    crossProngs?: boolean;
  }
): DeviceDefinition {
  const h = opts.height ?? 1.12;
  const rawW = opts.width ?? 1.24;
  const rawD = opts.depth ?? 0.84;
  const w = opts.crossProngs ? rawD : rawW;
  const d = opts.crossProngs ? rawW : rawD;
  const isTopExit = opts.cableExitSide === 'top';
  const offsetX = opts.crossProngs ? 0 : -0.1;
  const offsetZ = opts.crossProngs ? 0.1 : 0;

  const cableBoot = isTopExit
    ? { cx: offsetX, cy: h + 0.1, cz: offsetZ, w: 0.2, h: 0.2, d: 0.2, part: 'cable' as const, color: '#18181b' }
    : opts.crossProngs
      ? { cx: offsetX + w / 2 + 0.1, cy: Math.min(0.42, h * 0.42), cz: offsetZ, w: 0.2, h: 0.2, d: 0.2, part: 'cable' as const, color: '#18181b' }
      : { cx: offsetX, cy: Math.min(0.42, h * 0.42), cz: offsetZ + d / 2 + 0.1, w: 0.2, h: 0.2, d: 0.2, part: 'cable' as const, color: '#18181b' };

  const cableExit = isTopExit
    ? { x: offsetX, y: h + 0.2, z: offsetZ, dirX: 0, dirY: 1, dirZ: 0, solidLength: 1.55, fadeLength: 0.75, radius: 0.052 }
    : opts.crossProngs
      ? { x: offsetX + w / 2 + 0.2, y: Math.min(0.42, h * 0.42), z: offsetZ, dirX: 1, dirY: 0, dirZ: 0, solidLength: 1.65, fadeLength: 0.75, radius: 0.052 }
      : { x: offsetX, y: Math.min(0.42, h * 0.42), z: offsetZ + d / 2 + 0.2, dirX: 0, dirY: 0, dirZ: 1, solidLength: 1.65, fadeLength: 0.75, radius: 0.052 };

  return {
    id: opts.id,
    name: opts.name ?? '大型ACアダプター',
    shortName: opts.shortName ?? '大型AC',
    color: opts.color ?? '#22262c',
    accentColor: opts.accentColor ?? '#3f4752',
    defaultMode: 'ac',
    homePosition: opts.homePosition,
    variants: {
      ac: {
        mode: 'ac',
        pinType: 'ac-2pin',
        label: isTopExit
          ? '大型ACアダプター（上出し）'
          : opts.crossProngs
            ? '大型ACアダプター（横向き刃）'
            : '大型ACアダプター 2ピン',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: offsetX, cy: h / 2, cz: offsetZ, w, h, d, part: 'body' },
          cableBoot,
        ],
        cableExit,
      },
    },
  };
}

/** Realistic matte-black 3-pin grounded PC plug (NEMA 5-15P). */
export function createGrounded3PinPlug(
  opts: PartPlacementOptions & { name?: string; shortName?: string }
): DeviceDefinition {
  return {
    id: opts.id,
    name: opts.name ?? '3ピン電源',
    shortName: opts.shortName ?? '3P',
    color: opts.color ?? '#27272a',
    accentColor: opts.accentColor ?? '#52525b',
    defaultMode: 'ac',
    homePosition: opts.homePosition,
    variants: {
      ac: {
        mode: 'ac',
        pinType: 'ac-3pin',
        label: '3ピン標準プラグ',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          // Exact visual bounds along blade↔ground axis: slab reaches -0.22, ridge tip reaches +0.345
          { cx: 0, cy: 0.46, cz: 0.062, w: 0.66, h: 0.92, d: 0.566, part: 'body' },
          {
            cx: 0,
            cy: 1.07,
            cz: -0.06,
            w: 0.2,
            h: 0.3,
            d: 0.2,
            part: 'cable',
            color: '#18181b',
          },
        ],
        cableExit: {
          x: 0,
          y: 1.21,
          z: -0.06,
          dirX: 0,
          dirY: 1,
          dirZ: 0,
          solidLength: 1.5,
          fadeLength: 0.75,
          radius: 0.064,
        },
      },
    },
  };
}

/** Tall smooth USB-A cable connector (white or matte-black). */
interface UsbACableStyleSpec {
  name: string;
  color: string;
  accent: string;
  cable: string;
  cableStyle: 'smooth' | 'braided';
}

export const USB_A_CABLE_STYLES = {
  white: {
    name: '白USBケーブル',
    color: '#f8fafc',
    accent: '#e2e8f0',
    cable: '#e5e7eb',
    cableStyle: 'smooth',
  },
  black: {
    name: '黒USBケーブル',
    color: '#272a30',
    accent: '#3f444e',
    cable: '#1c1f24',
    cableStyle: 'smooth',
  },
  red: {
    name: 'オレンジUSBケーブル',
    color: '#d95b1e',
    accent: '#fb923c',
    cable: '#c2410c',
    cableStyle: 'smooth',
  },
  'silver-braid': {
    name: '銀編みUSBケーブル',
    color: '#7d8590',
    accent: '#cbd5e1',
    cable: '#949ca6',
    cableStyle: 'braided',
  },
} as const satisfies Record<string, UsbACableStyleSpec>;

export type UsbACableVariant = keyof typeof USB_A_CABLE_STYLES;

export function createUsbACable(
  opts: PartPlacementOptions & { name?: string; shortName?: string; variant?: UsbACableVariant }
): DeviceDefinition {
  const v = opts.variant ?? 'white';
  const isWhite = v === 'white';
  const style = USB_A_CABLE_STYLES[v];
  return {
    id: opts.id,
    name: opts.name ?? style.name,
    shortName: opts.shortName ?? 'USB',
    color: opts.color ?? style.color,
    accentColor: opts.accentColor ?? style.accent,
    cableColor: style.cable,
    cableStyle: style.cableStyle,
    defaultMode: 'usb-a',
    homePosition: opts.homePosition,
    variants: {
      'usb-a': {
        mode: 'usb-a',
        pinType: 'usb-a',
        label: `${style.name.replace('ケーブル', '-Aケーブル')}`,
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: isWhite
          ? [
              { cx: 0, cy: 0.36, cz: 0, w: 0.22, h: 0.72, d: 0.38, part: 'body' },
              {
                cx: 0,
                cy: 0.85,
                cz: 0,
                w: 0.13,
                h: 0.28,
                d: 0.16,
                part: 'cable',
                color: '#e5e7eb',
              },
            ]
          : [
              { cx: 0, cy: 0.34, cz: 0, w: 0.21, h: 0.68, d: 0.36, part: 'body' },
              {
                cx: 0,
                cy: 0.81,
                cz: 0,
                w: 0.12,
                h: 0.26,
                d: 0.15,
                part: 'cable',
                color: '#18181b',
              },
            ],
        cableExit: isWhite
          ? {
              x: 0,
              y: 0.98,
              z: 0,
              dirX: 0,
              dirY: 1,
              dirZ: 0,
              solidLength: 1.45,
              fadeLength: 0.7,
              radius: 0.044,
            }
          : {
              x: 0,
              y: 0.94,
              z: 0,
              dirX: 0,
              dirY: 1,
              dirZ: 0,
              solidLength: 1.4,
              fadeLength: 0.7,
              radius: 0.042,
            },
      },
    },
  };
}

/** Single-port white or black AC-to-USB-A wall charger brick. */
export function createSingleUsbACharger(opts: {
  id: string;
  homePosition: Vec3;
  variant: 'white' | 'black';
  portBaseRotation?: RotationStep;
  initialRotation?: RotationStep;
  initialDeviceId?: string;
}): AdapterDefinition {
  const isWhite = opts.variant === 'white';
  return {
    id: opts.id,
    name: isWhite ? '白USB充電器' : '黒USB充電器',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: isWhite ? '#e2e8f0' : '#3f444e',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: isWhite
      ? [{ cx: 0.22, cy: 0.5, cz: 0, w: 1.12, h: 1.0, d: 0.84, part: 'body' }]
      : [{ cx: 0.21, cy: 0.43, cz: 0, w: 1.08, h: 0.86, d: 0.78, part: 'body' }],
    ports: [
      {
        id: 'usb-1',
        type: 'usb-a',
        localOffset: isWhite ? { x: 0.22, y: 1.0, z: 0 } : { x: 0.21, y: 0.86, z: 0 },
        baseRotation: opts.portBaseRotation ?? (isWhite ? 2 : 0),
        initialDeviceId: opts.initialDeviceId,
      },
    ],
  };
}

/** Compact 2-port AC-to-USB-A wall charger brick (hosts two USB-A cables side-by-side!). */
export function createDualUsbACharger(opts: {
  id: string;
  homePosition: Vec3;
  variant?: 'white' | 'black';
  initialRotation?: RotationStep;
  initialDeviceIds?: [string?, string?];
}): AdapterDefinition {
  const isWhite = (opts.variant ?? 'white') === 'white';
  return {
    id: opts.id,
    name: '2口USB充電器',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: isWhite ? '#e2e8f0' : '#3f444e',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.46, cz: 0.14, w: 1.16, h: 0.92, d: 0.86, part: 'body' }],
    ports: [
      {
        id: 'usb-1',
        type: 'usb-a',
        localOffset: { x: -0.27, y: 0.92, z: 0.14 },
        baseRotation: 0,
        initialDeviceId: opts.initialDeviceIds?.[0],
      },
      {
        id: 'usb-2',
        type: 'usb-a',
        localOffset: { x: 0.27, y: 0.92, z: 0.14 },
        baseRotation: 2,
        initialDeviceId: opts.initialDeviceIds?.[1],
      },
    ],
  };
}

/** Narrow-width, deeper 2-port USB-A charger (ports stacked along Z so it fits tight X gaps). */
export function createSlimDualUsbACharger(opts: {
  id: string;
  homePosition: Vec3;
  variant?: 'white' | 'black';
  width?: number;
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const isWhite = (opts.variant ?? 'black') === 'white';
  return {
    id: opts.id,
    name: 'スリム縦長2口充電器',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: isWhite ? '#e2e8f0' : '#3f444e',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.48, cz: 0.12, w: opts.width ?? 0.76, h: 0.96, d: 1.18, part: 'body' }],
    ports: [
      { id: 'usb-1', type: 'usb-a', localOffset: { x: 0, y: 0.96, z: -0.16 }, baseRotation: 0 },
      { id: 'usb-2', type: 'usb-a', localOffset: { x: 0, y: 0.96, z: 0.4 }, baseRotation: 2 },
    ],
  };
}

/** Slim 1-port USB-A charger whose port faces sideways (+X). */
export function createSidePortUsbACharger(opts: {
  id: string;
  homePosition: Vec3;
  variant?: 'white' | 'black';
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const isWhite = (opts.variant ?? 'white') === 'white';
  return {
    id: opts.id,
    name: '横出し1口充電器',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: isWhite ? '#e2e8f0' : '#3f444e',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.36, cz: 0, w: 0.62, h: 0.72, d: 0.68, part: 'body' }],
    ports: [
      {
        id: 'usb-1',
        type: 'usb-a',
        localOffset: { x: 0.31, y: 0.36, z: 0 },
        normal: { x: 1, y: 0, z: 0 },
        baseRotation: 0,
      },
    ],
  };
}

/** Ultra-compact 1-port USB-A cube charger. */
export function createCompactCubeUsbACharger(opts: {
  id: string;
  homePosition: Vec3;
  variant?: 'white' | 'black';
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const isWhite = (opts.variant ?? 'black') === 'white';
  return {
    id: opts.id,
    name: '小型キューブ充電器',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: isWhite ? '#e2e8f0' : '#3f444e',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.34, cz: 0, w: 0.64, h: 0.68, d: 0.64, part: 'body' }],
    ports: [
      { id: 'usb-1', type: 'usb-a', localOffset: { x: 0, y: 0.68, z: 0 }, baseRotation: 0 },
    ],
  };
}

/** Compact 2-pin to 3-pin grounded AC conversion adapter (with green/yellow ground wire accent). */
export function create2Pto3PAdapter(opts: {
  id: string;
  homePosition: Vec3;
  variant?: 'white' | 'black';
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const isWhite = (opts.variant ?? 'black') === 'white';
  return {
    id: opts.id,
    name: '2P-3P変換アダプター',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: '#eab308',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.34, cz: 0, w: 0.78, h: 0.68, d: 0.72, part: 'body' }],
    ports: [
      {
        id: 'ac-3p',
        type: 'ac',
        localOffset: { x: 0, y: 0.68, z: 0 },
        baseRotation: 0,
        supports3Pin: true,
      },
    ],
  };
}

/** Classic compact 3-way AC triple tap (top + front + back 2-pin outlets for 3D daisy-chaining!). */
export function createCorner3WayTap(opts: {
  id: string;
  homePosition: Vec3;
  variant?: 'white' | 'black';
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const isWhite = (opts.variant ?? 'white') === 'white';
  return {
    id: opts.id,
    name: '3個口トリプルタップ',
    color: isWhite ? '#f8fafc' : '#272a30',
    accentColor: isWhite ? '#cbd5e1' : '#3f444e',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.36, cz: 0, w: 0.78, h: 0.72, d: 0.78, part: 'body' }],
    ports: [
      {
        id: 'ac-top',
        type: 'ac',
        localOffset: { x: 0, y: 0.72, z: 0 },
        normal: { x: 0, y: 1, z: 0 },
        baseRotation: 0,
        supports3Pin: false,
      },
      {
        id: 'ac-front',
        type: 'ac',
        localOffset: { x: 0, y: 0.36, z: 0.39 },
        normal: { x: 0, y: 0, z: 1 },
        baseRotation: 0,
        supports3Pin: false,
      },
      {
        id: 'ac-back',
        type: 'ac',
        localOffset: { x: 0, y: 0.36, z: -0.39 },
        normal: { x: 0, y: 0, z: -1 },
        baseRotation: 0,
        supports3Pin: false,
      },
    ],
  };
}

/** Slim reversible USB-C cable connector (no wrong-side flip!). */
interface UsbCCableStyleSpec {
  color: string;
  accent: string;
  cable: string;
  cableStyle: 'smooth' | 'braided';
}

export const USB_C_CABLE_STYLES = {
  teal: { color: '#0f766e', accent: '#14b8a6', cable: '#115e59', cableStyle: 'smooth' },
  silver: { color: '#e2e8f0', accent: '#94a3b8', cable: '#cbd5e1', cableStyle: 'smooth' },
  dark: { color: '#334155', accent: '#64748b', cable: '#1e293b', cableStyle: 'smooth' },
  red: { color: '#d95b1e', accent: '#fb923c', cable: '#c2410c', cableStyle: 'smooth' },
  'silver-braid': { color: '#7d8590', accent: '#cbd5e1', cable: '#949ca6', cableStyle: 'braided' },
} as const satisfies Record<string, UsbCCableStyleSpec>;

export type UsbCCableVariant = keyof typeof USB_C_CABLE_STYLES;

export function createUsbCCable(
  opts: PartPlacementOptions & { name?: string; shortName?: string; variant?: UsbCCableVariant }
): DeviceDefinition {
  const v = opts.variant ?? 'teal';
  const style = USB_C_CABLE_STYLES[v];
  return {
    id: opts.id,
    name: opts.name ?? 'USB-Cケーブル',
    shortName: opts.shortName ?? 'USB-C',
    color: opts.color ?? style.color,
    accentColor: opts.accentColor ?? style.accent,
    cableColor: style.cable,
    cableStyle: style.cableStyle,
    defaultMode: 'usb-c',
    homePosition: opts.homePosition,
    variants: {
      'usb-c': {
        mode: 'usb-c',
        pinType: 'usb-c',
        label: 'USB-Cケーブル（裏表なし）',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: 0, cy: 0.28, cz: 0, w: 0.16, h: 0.56, d: 0.28, part: 'body' },
          { cx: 0, cy: 0.68, cz: 0, w: 0.1, h: 0.24, d: 0.12, part: 'cable', color: style.cable },
        ],
        cableExit: {
          x: 0,
          y: 0.8,
          z: 0,
          dirX: 0,
          dirY: 1,
          dirZ: 0,
          solidLength: 1.4,
          fadeLength: 0.7,
          radius: 0.036,
        },
      },
    },
  };
}

/** Compact GaN-style combo charger (1×USB-C + 1×USB-A) with customizable silhouette size. */
export function createComboUsbCharger(opts: {
  id: string;
  homePosition: Vec3;
  color?: string;
  width?: number;
  depth?: number;
  height?: number;
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const w = opts.width ?? 0.96;
  const d = opts.depth ?? 0.92;
  const h = opts.height ?? 1.04;
  return {
    id: opts.id,
    name: 'GaN 2口充電器(C+A)',
    color: opts.color ?? '#334155',
    accentColor: '#14b8a6',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: h / 2, cz: 0, w, h, d, part: 'body' }],
    ports: [
      { id: 'usb-c1', type: 'usb-c', localOffset: { x: -w * 0.23, y: h, z: 0 }, baseRotation: 0 },
      { id: 'usb-a1', type: 'usb-a', localOffset: { x: w * 0.23, y: h, z: 0 }, baseRotation: 0 },
    ],
  };
}

/** Daily-exclusive 3-way AC triple tap whose TOP outlet is rotated 90° relative to standard taps! */
export function createRotatedTopTripleTap(opts: {
  id: string;
  homePosition: Vec3;
  color?: string;
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const color = opts.color ?? '#475569';
  return {
    id: opts.id,
    name: '90°回転トリプルタップ',
    color,
    accentColor: '#f59e0b',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [{ cx: 0, cy: 0.36, cz: 0, w: 0.78, h: 0.72, d: 0.78, part: 'body' }],
    ports: [
      {
        id: 'ac-top',
        type: 'ac',
        localOffset: { x: 0, y: 0.72, z: 0 },
        normal: { x: 0, y: 1, z: 0 },
        baseRotation: 1,
        supports3Pin: false,
      },
      {
        id: 'ac-front',
        type: 'ac',
        localOffset: { x: 0, y: 0.36, z: 0.39 },
        normal: { x: 0, y: 0, z: 1 },
        baseRotation: 0,
        supports3Pin: false,
      },
      {
        id: 'ac-back',
        type: 'ac',
        localOffset: { x: 0, y: 0.36, z: -0.39 },
        normal: { x: 0, y: 0, z: -1 },
        baseRotation: 0,
        supports3Pin: false,
      },
    ],
  };
}

/**
 * Daily-exclusive short 90°-bent extension cord adapter (matching molded 2-pin extension cords).
 * Rises vertically from the male plug, curves smoothly 90° toward +Z, and ends in a horizontal 2-pin socket.
 */
export function createShortBentExtension(opts: {
  id: string;
  homePosition: Vec3;
  color?: string;
  rise?: number;
  reach?: number;
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const color = opts.color ?? '#f4f4f5';
  const rise = opts.rise ?? 1.06;
  const reach = opts.reach ?? 1.12;
  // Exact dimensions matching createPlain2PinPlug (w: 0.44, length: 0.6, d: 0.4)
  const plugW = 0.44;
  const plugH = 0.6;
  const plugD = 0.4;
  const headW = 0.44;
  const headH = 0.4;
  const headD = 0.6;
  const headCenterZ = reach;
  const vertLen = Math.max(0.18, rise - plugH);
  const horizLen = Math.max(0.28, reach - headD / 2);
  return {
    id: opts.id,
    name: '短い延長コード',
    color,
    accentColor: '#94a3b8',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [
      { cx: 0, cy: plugH / 2, cz: 0, w: plugW, h: plugH, d: plugD, part: 'body' },
      { cx: 0, cy: plugH + vertLen / 2, cz: 0, w: 0.15, h: vertLen, d: 0.15, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise - 0.09, cz: 0.09, w: 0.15, h: 0.1, d: 0.1, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise, cz: horizLen / 2, w: 0.15, h: 0.15, d: horizLen, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise, cz: headCenterZ, w: headW, h: headH, d: headD, part: 'body' },
    ],
    ports: [
      {
        id: 'ext-ac',
        type: 'ac',
        localOffset: { x: 0, y: rise, z: headCenterZ + headD / 2 },
        normal: { x: 0, y: 0, z: 1 },
        baseRotation: 0,
        supports3Pin: false,
      },
    ],
  };
}

/**
 * Daily-exclusive 2-outlet Y-splitter extension cord adapter.
 * Rises from the male plug to a compact splitter hub, then branches outward (±X) with tight 90° bends into two 2-pin sockets facing +Z.
 */
export function createYSplitterExtension(opts: {
  id: string;
  homePosition: Vec3;
  color?: string;
  rise?: number;
  reach?: number;
  spread?: number;
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const color = opts.color ?? '#f4f4f5';
  const rise = opts.rise ?? 1.02;
  const reach = opts.reach ?? 1.38;
  const spread = opts.spread ?? 0.56;
  // Exact dimensions matching createPlain2PinPlug (w: 0.44, length: 0.6, d: 0.4)
  const plugW = 0.44;
  const plugH = 0.6;
  const plugD = 0.4;
  const hubZ = reach * 0.4;
  const hubH = 0.24;
  const hubW = 0.42;
  const hubD = 0.42;
  const headW = 0.44;
  const headH = 0.4;
  const headD = 0.6;
  const hubBackZ = hubZ - hubD / 2;
  const headBackZ = reach - headD / 2;

  // Match the tight bent stem and orthogonal 90°-bent arms in src/scene/plugBuilder.ts
  // Leave the outer bend corners chamfered and fill the inner curve corners for tight coverage.
  const stemVertLen = Math.max(0.18, rise - plugH);
  const stemHorizLen = Math.max(0.1, hubBackZ + 0.03);
  const armThick = 0.124; // matches visual tube radius 0.062
  const armStartX = hubW / 2 - 0.02;
  const armHorizXLen = Math.max(0.1, spread - armStartX);
  const armHorizXCenter = armStartX + armHorizXLen / 2;
  const armHorizZLen = Math.max(0.1, headBackZ + 0.04 - hubZ);
  const armHorizZCenter = hubZ + armHorizZLen / 2;
  return {
    id: opts.id,
    name: '二股延長コード',
    color,
    accentColor: '#94a3b8',
    pinType: 'ac-2pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [
      { cx: 0, cy: plugH / 2, cz: 0, w: plugW, h: plugH, d: plugD, part: 'body' },
      { cx: 0, cy: plugH + stemVertLen / 2, cz: 0, w: 0.15, h: stemVertLen, d: 0.15, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise - 0.09, cz: 0.09, w: 0.15, h: 0.1, d: 0.1, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise, cz: stemHorizLen / 2, w: 0.15, h: 0.15, d: stemHorizLen, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise, cz: hubZ, w: hubW, h: hubH, d: hubD, part: 'body' },
      { cx: -armHorizXCenter, cy: rise, cz: hubZ, w: armHorizXLen, h: armThick, d: armThick, part: 'cable', color, collidable: true },
      { cx: -(spread - 0.075), cy: rise, cz: hubZ + 0.075, w: 0.085, h: armThick, d: 0.085, part: 'cable', color, collidable: true },
      { cx: -spread, cy: rise, cz: armHorizZCenter, w: armThick, h: armThick, d: armHorizZLen, part: 'cable', color, collidable: true },
      { cx: armHorizXCenter, cy: rise, cz: hubZ, w: armHorizXLen, h: armThick, d: armThick, part: 'cable', color, collidable: true },
      { cx: spread - 0.075, cy: rise, cz: hubZ + 0.075, w: 0.085, h: armThick, d: 0.085, part: 'cable', color, collidable: true },
      { cx: spread, cy: rise, cz: armHorizZCenter, w: armThick, h: armThick, d: armHorizZLen, part: 'cable', color, collidable: true },
      { cx: -spread, cy: rise, cz: reach, w: headW, h: headH, d: headD, part: 'body' },
      { cx: spread, cy: rise, cz: reach, w: headW, h: headH, d: headD, part: 'body' },
    ],
    ports: [
      {
        id: 'y-left',
        type: 'ac',
        localOffset: { x: -spread, y: rise, z: reach + headD / 2 },
        normal: { x: 0, y: 0, z: 1 },
        baseRotation: 0,
        supports3Pin: false,
      },
      {
        id: 'y-right',
        type: 'ac',
        localOffset: { x: spread, y: rise, z: reach + headD / 2 },
        normal: { x: 0, y: 0, z: 1 },
        baseRotation: 0,
        supports3Pin: false,
      },
    ],
  };
}

/**
 * Grounded 3-pin 90°-bent extension cord adapter (NEMA 5-15P to 5-15R).
 * Matches `createGrounded3PinPlug` head dimensions so existing 3P plugs seat flush.
 */
export function create3PinExtension(opts: {
  id: string;
  homePosition: Vec3;
  color?: string;
  rise?: number;
  reach?: number;
  initialRotation?: RotationStep;
}): AdapterDefinition {
  const color = opts.color ?? '#27272a';
  const rise = opts.rise ?? 1.48;
  const reach = opts.reach ?? 1.38;
  // Exact dimensions matching createGrounded3PinPlug (w: 0.66, h: 0.92, d: 0.66)
  const plugW = 0.66;
  const plugH = 0.92;
  const headW = 0.66;
  const headD = 0.92;
  const z0 = -0.06; // matches AC_3PIN_BLADE_SLOT_Z
  const cableThick = 0.15; // matches visual tube radius 0.068
  const vertLen = Math.max(0.22, rise - plugH);
  const horizEndZ = reach - headD / 2 + 0.04;
  const horizLen = Math.max(0.28, horizEndZ - z0);
  return {
    id: opts.id,
    name: '3P延長コード',
    color,
    accentColor: '#52525b',
    pinType: 'ac-3pin',
    initialRotation: opts.initialRotation ?? 0,
    homePosition: opts.homePosition,
    boxes: [
      // Exact visual bounds along the blade↔ground axis: slab reaches -0.22, ridge tip reaches +0.345
      { cx: 0, cy: plugH / 2, cz: 0.062, w: plugW, h: plugH, d: 0.566, part: 'body' },
      { cx: 0, cy: plugH + vertLen / 2, cz: z0, w: cableThick, h: vertLen, d: cableThick, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise - 0.09, cz: z0 + 0.09, w: cableThick, h: 0.1, d: 0.1, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise, cz: (z0 + horizEndZ) / 2, w: cableThick, h: cableThick, d: horizLen, part: 'cable', color, collidable: true },
      { cx: 0, cy: rise - 0.062, cz: reach, w: headW, h: 0.566, d: headD, part: 'body' },
    ],
    ports: [
      {
        id: 'ext-3p',
        type: 'ac',
        localOffset: { x: 0, y: rise, z: reach + headD / 2 },
        normal: { x: 0, y: 0, z: 1 },
        baseRotation: 0,
        supports3Pin: true,
      },
    ],
  };
}

/**
 * Low-profile horizontal side-exit 2-pin AC plug (flat L-cap plug).
 * Cable exits straight sideways along +Z so it clears low overhangs and sits flush on desks.
 */
export function createSideExitPlug(
  opts: PartPlacementOptions & { name?: string; shortName?: string }
): DeviceDefinition {
  const color = opts.color ?? '#f4f4f5';
  const isLight = color.toLowerCase().startsWith('#f') || color.toLowerCase().startsWith('#e');
  const cableColor = isLight ? '#e5e7eb' : '#18181b';
  return {
    id: opts.id,
    name: opts.name ?? '水平出しプラグ',
    shortName: opts.shortName ?? '水平2P',
    color,
    accentColor: opts.accentColor ?? (isLight ? '#d4d4d8' : '#3f3f46'),
    defaultMode: 'ac',
    homePosition: opts.homePosition,
    variants: {
      ac: {
        mode: 'ac',
        pinType: 'ac-2pin',
        label: '水平出し2ピンプラグ',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: 0, cy: 0.17, cz: 0.04, w: 0.44, h: 0.34, d: 0.48, part: 'body' },
          { cx: 0, cy: 0.17, cz: 0.39, w: 0.15, h: 0.15, d: 0.24, part: 'cable', color: cableColor },
        ],
        cableExit: {
          x: 0,
          y: 0.17,
          z: 0.51,
          dirX: 0,
          dirY: 0,
          dirZ: 1,
          solidLength: 1.55,
          fadeLength: 0.75,
          radius: 0.042,
        },
      },
    },
  };
}

/**
 * Bent L-shaped 2-pin AC plug without a female socket.
 * Rises vertically from the plug head, bends 90° toward +Z, and continues as a solid horizontal cable.
 */
export function createLShapedPlug(
  opts: PartPlacementOptions & {
    name?: string;
    shortName?: string;
    rise?: number;
    reach?: number;
  }
): DeviceDefinition {
  const color = opts.color ?? '#f4f4f5';
  const isLight = color.toLowerCase().startsWith('#f') || color.toLowerCase().startsWith('#e');
  const cableColor = isLight ? '#e5e7eb' : '#18181b';
  const rise = opts.rise ?? 1.04;
  const reach = opts.reach ?? 0.86;
  const plugH = 0.6;
  const vertLen = Math.max(0.2, rise - plugH);
  const horizLen = Math.max(0.28, reach);
  return {
    id: opts.id,
    name: opts.name ?? 'L字プラグ',
    shortName: opts.shortName ?? 'L字',
    color,
    accentColor: opts.accentColor ?? (isLight ? '#d4d4d8' : '#3f3f46'),
    defaultMode: 'ac',
    homePosition: opts.homePosition,
    variants: {
      ac: {
        mode: 'ac',
        pinType: 'ac-2pin',
        label: 'L字2ピンプラグ（ソケットなし）',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: 0, cy: plugH / 2, cz: 0, w: 0.44, h: plugH, d: 0.4, part: 'body' },
          {
            cx: 0,
            cy: plugH + vertLen / 2,
            cz: 0,
            w: 0.15,
            h: vertLen,
            d: 0.15,
            part: 'cable',
            color: cableColor,
            collidable: true,
          },
          {
            cx: 0,
            cy: rise,
            cz: horizLen / 2,
            w: 0.15,
            h: 0.15,
            d: horizLen,
            part: 'cable',
            color: cableColor,
            collidable: true,
          },
        ],
        cableExit: {
          x: 0,
          y: rise,
          z: horizLen,
          dirX: 0,
          dirY: 0,
          dirZ: 1,
          solidLength: 1.4,
          fadeLength: 0.75,
          radius: 0.042,
        },
      },
    },
  };
}

/**
 * Right-angle L-shaped USB-A cable connector.
 * Uses the same 1-body + 2-cable-segment pattern as `createLShapedPlug` so the renderer
 * generates a smooth C1-continuous curved neck along +Z.
 */
export function createLShapedUsbACable(
  opts: PartPlacementOptions & {
    name?: string;
    shortName?: string;
    variant?: UsbACableVariant;
    rise?: number;
    reach?: number;
  }
): DeviceDefinition {
  const v = opts.variant ?? 'white';
  const isWhite = v === 'white';
  const style = USB_A_CABLE_STYLES[v];
  const bodyW = isWhite ? 0.22 : 0.21;
  const bodyH = isWhite ? 0.72 : 0.68;
  const bodyD = isWhite ? 0.38 : 0.36;
  const rise = Math.max(bodyH + 0.16, opts.rise ?? (isWhite ? 1.04 : 1.0));
  const reach = opts.reach ?? 0.68;
  const vertLen = rise - bodyH;
  const horizLen = Math.max(0.24, reach);
  const cableW = isWhite ? 0.12 : 0.11;
  return {
    id: opts.id,
    name: opts.name ?? `L字${style.name}`,
    shortName: opts.shortName ?? 'L-USB',
    color: opts.color ?? style.color,
    accentColor: opts.accentColor ?? style.accent,
    cableColor: style.cable,
    cableStyle: style.cableStyle,
    defaultMode: 'usb-a',
    homePosition: opts.homePosition,
    variants: {
      'usb-a': {
        mode: 'usb-a',
        pinType: 'usb-a',
        label: `L字${style.name.replace('ケーブル', '-Aケーブル')}`,
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: 0, cy: bodyH / 2, cz: 0, w: bodyW, h: bodyH, d: bodyD, part: 'body' },
          {
            cx: 0,
            cy: bodyH + vertLen / 2,
            cz: 0,
            w: cableW,
            h: vertLen,
            d: cableW,
            part: 'cable',
            color: style.cable,
            collidable: true,
          },
          {
            cx: 0,
            cy: rise,
            cz: horizLen / 2,
            w: cableW,
            h: cableW,
            d: horizLen,
            part: 'cable',
            color: style.cable,
            collidable: true,
          },
        ],
        cableExit: {
          x: 0,
          y: rise,
          z: horizLen,
          dirX: 0,
          dirY: 0,
          dirZ: 1,
          solidLength: 1.3,
          fadeLength: 0.7,
          radius: isWhite ? 0.044 : 0.042,
        },
      },
    },
  };
}

/**
 * Right-angle L-shaped USB-C cable connector (reversible, C1-continuous bend toward +Z).
 */
export function createLShapedUsbCCable(
  opts: PartPlacementOptions & {
    name?: string;
    shortName?: string;
    variant?: UsbCCableVariant;
    rise?: number;
    reach?: number;
  }
): DeviceDefinition {
  const v = opts.variant ?? 'teal';
  const style = USB_C_CABLE_STYLES[v];
  const bodyH = 0.56;
  const rise = Math.max(bodyH + 0.16, opts.rise ?? 0.88);
  const reach = opts.reach ?? 0.62;
  const vertLen = rise - bodyH;
  const horizLen = Math.max(0.24, reach);
  return {
    id: opts.id,
    name: opts.name ?? 'L字USB-Cケーブル',
    shortName: opts.shortName ?? 'L-C',
    color: opts.color ?? style.color,
    accentColor: opts.accentColor ?? style.accent,
    cableColor: style.cable,
    cableStyle: style.cableStyle,
    defaultMode: 'usb-c',
    homePosition: opts.homePosition,
    variants: {
      'usb-c': {
        mode: 'usb-c',
        pinType: 'usb-c',
        label: 'L字USB-Cケーブル（裏表なし）',
        allowedRotations: [0, 1, 2, 3],
        initialRotation: opts.initialRotation ?? 0,
        boxes: [
          { cx: 0, cy: bodyH / 2, cz: 0, w: 0.16, h: bodyH, d: 0.28, part: 'body' },
          {
            cx: 0,
            cy: bodyH + vertLen / 2,
            cz: 0,
            w: 0.1,
            h: vertLen,
            d: 0.1,
            part: 'cable',
            color: style.cable,
            collidable: true,
          },
          {
            cx: 0,
            cy: rise,
            cz: horizLen / 2,
            w: 0.1,
            h: 0.1,
            d: horizLen,
            part: 'cable',
            color: style.cable,
            collidable: true,
          },
        ],
        cableExit: {
          x: 0,
          y: rise,
          z: horizLen,
          dirX: 0,
          dirY: 0,
          dirZ: 1,
          solidLength: 1.3,
          fadeLength: 0.7,
          radius: 0.036,
        },
      },
    },
  };
}
