# Plug 'Em All! — 全部挿したい！

3D空間最適化・タイムアタックブラウザパズルゲーム。  
「穴の数は足りているのに、デカすぎるACアダプターやケーブルがぶつかって全部挿さらない！」を解決して、全5ステージを最速クリアしよう。

**Play:** https://tokoro10g.github.io/plug-em-all/

## 特徴
- **全5ステージ**（JP / EN 切替、ステージ順次開放）
- **リアルな端子仕様と3D干渉判定**（2ピン / 3ピン接地 / USB-A裏表 / 側面ソケット / 2列タップ / 2P-3P変換アダプター / トリプルタップ多段接続）
- **タイムアタック & ランク判定（S / A / B / C）**・コンボ演出・スタッツ記録・隠しアチーブメント
- **リザルトカード PNG（1200×630）生成 & ワンクリック SNS シェア**（X / Bluesky / Threads / LINE）
- **PC / スマホ / iPad Safari 対応**（軽量Three.js描画）

## 開発コマンド
```powershell
npm install
npm run dev            # 開発サーバー起動
npm test               # ユニットテスト (Vitest)
npm run build          # 型チェック & 本番ビルド
npm run verify-stages  # 全ステージ解法・特殊アチーブメント検証
npm run sweep-stage -- --stage stage-2 --set top-ac-gap=0.78,0.86 --target-rate 10 --sort
```

## ドキュメント
- [`docs/GDD.md`](docs/GDD.md) — ゲームデザインドキュメント
- [`docs/POWER_STRIP_VARIATIONS.md`](docs/POWER_STRIP_VARIATIONS.md) — コンセント／電源タップ形状メモ
- [`AGENTS.md`](AGENTS.md) — 開発・AIエージェント向けガイド

## 技術スタック
Vite / TypeScript / Three.js / Vitest / GitHub Pages

## Author & License
© 2026 Tokoro — [Bluesky (@tokor.org)](https://bsky.app/profile/tokor.org)  
Released under the [MIT License](LICENSE).
