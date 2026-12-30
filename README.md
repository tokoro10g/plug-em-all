![Plug 'Em All!](public/ogp.jpg)

# Plug 'Em All! (全部挿したい！)

A 3D spatial-optimization and time-attack puzzle game for the browser.
"There are enough outlets, so why can't I plug everything in?" Bulky AC adapters and cables get in each other's way. Find an arrangement that fits, and do it fast.

**[Play Plug 'Em All!](https://tokoro10g.github.io/plug-em-all/)** — on desktop, phone or tablet, in English or Japanese.

## How to play

Power every device without plugs, adapters or cables colliding. Connector orientation matters: for example, USB-A has a right side up and grounded plugs need a compatible socket. You can move USB cables between chargers and chain adapters together.

- **Drag** a plug or adapter to connect or disconnect it.
- **Tap** a connected item to rotate it 90 degrees.
- **Drag empty space** to orbit the camera; use the zoom controls for a closer look.
- Use **Reset** to start the board over or **Hint** for a suggested next move.

The first stage includes a tutorial. Clear a board to earn a time-based rank, discover achievements and share your result. A completed hint search prevents the No Hints achievement for that run, even if you reset.

## Game modes

- **Main stages:** Five puzzles unlocked in order.
- **Daily Challenge:** A shared board for each date, unlocked after clearing all main stages. Past available challenges can also be played.
- **Random stages:** Generate a board and share its link so others can play the same puzzle. Random stages unlock alongside the Daily Challenge.

Shared challenge links can be played before unlocking challenges; new players are offered a tutorial or the main stages first. Progress, best times, statistics and achievements are stored in the browser's local storage, so they are specific to that browser and can be lost if its site data is cleared.

## Development

The game uses TypeScript, Three.js and Vite; tests use Vitest. Install Node.js and npm (CI uses Node.js 22), then from the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. To play daily challenges locally, run `npm run sync-daily` first; it fetches the published boards from the `origin` remote's `daily-data` branch.

| Command | Purpose |
| --- | --- |
| `npm test` | Run unit tests |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run verify-stages` | Verify main-stage solutions and special achievements |

For daily generation, stage analysis and other development tools, see the [developer guide](AGENTS.md).

## Documentation
- [`docs/GDD.md`](docs/GDD.md): Game design document
- [`docs/POWER_STRIP_VARIATIONS.md`](docs/POWER_STRIP_VARIATIONS.md): Real-world outlet and power strip research notes
- [`AGENTS.md`](AGENTS.md): Guide for developers and AI agents

## Author & License
© 2026 Tokoro — [Bluesky (@tokor.org)](https://bsky.app/profile/tokor.org)  
Released under the [MIT License](LICENSE).
