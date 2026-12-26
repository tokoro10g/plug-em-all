import { describe, expect, it } from 'vitest';
import { selectNearestDropTarget } from './dropTargetFinder';

describe('selectNearestDropTarget', () => {
  it('prefers the closer target in screen space for vertically stacked ports', () => {
    const result = selectNearestDropTarget({
      worldX: 0,
      worldZ: 0,
      deskY: -0.5,
      useScreen: true,
      screenSnapRadius: 90,
      xzSocketSnapRadius: 1.05,
      xzAdapterSnapRadius: 1.1,
      projectDist: (_wx, wy) => (wy > 1 ? 12 : 45),
      sockets: [{ id: 'ac-1', x: 0, y: 0.2, z: 0 }],
      adapterPorts: [
        { adapterId: 'tap-1', portId: 'top', x: 0, y: 0.8, z: 0, normalY: 1 },
        { adapterId: 'tap-2', portId: 'top', x: 0, y: 1.6, z: 0, normalY: 1 },
      ],
    });

    expect(result).toEqual({ socketId: null, adapterId: 'tap-2', portId: 'top' });
  });

  it('skips adapter ports buried downward into the desk surface', () => {
    const result = selectNearestDropTarget({
      worldX: 0,
      worldZ: 0,
      deskY: -0.5,
      useScreen: false,
      screenSnapRadius: 90,
      xzSocketSnapRadius: 1.05,
      xzAdapterSnapRadius: 1.1,
      projectDist: () => Infinity,
      sockets: [{ id: 'ac-1', x: 0.4, y: 0.2, z: 0 }],
      adapterPorts: [
        { adapterId: 'tap-buried', portId: 'bottom', x: 0, y: -0.45, z: 0, normalY: -1 },
      ],
    });

    expect(result).toEqual({ socketId: 'ac-1', adapterId: null, portId: null });
  });

  it('returns null ids when every candidate is outside the snap radius', () => {
    const result = selectNearestDropTarget({
      worldX: 5,
      worldZ: 5,
      deskY: -0.5,
      useScreen: false,
      screenSnapRadius: 90,
      xzSocketSnapRadius: 1.05,
      xzAdapterSnapRadius: 1.1,
      projectDist: () => Infinity,
      sockets: [{ id: 'ac-1', x: 0, y: 0.2, z: 0 }],
      adapterPorts: [],
    });

    expect(result).toEqual({ socketId: null, adapterId: null, portId: null });
  });
});
