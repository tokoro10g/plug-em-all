/**
 * Daily challenge generator: parameterized power strips combined with a themed part set.
 *
 * Dailies are published as JSON snapshots, so this module may evolve freely. It must stay
 * separate from `stageGenerator.ts`, whose output is frozen for random share links.
 */
import type { DailyArchetype } from './dailyClient';
import { getCompositeAdapterRestingXSpan, getRestingXSpan } from './collision';
import { estimateStageDifficultyRate } from './difficulty';
import { getStrings } from './i18n';
import { orientationFromYStep } from './orientation';
import {
  create2Pto3PAdapter,
  create3PinExtension,
  createComboUsbCharger,
  createCompactCubeUsbACharger,
  createCorner3WayTap,
  createDualUsbACharger,
  createGrounded3PinPlug,
  createLargeWallWart,
  createLShapedPlug,
  createLShapedUsbACable,
  createLShapedUsbCCable,
  createPlain2PinPlug,
  createRotatedTopTripleTap,
  createShortBentExtension,
  createSideExitPlug,
  createSidePortUsbACharger,
  createSingleUsbACharger,
  createSlimDualUsbACharger,
  createUsbACable,
  createUsbCCable,
  createYSplitterExtension,
} from './parts';
import { createRng, pick, randRange, shuffle } from './seededRandom';
import { analyzeStageSolutions } from './solver';
import { layoutShuffledHomeRow, type GeneratedDailyResult } from './stageGenerator';
import { applyCosmeticUsbFinishes, STRIP_PALETTES, SURFACE_THEMES } from './stageThemes';
import type {
  AdapterDefinition,
  DeviceDefinition,
  PortType,
  RotationStep,
  SocketDefinition,
  StageDefinition,
  Vec3,
} from './types';

const RNG_PREFIX = 'plug-em-all-daily-v4';
const MIN_DEVICES = 4;

export const STRIP_FAMILIES = ['inline', 'double-row', 'cube', 'wing', 'tower'] as const;
export type StripFamily = (typeof STRIP_FAMILIES)[number];

export const DAILY_THEMES = [
  'brick-wall',
  'usb-flood',
  'octopus',
  'monochrome',
  'one-giant',
  'grounded',
  'bare-strip',
  'bent-cords',
] as const;
export type DailyTheme = (typeof DAILY_THEMES)[number];

const FAMILY_ARCHETYPE: Record<StripFamily, DailyArchetype> = {
  inline: 'wide-end',
  'double-row': 'mixed-rot-4',
  cube: 'cube-compact',
  wing: 'dual-side-wing',
  tower: 'twin-tower-3',
};

/** Themes that only make sense on some strip shapes. */
const THEME_FAMILIES: Partial<Record<DailyTheme, readonly StripFamily[]>> = {
  octopus: ['inline', 'wing', 'cube'],
  'bare-strip': ['inline', 'double-row', 'wing'],
  'bent-cords': ['inline', 'double-row', 'wing'],
};

/** Theme and family cycle with coprime periods, so every pairing comes up within 40 days. */
export function getDailyRecipe(dateKey: string): { theme: DailyTheme; family: StripFamily } {
  const day = Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
  const theme = DAILY_THEMES[day % DAILY_THEMES.length];
  const allowed = THEME_FAMILIES[theme] ?? STRIP_FAMILIES;
  const preferred = STRIP_FAMILIES[day % STRIP_FAMILIES.length];
  return { theme, family: allowed.includes(preferred) ? preferred : allowed[day % allowed.length] };
}

interface Strip {
  width: number;
  depth: number;
  deskY: number;
  sockets: SocketDefinition[];
  obstacles: StageDefinition['strip']['obstacles'];
}

const round = (n: number): number => Number(n.toFixed(2));
const int = (rng: () => number, min: number, max: number): number =>
  min + Math.floor(rng() * (max - min + 1));
const step = (rng: () => number): RotationStep => (rng() < 0.4 ? 1 : 0);

function switchAt(x: number, z = 0): StageDefinition['strip']['obstacles'][number] {
  return {
    id: 'power-switch',
    label: 'Power switch',
    box: { minX: round(x - 0.23), maxX: round(x + 0.23), minY: 0, maxY: 0.28, minZ: z - 0.34, maxZ: z + 0.34 },
  };
}

