import type { StageAnalysisResult } from './solver';

export function decodeRouteCode(code: number): string {
  const ac = code & 0xff;
  const usbA = (code >> 8) & 0xff;
  const usbC = (code >> 16) & 0xff;
  const parts: string[] = [];
  if (ac > 0) parts.push(`AC×${ac}`);
  if (usbA > 0) parts.push(`USB-A×${usbA}`);
  if (usbC > 0) parts.push(`USB-C×${usbC}`);
  return parts.join(' + ');
}

export function formatStageAnalysis(res: StageAnalysisResult): string {
  const pct = (res.solutionRate * 100).toFixed(2);
  const throughput =
    res.elapsedMs > 0
      ? Math.round((res.totalPinAlignedCombinations / res.elapsedMs) * 1000).toLocaleString()
      : '∞';
  const lines: string[] = [
    `============================================================`,
    ` ${res.stageTitle} (${res.stageId})`,
    `============================================================`,
    ` デバイス数: ${res.deviceCount} / ソケット数: ${res.socketCount} / 並列数: ${res.workersUsed}スレッド`,
    ` ------------------------------------------------------------`,
    ` 総挿し方数（ピン向き一致ベース） : ${res.totalPinAlignedCombinations.toLocaleString()} 通り`,
    ` 総挿し方数（90°全回転込み）      : ${res.totalRawRotationCombinations.toLocaleString()} 通り`,
    ` 正解解法数（向き区別あり）       : ${res.validSolutionCount.toLocaleString()} 通り (${pct}%)`,
    ` 実質ユニーク解法数（形状重複除） : ${res.uniqueGeometrySolutionCount.toLocaleString()} 通り`,
    ` 正解ソケット配置パターン数       : ${res.uniqueSocketAssignmentCount.toLocaleString()} パターン`,
    ` ------------------------------------------------------------`,
    ` [NG内訳（ピン向き一致ベース）]`,
    `   - 障害物・机・タップ干渉   : ${res.failureBreakdown.obstacleCollision.toLocaleString()} 通り`,
    `   - プラグ・ケーブル3D干渉   : ${res.failureBreakdown.plugToPlugCollision.toLocaleString()} 通り`,
    ` ------------------------------------------------------------`,
    ` [ルート別内訳]`,
  ];

  const routeEntries = Object.entries(res.solutionsByRoute);
  if (routeEntries.length === 0) {
    lines.push(`   ⚠ 解法なし（クリア不可！）`);
  } else {
    for (const [route, stats] of routeEntries) {
      lines.push(
        `   - ${route.padEnd(18)} : ${stats.total.toLocaleString()} 通り（配置 ${stats.uniqueAssignments.toLocaleString()} パターン）`
      );
    }
  }

  if (res.sampleUniqueSolutions.length > 0) {
    lines.push(` ------------------------------------------------------------`);
    lines.push(` [代表的なユニーク解法（最大${res.sampleUniqueSolutions.length}件）]`);
    res.sampleUniqueSolutions.forEach((sol, idx) => {
      const desc = sol.entries
        .map((e) => {
          const chainLabel =
            e.adapterChain && e.adapterChain.length > 0
              ? `[${e.adapterChain.map((c) => `${c.adapterId}:${c.portId}`).join('→')}]`
              : e.adapterId
                ? `[${e.adapterId}]`
                : '';
          return `${e.deviceId}${chainLabel}→${e.socketId}(${e.rotationStep * 90}°)`;
        })
        .join(', ');
      lines.push(`   #${idx + 1} [${sol.routeKey}] ${desc}`);
    });
  }

  lines.push(` (解析時間: ${res.elapsedMs.toFixed(2)} ms / ${throughput} 通り/秒)`);
  lines.push(`============================================================`);
  return lines.join('\n');
}
