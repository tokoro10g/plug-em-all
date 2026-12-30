import { createDShapeGroundHoleGeometry } from './powerStripBuilder';
import {
  BRAID_REPEATS_PER_UNIT,
  COMPACT_CABLE_SCALE,
  addProngGrabTarget,
  buildMetallicBlades,
  buildStraightFadingCable,
  buildUsbMarkDecal,
  createGrounded3PinBaseGeometry,
  createGroundPinRidgeGeometry,
  createPartGeometry,
  createRoundedBoxGeometry,
  createStadiumPrismGeometry,
  createTapered2PinBodyGeometry,
  getBraidedCableTexture,
  isLightColor,
  OUTLINE_SCALE_CONFLICT,
  OUTLINE_SCALE_HOVER,
  OUTLINE_SCALE_SELECTED,
} from './plugGeometry';
import * as THREE from 'three';
import { AC_3PIN_BLADE_SLOT_Z, getActiveVariant, resolveCableMetrics } from '../core/collision';
import { buildSocketBaseOrientation, orientationToQuaternion } from '../core/orientation';
import type {
  AdapterDefinition,
  AdapterPortDefinition,
  DeviceDefinition,
  PortType,
} from '../core/types';

type PlugHighlightMode = 'none' | 'hover' | 'selected' | 'hint' | 'conflict';

export interface PlugVisual {
  deviceId: string;
  mode: PortType;
  root: THREE.Group;
  restingHalfDepth: number;
  bodyMaterials: THREE.MeshStandardMaterial[];
  outlineGroup: THREE.Group;
  outlineMaterial: THREE.MeshBasicMaterial;
  prongsGroup: THREE.Group;
  cableGroup: THREE.Group;
  setCableCompact: (compact: boolean) => void;
  setHighlight: (mode: PlugHighlightMode, pulsePhase?: number, xray?: boolean) => void;
  dispose: () => void;
}

export interface AdapterVisual {
  adapterId: string;
  root: THREE.Group;
  restingHalfDepth: number;
  bodyMaterials: THREE.MeshStandardMaterial[];
  outlineGroup: THREE.Group;
  outlineMaterial: THREE.MeshBasicMaterial;
  prongsGroup: THREE.Group;
  portRingMats: Map<string, THREE.MeshBasicMaterial>;
  setHighlight: (mode: PlugHighlightMode, pulsePhase?: number, xray?: boolean) => void;
  dispose: () => void;
}