function buildStrip(rng: () => number, family: StripFamily, theme: DailyTheme): Strip {
  const sockets: SocketDefinition[] = [];
  const obstacles: Strip['obstacles'] = [];
  const addAc = (x: number, y: number, z: number, normal?: Vec3, baseRotation: RotationStep = 0): void => {
    sockets.push({
      id: `ac-${sockets.length + 1}`,
      label: `AC${sockets.length + 1}`,
      type: 'ac',
      x: round(x),
      y: round(y),
      z: round(z),
      baseRotation,
      supports3Pin: false,
      ...(normal ? { normal } : {}),
    });
  };
  const addUsb = (type: PortType, x: number): void => {
    sockets.push({ id: `${type}-${sockets.length + 1}`, label: type.toUpperCase(), type, x: round(x), y: 0, z: 0, baseRotation: 0 });
  };
  const right: Vec3 = { x: 0, y: 0, z: -1 };
  const left: Vec3 = { x: 0, y: 0, z: 1 };
  const front: Vec3 = { x: 1, y: 0, z: 0 };

  let width: number;
  let depth = 1.48;
  let deskY = -0.76;

  if (family === 'inline') {
    const count = theme === 'octopus' ? int(rng, 2, 3) : theme === 'bare-strip' ? int(rng, 5, 6) : int(rng, 3, 5);
    const pitch = theme === 'octopus' ? randRange(rng, 1.2, 1.5) : randRange(rng, 0.8, 1.08);
    const usbPorts = theme === 'octopus' ? 0 : int(rng, 0, 2);
    const switchMode = pick(rng, ['end', 'middle', 'none'] as const);
    const gapAfter = int(rng, 0, count - 2);
    const lead = switchMode === 'end' ? 1.1 : 0.6;
    const middleGap = switchMode === 'middle' ? 0.62 : 0;
    width = lead + pitch * (count - 1) + middleGap + (usbPorts > 0 ? 0.2 + usbPorts * 0.56 : 0) + 0.6;
    let x = -width / 2 + lead;
    for (let i = 0; i < count; i++) {
      addAc(x, 0, 0, undefined, step(rng));
      if (switchMode === 'middle' && i === gapAfter) {
        obstacles.push(switchAt(x + (pitch + middleGap) / 2));
        x += middleGap;
      }
      x += pitch;
    }
    for (let i = 0; i < usbPorts; i++) addUsb(pick(rng, ['usb-a', 'usb-c'] as const), x - pitch + 0.76 + i * 0.56);
    if (switchMode === 'end') obstacles.push(switchAt(-width / 2 + 0.39));
  } else if (family === 'double-row') {
    const cols = theme === 'bare-strip' ? 3 : int(rng, 2, 3);
    const colPitch = randRange(rng, 0.88, 1.12);
    const rowGap = randRange(rng, 0.92, 1.14);
    const stagger = rng() < 0.4 ? randRange(rng, 0.24, 0.42) : 0;
    width = colPitch * (cols - 1) + stagger + 2.2;
    depth = rowGap + 1.05;
    const startX = -width / 2 + 1.15;
    for (const [row, z] of [rowGap / 2, -rowGap / 2].entries()) {
      for (let i = 0; i < cols; i++) addAc(startX + i * colPitch + row * stagger, 0, z, undefined, step(rng));
    }
    obstacles.push(switchAt(-width / 2 + 0.39));
  } else if (family === 'cube') {
    width = randRange(rng, 1.7, 2.3);
    depth = randRange(rng, 1.45, 1.7);
    deskY = -randRange(rng, 0.96, 1.2);
    const faces = shuffle(rng, [right, left, front]).slice(0, theme === 'octopus' ? 2 : int(rng, 2, 3));
    addAc(0.22, 0, 0, undefined, step(rng));
    for (const n of faces) addAc(n.x !== 0 ? width / 2 : 0.16, -0.46, (n.z * depth) / 2, n);
    obstacles.push(switchAt(-width / 2 + 0.33));
  } else if (family === 'wing') {
    const top = theme === 'octopus' ? 1 : int(rng, 1, 3);
    const pitch = randRange(rng, 0.9, 1.12);
    width = pitch * Math.max(1, top - 1) + 2.0;
    depth = randRange(rng, 1.3, 1.5);
    deskY = -randRange(rng, 0.84, 1.0);
    const startX = (-pitch * (top - 1)) / 2;
    for (let i = 0; i < top; i++) addAc(startX + i * pitch, 0, 0, undefined, step(rng));
    const sides = shuffle(rng, [right, left]).slice(0, theme === 'bare-strip' || theme === 'octopus' ? 2 : int(rng, 1, 2));
    for (const n of sides) {
      const perSide = theme === 'bare-strip' ? 2 : theme === 'octopus' ? 1 : int(rng, 1, 2);
      for (let i = 0; i < perSide; i++) {
        addAc((i - (perSide - 1) / 2) * pitch, -0.42, (n.z * depth) / 2, n);
      }
    }
    if (rng() < 0.5) obstacles.push(switchAt(-width / 2 + 0.33));
  } else {
    width = randRange(rng, 1.55, 1.85);
    depth = width;
    const levels = theme === 'octopus' ? 2 : int(rng, 2, 3);
    deskY = -(0.5 + levels * 0.68);
    addAc(0, 0, 0, undefined, step(rng));
    const faces = shuffle(rng, [right, front, left]);
    for (let level = 0; level < levels; level++) {
      const n = faces[level % faces.length];
      addAc(n.x !== 0 ? width / 2 : 0, -0.46 - level * 0.68, (n.z * depth) / 2, n);
    }
  }

  return { width: round(width), depth: round(depth), deskY: round(deskY), sockets, obstacles };
}

