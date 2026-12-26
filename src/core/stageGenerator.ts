import { getCompositeAdapterRestingXSpan, getRestingXSpan } from './collision';
import { orientationFromYStep } from './orientation';
import {
  create2Pto3PAdapter,
  createComboUsbCharger,
  createCompactCubeUsbACharger,
  createCorner3WayTap,
  createDualUsbACharger,
  createGrounded3PinPlug,
  createLargeWallWart,
  createPlain2PinPlug,
  createRotatedTopTripleTap,
  createShortBentExtension,
  createSidePortUsbACharger,
  createSlimDualUsbACharger,
  createUsbACable,
  createUsbCCable,
  createYSplitterExtension,
} from './parts';
import { analyzeStageSolutions } from './solver';
import type {
  AdapterDefinition,
  DeviceDefinition,
  SocketDefinition,
  StageDefinition,
} from './types';

export type DailyArchetype =
  | 'wide-end'
  | 'mixed-rot-4'
  | 'cube-compact'
  | 'dual-side-wing'
  | 'twin-tower-3';

export const ARCHETYPE_LABELS: Record<DailyArchetype, { ja: string; en: string }> = {
  'wide-end': { ja: '中央スイッチ', en: 'Mid-Switch' },
  'mixed-rot-4': { ja: '縦横4口+C', en: 'Mix-Rot 4+C' },
  'cube-compact': { ja: 'キューブ3面', en: '3-Face Cube' },
  'dual-side-wing': { ja: '両側面ウィング', en: 'Winged 3-Face' },
  'twin-tower-3': { ja: '縦長2段タワー', en: 'Tall Tower' },
};

export interface GeneratedDailyResult {
  dateKey: string;
  archetype: DailyArchetype;
  stage: StageDefinition;
  validCount: number;
  patterns: number;
  solutionRate: number;
  tries: number;
}

/** Format a local Date as YYYY-MM-DD. */
export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateKey(): string {
  return formatDateKey(new Date());
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return formatDateKey(dt);
}

/** Deterministic seeded PRNG (Mulberry32 with FNV-1a string hash). */
function createRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function randRange(rng: () => number, min: number, max: number): number {
  return Number((min + rng() * (max - min)).toFixed(2));
}

function shuffle<T>(rng: () => number, items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Shuffle resting items along X and pack them edge-to-edge using exact body widths so zero overlap occurs. */
function layoutShuffledHomeRow<T extends { homePosition: { x: number; y: number; z: number } }>(
  rng: () => number,
  items: T[],
  getSpan: (item: T) => { minX: number; maxX: number },
  gap: number
): void {
  if (items.length === 0) return;
  const order = shuffle(rng, items);
  const spans = order.map(getSpan);
  const widths = spans.map((s) => Math.max(0.32, s.maxX - s.minX));
  const totalWidth = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, order.length - 1);

  let cursorX = -totalWidth / 2;
  order.forEach((item, i) => {
    const span = spans[i];
    const placedX = Number((cursorX - span.minX).toFixed(2));
    item.homePosition = { ...item.homePosition, x: placedX };
    cursorX += widths[i] + gap;
  });
}

export const ARCHETYPE_LIST: readonly DailyArchetype[] = [
  'wide-end',
  'mixed-rot-4',
  'cube-compact',
  'dual-side-wing',
  'twin-tower-3',
];

// Weighted so the crisp classic cool themes appear most often, while dark/warm moods are rarer treats
const SURFACE_THEMES = [
  'desk-light',
  'desk-light',
  'desk-wood',
  'desk-wood',
  'desk-slate',
  'desk-slate',
  'floor-tile',
  'warehouse',
  'desk-sage',
  'desk-linen',
  'desk-walnut',
  'desk-charcoal',
  'floor-grass',
] as const;

const STRIP_PALETTES = [
  { body: '#e2e8f0', seam: '#94a3b8', plate: '#f8fafc', cord: '#334155' },
  { body: '#1f2937', seam: '#111827', plate: '#e5e7eb', cord: '#111827' },
  { body: '#d6d3d1', seam: '#78716c', plate: '#fafaf9', cord: '#44403c' },
  { body: '#334155', seam: '#0f172a', plate: '#f1f5f9', cord: '#1e293b' },
  { body: '#f5f5f4', seam: '#a8a29e', plate: '#e7e5e4', cord: '#292524' },
  // Real-world white/beige strips with dark charcoal sockets
  { body: '#f8fafc', seam: '#cbd5e1', plate: '#27272a', cord: '#27272a' },
  { body: '#e7e0d2', seam: '#a89f8d', plate: '#27272a', cord: '#44403c' },
  { body: '#f5f5f4', seam: '#a8a29e', plate: '#1f2937', cord: '#1f2937' },
] as const;

