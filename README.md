# Plug 'Em All! (全部挿したい！)

A 3D spatial-optimization and time-attack puzzle game for the browser.
"There are enough outlets, so why can't I plug everything in?" Bulky AC adapters and cables get in each other's way. Find an arrangement that fits, and do it fast.

**Play:** https://tokoro10g.github.io/plug-em-all/

## Features
- **5 main stages**, unlocked in order, with a live-3D tutorial
- **Daily Challenge**, unlocked after clearing all main stages
- **Random stages** that can be shared by link
- **Realistic connectors and 3D collision:** 2-pin and grounded 3-pin AC, USB-A (has a right side up), USB-C, L-shaped and side-exit plugs, side-facing sockets, 2P-3P converters, and daisy-chained taps and extensions
- **Time attack with S / A / B / C ranks**, difficulty stars, combos, stats and hidden achievements
- **1200×630 result card** and sharing to X, Bluesky, Threads and LINE
- **Japanese and English UI**
- **Runs on desktop, phones and iPad Safari**

## Development
```powershell
npm install
npm run dev            # Start the dev server
npm test               # Unit tests (Vitest)
npm run build          # Type-check and production build
npm run verify-stages  # Verify main-stage solutions and special achievements
npm run sweep-stage -- --stage stage-2 --set top-ac-gap=0.78,0.86 --target-rate 10 --sort
npm run sync-daily     # Fetch daily challenges from the daily-data branch
npm run generate-daily -- --days 14   # Pre-generate daily challenges
```

## Documentation
- [`docs/GDD.md`](docs/GDD.md): Game design document
- [`docs/POWER_STRIP_VARIATIONS.md`](docs/POWER_STRIP_VARIATIONS.md): Real-world outlet and power strip research notes
- [`AGENTS.md`](AGENTS.md): Guide for developers and AI agents

## Tech Stack
Vite / TypeScript / Three.js / Vitest / GitHub Pages

## Author & License
© 2026 Tokoro — [Bluesky (@tokor.org)](https://bsky.app/profile/tokor.org)  
Released under the [MIT License](LICENSE).
