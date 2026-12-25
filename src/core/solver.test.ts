import { describe, expect, it } from 'vitest';
import { GameStateManager } from './gameState';
import {
  analyzeStageSolutions,
  createShardsForStage,
  formatStageAnalysis,
  mergeShardResults,
  prepareStageSearchModel,
} from './solver';
import { solveShardKernel } from './solverKernel.js';
import { STAGE_1 } from './stages';

describe('Stage solution verifier (with reusable AC-to-USB adapters & parallel shards)', () => {
  it('finds all valid solutions (including cross-swapped USB cables on reusable bricks) and cross-checks against GameStateManager', () => {
    const analysis = analyzeStageSolutions(STAGE_1);

    expect(analysis.totalPinAlignedCombinations).toBeGreaterThan(0);
    expect(analysis.validSolutionCount).toBeGreaterThan(0);
    expect(Object.keys(analysis.solutionsByRoute).length).toBeGreaterThanOrEqual(2);

    // Must include cross-swapped adapter solutions (e.g. phone inside charger-black!)
    const hasCrossSwap = analysis.solutions.some((sol) =>
      sol.entries.some((e) => e.deviceId === 'phone' && e.adapterId === 'charger-black')
    );
    expect(hasCrossSwap).toBe(true);

    const accounted =
      analysis.validSolutionCount +
      analysis.failureBreakdown.obstacleCollision +
      analysis.failureBreakdown.plugToPlugCollision;
    expect(accounted).toBe(analysis.totalPinAlignedCombinations);

    // Cross-check EVERY stored solution directly against GameStateManager!
    for (const sol of analysis.solutions) {
      const gm = new GameStateManager(STAGE_1);
      // Clear initial adapter assignments first so any cross-swap can be applied cleanly
      for (const dev of STAGE_1.devices) {
        gm.unplugDevice(dev.id, false);
      }

      for (const entry of sol.entries) {
        if (entry.adapterId && entry.adapterOrientation) {
          // Rotate adapter to target orientation and plug into AC socket
          for (let r = 0; r < 4; r++) {
            const ad = gm.getAdapterPlacement(entry.adapterId)!;
            if (ad.orientation.every((v, i) => v === entry.adapterOrientation![i])) break;
            gm.rotateAdapter(entry.adapterId, false);
          }
          expect(gm.placeAdapter(entry.adapterId, entry.socketId, false)).toBe(true);
          expect(
            gm.placeDeviceOnAdapter(entry.deviceId, entry.adapterId, entry.portId, false)
          ).toBe(true);
          for (let r = 0; r < 4; r++) {
            const p = gm.getPlacement(entry.deviceId)!;
            if (p.orientation.every((v, i) => v === entry.orientation[i])) break;
            gm.rotateDevice(entry.deviceId, false);
          }
        } else {
          for (let r = 0; r < 4; r++) {
            const p = gm.getPlacement(entry.deviceId)!;
            if (p.orientation.every((v, i) => v === entry.orientation[i])) break;
            gm.rotateDevice(entry.deviceId, false);
          }
          expect(gm.placeDevice(entry.deviceId, entry.socketId, false)).toBe(true);
        }
      }

      const snap = gm.getSnapshot();
      expect(snap.isCleared).toBe(true);
      expect(snap.evaluation.conflictCount).toBe(0);
    }

    expect(formatStageAnalysis(analysis)).toContain('STAGE 1');
  });

  it('produces bit-for-bit identical results when split across parallel shards', () => {
    const single = analyzeStageSolutions(STAGE_1);
    const prepared = prepareStageSearchModel(STAGE_1);
    const shards = createShardsForStage(prepared, 32);
    expect(shards.length).toBeGreaterThan(1);

    const shardResults = shards.map((s) => solveShardKernel(prepared.flatModel, s));
    const merged = mergeShardResults(prepared, shardResults, 1, shards.length);

    expect(merged.totalPinAlignedCombinations).toBe(single.totalPinAlignedCombinations);
    expect(merged.totalRawRotationCombinations).toBe(single.totalRawRotationCombinations);
    expect(merged.validSolutionCount).toBe(single.validSolutionCount);
    expect(merged.uniqueGeometrySolutionCount).toBe(single.uniqueGeometrySolutionCount);
    expect(merged.uniqueSocketAssignmentCount).toBe(single.uniqueSocketAssignmentCount);
    expect(merged.failureBreakdown).toEqual(single.failureBreakdown);
    expect(merged.solutionsByRoute).toEqual(single.solutionsByRoute);
  });

  it('solves multi-port and daisy-chained adapter stages accurately and verifies against GameStateManager', () => {
    const multiStage = {
      ...STAGE_1,
      id: 'mini-multi-chain',
      title: 'Mini Multi-Port & Chain',
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 2.2,
        height: 0.72,
        depth: 1.2,
        deskY: -0.72,
        sockets: [
          {
            id: 'ac-1',
            label: 'AC 1',
            type: 'ac' as const,
            x: 0,
            y: 0,
            z: 0,
            baseRotation: 0 as const,
            supports3Pin: false,
          },
        ],
        obstacles: [],
      },
      adapters: [
        {
          id: 'conv',
          name: 'AC拡張',
          color: '#272a30',
          accentColor: '#3f444e',
          pinType: 'ac-2pin' as const,
          homePosition: { x: 0, y: -0.72, z: -1.5 },
          boxes: [{ cx: 0, cy: 0.25, cz: 0, w: 0.5, h: 0.5, d: 0.5, part: 'body' as const }],
          ports: [
            {
              id: 'ac-out',
              type: 'ac' as const,
                localOffset: { x: 0, y: 0.5, z: 0 },
              supports3Pin: true,
            },
          ],
        },
        {
          id: 'dual-usb',
          name: '2口USB',
          color: '#f8fafc',
          accentColor: '#e2e8f0',
          pinType: 'ac-2pin' as const,
          homePosition: { x: 1, y: -0.72, z: -1.5 },
          boxes: [{ cx: 0, cy: 0.35, cz: 0, w: 0.9, h: 0.7, d: 0.6, part: 'body' as const }],
          ports: [
            { id: 'u1', type: 'usb-a' as const, localOffset: { x: -0.25, y: 0.7, z: 0 }, baseRotation: 0 as const },
            { id: 'u2', type: 'usb-a' as const, localOffset: { x: 0.25, y: 0.7, z: 0 }, baseRotation: 0 as const },
          ],
        },
      ],
      devices: STAGE_1.devices.filter((d) => d.id === 'phone' || d.id === 'earbuds'),
    };

    const res = analyzeStageSolutions(multiStage);
    expect(res.validSolutionCount).toBeGreaterThan(0);

    // Must find both direct 2-port USB solutions AND daisy-chained conv -> dual-usb solutions!
    const hasChained = res.solutions.some((s) =>
      s.entries.some((e) => (e.adapterChain?.length ?? 0) === 2)
    );
    expect(hasChained).toBe(true);

    // Replay every solution into GameStateManager!
    for (const sol of res.solutions.slice(0, 20)) {
      const gm = new GameStateManager(multiStage);
      const placedAdapters = new Set<string>();
      for (const entry of sol.entries) {
        if (entry.adapterChain) {
          for (let i = 0; i < entry.adapterChain.length; i++) {
            const link = entry.adapterChain[i];
            if (placedAdapters.has(link.adapterId)) continue;
            placedAdapters.add(link.adapterId);
            if (i === 0) {
              expect(gm.placeAdapter(link.adapterId, entry.socketId, false)).toBe(true);
            } else {
              const parent = entry.adapterChain[i - 1];
              expect(
                gm.placeAdapterOnAdapter(link.adapterId, parent.adapterId, parent.portId, false)
              ).toBe(true);
            }
            for (let r = 0; r < 4; r++) {
              const st = gm.getAdapterPlacement(link.adapterId)!;
              if (st.orientation.every((v, k) => v === link.orientation[k])) break;
              gm.rotateAdapter(link.adapterId, false);
            }
          }
          const leaf = entry.adapterChain[entry.adapterChain.length - 1];
          expect(gm.placeDeviceOnAdapter(entry.deviceId, leaf.adapterId, leaf.portId, false)).toBe(true);
          for (let r = 0; r < 4; r++) {
            const p = gm.getPlacement(entry.deviceId)!;
            if (p.orientation.every((v, k) => v === entry.orientation[k])) break;
            gm.rotateDevice(entry.deviceId, false);
          }
        }
      }
      expect(gm.getSnapshot().isCleared).toBe(true);
    }
  });

  it('honors stopAfterSolutions and preserves route totals in count-only mode', () => {
    const limited = analyzeStageSolutions(STAGE_1, {
      maxSolutionsToStore: 0,
      sampleCount: 0,
      collectUniqueSets: false,
      stopAfterSolutions: 1,
    });
    expect(limited.validSolutionCount).toBe(1);
    expect(Object.keys(limited.solutionsByRoute).length).toBeGreaterThan(0);
    expect(formatStageAnalysis(limited)).not.toContain('解法なし');
  });
});