/** Build a device plug visual (plain 2-pin, 3-pin grounded, wall-wart AC brick, or tall USB-A cable). */
export function buildPlugVisual(device: DeviceDefinition, mode: PortType): PlugVisual {
  const variant = getActiveVariant(device, mode);
  const root = new THREE.Group();
  root.rotation.order = 'XYZ';
  const ownerData = { kind: 'device', deviceId: device.id };
  root.userData = ownerData;

  const light = isLightColor(device.color);
  const bodyBoxDef = variant.boxes.find((b) => b.part === 'body');
  const exitDir = new THREE.Vector3(
    variant.cableExit.dirX,
    variant.cableExit.dirY,
    variant.cableExit.dirZ
  ).normalize();
  const isSideExitFlatPlug =
    variant.pinType === 'ac-2pin' &&
    Boolean(bodyBoxDef && bodyBoxDef.w < 0.6 && bodyBoxDef.h < 0.45 && Math.abs(exitDir.z) > 0.7);
  const isBentLPlug =
    (variant.pinType === 'ac-2pin' ||
      variant.pinType === 'usb-a' ||
      variant.pinType === 'usb-c') &&
    variant.boxes.filter((b) => b.part === 'body').length === 1 &&
    variant.boxes.filter((b) => b.part === 'cable').length === 2;
  const isPlain2Pin =
    variant.pinType === 'ac-2pin' &&
    Boolean(bodyBoxDef && bodyBoxDef.w < 0.6) &&
    !isSideExitFlatPlug;

  const bodyMaterials: THREE.MeshStandardMaterial[] = [];
  const outlineGroup = new THREE.Group();
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.BackSide,
  });
  outlineGroup.visible = false;
  root.add(outlineGroup);

  const outlineEntries: { mesh: THREE.Mesh; fixedScale?: boolean }[] = [];
  let maxHalfDepth = 0.2;

  for (const box of variant.boxes) {
    // Bent L-shaped 2P plugs render their neck as a smooth curved tube below
    if (isBentLPlug && box.part === 'cable') {
      maxHalfDepth = Math.max(maxHalfDepth, Math.abs(box.cz) + box.d / 2);
      continue;
    }

    const colorHex = box.color ?? device.color;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: box.part === 'cable' ? 0.72 : light ? 0.36 : 0.56,
      metalness: 0.04,
    });
    bodyMaterials.push(mat);

    const geo =
      isSideExitFlatPlug && box.part === 'body'
        ? createRoundedBoxGeometry(box.w, box.h, box.d, 0.08, 0.025)
        : createPartGeometry(box, variant.pinType, exitDir);
    const mesh = new THREE.Mesh(geo, mat);
    const meshZ = variant.pinType === 'ac-3pin' && box.part === 'body' ? AC_3PIN_BLADE_SLOT_Z : box.cz;
    mesh.position.set(box.cx, box.cy, meshZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = ownerData;
    root.add(mesh);

    maxHalfDepth = Math.max(maxHalfDepth, Math.abs(box.cz) + box.d / 2);

    if (box.part === 'body') {
      if (isPlain2Pin) {
        const flangeGeo = createRoundedBoxGeometry(box.w + 0.04, 0.09, box.d * 0.88, 0.045, 0.016);
        const flange = new THREE.Mesh(flangeGeo, mat);
        flange.position.set(box.cx, 0.045, box.cz);
        flange.castShadow = true;
        flange.userData = ownerData;
        root.add(flange);

        const outFlange = new THREE.Mesh(flangeGeo.clone(), outlineMaterial);
        outFlange.position.copy(flange.position);
        outFlange.scale.setScalar(OUTLINE_SCALE_SELECTED);
        outFlange.userData = { isOutline: true };
        outlineGroup.add(outFlange);
        outlineEntries.push({ mesh: outFlange });
      }

      if (variant.pinType === 'ac-3pin') {
        const ridgeRadius = 0.135;
        const ridgeLen = box.h * 0.64;
        const ridgeGeo = createGroundPinRidgeGeometry(ridgeRadius, ridgeLen);
        const ridge = new THREE.Mesh(ridgeGeo, mat);
        // Align concentric with the grounded pin & D-hole at z = 0.21
        ridge.position.set(0, 0, 0.21);
        ridge.castShadow = false;
        ridge.receiveShadow = false;
        ridge.userData = ownerData;
        root.add(ridge);

        const bridgeGeo = new THREE.BoxGeometry(ridgeRadius * 1.98, ridgeLen - ridgeRadius, 0.23);
        const bridge = new THREE.Mesh(bridgeGeo, mat);
        bridge.position.set(0, (ridgeLen - ridgeRadius) / 2, 0.095);
        bridge.castShadow = false;
        bridge.userData = ownerData;
        root.add(bridge);

        const outRidge = new THREE.Mesh(ridgeGeo.clone(), outlineMaterial);
        outRidge.position.copy(ridge.position);
        outRidge.scale.setScalar(OUTLINE_SCALE_SELECTED);
        outRidge.userData = { isOutline: true };
        outlineGroup.add(outRidge);
        outlineEntries.push({ mesh: outRidge });
      }

      if (variant.pinType === 'usb-a') {
        root.add(buildUsbMarkDecal(box, light, device.id));

        // Slightly generous invisible grab-target collar around slim USB connectors
        // so clicking/dragging the USB connector never accidentally hits the host charger brick!
        const grabMat = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const grabMesh = new THREE.Mesh(
          new THREE.BoxGeometry(box.w + 0.16, box.h + 0.16, box.d + 0.16),
          grabMat
        );
        grabMesh.position.set(box.cx, box.cy + 0.04, box.cz);
        grabMesh.userData = { ...ownerData, isUsbGrabTarget: true };
        root.add(grabMesh);
      }
    } else if (box.part === 'cable') {
      if (isPlain2Pin && box.h >= box.d && box.h >= box.w) {
        const ribMat = new THREE.MeshStandardMaterial({
          color: light ? 0xd4d4d8 : 0x18181b,
          roughness: 0.78,
        });
        for (const dy of [-0.075, -0.025, 0.025, 0.075]) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.12), ribMat);
          rib.position.set(box.cx, box.cy + dy, box.cz);
          rib.userData = ownerData;
          root.add(rib);
        }
      }

      if (variant.pinType === 'ac-3pin') {
        const ringMat = new THREE.MeshStandardMaterial({
          color: 0x14161a,
          roughness: 0.85,
        });
        for (const rs of [
          { dy: -0.09, r: 0.125 },
          { dy: 0.0, r: 0.11 },
          { dy: 0.09, r: 0.095 },
        ]) {
          const ring = new THREE.Mesh(new THREE.CylinderGeometry(rs.r, rs.r, 0.045, 14), ringMat);
          ring.position.set(box.cx, box.cy + rs.dy, box.cz);
          ring.userData = ownerData;
          root.add(ring);
        }
      }
    }

    const outMesh = new THREE.Mesh(geo.clone(), outlineMaterial);
    outMesh.position.set(box.cx, box.cy, meshZ);
    outMesh.scale.setScalar(OUTLINE_SCALE_SELECTED);
    outMesh.userData = { isOutline: true };
    outlineGroup.add(outMesh);
    outlineEntries.push({ mesh: outMesh });
  }

  // Smooth curved molded cord + ribbed strain-relief boot for bent L-shaped 2P plug (matches extension cords)
  let neckBraidEndOffset = 0;
  if (isBentLPlug && bodyBoxDef) {
    const isBraided = device.cableStyle === 'braided';
    const cordColor = device.cableColor ?? variant.boxes.find((b) => b.part === 'cable')?.color ?? device.color;
    const plugTopY = bodyBoxDef.cy + bodyBoxDef.h / 2;
    const startPt = new THREE.Vector3(bodyBoxDef.cx, plugTopY - 0.04, bodyBoxDef.cz);
    const endPt = new THREE.Vector3(
      variant.cableExit.x,
      variant.cableExit.y,
      variant.cableExit.z
    );
    const riseSpan = Math.max(0.16, endPt.y - plugTopY);
    const reachSpan = Math.max(0.16, endPt.z - bodyBoxDef.cz);
    // Match extension cords: tight Cubic Bezier bend (vertical → horizontal) followed by straight
    // +Z run for exact C1 continuity with buildStraightFadingCable and tight fit to L-shaped AABBs.
    const bendSpan = Math.max(0.14, Math.min(0.24, riseSpan * 0.55, reachSpan * 0.72));
    const bendEnd = new THREE.Vector3(bodyBoxDef.cx, endPt.y, bodyBoxDef.cz + bendSpan);
    const curve = new THREE.CurvePath<THREE.Vector3>();
    curve.add(
      new THREE.CubicBezierCurve3(
        startPt,
        new THREE.Vector3(bodyBoxDef.cx, startPt.y + (endPt.y - startPt.y) * 0.78, bodyBoxDef.cz),
        new THREE.Vector3(bodyBoxDef.cx, endPt.y, bodyBoxDef.cz + bendSpan * 0.22),
        bendEnd
      )
    );
    if (endPt.z > bendEnd.z + 0.01) {
      curve.add(new THREE.LineCurve3(bendEnd, endPt));
    }
    const visRadius = Math.max(
      resolveCableMetrics(variant.cableExit).radius * 0.86,
      mode === 'ac' ? 0.044 : 0.032
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 24, visRadius, 12, false);
    // Align TubeGeometry UVs with CylinderGeometry: u = circumference (same winding & 0.25 phase),
    // v = longitudinal (0 at plug cap → 1 at exit seam) so braided weave continues without inversion or jump.
    const tubeUv = tubeGeo.attributes.uv;
    for (let i = 0; i < tubeUv.count; i++) {
      const oldU = tubeUv.getX(i);
      const oldV = tubeUv.getY(i);
      tubeUv.setXY(i, 1.25 - oldV, oldU);
    }
    tubeUv.needsUpdate = true;

    const neckBraidMap = isBraided ? getBraidedCableTexture().clone() : undefined;
    if (neckBraidMap) {
      const neckRepeats = curve.getLength() * BRAID_REPEATS_PER_UNIT;
      neckBraidEndOffset = neckRepeats;
      neckBraidMap.repeat.set(1, neckRepeats);
      neckBraidMap.updateMatrix();
      neckBraidMap.needsUpdate = true;
    }

    const cordMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cordColor),
      map: neckBraidMap,
      roughness: isBraided ? 0.84 : light ? 0.48 : 0.62,
      metalness: isBraided ? 0.22 : 0.02,
    });
    if (neckBraidMap) cordMat.userData.ownsMap = true;
    bodyMaterials.push(cordMat);

    const tube = new THREE.Mesh(tubeGeo, cordMat);
    tube.castShadow = true;
    tube.receiveShadow = true;
    tube.userData = ownerData;
    root.add(tube);

    const outTubeGeo = new THREE.TubeGeometry(curve, 24, visRadius + 0.018, 12, false);
    const outTube = new THREE.Mesh(outTubeGeo, outlineMaterial);
    outTube.userData = { isOutline: true };
    outlineGroup.add(outTube);
    outlineEntries.push({ mesh: outTube, fixedScale: true });

    // Tangent-aligned strain-relief ribs exiting the plug cap
    const ribMat = new THREE.MeshStandardMaterial({
      color: light ? 0xd4d4d8 : 0x18181b,
      roughness: 0.72,
    });
    bodyMaterials.push(ribMat);
    const ribScale = mode === 'ac' ? 1 : 0.78;
    for (let i = 0; i < 3; i++) {
      const u = 0.05 + i * 0.055;
      const pt = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const s = (1 - i * 0.09) * ribScale;
      const rib = new THREE.Mesh(
        createRoundedBoxGeometry(0.16 * s, 0.026, 0.14 * s, 0.028, 0.006),
        ribMat
      );
      rib.position.copy(pt);
      rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
      rib.userData = ownerData;
      root.add(rib);
    }
  }

  // Metallic Prongs / USB-A Metal Shell underneath y = 0
  let prongsGroup: THREE.Group;
  if (variant.pinType === 'ac-2pin' || variant.pinType === 'ac-3pin') {
    prongsGroup = buildMetallicBlades(ownerData, variant.pinType === 'ac-3pin');
  } else {
    prongsGroup = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xb8c4d0,
      roughness: 0.22,
      metalness: 0.86,
    });
    const holeDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });

    if (variant.pinType === 'usb-a') {
      const shellW = 0.14;
      const shellH = 0.34;
      const shellD = 0.34;
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(shellW, shellH, shellD), metalMat);
      shroud.position.set(0, -shellH / 2, 0);
      shroud.userData = ownerData;
      prongsGroup.add(shroud);

      for (const zOff of [-0.085, 0.085]) {
        const hole = new THREE.Mesh(new THREE.BoxGeometry(shellW + 0.014, 0.076, 0.076), holeDarkMat);
        hole.position.set(0, -0.16, zOff);
        hole.userData = ownerData;
        prongsGroup.add(hole);
      }

      const opening = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.006, 0.3), holeDarkMat);
      opening.position.set(0, -shellH - 0.001, 0);
      opening.userData = ownerData;
      prongsGroup.add(opening);

      // Female tongues fill the port's local -X half, so the mating male insulator fills +X.
      const tongueMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
      const plugTongue = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.27), tongueMat);
      plugTongue.position.set(0.025, -shellH - 0.01, 0);
      plugTongue.userData = ownerData;
      prongsGroup.add(plugTongue);
    } else {
      // Rounded stadium/capsule metal shell for USB-C plug tip
      const usbCTip = new THREE.Mesh(createStadiumPrismGeometry(0.11, 0.22, 0.23), metalMat);
      usbCTip.position.set(0, -0.11, 0);
      usbCTip.userData = ownerData;
      prongsGroup.add(usbCTip);

      const usbCTongue = new THREE.Mesh(
        createStadiumPrismGeometry(0.055, 0.228, 0.16),
        holeDarkMat
      );
      usbCTongue.position.set(0, -0.112, 0);
      usbCTongue.userData = ownerData;
      prongsGroup.add(usbCTongue);
    }
  }
  addProngGrabTarget(prongsGroup, ownerData, variant.pinType);
  root.add(prongsGroup);

  const cableHandle = buildStraightFadingCable(
    device,
    mode,
    isPlain2Pin && !isBentLPlug,
    variant.cableExit,
    ownerData,
    bodyMaterials,
    neckBraidEndOffset
  );
  const cableGroup = cableHandle.group;
  root.add(cableGroup);

  const setCableCompact = (compact: boolean): void => {
    cableHandle.setScaleY(compact ? COMPACT_CABLE_SCALE : 1);
  };

  const setHighlight = (highlightMode: PlugHighlightMode, pulsePhase = 0, xray = false): void => {
    outlineMaterial.depthTest = !xray;
    outlineMaterial.depthWrite = !xray;
    if (outlineMaterial.transparent !== xray) outlineMaterial.needsUpdate = true;
    outlineMaterial.transparent = xray;
    outlineMaterial.opacity = xray ? 0.78 : 1;
    outlineGroup.renderOrder = xray ? 25 : 0;
    for (const o of outlineEntries) o.mesh.renderOrder = xray ? 25 : 0;
    if (highlightMode === 'none') {
      outlineGroup.visible = false;
      for (const m of bodyMaterials) {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
      return;
    }
    outlineGroup.visible = true;
    if (highlightMode === 'hover') {
      outlineMaterial.color.setHex(light ? 0x0284c7 : 0x7dd3fc);
      for (const o of outlineEntries) {
        if (!o.fixedScale) o.mesh.scale.setScalar(OUTLINE_SCALE_HOVER);
      }
      for (const m of bodyMaterials) {
        m.emissive.setHex(light ? 0x0284c7 : 0x0ea5e9);
        m.emissiveIntensity = light ? 0.24 : 0.08;
      }
    } else if (highlightMode === 'selected' || highlightMode === 'hint') {
      const hint = highlightMode === 'hint';
      outlineMaterial.color.setHex(hint ? (light ? 0x15803d : 0x22c55e) : (light ? 0x0369a1 : 0x38bdf8));
      for (const o of outlineEntries) {
        if (!o.fixedScale) o.mesh.scale.setScalar(OUTLINE_SCALE_SELECTED);
      }
      for (const m of bodyMaterials) {
        m.emissive.setHex(hint ? 0x16a34a : light ? 0x0284c7 : 0x0ea5e9);
        m.emissiveIntensity = light ? (hint ? 0.3 : 0.34) : 0.14;
      }
    } else {
      outlineMaterial.color.setHex(0xef4444);
      const pulse = 0.5 + 0.5 * Math.sin(pulsePhase * 10);
      const scale = OUTLINE_SCALE_CONFLICT + pulse * 0.03;
      for (const o of outlineEntries) {
        if (!o.fixedScale) o.mesh.scale.setScalar(scale);
      }
      for (const m of bodyMaterials) {
        m.emissive.setHex(0xdc2626);
        m.emissiveIntensity = 0.22 + pulse * 0.26;
      }
    }
  };

  const dispose = (): void => {
    const disposeMaterial = (m: THREE.Material): void => {
      if (m instanceof THREE.MeshStandardMaterial && m.userData?.ownsMap && m.map) {
        m.map.dispose();
      }
      m.dispose();
    };
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach(disposeMaterial);
        else disposeMaterial(obj.material);
      }
    });
  };

  return {
    deviceId: device.id,
    mode,
    root,
    restingHalfDepth: maxHalfDepth,
    bodyMaterials,
    outlineGroup,
    outlineMaterial,
    prongsGroup,
    cableGroup,
    setCableCompact,
    setHighlight,
    dispose,
  };
}