type PlugKind = 'plain' | 'side' | 'l';
type AdapterKind = 'triple' | 'rtriple' | 'ysplit' | 'bent' | 'ext3p' | 'conv' | 'gan' | 'dual' | 'slim' | 'single' | 'cube' | 'sideusb';

interface Recipe {
  bricks: number;
  giant?: boolean;
  grounded: number;
  plugs: PlugKind[];
  usb: ('usb-a' | 'usb-c')[];
  bentUsb: boolean;
  adapters: AdapterKind[];
  tone?: 'light' | 'dark';
}

function buildRecipe(rng: () => number, theme: DailyTheme): Recipe {
  const plug = (): PlugKind => pick(rng, ['plain', 'plain', 'side', 'l'] as const);
  const plugs = (n: number): PlugKind[] => Array.from({ length: n }, plug);
  const usb = (n: number): Recipe['usb'] => Array.from({ length: n }, () => pick(rng, ['usb-a', 'usb-c'] as const));
  // Weighted towards triple taps and L-shaped (bent) extensions, which make the most complex boards
  const splitter = (): AdapterKind =>
    pick(rng, ['triple', 'triple', 'triple', 'rtriple', 'rtriple', 'bent', 'bent', 'bent', 'ysplit'] as const);
  const charger = (): AdapterKind => pick(rng, ['gan', 'dual', 'slim', 'single', 'cube', 'sideusb'] as const);
  const base = { grounded: 0, plugs: [] as PlugKind[], usb: [] as Recipe['usb'], bentUsb: rng() < 0.4 };

  switch (theme) {
    case 'brick-wall':
      return { ...base, bricks: int(rng, 3, 4), grounded: int(rng, 0, 1), usb: usb(int(rng, 1, 2)), adapters: [splitter(), splitter(), 'bent', charger()] };
    case 'usb-flood':
      return { ...base, bricks: 0, plugs: plugs(int(rng, 1, 2)), usb: usb(int(rng, 4, 5)), adapters: ['gan', pick(rng, ['dual', 'slim'] as const), charger()] };
    case 'octopus':
      return { ...base, bricks: 0, plugs: plugs(int(rng, 3, 4)), usb: usb(1), adapters: ['ysplit', pick(rng, ['triple', 'rtriple'] as const), charger()] };
    case 'monochrome':
      return { ...base, tone: pick(rng, ['light', 'dark'] as const), bricks: int(rng, 1, 2), grounded: int(rng, 0, 1), plugs: plugs(int(rng, 2, 3)), usb: usb(2), adapters: [splitter(), 'dual', splitter(), 'triple'] };
    case 'one-giant':
      return { ...base, bricks: 0, giant: true, plugs: plugs(int(rng, 3, 4)), usb: usb(int(rng, 1, 2)), adapters: [splitter(), splitter(), 'triple', charger()] };
    case 'grounded':
      return { ...base, bricks: int(rng, 1, 2), grounded: int(rng, 2, 3), usb: usb(int(rng, 0, 2)), adapters: ['conv', 'ext3p', 'triple', charger()] };
    case 'bare-strip':
      return { ...base, bricks: int(rng, 2, 3), grounded: int(rng, 0, 1), plugs: plugs(int(rng, 2, 3)), usb: usb(int(rng, 0, 1)), adapters: [] };
    case 'bent-cords':
      return { ...base, bentUsb: true, bricks: 1, grounded: 1, plugs: ['l', 'l', 'side'], usb: usb(2), adapters: [pick(rng, ['bent', 'ysplit'] as const), 'bent', 'ext3p', charger()] };
  }
}

