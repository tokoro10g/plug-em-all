/**
 * Zero-dependency, high-speed combinatorial solver kernel shared directly by:
 * - TypeScript core (`src/core/solver.ts`)
 * - Vitest tests
 * - Native Node.js `worker_threads` (`scripts/solver-worker.mjs`)
 *
 * Uses integer socket bitmasks, precomputed flat Uint8Array conflict matrix,
 * and memoized subtree combinatorics for extreme throughput.
 */

/**
 * Exact DP count of all valid distinct-socket assignments across remaining devices
 * given a per-device multiplicity table `[socketIdx, count][]`.
 */
export function countMultiplicityDP(perDeviceSocketCounts, startIdx, initialMask) {
  const numDevices = perDeviceSocketCounts.length;
  const memo = new Map();

  function dp(idx, usedMask) {
    if (idx === numDevices) return 1;
    const key = idx * 4294967296 + usedMask;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    let sum = 0;
    const entries = perDeviceSocketCounts[idx];
    for (let i = 0; i < entries.length; i++) {
      const resourceMask = entries[i][0];
      if ((usedMask & resourceMask) !== 0) continue;
      sum += entries[i][1] * dp(idx + 1, usedMask | resourceMask);
    }
    memo.set(key, sum);
    return sum;
  }

  return dp(startIdx, initialMask);
}

/**
 * Generate fine-grained prefix shards (depth 1 or 2) so a worker_threads pool
 * can dynamically load-balance work across all CPU cores.
 */
export function buildSearchShards(model, targetShardCount) {
  const { numDevices, deviceOffsets, deviceCounts, candSocketBit, candHitsObstacle, conflictMatrix, totalCandidates } =
    model;

  if (numDevices === 0) return [{ chosenIds: [], usedMask: 0 }];

  // Start with depth-1 prefixes (each valid or invalid candidate for device 0)
  const depth1 = [];
  const off0 = deviceOffsets[0];
  const cnt0 = deviceCounts[0];
  for (let i = 0; i < cnt0; i++) {
    const id0 = off0 + i;
    depth1.push({ chosenIds: [id0], usedMask: candSocketBit[id0] });
  }

  if (numDevices < 2 || depth1.length >= targetShardCount) {
    return depth1;
  }

  // Split valid depth-1 prefixes to depth 2 for even finer multicore balancing
  const depth2 = [];
  const off1 = deviceOffsets[1];
  const cnt1 = deviceCounts[1];

  for (let a = 0; a < depth1.length; a++) {
    const p = depth1[a];
    const id0 = p.chosenIds[0];
    // If device 0 itself fails obstacle, keep as 1 fast-pruned shard
    if (candHitsObstacle[id0]) {
      depth2.push(p);
      continue;
    }

    const rowOffset = id0 * totalCandidates;
    for (let j = 0; j < cnt1; j++) {
      const id1 = off1 + j;
      const bit1 = candSocketBit[id1];
      if ((p.usedMask & bit1) !== 0) continue;
      // Even colliding pairs become tiny O(1)-pruned shards so total counts stay exact
      void conflictMatrix[rowOffset + id1];
      depth2.push({ chosenIds: [id0, id1], usedMask: p.usedMask | bit1 });
    }
  }

  return depth2.length > 0 ? depth2 : depth1;
}

/**
 * Execute the bitmask + precomputed-conflict-matrix DFS for a single prefix shard.
 * Returns exact counts, route histograms, and solution samples.
 */
