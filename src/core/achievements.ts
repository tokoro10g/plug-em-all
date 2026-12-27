import type { GameSnapshot } from './gameState';
import type { StageDefinition } from './types';
import type { StageSolution } from './solver';

export const ACHIEVEMENT_MONOCHROME_FACES = 'monochrome-faces';
const ACHIEVEMENT_FULL_SOCKETS = 'full-sockets';
const ACHIEVEMENT_NO_MISTAKE = 'no-mistake';
const ACHIEVEMENT_NO_HINT = 'no-hint';

export interface AchievementDefinition {
  id: string;
  labelJa: string;
  labelEn: string;
  /** Short column header for CLI sweep tables. */
  shortLabel: string;
  /** True for play-skill achievements (cannot be determined from final board geometry alone). */
  skillBased?: boolean;
  checkSnapshot: (snap: GameSnapshot) => boolean;
  checkSolution: (stage: StageDefinition, solution: StageSolution) => boolean;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 0.65;
}

function checkMonochromeFacesSnapshot(snap: GameSnapshot): boolean {
  const socketById = new Map(snap.stage.strip.sockets.map((s) => [s.id, s]));
  const adapterDefById = new Map(snap.stage.adapters.map((a) => [a.id, a]));
  const deviceDefById = new Map(snap.stage.devices.map((d) => [d.id, d]));

  const resolveAdapterRootSocketId = (adapterId: string): string | null => {
    let curr: string | null = adapterId;
    const seen = new Set<string>();
    while (curr && !seen.has(curr)) {
      seen.add(curr);
      const st: GameSnapshot['adapters'][string] | undefined = snap.adapters[curr];
      if (!st) return null;
      if (st.socketId) return st.socketId;
      curr = st.hostAdapterId;
    }
    return null;
  };

  const faceTones = new Map<string, Set<'light' | 'dark'>>();

  const addToFace = (socketId: string | null, hex: string): void => {
    if (!socketId) return;
    const sock = socketById.get(socketId);
    if (!sock) return;
    const n = sock.normal ?? { x: 0, y: 1, z: 0 };
    const key = `${n.x},${n.y},${n.z}`;
    let set = faceTones.get(key);
    if (!set) {
      set = new Set();
      faceTones.set(key, set);
    }
    set.add(isLightHex(hex) ? 'light' : 'dark');
  };

  for (const ad of Object.values(snap.adapters)) {
    const rootSockId = resolveAdapterRootSocketId(ad.adapterId);
    const def = adapterDefById.get(ad.adapterId);
    if (rootSockId && def) {
      addToFace(rootSockId, def.color);
    }
  }

  for (const p of Object.values(snap.placements)) {
    const rootSockId =
      p.socketId ?? (p.hostAdapterId ? resolveAdapterRootSocketId(p.hostAdapterId) : null);
    const def = deviceDefById.get(p.deviceId);
    if (rootSockId && def) {
      addToFace(rootSockId, def.color);
    }
  }

  return faceTones.size > 0 && Array.from(faceTones.values()).every((tones) => tones.size === 1);
}

/**
 * Check whether a solver `StageSolution` satisfies the `monochrome-faces` secret achievement.
 */
function isSolutionMonochromeFaces(
  stage: StageDefinition,
  solution: StageSolution
): boolean {
  const socketById = new Map(stage.strip.sockets.map((s) => [s.id, s]));
  const adapterDefById = new Map(stage.adapters.map((a) => [a.id, a]));
  const deviceDefById = new Map(stage.devices.map((d) => [d.id, d]));

  const faceTones = new Map<string, Set<'light' | 'dark'>>();
  const addToFace = (socketId: string, hex: string): void => {
    const sock = socketById.get(socketId);
    if (!sock) return;
    const n = sock.normal ?? { x: 0, y: 1, z: 0 };
    const key = `${n.x},${n.y},${n.z}`;
    let set = faceTones.get(key);
    if (!set) {
      set = new Set();
      faceTones.set(key, set);
    }
    set.add(isLightHex(hex) ? 'light' : 'dark');
  };

  for (const entry of solution.entries) {
    const dev = deviceDefById.get(entry.deviceId);
    if (dev) {
      addToFace(entry.socketId, dev.color);
    }
    if (entry.adapterChain && entry.adapterChain.length > 0) {
      for (const link of entry.adapterChain) {
        const ad = adapterDefById.get(link.adapterId);
        if (ad) addToFace(entry.socketId, ad.color);
      }
    } else if (entry.adapterId) {
      const ad = adapterDefById.get(entry.adapterId);
      if (ad) addToFace(entry.socketId, ad.color);
    }
  }

  return faceTones.size > 0 && Array.from(faceTones.values()).every((tones) => tones.size === 1);
}