function buildAdapterPortVisual(
  port: AdapterPortDefinition,
  lightBrick: boolean,
  ownerData: Record<string, unknown>,
  compactPlate = false
): { group: THREE.Group; ringMat: THREE.MeshBasicMaterial; plateMat?: THREE.MeshStandardMaterial } {
  const portGroup = new THREE.Group();
  portGroup.position.set(port.localOffset.x, port.localOffset.y, port.localOffset.z);
  const baseOri = buildSocketBaseOrientation(port.normal ?? { x: 0, y: 1, z: 0 }, port.baseRotation ?? 0);
  portGroup.quaternion.copy(orientationToQuaternion(baseOri));

  const slotDarkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
  let ringInner = 0.22;
  let ringOuter = 0.3;
  let plateMat: THREE.MeshStandardMaterial | undefined;

  if (port.type === 'usb-a') {
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.8,
    });
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.032, 0.42), rimMat);
    rim.position.y = 0.008;
    rim.userData = ownerData;
    portGroup.add(rim);

    const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.036, 0.36), slotDarkMat);
    cavity.position.y = 0.011;
    cavity.userData = ownerData;
    portGroup.add(cavity);

    const tongueMat = new THREE.MeshStandardMaterial({
      color: lightBrick ? 0x64748b : 0x2563eb,
      roughness: 0.45,
    });
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.04, 0.3), tongueMat);
    tongue.position.set(-0.048, 0.013, 0);
    tongue.userData = ownerData;
    portGroup.add(tongue);
  } else if (port.type === 'usb-c') {
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.82,
    });
    const rim = new THREE.Mesh(createStadiumPrismGeometry(0.16, 0.03, 0.3), rimMat);
    rim.position.y = 0.008;
    rim.userData = ownerData;
    portGroup.add(rim);

    const cavity = new THREE.Mesh(createStadiumPrismGeometry(0.11, 0.034, 0.24), slotDarkMat);
    cavity.position.y = 0.011;
    cavity.userData = ownerData;
    portGroup.add(cavity);
    ringInner = 0.18;
    ringOuter = 0.25;
  } else {
    // Realistic AC female outlet (2-pin or grounded 3-pin!)
    const hasGround = port.supports3Pin !== false;
    plateMat = new THREE.MeshStandardMaterial({
      color: lightBrick ? 0xe2e8f0 : 0x333740,
      roughness: 0.55,
    });
    if (!compactPlate) {
      const plateSize = hasGround ? 0.64 : 0.54;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(plateSize, 0.02, plateSize), plateMat);
      plate.position.y = 0.004;
      plate.userData = ownerData;
      portGroup.add(plate);
    }

    const slotZ = hasGround ? AC_3PIN_BLADE_SLOT_Z : 0;
    const bladeSlotGeo = new THREE.BoxGeometry(0.06, 0.028, 0.22);
    const slotRimMat = lightBrick
      ? null
      : new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          roughness: 0.48,
          metalness: 0.12,
        });
    if (slotRimMat) {
      for (const xPos of [-0.145, 0.145]) {
        const slotRim = new THREE.Mesh(
          new THREE.BoxGeometry(0.084, 0.028, 0.244),
          slotRimMat
        );
        // Sit just below the hole so only the border shows
        slotRim.position.set(xPos, 0.005, slotZ);
        slotRim.userData = ownerData;
        portGroup.add(slotRim);
      }
    }
    for (const xPos of [-0.145, 0.145]) {
      const slot = new THREE.Mesh(bladeSlotGeo.clone(), slotDarkMat);
      slot.position.set(xPos, 0.008, slotZ);
      slot.userData = ownerData;
      portGroup.add(slot);
    }

    if (hasGround) {
      if (slotRimMat) {
        const groundRim = new THREE.Mesh(createDShapeGroundHoleGeometry(0.076, 0.028), slotRimMat);
        groundRim.position.set(0, 0.005, 0.21);
        groundRim.userData = ownerData;
        portGroup.add(groundRim);
      }
      const groundHole = new THREE.Mesh(createDShapeGroundHoleGeometry(0.068, 0.028), slotDarkMat);
      groundHole.position.set(0, 0.008, 0.21);
      groundHole.userData = ownerData;
      portGroup.add(groundHole);
    }
    ringInner = compactPlate ? 0.24 : 0.36;
    ringOuter = compactPlate ? 0.32 : 0.46;
  }

  const ringGeo = new THREE.RingGeometry(ringInner, ringOuter, 4);
  ringGeo.rotateX(-Math.PI / 2);
  ringGeo.rotateY(Math.PI / 4);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.026;
  ringMesh.userData = { isOutline: true };
  portGroup.add(ringMesh);

  return { group: portGroup, ringMat, plateMat };
}