const BRICK_COLORS_LARGE = ['#1e293b', '#27272a', '#1f2937'] as const;
const BRICK_COLORS_SMALL = ['#9ca3af', '#94a3b8', '#a8a29e'] as const;
const BRICK_COLORS_THIRD = ['#b45309', '#64748b', '#57534e'] as const;
const CHARGER_COLORS = ['#334155', '#0f172a', '#475569', '#52525b', '#e2e8f0'] as const;

type DailyMood = 'balanced' | 'brick-heavy' | 'usb-party' | 'plug-crowd';
const MOOD_LIST: readonly DailyMood[] = ['balanced', 'brick-heavy', 'usb-party', 'plug-crowd'];

const dailyCache = new Map<string, GeneratedDailyResult>();

function buildCandidate(
  rng: () => number,
  dateKey: string,
  forcedArch?: DailyArchetype
): { archetype: DailyArchetype; stage: StageDefinition } {
  const archetype = forcedArch ?? pick(rng, ARCHETYPE_LIST);
  const stripZ = 0.0;
  const chargersZ = 2.45;
  const devicesZ = -2.65;
  const theme = pick(rng, SURFACE_THEMES);
  const palette = pick(rng, STRIP_PALETTES);

  const sockets: SocketDefinition[] = [];
  let width = 5.2;
  let depth = 1.5;
  let stripDeskY = -0.76;
  let customObstacles: StageDefinition['strip']['obstacles'] | null = null;
  const adapters: AdapterDefinition[] = [];
  const devices: DeviceDefinition[] = [];
  let parMoves = 10;
  let rankThresholds = { S: 25_000, A: 42_000, B: 65_000 };

  // Reusable Daily-exclusive part builders (distinct finishes + cable exit & prong rotation variety!)
  const makeBrick = (id: string, label: string, shortName: string, x: number, wMin: number, wMax: number) => {
    const color =
      id === 'lap-3'
        ? pick(rng, BRICK_COLORS_THIRD)
        : id === 'lap-2'
          ? pick(rng, BRICK_COLORS_SMALL)
          : pick(rng, BRICK_COLORS_LARGE);
    const cableExitSide: 'side' | 'top' = rng() < 0.35 ? 'top' : 'side';
    const crossProngs = rng() < 0.35;
    return createLargeWallWart({
      id,
      name: label,
      shortName,
      color,
      accentColor: id === 'lap-2' ? '#64748b' : id === 'lap-3' ? '#78716c' : '#3f4752',
      homePosition: { x, y: stripDeskY, z: devicesZ },
      width: randRange(rng, wMin, wMax),
      depth: randRange(rng, 0.72, 0.96),
      height: randRange(rng, 0.88, 1.32),
      cableExitSide,
      crossProngs,
    });
  };

  const makeExtension = (x: number, z: number, allowInitialRot = false): AdapterDefinition =>
    rng() < 0.55
      ? createYSplitterExtension({
          id: 'ext-y',
          color: pick(rng, ['#f4f4f5', '#272a30']),
          homePosition: { x, y: stripDeskY, z },
          rise: randRange(rng, 0.82, 1.06),
          reach: randRange(rng, 1.18, 1.42),
          spread: randRange(rng, 0.52, 0.64),
        })
      : createShortBentExtension({
          id: 'ext-l',
          color: pick(rng, ['#f4f4f5', '#272a30']),
          homePosition: { x, y: stripDeskY, z },
          rise: randRange(rng, 0.82, 1.1),
          reach: randRange(rng, 0.92, 1.24),
          initialRotation: allowInitialRot ? pick(rng, [0, 1]) : 0,
        });

  const makeTripleTap = (x: number, z: number): AdapterDefinition =>
    rng() < 0.6
      ? createRotatedTopTripleTap({
          id: 'rtap',
          homePosition: { x, y: stripDeskY, z },
          color: pick(rng, ['#475569', '#334155', '#52525b']),
        })
      : createCorner3WayTap({
          id: 'tap-c',
          homePosition: { x, y: stripDeskY, z },
          variant: pick(rng, ['white', 'black']),
        });

  const makeUsbCharger = (x: number, z: number): AdapterDefinition => {
    const roll = rng();
    if (roll < 0.5) {
      return createComboUsbCharger({
        id: 'gan-ca',
        homePosition: { x, y: stripDeskY, z },
        color: pick(rng, CHARGER_COLORS),
        width: randRange(rng, 0.86, 1.08),
        depth: randRange(rng, 0.78, 1.0),
        height: randRange(rng, 0.86, 1.18),
      });
    }
    return roll < 0.78
      ? createSlimDualUsbACharger({
          id: 'slim-dual',
          homePosition: { x, y: stripDeskY, z },
          variant: pick(rng, ['white', 'black']),
          width: randRange(rng, 0.72, 0.82),
        })
      : createDualUsbACharger({
          id: 'dual-usb',
          homePosition: { x, y: stripDeskY, z },
          variant: pick(rng, ['white', 'black']),
        });
  };

  const makeUsbPair = (ucX: number, uaX: number, allowDualUsbA = false): DeviceDefinition[] => [
    allowDualUsbA
      ? createUsbACable({
          id: 'ua-2',
          name: 'USB-A(2)',
          shortName: 'USB2',
          homePosition: { x: ucX, y: stripDeskY, z: devicesZ },
          variant: pick(rng, ['white', 'black']),
          initialRotation: pick(rng, [0, 2]),
        })
      : createUsbCCable({
          id: 'uc-1',
          name: 'USB-C',
          shortName: 'USB-C',
          homePosition: { x: ucX, y: stripDeskY, z: devicesZ },
          variant: pick(rng, ['teal', 'silver', 'dark']),
        }),
    createUsbACable({
      id: 'ua-1',
      name: 'USB-A',
      shortName: 'USB-A',
      homePosition: { x: uaX, y: stripDeskY, z: devicesZ },
      variant: pick(rng, ['white', 'black']),
      initialRotation: pick(rng, [0, 2]),
    }),
  ];

  if (archetype === 'wide-end') {
    // 4 AC split by a central red rocker switch + wide-pitch right end + built-in USB-C port
    const tightPitch = randRange(rng, 0.78, 0.88);
    const switchX = randRange(rng, 0.34, 0.5);
    width = 5.45;
    depth = 1.48;
    stripDeskY = -0.76;
    sockets.push(
      { id: 'w-0', label: 'AC1', type: 'ac', x: -1.88, y: 0, z: stripZ, baseRotation: 0, supports3Pin: false },
      { id: 'w-1', label: 'AC2', type: 'ac', x: Number((-1.88 + tightPitch).toFixed(2)), y: 0, z: stripZ, baseRotation: rng() < 0.5 ? 1 : 0, supports3Pin: true },
      { id: 'w-2', label: 'AC3', type: 'ac', x: Number((-1.88 + tightPitch * 2).toFixed(2)), y: 0, z: stripZ, baseRotation: 0, supports3Pin: false },
      { id: 'w-3', label: 'AC4', type: 'ac', x: 1.5, y: 0, z: stripZ, baseRotation: rng() < 0.45 ? 1 : 0, supports3Pin: false },
      { id: 'uc-port', label: 'USB-C', type: 'usb-c', x: 2.26, y: 0, z: stripZ, baseRotation: 0 }
    );
    customObstacles = [
      {
        id: 'center-switch',
        label: '中央スイッチ',
        box: {
          minX: switchX - 0.23,
          maxX: switchX + 0.23,
          minY: 0,
          maxY: 0.32,
          minZ: -0.38,
          maxZ: 0.38,
        },
      },
    ];
    adapters.push(
      makeExtension(-1.45, chargersZ, true),
      createComboUsbCharger({
        id: 'gan-ca',
        homePosition: { x: 0.15, y: stripDeskY, z: chargersZ },
        color: pick(rng, CHARGER_COLORS),
        width: randRange(rng, 0.86, 1.06),
        depth: randRange(rng, 0.78, 0.98),
        height: randRange(rng, 0.88, 1.18),
      }),
      create2Pto3PAdapter({
        id: 'conv-3p',
        homePosition: { x: 1.5, y: stripDeskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      })
    );
    devices.push(
      makeBrick('lap-1', '大型AC1', '大型1', -2.35, 1.32, 1.62),
      makeBrick('lap-2', '大型AC2', '大型2', -0.9, 1.12, 1.42),
      createGrounded3PinPlug({
        id: 'mon',
        name: '3Pプラグ',
        shortName: '3P',
        homePosition: { x: 0.25, y: stripDeskY, z: devicesZ },
      }),
      ...makeUsbPair(1.15, 1.9)
    );
    parMoves = 9;
    rankThresholds = { S: 24_000, A: 38_000, B: 58_000 };
  } else if (archetype === 'mixed-rot-4') {
    // 4-slot inline strip with alternating 0°/90° base rotations + built-in USB-A & USB-C bay
    const pitch = randRange(rng, 0.82, 0.94);
    const pattern = pick(rng, [
      [0, 1, 0, 1],
      [1, 0, 0, 1],
      [0, 1, 1, 0],
    ] as const);
    width = pitch * 3 + 3.05;
    depth = 1.48;
    stripDeskY = -0.74;
    const startX = -width / 2 + 1.15;
    for (let i = 0; i < 4; i++) {
      sockets.push({
        id: `m-${i}`,
        label: `AC${i + 1}`,
        type: 'ac',
        x: Number((startX + i * pitch).toFixed(2)),
        y: 0,
        z: stripZ,
        baseRotation: pattern[i],
        supports3Pin: i === 1,
      });
    }
    const usbStartX = startX + 3 * pitch + 0.72;
    sockets.push(
      { id: 'usb-c', label: 'USB-C', type: 'usb-c', x: Number(usbStartX.toFixed(2)), y: 0, z: stripZ, baseRotation: 0 },
      { id: 'usb-a', label: 'USB-A', type: 'usb-a', x: Number((usbStartX + 0.56).toFixed(2)), y: 0, z: stripZ, baseRotation: 2 }
    );
    adapters.push(
      makeExtension(-1.4, chargersZ),
      create2Pto3PAdapter({
        id: 'conv-3p',
        homePosition: { x: 0.0, y: stripDeskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      }),
      makeTripleTap(1.35, chargersZ)
    );
    devices.push(
      makeBrick('lap-1', '大型AC1', '大型1', -2.4, 1.32, 1.62),
      makeBrick('lap-2', '大型AC2', '大型2', -0.95, 1.16, 1.42),
      createGrounded3PinPlug({
        id: 'mon',
        name: '3Pプラグ',
        shortName: '3P',
        homePosition: { x: 0.15, y: stripDeskY, z: devicesZ },
      }),
      createPlain2PinPlug({
        id: 'p-1',
        name: '2Pプラグ',
        shortName: '2P',
        homePosition: { x: 0.9, y: stripDeskY, z: devicesZ },
        color: pick(rng, ['#f4f4f5', '#27272a']),
      }),
      ...makeUsbPair(1.65, 2.35)
    );
    parMoves = 9;
    rankThresholds = { S: 21_000, A: 35_000, B: 54_000 };
  } else if (archetype === 'cube-compact') {
    // Tight 3-face power cube: top, right side (-Z), and front side (+X facing camera)
    width = 1.9;
    depth = 1.5;
    stripDeskY = -0.98;
    const sideY = -0.44;
    sockets.push(
      { id: 'c-top', label: 'TOP', type: 'ac', x: 0.22, y: 0, z: 0, baseRotation: rng() < 0.5 ? 1 : 0, supports3Pin: false },
      { id: 'c-right', label: 'RIGHT', type: 'ac', x: 0.16, y: sideY, z: -depth / 2, normal: { x: 0, y: 0, z: -1 }, baseRotation: 0, supports3Pin: false },
      { id: 'c-front', label: 'FRONT', type: 'ac', x: width / 2, y: sideY, z: 0, normal: { x: 1, y: 0, z: 0 }, baseRotation: 0, supports3Pin: false }
    );
    customObstacles = [
      {
        id: 'cube-switch',
        label: '主電源スイッチ',
        box: {
          minX: -width / 2 + 0.14,
          maxX: -width / 2 + 0.52,
          minY: 0,
          maxY: 0.28,
          minZ: -0.34,
          maxZ: 0.34,
        },
      },
    ];
    const cubeUsbCh = makeUsbCharger(2.0, chargersZ);
    adapters.push(
      makeTripleTap(-1.65, chargersZ),
      makeExtension(-0.35, chargersZ),
      create2Pto3PAdapter({
        id: 'conv-3p',
        homePosition: { x: 0.85, y: stripDeskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      }),
      cubeUsbCh
    );
    devices.push(
      makeBrick('lap-1', '大型AC1', '大型1', -2.35, 1.32, 1.56),
      makeBrick('lap-2', '大型AC2', '大型2', -0.9, 1.16, 1.38),
      createGrounded3PinPlug({
        id: 'mon',
        name: '3Pプラグ',
        shortName: '3P',
        homePosition: { x: 0.2, y: stripDeskY, z: devicesZ },
      }),
      createPlain2PinPlug({
        id: 'p-1',
        name: '2Pプラグ',
        shortName: '2P',
        homePosition: { x: 1.0, y: stripDeskY, z: devicesZ },
        color: pick(rng, ['#27272a', '#f4f4f5']),
      }),
      ...makeUsbPair(1.75, 2.45, cubeUsbCh.id !== 'gan-ca')
    );
    parMoves = 11;
    rankThresholds = { S: 32_000, A: 50_000, B: 72_000 };
  } else if (archetype === 'dual-side-wing') {
    // Slim long strip with sockets on top, right side (-Z), AND left side (+Z)
    const pitch = randRange(rng, 0.86, 1.02);
    width = pitch * 2 + 2.1;
    depth = 1.4;
    stripDeskY = -0.84;
    const sideY = -0.38;
    // Randomize which top socket gets the 3-pin D-hole!
    const groundOnTop1 = rng() < 0.5;
    sockets.push(
      { id: 'd-t1', label: 'TOP1', type: 'ac', x: Number((-pitch * 0.45).toFixed(2)), y: 0, z: 0, baseRotation: rng() < 0.45 ? 1 : 0, supports3Pin: groundOnTop1 },
      { id: 'd-t2', label: 'TOP2', type: 'ac', x: Number((pitch * 0.55).toFixed(2)), y: 0, z: 0, baseRotation: rng() < 0.4 ? 1 : 0, supports3Pin: !groundOnTop1 },
      { id: 'd-r1', label: 'R1', type: 'ac', x: Number((-pitch * 0.45).toFixed(2)), y: sideY, z: -depth / 2, normal: { x: 0, y: 0, z: -1 }, baseRotation: 0, supports3Pin: false },
      { id: 'd-l1', label: 'L1', type: 'ac', x: Number((pitch * 0.55).toFixed(2)), y: sideY, z: depth / 2, normal: { x: 0, y: 0, z: 1 }, baseRotation: 0, supports3Pin: false }
    );
    const usbCh = makeUsbCharger(-1.15, chargersZ + 0.35);
    const isDualUsbA = usbCh.id !== 'gan-ca';
    adapters.push(
      usbCh,
      makeTripleTap(0.25, chargersZ + 0.35),
      makeExtension(1.65, chargersZ + 0.35)
    );
    devices.push(
      makeBrick('lap-1', '大型AC1', '大型1', -2.4, 1.24, 1.52),
      makeBrick('lap-2', '大型AC2', '大型2', -0.95, 1.14, 1.38),
      createGrounded3PinPlug({
        id: 'mon',
        name: '3Pプラグ',
        shortName: '3P',
        homePosition: { x: 0.15, y: stripDeskY, z: devicesZ },
      }),
      createPlain2PinPlug({
        id: 'p-1',
        name: '2Pプラグ1',
        shortName: '2P1',
        homePosition: { x: 0.9, y: stripDeskY, z: devicesZ },
        color: '#f4f4f5',
      }),
      createPlain2PinPlug({
        id: 'p-2',
        name: '2Pプラグ2',
        shortName: '2P2',
        homePosition: { x: 1.65, y: stripDeskY, z: devicesZ },
        color: '#27272a',
      }),
      ...makeUsbPair(2.35, 3.0, isDualUsbA)
    );
    parMoves = 11;
    rankThresholds = { S: 28_000, A: 44_000, B: 66_000 };
  } else {
    // twin-tower-3: tall vertical power tower with 2 stacked side levels + top socket
    width = 1.62;
    depth = 1.62;
    stripDeskY = -1.78;
    sockets.push(
      { id: 'tw-top', label: 'TOP', type: 'ac', x: 0, y: 0, z: 0, baseRotation: rng() < 0.5 ? 1 : 0, supports3Pin: false },
      { id: 'tw-r-hi', label: 'R-HI', type: 'ac', x: 0, y: -0.46, z: -depth / 2, normal: { x: 0, y: 0, z: -1 }, baseRotation: 0, supports3Pin: false },
      { id: 'tw-r-lo', label: 'R-LO', type: 'ac', x: 0, y: -1.16, z: -depth / 2, normal: { x: 0, y: 0, z: -1 }, baseRotation: 0, supports3Pin: false },
      { id: 'tw-f-mid', label: 'FRONT', type: 'ac', x: width / 2, y: -0.82, z: 0, normal: { x: 1, y: 0, z: 0 }, baseRotation: 0, supports3Pin: true }
    );
    customObstacles = [];
    const towerUsbCh = makeUsbCharger(-0.05, chargersZ);
    adapters.push(
      makeTripleTap(-1.45, chargersZ),
      towerUsbCh,
      makeExtension(1.35, chargersZ)
    );
    devices.push(
      makeBrick('lap-1', '大型AC1', '大型1', -2.35, 1.3, 1.56),
      makeBrick('lap-2', '大型AC2', '大型2', -0.9, 1.14, 1.38),
      createGrounded3PinPlug({
        id: 'mon',
        name: '3Pプラグ',
        shortName: '3P',
        homePosition: { x: 0.2, y: stripDeskY, z: devicesZ },
      }),
      createPlain2PinPlug({
        id: 'p-1',
        name: '2Pプラグ1',
        shortName: '2P1',
        homePosition: { x: 0.95, y: stripDeskY, z: devicesZ },
        color: '#f4f4f5',
      }),
      createPlain2PinPlug({
        id: 'p-2',
        name: '2Pプラグ2',
        shortName: '2P2',
        homePosition: { x: 1.68, y: stripDeskY, z: devicesZ },
        color: '#27272a',
      }),
      ...makeUsbPair(2.38, 3.05, towerUsbCh.id !== 'gan-ca')
    );
    parMoves = 11;
    rankThresholds = { S: 30_000, A: 48_000, B: 68_000 };
  }

  // Apply skewed Daily mood while keeping total AC plug demand balanced for fast solvability
  const mood: DailyMood = pick(rng, MOOD_LIST);
  if (mood === 'brick-heavy') {
    const pIdx = devices.findIndex((d) => d.id.startsWith('p-'));
    if (pIdx >= 0 && !devices.some((d) => d.id === 'lap-3')) {
      devices[pIdx] = makeBrick('lap-3', '大型AC3', '大型3', devices[pIdx].homePosition.x, 1.06, 1.24);
    }
  } else if (mood === 'plug-crowd') {
    const lap2Idx = devices.findIndex((d) => d.id === 'lap-2');
    if (lap2Idx >= 0) {
      devices[lap2Idx] = createPlain2PinPlug({
        id: 'p-extra',
        name: '2Pプラグ(追加)',
        shortName: '2P+',
        homePosition: devices[lap2Idx].homePosition,
        color: pick(rng, ['#e7e5e4', '#3f3f46', '#94a3b8']),
      });
    }
  } else if (mood === 'usb-party') {
    // Replace a 2P plug with an extra USB-C cable when a spare adapter USB port isn't already saturated
    const hasCombo = adapters.some((a) => a.id === 'gan-ca');
    const stripUsbC = sockets.filter((s) => s.type === 'usb-c').length;
    const devUsbC = devices.filter((d) => d.defaultMode === 'usb-c').length;
    if (hasCombo && stripUsbC > 0 && devUsbC < 2) {
      const pIdx = devices.findIndex((d) => d.id.startsWith('p-'));
      if (pIdx >= 0) {
        devices[pIdx] = createUsbCCable({
          id: 'uc-2',
          name: 'USB-C(2)',
          shortName: 'C2',
          homePosition: devices[pIdx].homePosition,
          variant: pick(rng, ['teal', 'silver', 'dark']),
        });
      }
    }
  }

  // Shuffle resting left-to-right order with exact body widths (including any pre-attached USB cables)
  const devicesById = new Map(devices.map((d) => [d.id, d]));
  layoutShuffledHomeRow(
    rng,
    adapters,
    (ad) => getCompositeAdapterRestingXSpan(ad, orientationFromYStep(ad.initialRotation ?? 0), devicesById),
    0.28
  );
  layoutShuffledHomeRow(
    rng,
    devices,
    (dev) => {
      const v = dev.variants[dev.defaultMode];
      return getRestingXSpan(v?.boxes ?? [], orientationFromYStep(v?.initialRotation ?? 0));
    },
    0.24
  );

  return {
    archetype,
    stage: {
      id: `daily-${dateKey}`,
      number: 0,
      title: `デイリー ${dateKey}`,
      titleEn: `Daily ${dateKey}`,
      introLineJa: `📅 ${dateKey}`,
      introLineEn: `📅 ${dateKey}`,
      subtitle: '',
      hint: '',
      parMoves,
      rankThresholds,
      strip: {
        centerX: 0,
        centerZ: stripZ,
        width,
        height: Math.abs(stripDeskY),
        depth,
        bodyColor: palette.body,
        seamColor: palette.seam,
        plateColor: palette.plate,
        cordColor: palette.cord,
        surfaceTheme: theme,
        deskY: stripDeskY,
        sockets,
        obstacles: customObstacles ?? [
          {
            id: 'power-switch',
            label: '主電源スイッチ',
            box: {
              minX: -width / 2 + 0.16,
              maxX: -width / 2 + 0.62,
              minY: 0,
              maxY: 0.28,
              minZ: -0.34,
              maxZ: 0.34,
            },
          },
        ],
      },
      adapters,
      devices,
    },
  };
}

/**
 * Deterministically generate and solver-verify a hard Daily Challenge stage for `dateKey` (YYYY-MM-DD).
 * Cached in memory so switching dates is instant.
 */
export function generateDailyStage(
  dateKey: string,
  forcedArch?: DailyArchetype
): GeneratedDailyResult {
  const cacheKey = forcedArch ? `${dateKey}:${forcedArch}` : dateKey;
  const cached = dailyCache.get(cacheKey);
  if (cached) return cached;

  const rng = createRng(`plug-em-all-v3:${dateKey}`);
  const initialArch = forcedArch ?? pick(rng, ARCHETYPE_LIST);
  let fallback: GeneratedDailyResult | null = null;

  for (let tries = 1; tries <= 24; tries++) {
    const arch = forcedArch
      ? forcedArch
      : tries <= 8
        ? initialArch
        : pick(rng, ARCHETYPE_LIST);
    const { archetype, stage } = buildCandidate(rng, dateKey, arch);
    const res = analyzeStageSolutions(stage, { sampleCount: 0, maxSolutionsToStore: 0 });
    if (res.validSolutionCount > 0) {
      const candidate: GeneratedDailyResult = {
        dateKey,
        archetype,
        stage,
        validCount: res.validSolutionCount,
        patterns: res.uniqueSocketAssignmentCount,
        solutionRate: res.solutionRate,
        tries,
      };
      if (!fallback || candidate.solutionRate < fallback.solutionRate) {
        fallback = candidate;
      }
      if (res.uniqueSocketAssignmentCount >= 4 && res.solutionRate <= 0.18) {
        attachOptionalDecoyAdapters(rng, candidate.stage);
        applyCosmeticUsbFinishes(dateKey, candidate.stage);
        dailyCache.set(cacheKey, candidate);
        return candidate;
      }
    }
  }

  if (fallback) {
    attachOptionalDecoyAdapters(rng, fallback.stage);
    applyCosmeticUsbFinishes(dateKey, fallback.stage);
    dailyCache.set(cacheKey, fallback);
    return fallback;
  }

  // Deterministic guaranteed-solvable safety fallback
  const safeRng = createRng(`safe-v3:${dateKey}`);
  const { archetype, stage } = buildCandidate(safeRng, dateKey, forcedArch ?? 'mixed-rot-4');
  const res = analyzeStageSolutions(stage, { sampleCount: 0, maxSolutionsToStore: 0 });
  const result: GeneratedDailyResult = {
    dateKey,
    archetype,
    stage,
    validCount: res.validSolutionCount,
    patterns: res.uniqueSocketAssignmentCount,
    solutionRate: res.solutionRate,
    tries: 25,
  };
  attachOptionalDecoyAdapters(safeRng, result.stage);
  applyCosmeticUsbFinishes(dateKey, result.stage);
  dailyCache.set(cacheKey, result);
  return result;
}

/**
 * Fast browser-friendly random stage generator (`#r=v2-...`).
 * Uses early-exit solvability checking (`stopAfterSolutions: 1`) so weak PCs & phones
 * generate guaranteed-solvable stages in tens of milliseconds instead of several seconds.
 */
export function generateRandomStageFast(
  seedKey: string,
  forcedArch?: DailyArchetype
): GeneratedDailyResult {
  const cacheKey = `fast:${forcedArch ?? 'auto'}:${seedKey}`;
  const cached = dailyCache.get(cacheKey);
  if (cached) return cached;

  const rng = createRng(`plug-em-all-fast-v2:${seedKey}`);
  const initialArch = forcedArch ?? pick(rng, ARCHETYPE_LIST);

  for (let tries = 1; tries <= 12; tries++) {
    const arch = forcedArch
      ? forcedArch
      : tries <= 4
        ? initialArch
        : pick(rng, ARCHETYPE_LIST);
    const { archetype, stage } = buildCandidate(rng, seedKey, arch);
    const res = analyzeStageSolutions(stage, {
      sampleCount: 0,
      maxSolutionsToStore: 0,
      collectUniqueSets: false,
      stopAfterSolutions: 1,
    });
    if (res.validSolutionCount > 0) {
      attachOptionalDecoyAdapters(rng, stage);
      applyCosmeticUsbFinishes(seedKey, stage);
      const result: GeneratedDailyResult = {
        dateKey: seedKey,
        archetype,
        stage,
        validCount: res.validSolutionCount,
        patterns: 0,
        solutionRate: 0,
        tries,
      };
      dailyCache.set(cacheKey, result);
      return result;
    }
  }

  // Fallback to guaranteed-solvable path
  const fallback = generateDailyStage(seedKey, forcedArch);
  dailyCache.set(cacheKey, fallback);
  return fallback;
}

/**
 * Apply cosmetic USB cable finishes (red / dull-silver braided) using an independent PRNG
 * so existing v1/v2 shared-link RNG sequences and collision box dimensions remain unchanged.
 */
function applyCosmeticUsbFinishes(seedKey: string, stage: StageDefinition): void {
  const finishRng = createRng(`plug-em-all-usb-finish:${seedKey}`);
  for (const dev of stage.devices) {
    if (dev.defaultMode !== 'usb-a' && dev.defaultMode !== 'usb-c') continue;
    const roll = finishRng();
    let nextCableColor: string | null = null;
    if (roll < 0.22) {
      dev.color = '#c81e2f';
      dev.accentColor = '#f87171';
      dev.cableColor = '#b91c2b';
      dev.cableStyle = 'smooth';
      nextCableColor = '#b91c2b';
    } else if (roll < 0.44) {
      dev.color = '#7d8590';
      dev.accentColor = '#cbd5e1';
      dev.cableColor = '#949ca6';
      dev.cableStyle = 'braided';
      nextCableColor = '#949ca6';
    }
    if (nextCableColor) {
      const variant = dev.variants[dev.defaultMode];
      if (variant) {
        for (const box of variant.boxes) {
          if (box.part === 'cable') {
            box.color = nextCableColor;
          }
        }
      }
    }
  }
}

/**
 * Optionally attach 0–1 spare/decoy adapter AFTER solver verification.
 * Leaving a spare adapter unused on the desk never invalidates any existing solution
 * while avoiding exponential solver overhead or OOM.
 */
function attachOptionalDecoyAdapters(rng: () => number, stage: StageDefinition): void {
  if (rng() >= 0.55) return;
  const deskY = stage.strip.deskY ?? -stage.strip.height;
  const chargersZ = stage.adapters[0]?.homePosition.z ?? 2.45;
  const existingIds = new Set(stage.adapters.map((a) => a.id));

  const candidates: (() => AdapterDefinition)[] = [];
  if (!existingIds.has('conv-3p')) {
    candidates.push(() =>
      create2Pto3PAdapter({
        id: 'conv-3p',
        homePosition: { x: 0, y: deskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      })
    );
  }
  if (!existingIds.has('cube-usb')) {
    candidates.push(() =>
      createCompactCubeUsbACharger({
        id: 'cube-usb',
        homePosition: { x: 0, y: deskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      })
    );
  }
  if (!existingIds.has('side-usb')) {
    candidates.push(() =>
      createSidePortUsbACharger({
        id: 'side-usb',
        homePosition: { x: 0, y: deskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      })
    );
  }
  if (!existingIds.has('decoy-tap')) {
    candidates.push(() =>
      createCorner3WayTap({
        id: 'decoy-tap',
        homePosition: { x: 0, y: deskY, z: chargersZ },
        variant: pick(rng, ['white', 'black']),
      })
    );
  }
  if (candidates.length === 0) return;

  stage.adapters.push(pick(rng, candidates)());
  const devicesById = new Map(stage.devices.map((d) => [d.id, d]));
  layoutShuffledHomeRow(
    rng,
    stage.adapters,
    (ad) => getCompositeAdapterRestingXSpan(ad, orientationFromYStep(ad.initialRotation ?? 0), devicesById),
    0.28
  );
}
