<img src="public/icons/icon-128.png" width="64" height="64" alt="Freemium logo">

# Freemium for Chess.com

A free, unlimited, local **Stockfish 19 WASM** Game Review browser extension that runs **in-place directly inside Chess.com** — keeping Chess.com's navigation bar and URL untouched, with zero redirects.

## Features
- **In-Place Chess.com Review**: Adds a **Free Game Review** button on finished games (`/game/live/*`, `/game/daily/*`, `/analysis/*`, `/play/computer`). Shadow-DOM isolated with 1-click **Exit** back to Chess.com.
- **Free Puzzles**: 100,000 puzzles inside the extension, opened from a blue **Free Puzzles** button on Chess.com's own puzzle pages (or from the popup). **Solve Puzzles** with a rating, streaks, hints and solutions; **Puzzle Rush** for 3 minutes, 5 minutes or Survival; and **Custom** by theme and rating. No account and no limit; the puzzles are read from the extension itself.
- **Insights**: your accuracy, openings, game phases, tactics, results by time of day and by opponent, worked out from your own Chess.com games. Stockfish checks them on your computer, 20 at a time.
- **Openings**: play through your own openings and see how each move has gone for you.
- **No ads or upgrade popups**: ads and their trackers are blocked on Chess.com (`public/rules/ads.json`), and "Go Premium" buttons and upgrade popups are hidden. One switch turns that off.
- **Fair Play Guard**: Automatically disabled on active/ongoing live human games.
- **Parallel Local Engine**: Stockfish 19 WASM (`lite-single`) worker pool (1–6 workers) inside an MV3 Offscreen Document, plus optional Lichess Cloud Eval for instant openings.
- **Full Game Review Parity**: All 11 move ratings (`Brilliant`, `Great`, `Tricky`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`), accuracy tuned against Chess.com's published numbers (about 3 points off on average), Game Rating, Skills, takeaways, coach arrows, Opening/Middlegame/Endgame phase grades, interactive Eval Graph, Eval Bar, destination-square badges, best-move arrows, right-click user arrows, **Show Moves**, **Retry**, Chess.com's own move sounds (loaded live, with a built-in fallback), and a live Multi-PV **Analysis** tab.
- **Coach**: Explains every move from the board and Stockfish's lines, right in the extension. No account, no key.
- **IndexedDB Caching**: Instant re-opens and recent-review history in the extension popup.
- **Standalone Playground**: Test everything locally outside Chess.com with sample games or any pasted PGN.

## Quick Start (Windows PowerShell)

```powershell
# Note: use npm.cmd if PowerShell blocks npm.ps1
npm.cmd install
npm.cmd run dev        # Launches standalone Playground at http://localhost:5173
```

## Build & Load Unpacked in Chrome / Edge / Brave

```powershell
npm.cmd run build
```

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select the generated **`dist/`** folder
4. Open any finished Chess.com game and click **Free Review**, right under Chess.com's own green Game Review button (in the game-over popup and in the sidebar).
5. For puzzles, open [chess.com/puzzles](https://www.chess.com/puzzles) and click **Free Puzzles**.

## Verification Commands

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

For a Chrome Web Store package without the developer playground page, run `npm.cmd run build:store` instead.

## Credits & Licences

- **Stockfish 19** (GPLv3) — the bundled analysis engine.
- **Puzzles** — a selection from the [Lichess puzzle database](https://database.lichess.org/#puzzles), released under CC0. These are not Chess.com's puzzles. To rebuild the set, download `lichess_db_puzzle.csv.zst` and run `node scripts/build-puzzles.mjs path/to/the/file`.
- **Bundled chess pieces** — geometry from the "cburnett" set by Colin M.L. Burnett (CC BY-SA 3.0 / GPLv2+), restyled with gradient shading. On chess.com, Freemium uses your own live board and piece theme; elsewhere it loads Chess.com's standard Neo pieces from their CDN at runtime. The bundled set is only a fallback, and nothing from chess.com is bundled.
- **Coach mascot sprites** — original ivory knight coach expression sprites (`public/coach/`, generated for Freemium). The inline fallback SVG knight geometry derives from the cburnett set (CC BY-SA 3.0 / GPLv2+).
- Sounds are Chess.com's own files, loaded from their CDN at runtime. If one can't load, a sound synthesized with the Web Audio API stands in. No audio files ship with the extension.
