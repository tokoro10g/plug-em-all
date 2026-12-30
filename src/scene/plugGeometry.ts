import * as THREE from 'three';
import { AC_3PIN_BLADE_SLOT_Z, resolveCableMetrics } from '../core/collision';
import type { CableExit, DeviceDefinition, PinType, PortType } from '../core/types';

export const OUTLINE_SCALE_HOVER = 1.05;
export const OUTLINE_SCALE_SELECTED = 1.07;
export const OUTLINE_SCALE_CONFLICT = 1.11;
export const COMPACT_CABLE_SCALE = 0.22;

let cachedFadeAlphaTexture: THREE.CanvasTexture | null = null;
const usbMarkTextureCache = new Map<string, THREE.CanvasTexture>();

export function isLightColor(hex: string): boolean {
  const c = new THREE.Color(hex);
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114 > 0.65;
}

function getCableFadeAlphaMap(): THREE.CanvasTexture {
  if (cachedFadeAlphaTexture) return cachedFadeAlphaTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, '#000000');
  grad.addColorStop(1.0, '#ffffff');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  cachedFadeAlphaTexture = new THREE.CanvasTexture(canvas);
  cachedFadeAlphaTexture.needsUpdate = true;
  return cachedFadeAlphaTexture;
}

/** Draw the crisp USB-IF trident symbol onto a transparent CanvasTexture for one side of USB-A housings. */
function getUsbTridentTexture(strokeColor: string): THREE.CanvasTexture {
  const cached = usbMarkTextureCache.get(strokeColor);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = 64;

  ctx.beginPath();
  ctx.arc(cx, 206, 17, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, 190);
  ctx.lineTo(cx, 54);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, 26);
  ctx.lineTo(cx - 18, 62);
  ctx.lineTo(cx + 18, 62);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, 162);
  ctx.quadraticCurveTo(cx - 32, 146, cx - 32, 118);
  ctx.lineTo(cx - 32, 102);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx - 32, 92, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, 134);
  ctx.quadraticCurveTo(cx + 32, 118, cx + 32, 90);
  ctx.lineTo(cx + 32, 78);
  ctx.stroke();

  ctx.fillRect(cx + 21, 60, 22, 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  usbMarkTextureCache.set(strokeColor, tex);
  return tex;
}