/**
 * Build a reusable AC adapter brick (1-port or multi-port USB/AC) with realistic recessed ports,
 * per-port snap highlight rings, metallic AC blades, and dynamic outline!
 */
export function buildAdapterVisual(adapter: AdapterDefinition): AdapterVisual {
  const root = new THREE.Group();
  root.rotation.order = 'XYZ';
  const ownerData = { kind: 'adapter', adapterId: adapter.id };
  root.userData = ownerData;

  const light = isLightColor(adapter.color);
  const bodyMaterials: THREE.MeshStandardMaterial[] = [];
  const outlineGroup = new THREE.Group();
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.BackSide,
  });
  outlineGroup.visible = false;
  root.add(outlineGroup);

  const outlineEntries: { mesh: THREE.Mesh; fixedScale?: boolean }[] = [];
  let maxHalfDepth = 0.4;

  const isExtensionCord =
    adapter.boxes.some((b) => b.part === 'cable') &&
    adapter.ports.length >= 1 &&
    adapter.ports.every((p) => p.type === 'ac');
  const isExtension3Pin = isExtensionCord && adapter.pinType === 'ac-3pin';

  for (const box of adapter.boxes) {
    if (isExtensionCord && box.part === 'cable') {
      continue; // rendered below as smooth curved TubeGeometry cords
    }
    const isCable = box.part === 'cable';
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(box.color ?? (isCable ? '#18181b' : adapter.color)),
      roughness: isCable ? 0.72 : light ? 0.36 : 0.56,
      metalness: 0.04,
    });
    bodyMaterials.push(mat);

    let geo: THREE.BufferGeometry;
    let meshY = box.cy;
    let meshZ = box.cz;
    if (isExtensionCord && box.part === 'body') {
      const isMalePlug = Math.abs(box.cx) < 0.05 && Math.abs(box.cz) < 0.12;
      const isFemaleHead = box.cz > 0.6;
      if (isMalePlug) {
        if (isExtension3Pin) {
          geo = createGrounded3PinBaseGeometry(box.w, box.h, 0.66);
          meshZ = AC_3PIN_BLADE_SLOT_Z;
        } else {
          geo = createTapered2PinBodyGeometry(box.w, box.h, box.d);
        }
      } else if (isFemaleHead) {
        if (isExtension3Pin) {
          const portY = adapter.ports[0]?.localOffset.y ?? box.cy;
          geo = createGrounded3PinBaseGeometry(box.w, box.d, 0.66);
          geo.rotateX(-Math.PI / 2);
          geo.rotateZ(Math.PI);
          meshY = portY - AC_3PIN_BLADE_SLOT_Z;
        } else {
          geo = createTapered2PinBodyGeometry(box.w, box.d, box.h);
          geo.rotateX(-Math.PI / 2);
        }
      } else {
        geo = createRoundedBoxGeometry(box.w, box.h, box.d, 0.1, 0.032);
      }
    } else if (isCable) {
      geo = createRoundedBoxGeometry(box.w, box.h, box.d, 0.045, 0.015);
    } else {
      geo = createRoundedBoxGeometry(box.w, box.h, box.d, 0.14, 0.045);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(box.cx, meshY, meshZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = ownerData;
    root.add(mesh);

    if (isExtension3Pin && box.part === 'body' && Math.abs(box.cx) < 0.05 && Math.abs(box.cz) < 0.12) {
      const ridgeRadius = 0.135;
      const ridgeLen = box.h * 0.64;
      const ridgeGeo = createGroundPinRidgeGeometry(ridgeRadius, ridgeLen);
      const ridge = new THREE.Mesh(ridgeGeo, mat);
      // Align concentric with the grounded pin & D-hole at z = 0.21
      ridge.position.set(0, 0, 0.21);
      ridge.castShadow = false;
      ridge.receiveShadow = false;
      ridge.userData = ownerData;
      root.add(ridge);

      const bridgeGeo = new THREE.BoxGeometry(ridgeRadius * 1.98, ridgeLen - ridgeRadius, 0.23);
      const bridge = new THREE.Mesh(bridgeGeo, mat);
      bridge.position.set(0, (ridgeLen - ridgeRadius) / 2, 0.095);
      bridge.castShadow = false;
      bridge.userData = ownerData;
      root.add(bridge);

      const outRidge = new THREE.Mesh(ridgeGeo.clone(), outlineMaterial);
      outRidge.position.copy(ridge.position);
      outRidge.scale.setScalar(OUTLINE_SCALE_SELECTED);
      outRidge.userData = { isOutline: true };
      outlineGroup.add(outRidge);
      outlineEntries.push({ mesh: outRidge });
    } else if (isExtension3Pin && box.part === 'body' && box.cz > 0.6) {
      // Match the male 3-pin grounded cross-section rotated onto the female socket head (ground ridge downward, concentric at 0.21)
      const portY = adapter.ports[0]?.localOffset.y ?? box.cy;
      const ridgeRadius = 0.135;
      const ridgeLen = box.d * 0.64;
      const ridgeGeo = createGroundPinRidgeGeometry(ridgeRadius, ridgeLen);
      ridgeGeo.rotateX(-Math.PI / 2);
      ridgeGeo.rotateZ(Math.PI);
      const ridge = new THREE.Mesh(ridgeGeo, mat);
      ridge.position.set(box.cx, portY - 0.21, box.cz + box.d / 2);
      ridge.castShadow = false;
      ridge.receiveShadow = false;
      ridge.userData = ownerData;
      root.add(ridge);

      const bridgeGeo = new THREE.BoxGeometry(ridgeRadius * 1.98, ridgeLen - ridgeRadius, 0.23);
      bridgeGeo.rotateX(-Math.PI / 2);
      bridgeGeo.rotateZ(Math.PI);
      const bridge = new THREE.Mesh(bridgeGeo, mat);
      bridge.position.set(
        box.cx,
        portY - 0.095,
        box.cz + box.d / 2 - (ridgeLen - ridgeRadius) / 2
      );
      bridge.castShadow = false;
      bridge.userData = ownerData;
      root.add(bridge);

      const outRidge = new THREE.Mesh(ridgeGeo.clone(), outlineMaterial);
      outRidge.position.copy(ridge.position);
      outRidge.scale.setScalar(OUTLINE_SCALE_SELECTED);
      outRidge.userData = { isOutline: true };
      outlineGroup.add(outRidge);
      outlineEntries.push({ mesh: outRidge });
    }

    maxHalfDepth = Math.max(maxHalfDepth, Math.abs(box.cz) + box.d / 2);

    const outMesh = new THREE.Mesh(geo.clone(), outlineMaterial);
    outMesh.position.set(box.cx, meshY, meshZ);
    outMesh.scale.setScalar(OUTLINE_SCALE_SELECTED);
    outMesh.userData = { isOutline: true };
    outlineGroup.add(outMesh);
    outlineEntries.push({ mesh: outMesh });
  }

  // Smooth curved molded cord(s) + ribbed strain-relief boots for short extension cords & Y-splitters
  if (isExtensionCord) {
    const cordMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(adapter.color),
      roughness: light ? 0.48 : 0.62,
      metalness: 0.02,
    });
    bodyMaterials.push(cordMat);

    const addCordCurve = (curve: THREE.Curve<THREE.Vector3>, radius: number): THREE.Curve<THREE.Vector3> => {
      const tubeGeo = new THREE.TubeGeometry(curve, 24, radius, 10, false);
      const tube = new THREE.Mesh(tubeGeo, cordMat);
      tube.castShadow = true;
      tube.receiveShadow = true;
      tube.userData = ownerData;
      root.add(tube);

      const outTubeGeo = new THREE.TubeGeometry(curve, 24, radius + 0.018, 10, false);
      const outTube = new THREE.Mesh(outTubeGeo, outlineMaterial);
      outTube.userData = { isOutline: true };
      outlineGroup.add(outTube);
      outlineEntries.push({ mesh: outTube, fixedScale: true });
      return curve;
    };

    const ribUp = new THREE.Vector3(0, 1, 0);
    const ribMat = new THREE.MeshStandardMaterial({
      color: light ? 0xdbe2ea : 0x18181b,
      roughness: 0.65,
    });
    const addRibsOnCurve = (
      curve: THREE.Curve<THREE.Vector3>,
      startDist: number,
      count: number,
      fromEnd: boolean
    ): void => {
      const len = curve.getLength();
      if (len < 0.05) return;
      const spacing = 0.058;
      for (let i = 0; i < count; i++) {
        const d = startDist + i * spacing;
        const u = THREE.MathUtils.clamp((fromEnd ? len - d : d) / len, 0.02, 0.98);
        const pos = curve.getPointAt(u);
        const tan = curve.getTangentAt(u).normalize();
        const geo = new THREE.CylinderGeometry(0.095 - i * 0.006, 0.1 - i * 0.006, 0.036, 12);
        const rib = new THREE.Mesh(geo, ribMat);
        rib.position.copy(pos);
        rib.quaternion.setFromUnitVectors(ribUp, tan);
        rib.userData = ownerData;
        root.add(rib);
      }
    };

    const plugBox = adapter.boxes.find((b) => b.part === 'body' && Math.abs(b.cx) < 0.05 && Math.abs(b.cz) < 0.12);
    const plugTopY = plugBox ? plugBox.cy + plugBox.h / 2 : 0.6;
    const plugTop = new THREE.Vector3(0, plugTopY - 0.02, isExtension3Pin ? AC_3PIN_BLADE_SLOT_Z : 0);

    const buildBentStemPath = (targetY: number, endX: number, endZ: number): THREE.CurvePath<THREE.Vector3> => {
      const bendSpan = Math.max(0.18, Math.min(0.28, (targetY - plugTopY) * 0.55));
      const bendEndZ = Math.min(endZ - 0.04, plugTop.z + bendSpan);
      const bendEnd = new THREE.Vector3(0, targetY, bendEndZ);
      const path = new THREE.CurvePath<THREE.Vector3>();
      path.add(
        new THREE.CubicBezierCurve3(
          plugTop,
          new THREE.Vector3(0, plugTop.y + (targetY - plugTop.y) * 0.78, plugTop.z),
          new THREE.Vector3(0, targetY, plugTop.z + (bendEndZ - plugTop.z) * 0.22),
          bendEnd
        )
      );
      const target = new THREE.Vector3(endX, targetY, endZ);
      if (target.z > bendEnd.z + 0.01) {
        path.add(new THREE.LineCurve3(bendEnd, target));
      }
      return path;
    };

    if (adapter.ports.length === 1) {
      const p = adapter.ports[0].localOffset;
      const headBox = adapter.boxes.find((b) => b.part === 'body' && b.cz > 0.6);
      const headDepth = headBox ? headBox.d : 0.6;
      const headBackZ = p.z - headDepth;
      const cordCurve = addCordCurve(buildBentStemPath(p.y, p.x, headBackZ + 0.04), 0.068);
      addRibsOnCurve(cordCurve, 0.05, 3, false);
      addRibsOnCurve(cordCurve, 0.07, 3, true);
    } else {
      // Y-splitter: stem from male plug to hub, then two arms exiting ±X with tight 90° bends into +Z
      const hubBox = adapter.boxes.find((b) => b.part === 'body' && b.cz > 0.1 && Math.abs(b.cx) < 0.05);
      const hub = hubBox
        ? new THREE.Vector3(hubBox.cx, hubBox.cy, hubBox.cz)
        : new THREE.Vector3(0, adapter.ports[0].localOffset.y, 0.55);
      const hubHalfW = hubBox ? hubBox.w / 2 : 0.21;
      const hubBackZ = hubBox ? hub.z - hubBox.d / 2 : hub.z - 0.2;

      const stemCurve = addCordCurve(buildBentStemPath(hub.y, 0, hubBackZ + 0.03), 0.068);
      addRibsOnCurve(stemCurve, 0.05, 3, false);

      for (const port of adapter.ports) {
        const p = port.localOffset;
        const headBox = adapter.boxes.find(
          (b) => b.part === 'body' && b.cz > 0.6 && Math.abs(b.cx - p.x) < 0.1
        );
        const headDepth = headBox ? headBox.d : 0.6;
        const headBackZ = p.z - headDepth;
        const sx = Math.sign(p.x) || 1;
        const startX = sx * (hubHalfW - 0.02);
        const xSpan = Math.abs(p.x - startX);
        const zSpan = Math.max(0.1, headBackZ + 0.04 - hub.z);
        const bendSpan = Math.max(0.12, Math.min(0.22, xSpan * 0.72, zSpan * 0.5));
        const armStart = new THREE.Vector3(startX, hub.y, hub.z);
        const bendStart = new THREE.Vector3(p.x - sx * bendSpan, hub.y, hub.z);
        const bendEnd = new THREE.Vector3(p.x, p.y, hub.z + bendSpan);
        const socketEntry = new THREE.Vector3(p.x, p.y, headBackZ + 0.04);

        const armPath = new THREE.CurvePath<THREE.Vector3>();
        if (Math.abs(bendStart.x - armStart.x) > 0.01) {
          armPath.add(new THREE.LineCurve3(armStart, bendStart));
        }
        armPath.add(
          new THREE.CubicBezierCurve3(
            bendStart,
            new THREE.Vector3(bendStart.x + sx * bendSpan * 0.72, hub.y, hub.z),
            new THREE.Vector3(p.x, p.y, hub.z + bendSpan * 0.28),
            bendEnd
          )
        );
        if (socketEntry.z > bendEnd.z + 0.01) {
          armPath.add(new THREE.LineCurve3(bendEnd, socketEntry));
        }
        const armCurve = addCordCurve(armPath, 0.062);
        addRibsOnCurve(armCurve, 0.07, 3, true);
      }
    }
  }

  const portRingMats = new Map<string, THREE.MeshBasicMaterial>();
  for (const port of adapter.ports) {
    const built = buildAdapterPortVisual(port, light, ownerData, isExtensionCord);
    portRingMats.set(port.id, built.ringMat);
    if (built.plateMat) bodyMaterials.push(built.plateMat);
    root.add(built.group);
  }

  const prongsGroup = buildMetallicBlades(ownerData, adapter.pinType === 'ac-3pin');
  addProngGrabTarget(prongsGroup, ownerData, adapter.pinType);
  root.add(prongsGroup);

  // Iconic 2P-to-3P conversion adapter visual: ribbed body, curved green/yellow ground wire & metallic Y-fork terminal
  const is2Pto3P =
    adapter.pinType === 'ac-2pin' &&
    adapter.ports.length === 1 &&
    adapter.ports[0].type === 'ac' &&
    adapter.ports[0].supports3Pin !== false;
  if (is2Pto3P) {
    const wireGroup = new THREE.Group();
    wireGroup.userData = ownerData;

    // Subtle molded grip ribs along the black housing
    const ribMat = new THREE.MeshStandardMaterial({
      color: light ? 0xe2e8f0 : 0x1c1f24,
      roughness: 0.68,
      metalness: 0.04,
    });
    for (let i = -2; i <= 2; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.032, 0.64), ribMat);
      rib.position.set(0, 0.34 + i * 0.1, 0);
      rib.userData = ownerData;
      wireGroup.add(rib);
    }

    // Strain relief boot on the ground-hole (+Z) side of the housing
    const bootMat = new THREE.MeshStandardMaterial({
      color: light ? 0xcbd5e1 : 0x18181b,
      roughness: 0.62,
    });
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.082, 0.12, 10), bootMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, 0.18, 0.385);
    boot.castShadow = true;
    boot.userData = ownerData;
    wireGroup.add(boot);

    // Green & yellow striped wire texture (classic Japanese grounding wire)
    const stripeCanvas = document.createElement('canvas');
    stripeCanvas.width = 64;
    stripeCanvas.height = 64;
    const sctx = stripeCanvas.getContext('2d')!;
    sctx.fillStyle = '#facc15';
    sctx.fillRect(0, 0, 64, 64);
    sctx.fillStyle = '#16a34a';
    sctx.fillRect(0, 0, 64, 24);
    const wireTex = new THREE.CanvasTexture(stripeCanvas);
    wireTex.wrapS = THREE.RepeatWrapping;
    wireTex.wrapT = THREE.RepeatWrapping;
    wireTex.repeat.set(1, 2);

    // Compact low curve staying below the adapter top (y <= 0.24) so it never pokes into stacked plugs!
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.18, 0.42),
      new THREE.Vector3(0.02, 0.14, 0.56),
      new THREE.Vector3(0.14, 0.08, 0.64),
      new THREE.Vector3(0.28, 0.06, 0.56),
      new THREE.Vector3(0.36, 0.06, 0.42),
    ]);
    const wireGeo = new THREE.TubeGeometry(curve, 24, 0.032, 8, false);
    const wireMat = new THREE.MeshStandardMaterial({
      map: wireTex,
      roughness: 0.42,
      metalness: 0.04,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    wireMesh.castShadow = true;
    wireMesh.userData = ownerData;
    wireGroup.add(wireMesh);

    // Silver metallic U-shaped spade/fork terminal (Y端子) at the tip of the ground wire
    const forkMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      roughness: 0.22,
      metalness: 0.92,
    });
    const endPt = curve.getPoint(1);
    const tangent = curve.getTangent(1).normalize();
    const forkGroup = new THREE.Group();
    forkGroup.position.copy(endPt);
    forkGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    forkGroup.userData = ownerData;

    const crimp = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.11, 8), forkMat);
    crimp.position.y = 0.04;
    crimp.userData = ownerData;
    forkGroup.add(crimp);

    const baseBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.026), forkMat);
    baseBar.position.y = 0.1;
    baseBar.userData = ownerData;
    forkGroup.add(baseBar);

    const tineL = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.026), forkMat);
    tineL.position.set(-0.058, 0.16, 0);
    tineL.userData = ownerData;
    forkGroup.add(tineL);

    const tineR = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.026), forkMat);
    tineR.position.set(0.058, 0.16, 0);
    tineR.userData = ownerData;
    forkGroup.add(tineR);

    wireGroup.add(forkGroup);
    root.add(wireGroup);
  }

  const setHighlight = (highlightMode: PlugHighlightMode, pulsePhase = 0, xray = false): void => {
    outlineMaterial.depthTest = !xray;
    outlineMaterial.depthWrite = !xray;
    if (outlineMaterial.transparent !== xray) outlineMaterial.needsUpdate = true;
    outlineMaterial.transparent = xray;
    outlineMaterial.opacity = xray ? 0.78 : 1;
    outlineGroup.renderOrder = xray ? 25 : 0;
    for (const o of outlineEntries) o.mesh.renderOrder = xray ? 25 : 0;
    if (highlightMode === 'none') {
      outlineGroup.visible = false;
      for (const m of bodyMaterials) {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
      return;
    }
    outlineGroup.visible = true;
    if (highlightMode === 'hover') {
      outlineMaterial.color.setHex(light ? 0x0284c7 : 0x7dd3fc);
      for (const o of outlineEntries) {
        if (!o.fixedScale) o.mesh.scale.setScalar(OUTLINE_SCALE_HOVER);
      }
      for (const m of bodyMaterials) {
        m.emissive.setHex(light ? 0x0284c7 : 0x0ea5e9);
        m.emissiveIntensity = light ? 0.24 : 0.08;
      }
    } else if (highlightMode === 'selected' || highlightMode === 'hint') {
      const hint = highlightMode === 'hint';
      outlineMaterial.color.setHex(hint ? (light ? 0x15803d : 0x22c55e) : (light ? 0x0369a1 : 0x38bdf8));
      for (const o of outlineEntries) {
        if (!o.fixedScale) o.mesh.scale.setScalar(OUTLINE_SCALE_SELECTED);
      }
      for (const m of bodyMaterials) {
        m.emissive.setHex(hint ? 0x16a34a : light ? 0x0284c7 : 0x0ea5e9);
        m.emissiveIntensity = light ? (hint ? 0.3 : 0.34) : 0.14;
      }
    } else {
      outlineMaterial.color.setHex(0xef4444);
      const pulse = 0.5 + 0.5 * Math.sin(pulsePhase * 10);
      const scale = OUTLINE_SCALE_CONFLICT + pulse * 0.03;
      for (const o of outlineEntries) {
        if (!o.fixedScale) o.mesh.scale.setScalar(scale);
      }
      for (const m of bodyMaterials) {
        m.emissive.setHex(0xdc2626);
        m.emissiveIntensity = 0.22 + pulse * 0.26;
      }
    }
  };

  const dispose = (): void => {
    const disposeMaterial = (m: THREE.Material): void => {
      if (m instanceof THREE.MeshStandardMaterial && m.userData?.ownsMap && m.map) {
        m.map.dispose();
      }
      m.dispose();
    };
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach(disposeMaterial);
        else disposeMaterial(obj.material);
      }
    });
  };

  return {
    adapterId: adapter.id,
    root,
    restingHalfDepth: maxHalfDepth,
    bodyMaterials,
    outlineGroup,
    outlineMaterial,
    prongsGroup,
    portRingMats,
    setHighlight,
    dispose,
  };
}

