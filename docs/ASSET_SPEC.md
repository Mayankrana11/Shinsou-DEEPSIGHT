# Shinsou DeepSight — 2D Visual Asset & Dimension Specification

All visual assets in **Shinsou DeepSight** are wired through a single configurable registry in [`src/theme/assets.ts`](../src/theme/assets.ts). Every slot has a crisp, zero-dependency fallback (vector SVG pieces, CSS sumi-ink & sakura surfaces, and SVG iconography) so the app works immediately out of the box—and automatically upgrades when you drop your custom artwork into `public/assets/`.

> **Aesthetic Direction:** High-contrast **Japanese Sakura (桜)** over deep *sumi-ink* (`#0f0d13`–`#1a1521`) lacquer surfaces, delicate sakura petal rose (`#f497b6` / `#ffd6e4`), crimson seal accents (`#e05780`), and warm *washi* ivory (`#f6eef2`). Keep backgrounds subtle and low-frequency behind interactive board squares so tactics, arrows, and badges remain effortless to read during long analysis sessions.

---

## 1. Background, Brand & Header Art

| Asset Slot Key | Target File Path (`public/assets/...`) | Recommended Dimensions | Aspect Ratio | Format | Usage & Design Notes |
| --- | --- | --- | --- | --- | --- |
| `brandLogo` | `public/assets/brand/shinsou-mark.svg` (or `.png`) | **256 × 256 px** (SVG preferred) | `1:1` | SVG / PNG (transparent) | Top-bar emblem (`32 × 32 px` rendered). Crisp silhouette combining a chess knight/eye motif with a sakura petal or *深層* hanko seal. |
| `brandWordmark` | `public/assets/brand/shinsou-wordmark.svg` | **640 × 120 px** | `16:3` | SVG / PNG (transparent) | Optional hero/about lockup for landing or modal headers. |
| `appBackdrop` | `public/assets/backgrounds/sakura-backdrop.webp` | **2560 × 1440 px** (fallback `1920 × 1080 px`) | `16:9` | WebP / PNG (< 350 KB) | Subtle full-viewport ambient backdrop rendered at `12–18%` opacity behind obsidian glass panels. Keep edges darker (vignette) with soft overhanging sakura branches in the top corners. |
| `bannerHero` | `public/assets/backgrounds/sakura-banner.webp` | **1600 × 400 px** | `4:1` | WebP / PNG (< 180 KB) | Header strip for Game Review summary / Import dialog banner. Dark obsidian gradient on the left for text legibility, sakura blossom clusters on the right. |
| `petalSprite` | `public/assets/effects/sakura-petal.svg` | **64 × 64 px** | `1:1` | SVG / PNG (transparent) | Optional ultra-light ambient drifting petal sprite (toggleable in theme settings; disabled under `prefers-reduced-motion`). |

---

## 2. Custom 2D Chess Pieces (12 Piece Slots)

Provide all **12 pieces** (`wK`, `wQ`, `wR`, `wB`, `wN`, `wP`, `bK`, `bQ`, `bR`, `bB`, `bN`, `bP`) inside a named folder such as `public/assets/pieces/sakura-staunton/`.

| Asset Slot Key | Target File Path (`public/assets/pieces/<set>/...`) | Recommended Dimensions | Aspect Ratio | Format | Usage & Design Notes |
| --- | --- | --- | --- | --- | --- |
| `wK, wQ, wR, wB, wN, wP` | `public/assets/pieces/sakura-staunton/wK.svg` … `wP.svg` | **256 × 256 px** (or scalable SVG `viewBox="0 0 45 45"` / `0 0 256 256`) | `1:1` | **SVG** (ideal) or PNG `@2x` (transparent) | White pieces: warm *washi* ivory/pearl fill (`#fcf7fa`) with crisp dark sumi-ink outlines (`#1b1521`) and optional subtle sakura-gold trim. Leave **~10% safe padding** around each silhouette so pieces never touch square borders or move badges. |
| `bK, bQ, bR, bB, bN, bP` | `public/assets/pieces/sakura-staunton/bK.svg` … `bP.svg` | **256 × 256 px** (or scalable SVG) | `1:1` | **SVG** (ideal) or PNG `@2x` (transparent) | Black pieces: deep obsidian/lacquer charcoal (`#1d1824`–`#2c2235`) with subtle sakura-silver rim highlights (`#f497b6` / `#d6c8d2`) so they remain unmistakable on both light and dark squares. |

---

## 3. 2D Board Square Textures & Frame

Each board theme can use pure CSS colors (instant 0 KB load) **or** seamless subtle textures.

| Asset Slot Key | Target File Path (`public/assets/boards/<theme>/...`) | Recommended Dimensions | Aspect Ratio | Format | Usage & Design Notes |
| --- | --- | --- | --- | --- | --- |
| `lightSquareTexture` | `public/assets/boards/sakura-lacquer/light.webp` | **256 × 256 px** (seamless tile) | `1:1` | WebP / PNG (< 25 KB) | Subtle pale *washi* paper or soft blush wood grain. Keep contrast variance `< 6%` so coordinates and pieces pop cleanly. |
| `darkSquareTexture` | `public/assets/boards/sakura-lacquer/dark.webp` | **256 × 256 px** (seamless tile) | `1:1` | WebP / PNG (< 25 KB) | Deep muted plum-rose or aged cedar lacquer (`#7e4d63` / `#5a3d4e`). Avoid busy patterns. |
| `boardThumbnail` | `public/assets/boards/<theme>/thumb.webp` | **240 × 160 px** | `3:2` | WebP / PNG (< 20 KB) | Theme picker preview card showing a 2×2 corner of the board with pieces. |

---

## 4. Engine & Classification Badges (Optional Custom Icons)

Built-in crisp vector badges exist for all 11 move classifications and all 3 engine backends, and can be overridden cleanly if you want custom illustrated badges.

| Asset Slot Key | Target File Path (`public/assets/...`) | Recommended Dimensions | Aspect Ratio | Format | Usage & Design Notes |
| --- | --- | --- | --- | --- | --- |
| `engineIcons.shinsou` | `public/assets/engines/shinsou.svg` | **96 × 96 px** | `1:1` | SVG / PNG (transparent) | Shinsou WASM engine badge (`20–24 px` display). |
| `engineIcons.stockfish` | `public/assets/engines/stockfish.svg` | **96 × 96 px** | `1:1` | SVG / PNG (transparent) | Stockfish 19 WASM engine badge. |
| `engineIcons.local` | `public/assets/engines/local-uci.svg` | **96 × 96 px** | `1:1` | SVG / PNG (transparent) | Local `.exe` / Custom UCI engine badge (Torch, Stockfish native, Shinsou native). |
| `classificationBadges.*` | `public/assets/badges/<type>.svg` | **64 × 64 px** | `1:1` | SVG / PNG (transparent) | Optional custom badges for `book`, `brilliant`, `great`, `best`, `excellent`, `good`, `forced`, `inaccuracy`, `mistake`, `miss`, `blunder`. Rendered at `22–28 px` on the top-right corner of destination squares and `18 px` in the move list. |

---

## 5. How to Wire Your Custom Assets

1. Drop your files into the corresponding `public/assets/...` paths listed above.
2. Open [`src/theme/assets.ts`](../src/theme/assets.ts) and enable your custom pack or point `customAssetUrl` entries to your files (e.g., set `pieceSet.mode = 'external'` and `basePath = '/assets/pieces/sakura-staunton'`).
3. Keep total image payload under **~500 KB** across the active theme so concurrent online users load instantaneously.