export function createRoundedBoxGeometry(
  w: number,
  h: number,
  d: number,
  cornerRadius: number,
  bevelSize: number
): THREE.BufferGeometry {
  const b = Math.min(bevelSize, w * 0.16, h * 0.18, d * 0.16);
  const innerW = Math.max(0.02, w - 2 * b);
  const innerD = Math.max(0.02, d - 2 * b);
  const innerH = Math.max(0.02, h - 2 * b);
  const r = Math.min(cornerRadius, innerW * 0.45, innerD * 0.45);

  const hw = innerW / 2;
  const hd = innerD / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 6,
  });

  geo.translate(0, 0, -innerH / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** True capsule / stadium prism (semicircular ±Z ends) aligned along Y — matches real USB-C connectors. */
export function createStadiumPrismGeometry(
  w: number,
  h: number,
  d: number,
  segments = 10
): THREE.BufferGeometry {
  const hw = w / 2;
  const r = Math.min(hw, d / 2);
  const straightHalf = Math.max(0, d / 2 - r);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -straightHalf);
  shape.absarc(0, -straightHalf, r, Math.PI, 0, false);
  shape.lineTo(hw, straightHalf);
  shape.absarc(0, straightHalf, r, 0, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: false,
    curveSegments: segments,
  });
  geo.translate(0, 0, -h / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createTapered2PinBodyGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const geo = createRoundedBoxGeometry(w, h, d, 0.06, 0.024);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp((y + h / 2) / h, 0, 1);
    const scaleX = THREE.MathUtils.lerp(0.95, 0.62, t);
    const scaleZ = THREE.MathUtils.lerp(0.88, 0.62, t);
    pos.setX(i, pos.getX(i) * scaleX);
    pos.setZ(i, pos.getZ(i) * scaleZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function createGrounded3PinBaseGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const slabD = Math.min(d * 0.48, 0.32);
  const b = Math.min(0.026, w * 0.07, h * 0.07, slabD * 0.14);
  const innerW = Math.max(0.02, w - 2 * b);
  const innerD = Math.max(0.02, slabD - 2 * b);
  const innerH = Math.max(0.02, h - 2 * b);

  const hw = innerW / 2;
  const hd = innerD / 2;
  const r = 0.045;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    steps: 10,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 6,
  });

  geo.translate(0, 0, -innerH / 2);
  geo.rotateX(Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp((y + h / 2) / h, 0, 1);
    if (t > 0.56) {
      const u = (t - 0.56) / 0.44;
      const pinch = Math.sin(u * Math.PI);
      const flare = Math.exp(-Math.pow((u - 0.88) / 0.2, 2));
      const sx = 1.0 - 0.12 * pinch + 0.07 * flare;
      const sz = 1.0 - 0.14 * pinch + 0.12 * flare;
      pos.setX(i, pos.getX(i) * sx);
      pos.setZ(i, pos.getZ(i) * sz);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function createGroundPinRidgeGeometry(ridgeRadius: number, ridgeLength: number): THREE.BufferGeometry {
  const geo = new THREE.CapsuleGeometry(
    ridgeRadius,
    Math.max(0.05, ridgeLength - ridgeRadius * 2),
    6,
    12
  );
  geo.translate(0, ridgeLength / 2, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < ridgeRadius) {
      pos.setY(i, 0);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

let cachedBraidedCableTex: THREE.CanvasTexture | null = null;

export const BRAID_REPEATS_PER_UNIT = 4;

/** Shared seamless 64x64 neutral grayscale braided-nylon texture tinted by `cordColor`. */
export function getBraidedCableTexture(): THREE.CanvasTexture {
  if (cachedBraidedCableTex) return cachedBraidedCableTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#bfbfbf';
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  // Extend strokes well beyond [0, size] in both X and Y so line caps never create horizontal seams
  for (let i = -size * 3; i < size * 4; i += step) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(i, -size);
    ctx.lineTo(i + size * 3, size * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(40, 40, 40, 0.6)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(i + step / 2, -size);
    ctx.lineTo(i + step / 2 - size * 3, size * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  cachedBraidedCableTex = tex;
  return tex;
}

export interface StraightFadingCableHandle {
  group: THREE.Group;
  setScaleY: (scaleY: number) => void;
}

export function buildStraightFadingCable(
  device: DeviceDefinition,
  mode: PortType,
  isPlain2Pin: boolean,
  exit: CableExit,
  ownerData: Record<string, unknown>,
  bodyMaterials: THREE.MeshStandardMaterial[],
  braidStartOffset = 0
): StraightFadingCableHandle {
  const { solidLength, fadeLength, radius } = resolveCableMetrics(exit);
  const visRadius = Math.max(radius * 0.86, mode === 'ac' ? 0.044 : 0.032);
  const dir = new THREE.Vector3(exit.dirX, exit.dirY, exit.dirZ).normalize();

  const group = new THREE.Group();
  group.position.set(exit.x, exit.y, exit.z);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  group.userData = ownerData;

  const light = isLightColor(device.color);
  const isBraided = device.cableStyle === 'braided';
  const cordColor = device.cableColor
    ? new THREE.Color(device.cableColor)
    : light
      ? 0xe5e7eb
      : 0x1c1f24;
  const braidBase = isBraided ? getBraidedCableTexture() : undefined;

  let solidBraidMap: THREE.CanvasTexture | undefined;
  let fadeBraidMap: THREE.CanvasTexture | undefined;

  const applyBraidScale = (scaleY: number): void => {
    const solidRepeats = solidLength * BRAID_REPEATS_PER_UNIT * scaleY;
    if (solidBraidMap) {
      solidBraidMap.repeat.set(1, solidRepeats);
      solidBraidMap.offset.set(0, braidStartOffset % 1);
      solidBraidMap.updateMatrix();
    }
    if (fadeBraidMap) {
      fadeBraidMap.repeat.set(1, fadeLength * BRAID_REPEATS_PER_UNIT * scaleY);
      // Offset continuously from the end of the solid segment so the weave flows seamlessly across the seam
      fadeBraidMap.offset.set(0, (braidStartOffset + solidRepeats) % 1);
      fadeBraidMap.updateMatrix();
    }
  };

  // 1. Solid opaque collidable cable segment (exact 1:1 visual match for collision zone!)
  if (solidLength > 0.01) {
    const solidGeo = new THREE.CylinderGeometry(visRadius * 0.96, visRadius, solidLength, 10, 1, false);
    if (isPlain2Pin) solidGeo.scale(1.32, 1, 0.56);
    solidGeo.translate(0, solidLength / 2, 0);

    solidBraidMap = braidBase ? braidBase.clone() : undefined;
    if (solidBraidMap) {
      solidBraidMap.needsUpdate = true;
    }

    const solidMat = new THREE.MeshStandardMaterial({
      color: cordColor,
      map: solidBraidMap,
      roughness: isBraided ? 0.84 : 0.72,
      metalness: isBraided ? 0.22 : 0.03,
    });
    if (solidBraidMap) solidMat.userData.ownsMap = true;
    bodyMaterials.push(solidMat);

    const solidMesh = new THREE.Mesh(solidGeo, solidMat);
    solidMesh.castShadow = true;
    solidMesh.receiveShadow = true;
    solidMesh.userData = ownerData;
    group.add(solidMesh);
  }

  // 2. Smooth fade-out tail beyond the collidable zone
  if (fadeLength > 0.01) {
    const fadeGeo = new THREE.CylinderGeometry(visRadius * 0.92, visRadius * 0.96, fadeLength, 10, 1, true);
    if (isPlain2Pin) fadeGeo.scale(1.32, 1, 0.56);
    fadeGeo.translate(0, solidLength + fadeLength / 2, 0);

    fadeBraidMap = braidBase ? braidBase.clone() : undefined;
    if (fadeBraidMap) {
      fadeBraidMap.needsUpdate = true;
    }

    const fadeMat = new THREE.MeshStandardMaterial({
      color: cordColor,
      map: fadeBraidMap,
      roughness: isBraided ? 0.84 : 0.72,
      metalness: isBraided ? 0.22 : 0.03,
      transparent: true,
      alphaMap: getCableFadeAlphaMap(),
      depthWrite: false,
    });
    if (fadeBraidMap) fadeMat.userData.ownsMap = true;
    const fadeMesh = new THREE.Mesh(fadeGeo, fadeMat);
    fadeMesh.renderOrder = 2;
    fadeMesh.userData = ownerData;
    group.add(fadeMesh);
  }

  applyBraidScale(1);

  return {
    group,
    setScaleY: (scaleY: number) => {
      group.scale.set(1, scaleY, 1);
      applyBraidScale(scaleY);
    },
  };
}

export function createPartGeometry(
  box: { w: number; h: number; d: number; part: 'body' | 'cable' | 'accent' },
  pinType: PinType,
  exitDir: THREE.Vector3
): THREE.BufferGeometry {
  if (box.part === 'body') {
    if (pinType === 'ac-3pin') {
      return createGrounded3PinBaseGeometry(box.w, box.h, Math.max(box.d, 0.66));
    }
    if (pinType === 'usb-a') {
      return createRoundedBoxGeometry(box.w, box.h, box.d, 0.055, 0.02);
    }
    const isPlain2Pin = box.w < 0.6;
    if (isPlain2Pin) {
      return createTapered2PinBodyGeometry(box.w, box.h, box.d);
    }
    return createRoundedBoxGeometry(box.w, box.h, box.d, 0.14, 0.045);
  }

  // For bent plugs (e.g. L-shaped 2-pin), a cable box's long axis may differ from the final exitDir.
  const isBoxY = box.h > box.w * 1.2 && box.h > box.d * 1.2;
  const isBoxZ = box.d > box.w * 1.2 && box.d > box.h * 1.2;
  const isBoxX = box.w > box.h * 1.2 && box.w > box.d * 1.2;
  const bootDir =
    isBoxY && Math.abs(exitDir.y) <= 0.7
      ? new THREE.Vector3(0, 1, 0)
      : isBoxZ && Math.abs(exitDir.z) <= 0.7
        ? new THREE.Vector3(0, 0, 1)
        : isBoxX && Math.abs(exitDir.x) <= 0.7
          ? new THREE.Vector3(1, 0, 0)
          : exitDir;

  const axisLen =
    Math.abs(bootDir.y) > 0.7 ? box.h : Math.abs(bootDir.z) > 0.7 ? box.d : box.w;
  const cross =
    Math.abs(bootDir.y) > 0.7
      ? Math.min(box.w, box.d)
      : Math.abs(bootDir.z) > 0.7
        ? Math.min(box.w, box.h)
        : Math.min(box.h, box.d);

  const boot = new THREE.CylinderGeometry(cross * 0.36, cross * 0.54, axisLen, 10, 1);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bootDir);
  boot.applyQuaternion(quat);
  return boot;
}

export function buildUsbMarkDecal(
  box: { cx: number; cy: number; cz: number; w: number; h: number; d: number },
  lightHousing: boolean,
  deviceId: string
): THREE.Mesh {
  const stroke = lightHousing ? '#64748b' : '#cbd5e1';
  const tex = getUsbTridentTexture(stroke);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const planeW = box.d * 0.64;
  const planeH = Math.min(box.h * 0.66, planeW * 1.9);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(planeW, planeH), mat);
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(box.cx + box.w / 2 + 0.005, box.cy, box.cz);
  mesh.userData = { kind: 'device', deviceId };
  return mesh;
}

export function buildMetallicBlades(ownerData: Record<string, unknown>, includeGroundPin: boolean): THREE.Group {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xb8c4d0,
    roughness: 0.22,
    metalness: 0.86,
  });
  const holeDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9,
  });

  const bladeZ = includeGroundPin ? AC_3PIN_BLADE_SLOT_Z : 0;
  const bladeGeo = createRoundedBoxGeometry(0.04, 0.3, 0.165, 0.012, 0.008);
  const bladeHoleGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.048, 8);
  bladeHoleGeo.rotateZ(Math.PI / 2);

  for (const xPos of [-0.145, 0.145]) {
    const blade = new THREE.Mesh(bladeGeo.clone(), metalMat);
    blade.position.set(xPos, -0.125, bladeZ);
    blade.userData = ownerData;
    group.add(blade);

    const tipHole = new THREE.Mesh(bladeHoleGeo.clone(), holeDarkMat);
    tipHole.position.set(xPos, -0.195, bladeZ);
    tipHole.userData = ownerData;
    group.add(tipHole);
  }

  if (includeGroundPin) {
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd1dae3,
      roughness: 0.18,
      metalness: 0.92,
    });
    const groundPin = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.054, 0.36, 12), chromeMat);
    groundPin.position.set(0, -0.155, 0.21);
    groundPin.userData = ownerData;

    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), chromeMat);
    tipCap.position.set(0, -0.335, 0.21);
    tipCap.userData = ownerData;
    group.add(groundPin, tipCap);
  }

  return group;
}

const PRONG_GRAB_TARGET_DIMENSIONS: Record<PinType, readonly [number, number, number, number]> = {
  'ac-3pin': [0.45, 0.44, 0.46, 0.045],
  'ac-2pin': [0.45, 0.4, 0.28, 0],
  'usb-a': [0.27, 0.4, 0.44, 0],
  'usb-c': [0.22, 0.31, 0.31, 0],
};

export function addProngGrabTarget(
  group: THREE.Group,
  ownerData: Record<string, unknown>,
  pinType: PinType
): void {
  const [width, height, depth, centerZ] = PRONG_GRAB_TARGET_DIMENSIONS[pinType];
  const target = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  );
  target.position.set(0, -height / 2, centerZ);
  target.userData = ownerData;
  group.add(target);
}