function buildAdapter(rng: () => number, kind: AdapterKind, id: string, homePosition: Vec3, tone?: 'light' | 'dark'): AdapterDefinition {
  const variant = tone ? (tone === 'light' ? 'white' : 'black') : pick(rng, ['white', 'black'] as const);
  const color = variant === 'white' ? '#f4f4f5' : '#27272a';
  switch (kind) {
    case 'triple':
      return createCorner3WayTap({ id, homePosition, variant });
    case 'rtriple':
      return createRotatedTopTripleTap({ id, homePosition, color });
    case 'ysplit':
      return createYSplitterExtension({ id, homePosition, color, rise: randRange(rng, 0.82, 1.06), reach: randRange(rng, 1.18, 1.42), spread: randRange(rng, 0.52, 0.64) });
    case 'bent':
      return createShortBentExtension({ id, homePosition, color, rise: randRange(rng, 0.82, 1.1), reach: randRange(rng, 0.92, 1.24) });
    case 'ext3p':
      return create3PinExtension({ id, homePosition, color, rise: randRange(rng, 1.32, 1.56), reach: randRange(rng, 1.24, 1.48) });
    case 'conv':
      return create2Pto3PAdapter({ id, homePosition, variant });
    case 'gan':
      return createComboUsbCharger({ id, homePosition, color, width: randRange(rng, 0.86, 1.08), depth: randRange(rng, 0.78, 1.0), height: randRange(rng, 0.86, 1.18) });
    case 'dual':
      return createDualUsbACharger({ id, homePosition, variant });
    case 'slim':
      return createSlimDualUsbACharger({ id, homePosition, variant, width: randRange(rng, 0.72, 0.82) });
    case 'single':
      return createSingleUsbACharger({ id, homePosition, variant });
    case 'cube':
      return createCompactCubeUsbACharger({ id, homePosition, variant });
    case 'sideusb':
      return createSidePortUsbACharger({ id, homePosition, variant });
  }
}

function buildDevices(rng: () => number, recipe: Recipe, deskY: number, devicesZ: number): DeviceDefinition[] {
  const home = { x: 0, y: deskY, z: devicesZ };
  const devices: DeviceDefinition[] = [];
  const toned = (light: string[], dark: string[]): string =>
    pick(rng, recipe.tone === 'light' ? light : recipe.tone === 'dark' ? dark : [...light, ...dark]);
  const plugColor = (): string => toned(['#f4f4f5', '#e7e5e4'], ['#27272a', '#3f3f46']);

  const addBrick = (width: number, depth: number, height: number): void => {
    devices.push(
      createLargeWallWart({
        id: `lap-${devices.length + 1}`,
        homePosition: home,
        color: toned(['#e5e7eb', '#f1f5f9'], ['#1e293b', '#27272a', '#3f4752']),
        width,
        depth,
        height,
        cableExitSide: rng() < 0.35 ? 'top' : 'side',
        crossProngs: rng() < 0.35,
      })
    );
  };
  if (recipe.giant) addBrick(randRange(rng, 1.85, 2.2), randRange(rng, 0.96, 1.12), randRange(rng, 1.3, 1.5));
  for (let i = 0; i < recipe.bricks; i++) {
    addBrick(randRange(rng, 1.06, 1.6), randRange(rng, 0.72, 0.96), randRange(rng, 0.8, 1.32));
  }
  for (let i = 0; i < recipe.grounded; i++) {
    devices.push(createGrounded3PinPlug({ id: `mon-${i + 1}`, homePosition: home, color: recipe.tone === 'light' ? '#f4f4f5' : undefined }));
  }
  for (const [i, kind] of recipe.plugs.entries()) {
    const create = kind === 'side' ? createSideExitPlug : kind === 'l' ? createLShapedPlug : createPlain2PinPlug;
    devices.push(create({ id: `p-${i + 1}`, homePosition: home, color: plugColor() }));
  }
  for (const [i, mode] of recipe.usb.entries()) {
    const opts = { id: `usb-${i + 1}`, homePosition: home };
    const bent = recipe.bentUsb && rng() < 0.6;
    if (mode === 'usb-a') {
      const variant = recipe.tone ? (recipe.tone === 'light' ? 'white' : 'black') : pick(rng, ['white', 'black'] as const);
      const usbOpts = { ...opts, variant, initialRotation: pick(rng, [0, 2] as const), shortName: 'USB' };
      devices.push(bent ? createLShapedUsbACable(usbOpts) : createUsbACable(usbOpts));
    } else {
      const variant = recipe.tone ? (recipe.tone === 'light' ? 'silver' : 'dark') : pick(rng, ['teal', 'silver', 'dark'] as const);
      const usbOpts = { ...opts, variant, shortName: 'USB-C' };
      devices.push(bent ? createLShapedUsbCCable(usbOpts) : createUsbCCable(usbOpts));
    }
  }
  return devices;
}