function checkFullSocketsSnapshot(snap: GameSnapshot): boolean {
  const usedStripSockets = new Set<string>();
  const usedAdapterPorts = new Set<string>();
  const activeAdapterIds = new Set<string>();

  for (const ad of Object.values(snap.adapters)) {
    if (ad.socketId) {
      usedStripSockets.add(ad.socketId);
      activeAdapterIds.add(ad.adapterId);
    } else if (ad.hostAdapterId && ad.hostPortId) {
      usedAdapterPorts.add(`${ad.hostAdapterId}:${ad.hostPortId}`);
      activeAdapterIds.add(ad.adapterId);
    }
  }
  for (const p of Object.values(snap.placements)) {
    if (p.socketId) {
      usedStripSockets.add(p.socketId);
    } else if (p.hostAdapterId && p.hostPortId) {
      usedAdapterPorts.add(`${p.hostAdapterId}:${p.hostPortId}`);
    }
  }

  if (snap.stage.strip.sockets.length === 0) return false;
  if (usedStripSockets.size !== snap.stage.strip.sockets.length) return false;

  for (const adId of activeAdapterIds) {
    const def = snap.stage.adapters.find((a) => a.id === adId);
    if (!def) continue;
    for (const port of def.ports) {
      if (!usedAdapterPorts.has(`${adId}:${port.id}`)) {
        return false;
      }
    }
  }
  return true;
}

function isSolutionFullSockets(stage: StageDefinition, solution: StageSolution): boolean {
  const usedStripSockets = new Set<string>();
  const usedAdapterPorts = new Set<string>();
  const activeAdapterIds = new Set<string>();

  for (const entry of solution.entries) {
    usedStripSockets.add(entry.socketId);
    if (entry.adapterChain && entry.adapterChain.length > 0) {
      for (const link of entry.adapterChain) {
        activeAdapterIds.add(link.adapterId);
        usedAdapterPorts.add(`${link.adapterId}:${link.portId}`);
      }
    } else if (entry.adapterId && entry.portId) {
      activeAdapterIds.add(entry.adapterId);
      usedAdapterPorts.add(`${entry.adapterId}:${entry.portId}`);
    }
  }

  if (stage.strip.sockets.length === 0) return false;
  if (usedStripSockets.size !== stage.strip.sockets.length) return false;

  for (const adId of activeAdapterIds) {
    const def = stage.adapters.find((a) => a.id === adId);
    if (!def) continue;
    for (const port of def.ports) {
      if (!usedAdapterPorts.has(`${adId}:${port.id}`)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Registry of all special board-state achievements.
 * Adding a new entry here automatically enables:
 * - Runtime detection on clear (`evaluateClearAchievements`)
 * - Solvability verification in `npm run verify-stages`
 * - Per-variant solvability reporting in `npm run sweep-stage`
 */
export const SPECIAL_ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: ACHIEVEMENT_MONOCHROME_FACES,
    labelJa: '🎨 全面カラー統一',
    labelEn: '🎨 Monochrome Faces',
    shortLabel: 'Mono',
    checkSnapshot: checkMonochromeFacesSnapshot,
    checkSolution: isSolutionMonochromeFaces,
  },
  {
    id: ACHIEVEMENT_FULL_SOCKETS,
    labelJa: '🧩 全部挿せた！',
    labelEn: "🧩 Plugged 'Em All!",
    shortLabel: 'Full',
    checkSnapshot: checkFullSocketsSnapshot,
    checkSolution: isSolutionFullSockets,
  },
  {
    id: ACHIEVEMENT_NO_MISTAKE,
    labelJa: '✨ ノーミス！',
    labelEn: '✨ Flawless!',
    shortLabel: 'NoErr',
    skillBased: true,
    checkSnapshot: (snap) => snap.interferenceEvents === 0,
    checkSolution: () => true,
  },
  {
    id: ACHIEVEMENT_NO_HINT,
    labelJa: '💡 ヒントなし！',
    labelEn: '💡 No Hints!',
    shortLabel: 'NoHint',
    skillBased: true,
    checkSnapshot: (snap) => snap.hintsUsed === 0,
    checkSolution: () => true,
  },
];

/**
 * Evaluate all registered special achievements earned on a cleared board.
 */
export function evaluateClearAchievements(snap: GameSnapshot): string[] {
  if (!snap.isCleared) return [];
  return SPECIAL_ACHIEVEMENTS.filter((ach) => ach.checkSnapshot(snap)).map((ach) => ach.id);
}

/**
 * Count how many solutions in `solutions` satisfy each registered special achievement.
 */
export function summarizeStageAchievements(
  stage: StageDefinition,
  solutions: StageSolution[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const ach of SPECIAL_ACHIEVEMENTS) {
    counts[ach.id] = 0;
  }
  for (const sol of solutions) {
    for (const ach of SPECIAL_ACHIEVEMENTS) {
      if (ach.checkSolution(stage, sol)) {
        counts[ach.id] += 1;
      }
    }
  }
  return counts;
}
