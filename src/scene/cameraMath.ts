/** Pure camera math helpers (zero DOM / Three.js dependencies). */

export function normalizeAngleNear(angle: number, reference: number): number {
  const twoPi = Math.PI * 2;
  const delta = ((((angle - reference) % twoPi) + twoPi + Math.PI) % twoPi) - Math.PI;
  return reference + delta;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Compute zoom factor (ratio of live baseDistance) that fits a bounding sphere
 * inside both vertical and horizontal camera FOV.
 */
export function computeFitZoomFactor(
  radius: number,
  fovDeg: number,
  aspect: number,
  baseDistance: number
): number {
  const halfV = (fovDeg / 2) * (Math.PI / 180);
  const halfH = Math.atan(Math.tan(halfV) * Math.max(0.25, aspect));
  const limitingSin = Math.sin(Math.min(halfV, halfH));
  const fitDistance = (radius / Math.max(0.1, limitingSin)) * 0.94;
  return Math.max(1.0, fitDistance / Math.max(1, baseDistance));
}

/**
 * Compute clamped distance for the clear showcase camera framing.
 */
export function computeShowcaseDistance(
  fitW: number,
  fitH: number,
  fovDeg: number,
  aspect: number
): number {
  const tanHalfFov = Math.tan((fovDeg / 2) * (Math.PI / 180));
  const safeAspect = Math.max(aspect, 0.4);
  const fitByWidth = fitW / (tanHalfFov * safeAspect);
  const fitByHeight = fitH / tanHalfFov;
  return clampNumber(Math.max(fitByWidth, fitByHeight), 8.2, 18.0);
}

/**
 * Compute the screen-space snap radius (in CSS pixels) proportional to viewport size.
 */
export function computeScreenSnapRadius(viewportWidth: number, viewportHeight: number): number {
  return clampNumber(Math.min(viewportWidth, viewportHeight) * 0.14, 68, 115);
}