/** Cheap capacity check: proving a board unsolvable by exhaustive search is far more expensive. */
function hasEnoughOutlets(sockets: SocketDefinition[], adapters: AdapterDefinition[], devices: DeviceDefinition[]): boolean {
  const ports = [...sockets, ...adapters.flatMap((a) => a.ports)];
  const count = (type: PortType): number => ports.filter((p) => p.type === type).length;
  const need = (type: PortType): number => devices.filter((d) => d.defaultMode === type).length;
  const splitterCount = adapters.filter((a) => a.ports.some((p) => p.type === 'ac')).length;
  const chargerCount = adapters.length - splitterCount;
  const grounded = devices.filter((d) => d.variants.ac?.pinType === 'ac-3pin').length;
  const groundedPorts =
    sockets.filter((s) => s.type === 'ac' && s.supports3Pin !== false).length +
    adapters.flatMap((a) => a.ports).filter((p) => p.type === 'ac' && p.supports3Pin !== false).length;
  return (
    need('ac') + splitterCount + Math.min(chargerCount, need('usb-a') + need('usb-c')) <= count('ac') &&
    need('usb-a') <= count('usb-a') &&
    need('usb-c') <= count('usb-c') &&
    grounded <= groundedPorts
  );
}

function buildCandidate(rng: () => number, dateKey: string, theme: DailyTheme, family: StripFamily): StageDefinition | null {
  const strip = buildStrip(rng, family, theme);
  const recipe = buildRecipe(rng, theme);
  const chargersZ = round(strip.depth / 2 + 2.0);
  const devices = buildDevices(rng, recipe, strip.deskY, -2.65);
  if (devices.length < MIN_DEVICES) return null;

  // Ground just enough sockets (plus sometimes a spare) for the 3-pin plugs.
  const acSockets = shuffle(rng, strip.sockets.filter((s) => s.type === 'ac'));
  const needsConverter = recipe.adapters.some((k) => k === 'conv' || k === 'ext3p');
  const groundCount = needsConverter ? int(rng, 0, 1) : recipe.grounded + int(rng, 0, 1);
  for (const socket of acSockets.slice(0, groundCount)) {
    socket.supports3Pin = true;
    if (socket.normal) socket.baseRotation = 0;
  }

  const adapters = recipe.adapters.map((kind, i) =>
    buildAdapter(rng, kind, `${kind}-${i + 1}`, { x: 0, y: strip.deskY, z: chargersZ }, recipe.tone)
  );

  // Make sure every USB cable has a matching port.
  for (const type of ['usb-a', 'usb-c'] as const) {
    const need = devices.filter((d) => d.defaultMode === type).length;
    const have = [...strip.sockets, ...adapters.flatMap((a) => a.ports)].filter((p) => p.type === type).length;
    if (need > have) return null;
  }
  if (!hasEnoughOutlets(strip.sockets, adapters, devices)) return null;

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

  const palette = pick(rng, STRIP_PALETTES);
  const parMoves = devices.length + Math.min(adapters.length, 3) + 1;
  const s = parMoves * 2700;
  const thousands = (ms: number): number => Math.round(ms / 1000) * 1000;

  return {
    id: `daily-${dateKey}`,
    number: 0,
    title: getStrings('ja').dailyStageTitle(dateKey),
    titleEn: getStrings('en').dailyStageTitle(dateKey),
    introLineJa: `📅 ${dateKey}`,
    introLineEn: `📅 ${dateKey}`,
    parMoves,
    rankThresholds: { S: thousands(s), A: thousands(s * 1.6), B: thousands(s * 2.4) },
    strip: {
      centerX: 0,
      centerZ: 0,
      width: strip.width,
      height: Math.abs(strip.deskY),
      depth: strip.depth,
      bodyColor: palette.body,
      seamColor: palette.seam,
      plateColor: palette.plate,
      cordColor: palette.cord,
      surfaceTheme: pick(rng, SURFACE_THEMES),
      deskY: strip.deskY,
      sockets: strip.sockets,
      obstacles: strip.obstacles,
    },
    adapters,
    devices,
  };
}

