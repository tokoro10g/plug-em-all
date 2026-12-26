import * as THREE from 'three';
import { AC_3PIN_BLADE_SLOT_Z } from '../core/collision';
import { buildSocketBaseOrientation, orientationToQuaternion } from '../core/orientation';
import type { DeviceDefinition, PowerStripDefinition, SocketDefinition } from '../core/types';
import { createStadiumPrismGeometry } from './plugGeometry';
import { createSurfaceTexture } from './surfaceTextures';

interface SocketVisual {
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
  const slotRimMat = isDarkPlate
    ? new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.48,
        metalness: 0.12,
        flatShading: true,
      })
    : null;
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

      if (slotRimMat) {
        for (const xPos of [-0.14, 0.14]) {
          const zSize = xPos < 0 ? 0.25 : 0.21;
          const slotRim = new THREE.Mesh(
            new THREE.BoxGeometry(0.089, 0.028, zSize + 0.024),
            slotRimMat
          );
          // Sit just below the hole so only the border shows
          slotRim.position.set(xPos, 0.011, slotZ);
          sockGroup.add(slotRim);
        }
      }

      const slotL = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.026, 0.25), slotMat);
      slotL.position.set(-0.14, 0.014, slotZ);
      sockGroup.add(slotL);

      const slotR = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.026, 0.21), slotMat);
      slotR.position.set(0.14, 0.014, slotZ);
      sockGroup.add(slotR);

      if (hasGround) {
        if (slotRimMat) {
          const groundRim = new THREE.Mesh(createDShapeGroundHoleGeometry(0.068, 0.028), slotRimMat);
          groundRim.position.set(0, 0.011, 0.21);
          sockGroup.add(groundRim);
        }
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
