import {
  create2Pto3PAdapter,
  createCompactCubeUsbACharger,
  createCorner3WayTap,
  createDualUsbACharger,
  createGrounded3PinPlug,
  createLargeWallWart,
  createPlain2PinPlug,
  createSidePortUsbACharger,
  createSingleUsbACharger,
  createSlimDualUsbACharger,
  createUsbACable,
} from './parts';
import type { StageDefinition } from './types';

const STRIP_Z = 0.85;
const DESK_Y = -0.72;
const HOME_Z = -0.88;

export const STAGE_1: StageDefinition = {
  id: 'stage-1',
  number: 1,
  title: 'STAGE 1: はじまりのタップ',
  titleEn: 'STAGE 1: Hello, Outlet!',
  subtitle: '標準プラグ・大型ACアダプター・USB-Aを組み合わせて全5台を給電しよう',
  hint: 'ドラッグで移動・タップで90°回転！USBケーブルは引き抜いて他の充電器やタップへ挿せます。',
  rankThresholds: {
    S: 5_000,
    A: 9_000,
    B: 15_000,
  },
  parMoves: 7,
  strip: {
    centerX: -0.15,
    centerZ: STRIP_Z,
    width: 6.5,
    height: 0.72,
    depth: 1.52,
    deskY: DESK_Y,
    sockets: [
      { id: 'ac-1', label: 'AC 1', type: 'ac', x: -1.75, y: 0, z: STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-2', label: 'AC 2', type: 'ac', x: -0.75, y: 0, z: STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-3', label: 'AC 3', type: 'ac', x: 0.25, y: 0, z: STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-4', label: 'AC 4', type: 'ac', x: 1.25, y: 0, z: STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'usb-a-1', label: 'USB-A 1', type: 'usb-a', x: 2.36, y: 0, z: STRIP_Z - 0.3, baseRotation: 0 },
      { id: 'usb-a-2', label: 'USB-A 2', type: 'usb-a', x: 2.36, y: 0, z: STRIP_Z + 0.3, baseRotation: 0 },
    ],
    obstacles: [
      {
        id: 'power-switch',
        label: '主電源スイッチ',
        box: {
          minX: -2.92,
          maxX: -2.32,
          minY: 0,
          maxY: 0.28,
          minZ: STRIP_Z - 0.36,
          maxZ: STRIP_Z + 0.36,
        },
      },
    ],
  },
  adapters: [
    createSingleUsbACharger({
      id: 'charger-white',
      homePosition: { x: 1.15, y: DESK_Y, z: HOME_Z },
      variant: 'white',
      portBaseRotation: 2,
      initialDeviceId: 'phone',
    }),
    createSingleUsbACharger({
      id: 'charger-black',
      homePosition: { x: 2.45, y: DESK_Y, z: HOME_Z },
      variant: 'black',
      portBaseRotation: 0,
      initialDeviceId: 'earbuds',
    }),
  ],
  devices: [
    createPlain2PinPlug({
      id: 'lamp',
      name: 'デスクライト',
      shortName: 'ライト',
      homePosition: { x: -1.02, y: DESK_Y, z: HOME_Z },
      color: '#f4f4f5',
    }),
    createLargeWallWart({
      id: 'laptop',
      name: '大型ACアダプター',
      shortName: '大型AC',
      homePosition: { x: -2.38, y: DESK_Y, z: HOME_Z },
    }),
    createGrounded3PinPlug({
      id: 'monitor',
      name: 'モニター電源',
      shortName: 'モニター',
      homePosition: { x: 0.02, y: DESK_Y, z: HOME_Z },
    }),
    createUsbACable({
      id: 'phone',
      name: 'スマホケーブル',
      shortName: 'スマホ',
      homePosition: { x: 1.15, y: DESK_Y, z: HOME_Z },
      variant: 'white',
      initialRotation: 2,
    }),
    createUsbACable({
      id: 'earbuds',
      name: 'イヤホンケーブル',
      shortName: 'イヤホン',
      homePosition: { x: 2.45, y: DESK_Y, z: HOME_Z },
      variant: 'black',
      initialRotation: 0,
    }),
  ],
};

const S2_STRIP_Z = 1.12;
const S2_DESK_Y = -0.78;
const S2_SIDE_Z = S2_STRIP_Z - 0.76; // 0.36 (front/desk-facing side wall!)
const S2_HOME_Z = -1.85;

export const STAGE_2: StageDefinition = {
  id: 'stage-2',
  number: 2,
  title: 'STAGE 2: サイドストーリー',
  titleEn: "STAGE 2: Wait, There's More!",
  introLineJa: '…あれ、横にも穴あるじゃん',
  introLineEn: 'Wait... outlets on the side too?',
  subtitle: '上面と側面の2面タップ！机へのめり込みを避けて2口USB充電器を活かそう',
  hint: '側面ソケットは2ピン専用＆高さに注意！大型アダプターや2口充電器は上面へ。',
  rankThresholds: {
    S: 8_000,
    A: 14_000,
    B: 24_000,
  },
  parMoves: 6,
  strip: {
    centerX: -0.1,
    centerZ: S2_STRIP_Z,
    width: 5.8,
    height: 0.78,
    depth: 1.52,
    deskY: S2_DESK_Y,
    surfaceTheme: 'desk-wood',
    sockets: [
      // Top grounded 3-pin AC outlets (tight 0.78 pitch: 17.14% solution rate, monochrome-faces achievable!)
      { id: 'ac-top-1', label: 'AC 上1', type: 'ac', x: -1.16, y: 0, z: S2_STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-top-2', label: 'AC 上2', type: 'ac', x: -0.38, y: 0, z: S2_STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-top-3', label: 'AC 上3', type: 'ac', x: 0.4, y: 0, z: S2_STRIP_Z, baseRotation: 0, supports3Pin: true },
      // Desk-facing 2-pin side outlets (normal = {0, 0, -1})!
      {
        id: 'ac-side-1',
        label: 'AC 側面1',
        type: 'ac',
        x: -0.84,
        y: -0.36,
        z: S2_SIDE_Z,
        normal: { x: 0, y: 0, z: -1 },
        baseRotation: 0,
        supports3Pin: false,
      },
      {
        id: 'ac-side-2',
        label: 'AC 側面2',
        type: 'ac',
        x: 0.24,
        y: -0.36,
        z: S2_SIDE_Z,
        normal: { x: 0, y: 0, z: -1 },
        baseRotation: 0,
        supports3Pin: false,
      },
      // Single top USB-A port
      { id: 'usb-a-1', label: 'USB-A', type: 'usb-a', x: 1.78, y: 0, z: S2_STRIP_Z, baseRotation: 0 },
    ],
    obstacles: [
      {
        id: 'power-switch',
        label: '主電源スイッチ',
        box: {
          minX: -2.62,
          maxX: -2.02,
          minY: 0,
          maxY: 0.28,
          minZ: S2_STRIP_Z - 0.36,
          maxZ: S2_STRIP_Z + 0.36,
        },
      },
    ],
  },
  adapters: [
    createDualUsbACharger({
      id: 'dual-usb',
      homePosition: { x: 1.85, y: S2_DESK_Y, z: S2_HOME_Z },
      variant: 'white',
      initialRotation: 2,
      initialDeviceIds: ['phone', 'earbuds'],
    }),
  ],
  devices: [
    createLargeWallWart({
      id: 'laptop',
      name: '大型ACアダプター',
      shortName: '大型AC',
      homePosition: { x: -2.15, y: S2_DESK_Y, z: S2_HOME_Z },
      width: 1.35,
    }),
    createPlain2PinPlug({
      id: 'lamp-white',
      name: '白2ピンプラグ',
      shortName: '白2P',
      homePosition: { x: -1.0, y: S2_DESK_Y, z: S2_HOME_Z },
      color: '#f4f4f5',
    }),
    createPlain2PinPlug({
      id: 'lamp-black',
      name: '黒2ピンプラグ',
      shortName: '黒2P',
      homePosition: { x: -0.2, y: S2_DESK_Y, z: S2_HOME_Z },
      color: '#27272a',
    }),
    createGrounded3PinPlug({
      id: 'monitor',
      name: 'モニター電源',
      shortName: 'モニター',
      homePosition: { x: 0.68, y: S2_DESK_Y, z: S2_HOME_Z },
    }),
    createUsbACable({
      id: 'phone',
      name: '白USBケーブル',
      shortName: '白USB',
      homePosition: { x: 1.6, y: S2_DESK_Y, z: S2_HOME_Z },
      variant: 'white',
      initialRotation: 0,
    }),
    createUsbACable({
      id: 'earbuds',
      name: '黒USBケーブル',
      shortName: '黒USB',
      homePosition: { x: 2.1, y: S2_DESK_Y, z: S2_HOME_Z },
      variant: 'black',
      initialRotation: 2,
    }),
  ],
};

const S3_STRIP_Z = 0.0;
const S3_SIDE_Z = S3_STRIP_Z - 0.74;
const S3_DESK_Y = -0.72;
// Left-to-right on screen: Selectable Chargers (Z=2.05) -> Power Strip (Z=0.0) -> Required Devices (Z=-2.45, cables trail freely right!)
const S3_CHARGERS_Z = 2.05;
const S3_DEVICES_Z = -2.45;

export const STAGE_3: StageDefinition = {
  id: 'stage-3',
  number: 3,
  title: 'キミに決めた！',
  titleEn: 'Choose Your Fighter',
  introLineJa: 'おいおい、どれを使えばいいんだ…',
  introLineEn: 'Wait, which brick do I even use...?',
  subtitle: 'AC4口・USBなし。5つの充電器から収まる組み合わせを選べ！',
  hint: '5種類の充電器から干渉しない組み合わせを選んで、USB3本を全部給電しよう',
  parMoves: 7,
  rankThresholds: { S: 12000, A: 20000, B: 32000 },
  strip: {
    centerX: 0,
    centerZ: S3_STRIP_Z,
    width: 4.7,
    height: 0.72,
    depth: 1.48,
    bodyColor: '#2a2f36',
    seamColor: '#1b1f24',
    plateColor: '#dce3ec',
    cordColor: '#18181b',
    surfaceTheme: 'desk-slate',
    deskY: S3_DESK_Y,
    sockets: [
      { id: 'ac-top-1', label: 'AC 上1', type: 'ac', x: -0.58, y: 0, z: S3_STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-top-2', label: 'AC 上2', type: 'ac', x: 0.32, y: 0, z: S3_STRIP_Z, baseRotation: 0, supports3Pin: true },
      { id: 'ac-top-3', label: 'AC 上3', type: 'ac', x: 1.22, y: 0, z: S3_STRIP_Z, baseRotation: 0, supports3Pin: true },
      {
        id: 'ac-side-1',
        label: 'AC 側面',
        type: 'ac',
        x: 0.32,
        y: -0.36,
        z: S3_SIDE_Z,
        normal: { x: 0, y: 0, z: -1 },
        baseRotation: 0,
        supports3Pin: false,
      },
    ],
    obstacles: [
      {
        id: 'power-switch',
        label: '主電源スイッチ',
        box: {
          minX: -2.02,
          maxX: -1.42,
          minY: 0,
          maxY: 0.28,
          minZ: S3_STRIP_Z - 0.36,
          maxZ: S3_STRIP_Z + 0.36,
        },
      },
    ],
  },
  adapters: [
    // Middle column: selectable chargers (no cables, well spaced along X with zero overlap)
    createDualUsbACharger({
      id: 'wide-dual',
      homePosition: { x: -2.35, y: S3_DESK_Y, z: S3_CHARGERS_Z },
      variant: 'white',
      initialRotation: 2,
    }),
    createSlimDualUsbACharger({
      id: 'slim-dual',
      homePosition: { x: -0.95, y: S3_DESK_Y, z: S3_CHARGERS_Z },
      variant: 'black',
      width: 0.76,
    }),
    createSidePortUsbACharger({
      id: 'side-single',
      homePosition: { x: 0.18, y: S3_DESK_Y, z: S3_CHARGERS_Z },
      variant: 'white',
    }),
    createCompactCubeUsbACharger({
      id: 'cube-single',
      homePosition: { x: 1.18, y: S3_DESK_Y, z: S3_CHARGERS_Z },
      variant: 'black',
    }),
    createSingleUsbACharger({
      id: 'bulky-single',
      homePosition: { x: 2.3, y: S3_DESK_Y, z: S3_CHARGERS_Z },
      variant: 'white',
    }),
  ],
  devices: [
    // Right column: devices that MUST all be plugged in (cables trail cleanly out to the right!)
    createLargeWallWart({
      id: 'laptop',
      name: '大型ACアダプター',
      shortName: '大型AC',
      homePosition: { x: -2.25, y: S3_DESK_Y, z: S3_DEVICES_Z },
      width: 1.3,
    }),
    createGrounded3PinPlug({
      id: 'monitor',
      name: 'モニター電源',
      shortName: 'モニター',
      homePosition: { x: -0.92, y: S3_DESK_Y, z: S3_DEVICES_Z },
    }),
    createUsbACable({
      id: 'usb-1',
      name: '白USBケーブル1',
      shortName: '白USB1',
      homePosition: { x: 0.18, y: S3_DESK_Y, z: S3_DEVICES_Z },
      variant: 'white',
      initialRotation: 0,
    }),
    createUsbACable({
      id: 'usb-2',
      name: '黒USBケーブル',
      shortName: '黒USB',
      homePosition: { x: 1.05, y: S3_DESK_Y, z: S3_DEVICES_Z },
      variant: 'black',
      initialRotation: 2,
    }),
    createUsbACable({
      id: 'usb-3',
      name: '白USBケーブル2',
      shortName: '白USB2',
      homePosition: { x: 1.92, y: S3_DESK_Y, z: S3_DEVICES_Z },
      variant: 'white',
      initialRotation: 2,
    }),
  ],
};

const S4_DESK_Y = -0.76;
const S4_STRIP_Z = 0.0;
const S4_COL_GAP = 0.94;
const S4_ROW_GAP = 1.04;
const S4_Z_BACK = S4_STRIP_Z + S4_ROW_GAP / 2;
const S4_Z_FRONT = S4_STRIP_Z - S4_ROW_GAP / 2;
const S4_CHARGERS_Z = 2.25;
const S4_DEVICES_Z = -2.45;

export const STAGE_4: StageDefinition = {
  id: 'stage-4',
  number: 4,
  title: 'STAGE 4: アースってどこ？',
  titleEn: 'STAGE 4: Stay Grounded',
  introLineJa: 'アースは…取らなくていいか',
  introLineEn: "Ground wire? I'll probably be fine...",
  subtitle: '2列タップ＋2P専用穴。2P-3P変換と向き違いの穴を活かして全部挿そう',
  hint: '対向列に干渉しないよう向きを工夫し、3Pプラグは変換アダプター経由で挿そう',
  parMoves: 8,
  rankThresholds: { S: 20_000, A: 35_000, B: 55_000 },
  strip: {
    centerX: 0,
    centerZ: S4_STRIP_Z,
    width: S4_COL_GAP * 2 + 2.1,
    height: 0.76,
    depth: S4_ROW_GAP + 1.05,
    bodyColor: '#dbe4ee',
    seamColor: '#94a3b8',
    plateColor: '#f8fafc',
    cordColor: '#334155',
    surfaceTheme: 'floor-tile',
    deskY: S4_DESK_Y,
    sockets: [
      // Back row (+Z): 2-pin sockets mixed 0°/90°
      { id: 'r1-1', label: '奥1', type: 'ac', x: -S4_COL_GAP, y: 0, z: S4_Z_BACK, baseRotation: 0, supports3Pin: false },
      { id: 'r1-2', label: '奥2', type: 'ac', x: 0, y: 0, z: S4_Z_BACK, baseRotation: 1, supports3Pin: false },
      { id: 'r1-3', label: '奥3', type: 'ac', x: S4_COL_GAP, y: 0, z: S4_Z_BACK, baseRotation: 0, supports3Pin: false },
      // Front row (-Z): 2-pin sockets mixed 90°/0° (facing back row tightly!)
      { id: 'r2-1', label: '手前1', type: 'ac', x: -S4_COL_GAP, y: 0, z: S4_Z_FRONT, baseRotation: 1, supports3Pin: false },
      { id: 'r2-2', label: '手前2', type: 'ac', x: 0, y: 0, z: S4_Z_FRONT, baseRotation: 0, supports3Pin: false },
      { id: 'r2-3', label: '手前3', type: 'ac', x: S4_COL_GAP, y: 0, z: S4_Z_FRONT, baseRotation: 1, supports3Pin: false },
    ],
    obstacles: [
      {
        id: 'power-switch',
        label: '主電源スイッチ',
        box: {
          minX: -(S4_COL_GAP + 0.88),
          maxX: -(S4_COL_GAP + 0.42),
          minY: 0,
          maxY: 0.28,
          minZ: S4_STRIP_Z - 0.34,
          maxZ: S4_STRIP_Z + 0.34,
        },
      },
    ],
  },
  adapters: [
    create2Pto3PAdapter({
      id: 'conv-3p',
      homePosition: { x: -0.9, y: S4_DESK_Y, z: S4_CHARGERS_Z },
      variant: 'black',
    }),
    createDualUsbACharger({
      id: 'dual-usb',
      homePosition: { x: 0.9, y: S4_DESK_Y, z: S4_CHARGERS_Z },
      variant: 'white',
    }),
  ],
  devices: [
    createLargeWallWart({
      id: 'laptop-1',
      name: '大型ACアダプター1',
      shortName: '大型1',
      homePosition: { x: -2.65, y: S4_DESK_Y, z: S4_DEVICES_Z },
      width: 1.32,
    }),
    createLargeWallWart({
      id: 'laptop-2',
      name: '大型ACアダプター2',
      shortName: '大型2',
      color: '#9ca3af',
      accentColor: '#6b7280',
      homePosition: { x: -1.18, y: S4_DESK_Y, z: S4_DEVICES_Z },
      width: 1.18,
    }),
    createGrounded3PinPlug({
      id: 'monitor',
      name: 'モニター電源',
      shortName: '3P',
      homePosition: { x: 0.02, y: S4_DESK_Y, z: S4_DEVICES_Z },
    }),
    createPlain2PinPlug({
      id: 'lamp-w',
      name: '白2ピンプラグ',
      shortName: '白2P',
      homePosition: { x: 0.85, y: S4_DESK_Y, z: S4_DEVICES_Z },
      color: '#f4f4f5',
    }),
    createPlain2PinPlug({
      id: 'lamp-b',
      name: '黒2ピンプラグ',
      shortName: '黒2P',
      homePosition: { x: 1.58, y: S4_DESK_Y, z: S4_DEVICES_Z },
      color: '#27272a',
    }),
    createUsbACable({
      id: 'usb-1',
      name: '白USBケーブル',
      shortName: '白USB',
      homePosition: { x: 2.3, y: S4_DESK_Y, z: S4_DEVICES_Z },
      variant: 'white',
      initialRotation: 0,
    }),
    createUsbACable({
      id: 'usb-2',
      name: '黒USBケーブル',
      shortName: '黒USB',
      homePosition: { x: 2.98, y: S4_DESK_Y, z: S4_DEVICES_Z },
      variant: 'black',
      initialRotation: 2,
    }),
  ],
};

const S6_DESK_Y = -0.88;
const S6_STRIP_Z = 0.0;
const S6_SIDE_Z = S6_STRIP_Z - 0.74;
const S6_OFFSET_X = 0.45;
const S6_CHARGERS_Z = 2.35;
const S6_DEVICES_Z = -2.65;

export const STAGE_6: StageDefinition = {
  // The original stage-6 now appears fifth. Keep its ID for saves and camera presets.
  id: 'stage-6',
  number: 5,
  title: 'STAGE 5: どうしてこうなった',
  titleEn: "STAGE 5: It's fine",
  introLineJa: 'こんなタップ買ったやつ誰だよ…私か…',
  introLineEn: 'Who even bought this strip... oh, right.',
  subtitle: '上と横に1口ずつ！全アダプター総動員で7台すべてを挿しきれ！',
  hint: '上面と側面の2口から立体的にタコ足を伸ばして、床や隣への干渉を避けよう！',
  parMoves: 12,
  rankThresholds: { S: 38_000, A: 58_000, B: 80_000 },
  strip: {
    centerX: 0,
    centerZ: S6_STRIP_Z,
    width: 3.1,
    height: Math.abs(S6_DESK_Y),
    depth: 1.48,
    bodyColor: '#3f3f46',
    seamColor: '#18181b',
    plateColor: '#f4f4f5',
    cordColor: '#18181b',
    surfaceTheme: 'warehouse',
    deskY: S6_DESK_Y,
    sockets: [
      { id: 'ac-top', label: 'AC 上', type: 'ac', x: -S6_OFFSET_X, y: 0, z: S6_STRIP_Z, baseRotation: 0, supports3Pin: false },
      {
        id: 'ac-side',
        label: 'AC 側面',
        type: 'ac',
        x: S6_OFFSET_X,
        y: -0.44,
        z: S6_SIDE_Z,
        normal: { x: 0, y: 0, z: -1 },
        baseRotation: 0,
        supports3Pin: false,
      },
    ],
    obstacles: [
      {
        id: 'power-switch',
        label: '主電源スイッチ',
        box: {
          minX: -1.32,
          maxX: -0.86,
          minY: 0,
          maxY: 0.28,
          minZ: S6_STRIP_Z - 0.34,
          maxZ: S6_STRIP_Z + 0.34,
        },
      },
    ],
  },
  adapters: [
    createCorner3WayTap({
      id: 'triple-tap-w',
      homePosition: { x: -1.65, y: S6_DESK_Y, z: S6_CHARGERS_Z },
      variant: 'white',
    }),
    createCorner3WayTap({
      id: 'triple-tap-b',
      homePosition: { x: -0.5, y: S6_DESK_Y, z: S6_CHARGERS_Z },
      variant: 'black',
    }),
    create2Pto3PAdapter({
      id: 'conv-3p',
      homePosition: { x: 0.6, y: S6_DESK_Y, z: S6_CHARGERS_Z },
      variant: 'black',
    }),
    createSlimDualUsbACharger({
      id: 'slim-dual',
      homePosition: { x: 1.75, y: S6_DESK_Y, z: S6_CHARGERS_Z },
      variant: 'white',
      width: 0.76,
    }),
  ],
  devices: [
    createLargeWallWart({
      id: 'laptop-1',
      name: '大型ACアダプター1',
      shortName: '大型1',
      homePosition: { x: -2.6, y: S6_DESK_Y, z: S6_DEVICES_Z },
      width: 1.32,
    }),
    createLargeWallWart({
      id: 'laptop-2',
      name: '大型ACアダプター2',
      shortName: '大型2',
      color: '#9ca3af',
      accentColor: '#6b7280',
      homePosition: { x: -1.15, y: S6_DESK_Y, z: S6_DEVICES_Z },
      width: 1.2,
    }),
    createGrounded3PinPlug({
      id: 'monitor',
      name: 'モニター電源',
      shortName: '3P',
      homePosition: { x: 0.0, y: S6_DESK_Y, z: S6_DEVICES_Z },
    }),
    createPlain2PinPlug({
      id: 'lamp-w',
      name: '白2ピンプラグ',
      shortName: '白2P',
      homePosition: { x: 0.85, y: S6_DESK_Y, z: S6_DEVICES_Z },
      color: '#f4f4f5',
    }),
    createPlain2PinPlug({
      id: 'lamp-b',
      name: '黒2ピンプラグ',
      shortName: '黒2P',
      homePosition: { x: 1.6, y: S6_DESK_Y, z: S6_DEVICES_Z },
      color: '#27272a',
    }),
    createUsbACable({
      id: 'usb-1',
      name: '白USBケーブル',
      shortName: '白USB',
      homePosition: { x: 2.35, y: S6_DESK_Y, z: S6_DEVICES_Z },
      variant: 'white',
      initialRotation: 0,
    }),
    createUsbACable({
      id: 'usb-2',
      name: '黒USBケーブル',
      shortName: '黒USB',
      homePosition: { x: 3.05, y: S6_DESK_Y, z: S6_DEVICES_Z },
      variant: 'black',
      initialRotation: 2,
    }),
  ],
};

export const STAGES: StageDefinition[] = [STAGE_1, STAGE_2, STAGE_3, STAGE_4, STAGE_6];
