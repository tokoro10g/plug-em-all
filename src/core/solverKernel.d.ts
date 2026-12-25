export interface FlatSolverModel {
  numDevices: number;
  deviceOffsets: Int32Array;
  deviceCounts: Int32Array;
  totalCandidates: number;
  candSocketBit: Int32Array;
  candHitsObstacle: Uint8Array;
  candModeCode: Uint8Array; // 0=ac, 1=usb-a, 2=usb-c
  candGeometryKey: string[];
  candAssignKey: string[];
  alignedSocketCounts: [number, number][][];
  conflictMatrix: Uint8Array;
}

export interface SearchShard {
  chosenIds: number[];
  usedMask: number;
}

export interface ShardRouteStat {
  routeCode: number;
  total: number;
  uniqueGeoKeys: string[];
  uniqueAssignKeys: string[];
}

export interface ShardResult {
  totalPinAlignedCombinations: number;
  validSolutionCount: number;
  obstacleFailureCount: number;
  plugCollisionFailureCount: number;
  uniqueGeoKeys: string[];
  uniqueAssignKeys: string[];
  routeStats: ShardRouteStat[];
  storedSolutionIds: number[][];
  sampleUniqueIds: number[][];
}

export interface ShardSolveOptions {
  maxSolutionsToStore?: number;
  sampleCount?: number;
  collectUniqueSets?: boolean;
  stopAfterSolutions?: number;
}

export function countMultiplicityDP(
  perDeviceSocketCounts: [number, number][][],
  startIdx: number,
  initialMask: number
): number;

export function buildSearchShards(
  model: FlatSolverModel,
  targetShardCount: number
): SearchShard[];

export function solveShardKernel(
  model: FlatSolverModel,
  shard: SearchShard,
  options?: ShardSolveOptions
): ShardResult;