export function solveShardKernel(model, shard, options = {}) {
  const maxStore = options.maxSolutionsToStore ?? 2000;
  const maxSamples = options.sampleCount ?? 10;
  const collectUniqueSets = options.collectUniqueSets !== false;
  const stopAfterSolutions = options.stopAfterSolutions ?? Infinity;

  const {
    numDevices,
    deviceOffsets,
    deviceCounts,
    candSocketBit,
    candHitsObstacle,
    candModeCode,
    candGeometryKey,
    candAssignKey,
    alignedSocketCounts,
    conflictMatrix,
    totalCandidates,
  } = model;

  let totalPinAlignedCombinations = 0;
  let validSolutionCount = 0;
  let obstacleFailureCount = 0;
  let plugCollisionFailureCount = 0;

  const uniqueGeometrySet = collectUniqueSets ? new Set() : null;
  const uniqueAssignmentSet = collectUniqueSets ? new Set() : null;
  const routeTotals = new Map();
  const routeUniqueGeo = collectUniqueSets ? new Map() : null;
  const routeUniqueAssign = collectUniqueSets ? new Map() : null;

  const storedSolutionIds = [];
  const sampleUniqueIds = [];

  // Shared memo table for remaining subtree combinatorics inside this shard
  const dpMemo = new Map();
  function countRemaining(idx, usedMask) {
    if (idx === numDevices) return 1;
    const key = idx * 4294967296 + usedMask;
    const cached = dpMemo.get(key);
    if (cached !== undefined) return cached;

    let sum = 0;
    const entries = alignedSocketCounts[idx];
    for (let i = 0; i < entries.length; i++) {
      const resourceMask = entries[i][0];
      if ((usedMask & resourceMask) !== 0) continue;
      sum += entries[i][1] * countRemaining(idx + 1, usedMask | resourceMask);
    }
    dpMemo.set(key, sum);
    return sum;
  }

  const chosen = new Int32Array(numDevices);

  // Validate shard prefix first (exact accounting for obstacle / pairwise collision)
  const prefixLen = shard.chosenIds.length;
  for (let i = 0; i < prefixLen; i++) {
    const cid = shard.chosenIds[i];
    chosen[i] = cid;

    if (candHitsObstacle[cid]) {
      // Only count completions from i+1 using mask up through i!
      let prefixMask = 0;
      for (let k = 0; k <= i; k++) prefixMask |= candSocketBit[chosen[k]];
      // If prefix already extended past i, we only want to count THIS shard's completions (from prefixLen)
      const sub = countRemaining(prefixLen, shard.usedMask);
      totalPinAlignedCombinations += sub;
      obstacleFailureCount += sub;
      return finalize();
    }

    for (let p = 0; p < i; p++) {
      if (conflictMatrix[chosen[p] * totalCandidates + cid] === 1) {
        const sub = countRemaining(prefixLen, shard.usedMask);
        totalPinAlignedCombinations += sub;
        plugCollisionFailureCount += sub;
        return finalize();
      }
    }
  }

  // Hot recursive DFS loop (zero object allocations on failed branches!)
  function dfs(idx, usedMask) {
    if (validSolutionCount >= stopAfterSolutions) return;
    if (idx === numDevices) {
      totalPinAlignedCombinations += 1;
      validSolutionCount += 1;

      if (!collectUniqueSets && maxStore === 0 && maxSamples === 0) {
        return;
      }

      // Encode route key compactly: acCount | usbACount<<8 | usbCCount<<16
      let acC = 0;
      let usbAC = 0;
      let usbCC = 0;
      for (let i = 0; i < numDevices; i++) {
        const mc = candModeCode[chosen[i]];
        if (mc === 0) acC++;
        else if (mc === 1) usbAC++;
        else usbCC++;
      }
      const routeCode = acC | (usbAC << 8) | (usbCC << 16);
      routeTotals.set(routeCode, (routeTotals.get(routeCode) ?? 0) + 1);

      if (storedSolutionIds.length < maxStore) {
        storedSolutionIds.push(Array.from(chosen));
      }

      if (collectUniqueSets) {
        let geoSig = '';
        let assignSig = '';
        for (let i = 0; i < numDevices; i++) {
          const cid = chosen[i];
          if (i > 0) {
            geoSig += ';';
            assignSig += ';';
          }
          geoSig += candGeometryKey[cid];
          assignSig += candAssignKey[cid];
        }

        const isNewGeo = !uniqueGeometrySet.has(geoSig);
        if (isNewGeo) {
          uniqueGeometrySet.add(geoSig);
          if (sampleUniqueIds.length < maxSamples) {
            sampleUniqueIds.push(Array.from(chosen));
          }
        }
        uniqueAssignmentSet.add(assignSig);

        let rGeo = routeUniqueGeo.get(routeCode);
        if (!rGeo) {
          rGeo = new Set();
          routeUniqueGeo.set(routeCode, rGeo);
        }
        rGeo.add(geoSig);

        let rAssign = routeUniqueAssign.get(routeCode);
        if (!rAssign) {
          rAssign = new Set();
          routeUniqueAssign.set(routeCode, rAssign);
        }
        rAssign.add(assignSig);
      }
      return;
    }

    const off = deviceOffsets[idx];
    const end = off + deviceCounts[idx];

    for (let cid = off; cid < end; cid++) {
      const bit = candSocketBit[cid];
      if ((usedMask & bit) !== 0) continue;
      const nextMask = usedMask | bit;

      if (candHitsObstacle[cid]) {
        const sub = countRemaining(idx + 1, nextMask);
        totalPinAlignedCombinations += sub;
        obstacleFailureCount += sub;
        continue;
      }

      let collides = false;
      for (let p = 0; p < idx; p++) {
        if (conflictMatrix[chosen[p] * totalCandidates + cid] === 1) {
          collides = true;
          break;
        }
      }
      if (collides) {
        const sub = countRemaining(idx + 1, nextMask);
        totalPinAlignedCombinations += sub;
        plugCollisionFailureCount += sub;
        continue;
      }

      chosen[idx] = cid;
      dfs(idx + 1, nextMask);
      if (validSolutionCount >= stopAfterSolutions) return;
    }
  }

  dfs(prefixLen, shard.usedMask);
  return finalize();

  function finalize() {
    const routeStats = [];
    for (const [routeCode, total] of routeTotals.entries()) {
      routeStats.push({
        routeCode,
        total,
        uniqueGeoKeys: collectUniqueSets ? Array.from(routeUniqueGeo.get(routeCode) ?? []) : [],
        uniqueAssignKeys: collectUniqueSets
          ? Array.from(routeUniqueAssign.get(routeCode) ?? [])
          : [],
      });
    }

    return {
      totalPinAlignedCombinations,
      validSolutionCount,
      obstacleFailureCount,
      plugCollisionFailureCount,
      uniqueGeoKeys: collectUniqueSets ? Array.from(uniqueGeometrySet) : [],
      uniqueAssignKeys: collectUniqueSets ? Array.from(uniqueAssignmentSet) : [],
      routeStats,
      storedSolutionIds,
      sampleUniqueIds,
    };
  }
}
