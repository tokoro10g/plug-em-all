import * as THREE from 'three';
import { AC_3PIN_BLADE_SLOT_Z } from '../core/collision';
import { buildSocketBaseOrientation, orientationToQuaternion } from '../core/orientation';
import type { DeviceDefinition, PowerStripDefinition, SocketDefinition } from '../core/types';
import { createStadiumPrismGeometry } from './plugGeometry';

export interface SocketVisual {
  socket: SocketDefinition;
  hitMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

export interface PowerStripVisual {
  root: THREE.Group;
  sockets: Map<string, SocketVisual>;
  dispose: () => void;
}

/**
 * Create a NEMA 5-15R style arch/D-shaped ground hole geometry lying flat in the XZ plane.
 * Rounded arc faces -Z (toward the two vertical blade slots); flat side faces +Z (outward).
 */
export function createDShapeGroundHoleGeometry(radius: number, height: number): THREE.BufferGeometry {
  const flatY = radius * 0.6;
  const shape = new THREE.Shape();
  shape.moveTo(-radius, flatY);
  shape.lineTo(radius, flatY);
  shape.lineTo(radius, 0);
  shape.absarc(0, 0, radius, 0, Math.PI, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

export function createSurfaceTexture(
  theme: NonNullable<PowerStripDefinition['surfaceTheme']>
): { texture: THREE.CanvasTexture | null; color: number; repeat: number } {
  if (theme === 'desk-light') {
    return { texture: null, color: 0xebe7df, repeat: 1 };
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { texture: null, color: 0xebe7df, repeat: 1 };

  if (theme === 'desk-wood') {
    const planks = 4;
    const plankH = size / planks;
    const baseTones = ['#c9a679', '#c19c6e', '#cfa97e', '#b99264'];

    for (let p = 0; p < planks; p++) {
      const y0 = p * plankH;
      ctx.fillStyle = baseTones[p % baseTones.length];
      ctx.fillRect(0, y0, size, plankH);

      // Organic flowing wood grain lines per plank
      for (let i = 0; i < 24; i++) {
        const baseY = y0 + (i / 24) * plankH;
        const dark = i % 3 === 0;
        ctx.strokeStyle = dark
          ? 'rgba(92, 58, 28, 0.22)'
          : 'rgba(138, 92, 48, 0.14)';
        ctx.lineWidth = dark ? 1.6 : 1.0;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wave =
            Math.sin(x * 0.035 + i * 0.8 + p * 2.1) * 2.6 +
            Math.cos(x * 0.075 + p * 1.3) * 1.1;
          const yy = Math.max(y0 + 1, Math.min(y0 + plankH - 1, baseY + wave));
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }

      // Subtle oval wood knot on alternating planks
      if (p % 2 === 1) {
        const kx = p === 1 ? size * 0.34 : size * 0.72;
        const ky = y0 + plankH * 0.52;
        for (let r = 1; r <= 3; r++) {
          ctx.strokeStyle = `rgba(82, 50, 24, ${(0.24 - r * 0.05).toFixed(2)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(kx, ky, r * 6, r * 2.8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Crisp plank seam line
      ctx.fillStyle = 'rgba(72, 44, 20, 0.35)';
      ctx.fillRect(0, y0, size, 2);
      ctx.fillStyle = 'rgba(255, 240, 215, 0.16)';
      ctx.fillRect(0, y0 + 2, size, 1.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    return { texture: tex, color: 0xffffff, repeat: 6 };
  }

  if (theme === 'desk-walnut') {
    const planks = 4;
    const plankH = size / planks;
    const baseTones = ['#5c3d28', '#523522', '#65432c', '#4b301e'];

    for (let p = 0; p < planks; p++) {
      const y0 = p * plankH;
      ctx.fillStyle = baseTones[p % baseTones.length];
      ctx.fillRect(0, y0, size, plankH);

      for (let i = 0; i < 32; i++) {
        const gy = y0 + (i / 32) * plankH;
        const alpha = 0.08 + ((i * 19 + p * 11) % 10) * 0.012;
        ctx.strokeStyle =
          i % 3 === 0
            ? `rgba(24, 14, 8, ${alpha.toFixed(3)})`
            : `rgba(148, 98, 60, ${(alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = i % 5 === 0 ? 2.2 : 1;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        const wave = ((i + p) % 2 === 0 ? 1 : -1) * 3.5;
        ctx.bezierCurveTo(size * 0.33, gy + wave, size * 0.66, gy - wave, size, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20, 12, 6, 0.36)';
      ctx.fillRect(0, y0 + plankH - 1.5, size, 1.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    return { texture: tex, color: 0xffffff, repeat: 9 };
  }

  if (theme === 'desk-charcoal') {
    ctx.fillStyle = '#323842';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 520; i++) {
      const x = (i * 83 + 7) % size;
      const y = (i * 47 + 19) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.032)' : 'rgba(15, 23, 42, 0.09)';
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    return { texture: tex, color: 0xffffff, repeat: 8 };
  }

  if (theme === 'desk-linen') {
    ctx.fillStyle = '#ede0d2';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(166, 130, 98, 0.045)' : 'rgba(255, 250, 244, 0.08)';
      ctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = 'rgba(140, 108, 80, 0.032)';
      ctx.fillRect(x, 0, 1.5, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 10);
    return { texture: tex, color: 0xffffff, repeat: 10 };
  }

  if (theme === 'desk-sage') {
    ctx.fillStyle = '#cdd6c9';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const x = (i * 67 + 11) % size;
      const y = (i * 43 + 23) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(63, 82, 60, 0.04)' : 'rgba(255, 255, 250, 0.06)';
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    return { texture: tex, color: 0xffffff, repeat: 8 };
  }

  if (theme === 'desk-slate') {
    ctx.fillStyle = '#dbe1e8';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(71, 85, 105, 0.045)';
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % size;
      const y = (i * 137) % size;
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 10);
    return { texture: tex, color: 0xffffff, repeat: 10 };
  }

  if (theme === 'floor-grass') {
    ctx.fillStyle = '#4e8436';
    ctx.fillRect(0, 0, size, size);
    const offsets = [-size, 0, size];
    // Soft dappled lawn variation patches (wrapped across tile edges for seamless tiling)
    for (let i = 0; i < 42; i++) {
      const px = (i * 79 + 17) % size;
      const py = (i * 53 + 29) % size;
      const r = 14 + (i % 5) * 6;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(104, 162, 68, 0.24)' : 'rgba(46, 88, 32, 0.24)';
      for (const ox of offsets) {
        for (const oy of offsets) {
          const cx = px + ox;
          const cy = py + oy;
          if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Crisp layered grass blades (wrapped across tile edges for seamless tiling)
    const bladeColors = ['#3f702b', '#5a943e', '#6daa4d', '#345e23', '#7fbc5a'];
    for (let i = 0; i < 950; i++) {
      const bx = (i * 67 + (i % 13) * 19) % size;
      const by = (i * 41 + (i % 7) * 29) % size;
      const len = 5 + (i % 6) * 2;
      const lean = ((i % 7) - 3) * 1.4;
      ctx.strokeStyle = bladeColors[i % bladeColors.length];
      ctx.lineWidth = 1.4;
      for (const ox of offsets) {
        for (const oy of offsets) {
          const x0 = bx + ox;
          const y0 = by + oy;
          const x1 = x0 + lean;
          const y1 = y0 - len;
          if (
            Math.max(x0, x1) < -2 ||
            Math.min(x0, x1) > size + 2 ||
            Math.max(y0, y1) < -2 ||
            Math.min(y0, y1) > size + 2
          ) {
            continue;
          }
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(12, 12);
    return { texture: tex, color: 0xffffff, repeat: 12 };
  }

  if (theme === 'floor-tile') {
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(4, 4, size / 2 - 8, size / 2 - 8);
    ctx.fillRect(size / 2 + 4, size / 2 + 4, size / 2 - 8, size / 2 - 8);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(12, 12);
    return { texture: tex, color: 0xffffff, repeat: 12 };
  }

  // warehouse: subtle concrete slab with expansion joints & light speckles
  ctx.fillStyle = '#d4d1cc';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 650; i++) {
    const x = (i * 97 + 13) % size;
    const y = (i * 53 + 29) % size;
    const dark = i % 2 === 0;
    ctx.fillStyle = dark ? 'rgba(68, 64, 60, 0.065)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = 'rgba(68, 64, 60, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return { texture: tex, color: 0xffffff, repeat: 10 };
}

/** Build the calm minimalist desk surface and multi-port power strip. */
export function buildPowerStripVisual(
  strip: PowerStripDefinition,
  _devices: DeviceDefinition[]
): PowerStripVisual {
  const root = new THREE.Group();
  const sockets = new Map<string, SocketVisual>();

  const deskY = -strip.height;

  // 1. Minimalist Desk / Floor Surface (lightweight procedural texture per stage)
  const theme = strip.surfaceTheme ?? 'desk-light';
  const surface = createSurfaceTexture(theme);
  const deskMat = new THREE.MeshStandardMaterial({
    color: surface.color,
    map: surface.texture ?? undefined,
    roughness: theme === 'floor-tile' ? 0.8 : 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  const desk = new THREE.Mesh(new THREE.BoxGeometry(64, 0.4, 64), deskMat);
  desk.position.set(0, deskY - 0.2, 0.5);
  desk.receiveShadow = true;
  root.add(desk);

  // 2. Power Strip Housing (defaults to matte off-white, overridable per stage)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: strip.bodyColor ?? 0xf8fafc,
    roughness: 0.65,
    metalness: 0.04,
    flatShading: true,
  });
  const seamMat = new THREE.MeshStandardMaterial({
    color: strip.seamColor ?? 0xcbd5e1,
    roughness: 0.75,
    metalness: 0.04,
    flatShading: true,
  });

  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(strip.width, strip.height - 0.08, strip.depth),
    bodyMat
  );
  mainBody.position.set(strip.centerX, -(strip.height - 0.08) / 2, strip.centerZ);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  root.add(mainBody);

  const basePlate = new THREE.Mesh(
    new THREE.BoxGeometry(strip.width - 0.14, 0.08, strip.depth - 0.14),
    seamMat
  );
  basePlate.position.set(strip.centerX, -strip.height + 0.04, strip.centerZ);
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  root.add(basePlate);

  // Straight power strip supply cord exiting the left end (-X): solid shaft + smooth fade-out tail
  const cordColorVal = strip.cordColor ?? 0x27272a;
  const cordMat = new THREE.MeshStandardMaterial({
    color: cordColorVal,
    roughness: 0.8,
  });
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.3), cordMat);
  const cordExitX = strip.centerX - strip.width / 2 - 0.22;
  const cordY = -strip.height * 0.55;
  collar.position.set(strip.centerX - strip.width / 2 - 0.12, cordY, strip.centerZ);
  collar.castShadow = true;
  root.add(collar);

  const solidCordLen = 1.0;
  const fadeCordLen = 1.4;

  const solidGeo = new THREE.CylinderGeometry(0.092, 0.095, solidCordLen, 10, 1, false);
  solidGeo.rotateZ(Math.PI / 2);
  const solidCord = new THREE.Mesh(solidGeo, cordMat);
  solidCord.position.set(cordExitX - solidCordLen / 2, cordY, strip.centerZ);
  solidCord.castShadow = true;
  root.add(solidCord);

  const fadeCanvas = document.createElement('canvas');
  fadeCanvas.width = 4;
  fadeCanvas.height = 128;
  const fctx = fadeCanvas.getContext('2d')!;
  const grad = fctx.createLinearGradient(0, 0, 0, fadeCanvas.height);
  grad.addColorStop(0.0, '#000000');
  grad.addColorStop(1.0, '#ffffff');
  fctx.fillStyle = grad;
  fctx.fillRect(0, 0, fadeCanvas.width, fadeCanvas.height);
  const fadeAlpha = new THREE.CanvasTexture(fadeCanvas);
  fadeAlpha.needsUpdate = true;

  const fadeCordMat = new THREE.MeshStandardMaterial({
    color: cordColorVal,
    roughness: 0.8,
    transparent: true,
    alphaMap: fadeAlpha,
    depthWrite: false,
  });
  const fadeGeo = new THREE.CylinderGeometry(0.088, 0.092, fadeCordLen, 10, 1, true);
  // Rotate +Y cylinder tip to point toward -X (far end = UV top = transparent!)
  fadeGeo.rotateZ(Math.PI / 2);
  const fadeCord = new THREE.Mesh(fadeGeo, fadeCordMat);
  fadeCord.position.set(cordExitX - solidCordLen - fadeCordLen / 2, cordY, strip.centerZ);
  fadeCord.renderOrder = 2;
  root.add(fadeCord);

  // 3. Physical Obstacles (Master Power Switch)
  for (const obs of strip.obstacles) {
    const w = obs.box.maxX - obs.box.minX;
    const h = obs.box.maxY - obs.box.minY;
    const d = obs.box.maxZ - obs.box.minZ;
    const cx = (obs.box.minX + obs.box.maxX) / 2;
    const cy = (obs.box.minY + obs.box.maxY) / 2;
    const cz = (obs.box.minZ + obs.box.maxZ) / 2;

    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x3f4752,
      roughness: 0.65,
      flatShading: true,
    });
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.45, d), bezelMat);
    bezel.position.set(cx, obs.box.minY + h * 0.225, cz);
    bezel.castShadow = true;
    bezel.receiveShadow = true;
    root.add(bezel);

    const rockerMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.4,
      roughness: 0.45,
      flatShading: true,
    });
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.72, d * 0.74), rockerMat);
    rocker.position.set(cx, cy + 0.03, cz);
    rocker.rotation.z = -0.14;
    rocker.castShadow = true;
    root.add(rocker);
  }

  // 4. Individual Sockets (Grounded 3-Pin AC and Polarized USB-A / USB-C)
  const plateColor = new THREE.Color(strip.plateColor ?? 0xf1f5f9);
  const plateLum = 0.2126 * plateColor.r + 0.7152 * plateColor.g + 0.0722 * plateColor.b;
  const isDarkPlate = plateLum < 0.2;
  const slotMat = new THREE.MeshStandardMaterial({
    color: isDarkPlate ? 0x050507 : 0x18181b,
    roughness: 0.92,
    flatShading: true,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: isDarkPlate ? plateColor.clone().lerp(new THREE.Color(0x52525b), 0.18) : plateColor,
    roughness: isDarkPlate ? 0.62 : 0.75,
    flatShading: true,
  });
  const usbMetalMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.3,
    metalness: 0.7,
    flatShading: true,
  });
  const usbBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.45,
    flatShading: true,
  });

  for (const socket of strip.sockets) {
    const sockGroup = new THREE.Group();
    sockGroup.position.set(socket.x, socket.y, socket.z);
    const baseOri = buildSocketBaseOrientation(
      socket.normal ?? { x: 0, y: 1, z: 0 },
      socket.baseRotation ?? 0
    );
    sockGroup.quaternion.copy(orientationToQuaternion(baseOri));

    if (socket.type === 'ac') {
      const hasGround = socket.supports3Pin !== false;
      const slotZ = hasGround ? AC_3PIN_BLADE_SLOT_Z : 0;
      const isSide = Boolean(socket.normal && Math.abs(socket.normal.y) < 0.5);
      const plateH = hasGround ? (isSide ? 0.58 : 0.74) : isSide ? 0.48 : 0.56;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, plateH), plateMat);
      plate.position.y = 0.01;
      plate.receiveShadow = true;
      sockGroup.add(plate);

      const slotL = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.026, 0.25), slotMat);
      slotL.position.set(-0.14, 0.014, slotZ);
      sockGroup.add(slotL);

      const slotR = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.026, 0.21), slotMat);
      slotR.position.set(0.14, 0.014, slotZ);
      sockGroup.add(slotR);

      if (hasGround) {
        const groundHole = new THREE.Mesh(createDShapeGroundHoleGeometry(0.06, 0.026), slotMat);
        groundHole.position.set(0, 0.014, 0.21);
        sockGroup.add(groundHole);
      }

      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.16, 0.96),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = 0.08;
      hitMesh.userData = { kind: 'socket', socketId: socket.id };
      sockGroup.add(hitMesh);

      const ringGeo = new THREE.RingGeometry(0.35, 0.44, 4);
      ringGeo.rotateX(-Math.PI / 2);
      ringGeo.rotateY(Math.PI / 4);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.025;
      sockGroup.add(ringMesh);

      sockets.set(socket.id, { socket, hitMesh, ringMesh, ringMat });
    } else {
      const portW = socket.type === 'usb-a' ? 0.2 : 0.15;
      const portD = socket.type === 'usb-a' ? 0.38 : 0.26;

      // Compact bezel plate matching the socket faceplate theme (never overflows strip edges)
      const usbPlate = new THREE.Mesh(
        new THREE.BoxGeometry(portW + 0.22, 0.016, portD + 0.22),
        plateMat
      );
      usbPlate.position.y = 0.008;
      usbPlate.receiveShadow = true;
      sockGroup.add(usbPlate);

      const isUsbC = socket.type === 'usb-c';
      const metalRim = new THREE.Mesh(
        isUsbC
          ? createStadiumPrismGeometry(portW + 0.06, 0.024, portD + 0.06)
          : new THREE.BoxGeometry(portW + 0.06, 0.024, portD + 0.06),
        usbMetalMat
      );
      metalRim.position.y = 0.012;
      sockGroup.add(metalRim);

      const cavity = new THREE.Mesh(
        isUsbC
          ? createStadiumPrismGeometry(portW, 0.03, portD)
          : new THREE.BoxGeometry(portW, 0.03, portD),
        slotMat
      );
      cavity.position.y = 0.016;
      sockGroup.add(cavity);

      if (socket.type === 'usb-a') {
        const tongue = new THREE.Mesh(
          new THREE.BoxGeometry(portW * 0.45, 0.036, portD * 0.86),
          usbBlueMat
        );
        tongue.position.set(-portW * 0.24, 0.019, 0);
        sockGroup.add(tongue);
      }

      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.16, 0.54),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = 0.08;
      hitMesh.userData = { kind: 'socket', socketId: socket.id };
      sockGroup.add(hitMesh);

      const ringGeo = new THREE.RingGeometry(0.21, 0.28, 4);
      ringGeo.rotateX(-Math.PI / 2);
      ringGeo.rotateY(Math.PI / 4);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.028;
      sockGroup.add(ringMesh);

      sockets.set(socket.id, { socket, hitMesh, ringMesh, ringMat });
    }

    root.add(sockGroup);
  }

  const dispose = (): void => {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTex = new Set<THREE.Texture>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m || disposedMats.has(m)) continue;
          disposedMats.add(m);
          if ('map' in m && m.map instanceof THREE.Texture && !disposedTex.has(m.map)) {
            disposedTex.add(m.map);
            m.map.dispose();
          }
          if ('alphaMap' in m && m.alphaMap instanceof THREE.Texture && !disposedTex.has(m.alphaMap)) {
            disposedTex.add(m.alphaMap);
            m.alphaMap.dispose();
          }
          m.dispose();
        }
      }
    });
  };

  return { root, sockets, dispose };
}