/** Boards beyond these are both too easy and too slow to verify exactly. */
const MAX_AC_OUTLETS = 13;
const MAX_SOLUTIONS = 60_000;
const TARGET_RATE = 0.2;
const MAX_ESTIMATED_PLACEMENT = 0.45;

export interface ThemedDailyResult extends GeneratedDailyResult {
  theme: DailyTheme;
  family: StripFamily;
}

function searchFamily(dateKey: string, theme: DailyTheme, family: StripFamily): ThemedDailyResult | null {
  const rng = createRng(`${RNG_PREFIX}:${dateKey}:${family}`);
  let fallback: ThemedDailyResult | null = null;
  let verified = 0;

  for (let tries = 1; tries <= 400; tries++) {
    const stage = buildCandidate(rng, dateKey, theme, family);
    if (!stage) continue;
    const acOutlets = [...stage.strip.sockets, ...stage.adapters.flatMap((a) => a.ports)].filter((p) => p.type === 'ac').length;
    if (acOutlets > MAX_AC_OUTLETS) continue;
    if (estimateStageDifficultyRate(stage, `${dateKey}:${tries}`, 120) > MAX_ESTIMATED_PLACEMENT) continue;

    const countOnly = { sampleCount: 0, maxSolutionsToStore: 0, collectUniqueSets: false };
    if (analyzeStageSolutions(stage, { ...countOnly, stopAfterSolutions: 1 }).validSolutionCount === 0) continue;
    const res = analyzeStageSolutions(stage, { ...countOnly, stopAfterSolutions: MAX_SOLUTIONS });
    if (res.validSolutionCount >= MAX_SOLUTIONS) continue;

    applyCosmeticUsbFinishes(dateKey, stage);
    const candidate: ThemedDailyResult = {
      dateKey,
      theme,
      family,
      archetype: FAMILY_ARCHETYPE[family],
      stage,
      validCount: res.validSolutionCount,
      patterns: res.validSolutionCount,
      solutionRate: res.solutionRate,
      tries,
    };
    if (!fallback || candidate.solutionRate < fallback.solutionRate) fallback = candidate;
    if (candidate.solutionRate <= TARGET_RATE || ++verified >= 6) break;
  }

  return fallback;
}

/** Deterministically generate a solver-verified daily board for `dateKey` (YYYY-MM-DD). */
export function generateThemedDailyStage(dateKey: string): ThemedDailyResult {
  const { theme, family } = getDailyRecipe(dateKey);
  const families = [family, ...(THEME_FAMILIES[theme] ?? STRIP_FAMILIES).filter((f) => f !== family)];
  for (const candidateFamily of families) {
    const result = searchFamily(dateKey, theme, candidateFamily);
    if (!result) continue;
    // Distinct socket assignments are only collected for the chosen board (memory-heavy).
    result.patterns = analyzeStageSolutions(result.stage, { sampleCount: 0, maxSolutionsToStore: 0 }).uniqueSocketAssignmentCount;
    return result;
  }
  throw new Error(`No solvable daily board for ${dateKey} (${theme})`);
}