/** Build a translucent snap preview ghost mesh for dragging a device plug or USB cable. */
export function buildGhostVisual(device: DeviceDefinition, mode: PortType): {
  root: THREE.Group;
  material: THREE.MeshBasicMaterial;
  dispose: () => void;
} {
  const variant = getActiveVariant(device, mode);
  const root = new THREE.Group();
  const exitDir = new THREE.Vector3(
    variant.cableExit.dirX,
    variant.cableExit.dirY,
    variant.cableExit.dirZ
  ).normalize();

  const material = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  for (const box of variant.boxes) {
    const geo = createPartGeometry(box, variant.pinType, exitDir);
    const mesh = new THREE.Mesh(geo, material);
    const meshZ = variant.pinType === 'ac-3pin' && box.part === 'body' ? AC_3PIN_BLADE_SLOT_Z : box.cz;
    mesh.position.set(box.cx, box.cy, meshZ);
    root.add(mesh);
  }

  // Preview the full collidable cable beam (including the faded tail) so players see interference while dragging.
  const { solidLength, fadeLength, radius, collidable } = resolveCableMetrics(variant.cableExit);
  const cableLength = solidLength + fadeLength;
  if (collidable && cableLength > 0.01) {
    const cableGeo = new THREE.CylinderGeometry(radius * 0.85, radius * 0.9, cableLength, 8, 1);
    cableGeo.translate(0, cableLength / 2, 0);
    const cableGhost = new THREE.Mesh(cableGeo, material);
    cableGhost.position.set(variant.cableExit.x, variant.cableExit.y, variant.cableExit.z);
    cableGhost.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), exitDir);
    root.add(cableGhost);
  }

  const dispose = (): void => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    material.dispose();
  };

  return { root, material, dispose };
}

/** Build a translucent snap preview ghost mesh for dragging a reusable AC adapter brick. */
export function buildAdapterGhostVisual(adapter: AdapterDefinition): {
  root: THREE.Group;
  material: THREE.MeshBasicMaterial;
  dispose: () => void;
} {
  const root = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  for (const box of adapter.boxes) {
    const geo = createRoundedBoxGeometry(box.w, box.h, box.d, 0.14, 0.045);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(box.cx, box.cy, box.cz);
    root.add(mesh);
  }

  const dispose = (): void => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    material.dispose();
  };

  return { root, material, dispose };
}
