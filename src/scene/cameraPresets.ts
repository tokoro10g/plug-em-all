import type { PowerStripDefinition, Vec3 } from '../core/types';

export interface CameraPreset {
  azimuth: number;
  polar: number;
  distance: number;
  target: Vec3;
  normalizeAzimuth?: boolean;
}

export interface ShowcaseCameraPreset {
  azimuth: number;
  polar: number;
  target: Vec3;
  fitW: number;
  fitH: number;
}

/** Pre-countdown intro focus camera for each main stage's signature gimmick. */
export function getIntroCameraPreset(
  stageId: string,
  strip: PowerStripDefinition,
  focusHome?: Vec3,
  step = 0
): CameraPreset | null {
  if (stageId === 'stage-1') {
    return {
      azimuth: 0.35,
      polar: 0.92,
      distance: 4.2,
      target: {
        x: focusHome?.x ?? -2.38,
        y: -0.3,
        z: focusHome?.z ?? -0.88,
      },
      normalizeAzimuth: true,
    };
  }
  if (stageId === 'stage-2') {
    return {
      azimuth: Math.PI - 0.46,
      polar: 1.0,
      distance: 6.4,
      target: { x: -0.2, y: -0.22, z: strip.centerZ - 0.55 },
      normalizeAzimuth: true,
    };
  }
  if (stageId === 'stage-3') {
    return {
      azimuth: 1.72,
      polar: 0.82,
      distance: 7.4,
      target: { x: 0.0, y: -0.15, z: 1.55 },
    };
  }
  if (stageId === 'stage-4') {
    if (step === 1) {
      return {
        azimuth: Math.PI,
        polar: 0.12,
        distance: 8.8,
        target: {
          x: focusHome?.x ?? -2.05,
          y: focusHome?.y ?? -0.34,
          z: focusHome?.z ?? -3.01,
        },
        normalizeAzimuth: true,
      };
    }
    return {
      azimuth: 1.95,
      polar: 0.88,
      distance: 4.6,
      target: {
        x: focusHome?.x ?? 0.02,
        y: -0.36,
        z: focusHome?.z ?? -2.45,
      },
    };
  }
  if (stageId === 'stage-6') {
    if (step === 1) {
      return {
        azimuth: Math.PI - 0.42,
        polar: 0.72,
        distance: 5.2,
        target: {
          x: focusHome?.x ?? -1.075,
          y: -0.45,
          z: focusHome?.z ?? 2.35,
        },
        normalizeAzimuth: true,
      };
    }
    return {
      azimuth: Math.PI - 0.42,
      polar: 0.94,
      distance: 5.4,
      target: { x: 0.0, y: -0.18, z: strip.centerZ - 0.25 },
      normalizeAzimuth: true,
    };
  }
  return null;
}

/** Clear-screen showcase camera angled so side-mounted sockets/plugs are clearly visible. */
export function getClearShowcasePreset(strip: PowerStripDefinition): ShowcaseCameraPreset {
  const hasNegZSide = strip.sockets.some((s) => (s.normal?.z ?? 0) < -0.5);
  const hasPosZSide = strip.sockets.some((s) => (s.normal?.z ?? 0) > 0.5);

  if (hasNegZSide && !hasPosZSide) {
    return {
      azimuth: Math.PI - 0.52,
      polar: 0.94,
      target: { x: strip.centerX, y: 0.12, z: strip.centerZ - 0.42 },
      fitW: 4.15,
      fitH: 2.85,
    };
  }
  if (hasPosZSide && !hasNegZSide) {
    return {
      azimuth: 0.52,
      polar: 0.94,
      target: { x: strip.centerX, y: 0.12, z: strip.centerZ + 0.42 },
      fitW: 4.15,
      fitH: 2.85,
    };
  }
  if (hasNegZSide && hasPosZSide) {
    return {
      azimuth: Math.PI / 2 - 0.28,
      polar: 0.82,
      target: { x: strip.centerX, y: 0.18, z: strip.centerZ },
      fitW: 4.4,
      fitH: 3.0,
    };
  }
  return {
    azimuth: 0.44,
    polar: 0.84,
    target: { x: strip.centerX, y: 0.24, z: strip.centerZ },
    fitW: 3.7,
    fitH: 2.6,
  };
}
