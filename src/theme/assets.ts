import type { MoveClassification } from '@/types/chess';

export type BoardThemeId = 'sakura-lacquer' | 'sumi-slate' | 'koto-wood' | 'matcha-zen';
export type PieceSetId = 'sakura-vector' | 'classic-vector' | 'custom-external';

export type PieceCode =
  | 'wK' | 'wQ' | 'wR' | 'wB' | 'wN' | 'wP'
  | 'bK' | 'bQ' | 'bR' | 'bB' | 'bN' | 'bP';

export interface AssetSlotSpec {
  key: string;
  label: string;
  path: string;
  width: number;
  height: number;
  aspectRatio: string;
  format: string;
}

export interface BoardThemeDefinition {
  id: BoardThemeId;
  name: string;
  japaneseLabel: string;
  lightSquare: string;
  darkSquare: string;
  coordLight: string;
  coordDark: string;
  lastMoveFrom: string;
  lastMoveTo: string;
  selectedSquare: string;
  checkHighlight: string;
  lightTextureUrl?: string;
  darkTextureUrl?: string;
  thumbnailUrl?: string;
}

export interface PieceSetDefinition {
  id: PieceSetId;
  name: string;
  mode: 'inline-svg' | 'external-image';
  /** Base path for external piece images (expects wK.svg..bP.svg or .png). */
  basePath?: string;
  extension?: 'svg' | 'png' | 'webp';
  whiteFill: string;
  whiteStroke: string;
  whiteAccent: string;
  blackFill: string;
  blackStroke: string;
  blackAccent: string;
}

/**
 * Configurable theme & visual asset manifest.
 * Drop custom artwork in `public/assets/...` and set the optional URLs below
 * to override the built-in zero-latency vector/CSS defaults.
 */
export const VISUAL_ASSETS = {
  brandLogoUrl: '/assets/brand/shinsou-mark.png' as string | undefined, // (256x256, 1:1)
  appBackdropUrl: undefined as string | undefined, // '/assets/backgrounds/sakura-backdrop.webp' (2560x1440, 16:9)
  bannerHeroUrl: undefined as string | undefined, // '/assets/backgrounds/sakura-banner.webp' (1600x400, 4:1)
  petalSpriteUrl: undefined as string | undefined, // '/assets/effects/sakura-petal.svg' (64x64, 1:1)
  engineIcons: {
    shinsou: undefined as string | undefined, // '/assets/engines/shinsou.svg' (96x96)
    stockfish: undefined as string | undefined, // '/assets/engines/stockfish.svg' (96x96)
    local: undefined as string | undefined, // '/assets/engines/local-uci.svg' (96x96)
  },
  classificationBadges: {
    book: '/moves/book.png',
    brilliant: '/moves/brilliant.png',
    great: '/moves/great.png',
    best: '/moves/best.png',
    excellent: '/moves/excellent.png',
    good: '/moves/good.png',
    forced: '/moves/forced.png',
    inaccuracy: '/moves/inaccuracy.png',
    mistake: '/moves/mistake.png',
    miss: '/moves/miss.png',
    blunder: '/moves/blunder.png',
  } as Partial<Record<MoveClassification, string>>,
};

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeDefinition> = {
  'sakura-lacquer': {
    id: 'sakura-lacquer',
    name: 'Sakura Lacquer',
    japaneseLabel: '桜漆',
    lightSquare: '#f2dfe6',
    darkSquare: '#7c4c63',
    coordLight: '#7c4c63',
    coordDark: '#f2dfe6',
    lastMoveFrom: 'rgba(244, 151, 182, 0.45)',
    lastMoveTo: 'rgba(244, 151, 182, 0.62)',
    selectedSquare: 'rgba(255, 210, 117, 0.58)',
    checkHighlight: 'radial-gradient(circle, rgba(255, 59, 92, 0.92) 0%, rgba(185, 28, 60, 0.65) 62%, transparent 82%)',
  },
  'sumi-slate': {
    id: 'sumi-slate',
    name: 'Sumi Slate',
    japaneseLabel: '墨石',
    lightSquare: '#d8d4de',
    darkSquare: '#534c63',
    coordLight: '#494258',
    coordDark: '#e4e0eb',
    lastMoveFrom: 'rgba(244, 151, 182, 0.36)',
    lastMoveTo: 'rgba(244, 151, 182, 0.55)',
    selectedSquare: 'rgba(255, 204, 102, 0.5)',
    checkHighlight: 'radial-gradient(circle, rgba(255, 59, 92, 0.92) 0%, rgba(185, 28, 60, 0.65) 62%, transparent 82%)',
  },
  'koto-wood': {
    id: 'koto-wood',
    name: 'Koto Cedar',
    japaneseLabel: '琴杉',
    lightSquare: '#ecd9c2',
    darkSquare: '#966549',
    coordLight: '#85553b',
    coordDark: '#f5e6d3',
    lastMoveFrom: 'rgba(245, 198, 86, 0.44)',
    lastMoveTo: 'rgba(245, 198, 86, 0.62)',
    selectedSquare: 'rgba(244, 151, 182, 0.55)',
    checkHighlight: 'radial-gradient(circle, rgba(255, 59, 92, 0.92) 0%, rgba(185, 28, 60, 0.65) 62%, transparent 82%)',
  },
  'matcha-zen': {
    id: 'matcha-zen',
    name: 'Matcha Zen',
    japaneseLabel: '抹茶',
    lightSquare: '#e6eadb',
    darkSquare: '#5e7657',
    coordLight: '#4c6246',
    coordDark: '#eef1e6',
    lastMoveFrom: 'rgba(244, 151, 182, 0.42)',
    lastMoveTo: 'rgba(244, 151, 182, 0.60)',
    selectedSquare: 'rgba(255, 210, 117, 0.55)',
    checkHighlight: 'radial-gradient(circle, rgba(255, 59, 92, 0.92) 0%, rgba(185, 28, 60, 0.65) 62%, transparent 82%)',
  },
};

export const PIECE_SETS: Record<PieceSetId, PieceSetDefinition> = {
  'sakura-vector': {
    id: 'sakura-vector',
    name: 'Sakura Ivory & Obsidian',
    mode: 'inline-svg',
    whiteFill: '#fff8fb',
    whiteStroke: '#1e1624',
    whiteAccent: '#e6a4bc',
    blackFill: '#1e1926',
    blackStroke: '#0c0910',
    blackAccent: '#e8a2bd',
  },
  'classic-vector': {
    id: 'classic-vector',
    name: 'Tournament Staunton',
    mode: 'inline-svg',
    whiteFill: '#ffffff',
    whiteStroke: '#111111',
    whiteAccent: '#d6d6d6',
    blackFill: '#242424',
    blackStroke: '#090909',
    blackAccent: '#d4d4d4',
  },
  'custom-external': {
    id: 'custom-external',
    name: 'Custom Asset Pack (/assets/pieces/sakura-staunton)',
    mode: 'external-image',
    basePath: '/assets/pieces/sakura-staunton',
    extension: 'svg',
    whiteFill: '#fff8fb',
    whiteStroke: '#1e1624',
    whiteAccent: '#e6a4bc',
    blackFill: '#1e1926',
    blackStroke: '#0c0910',
    blackAccent: '#e8a2bd',
  },
};

/** Machine-readable list of all expected asset slots for documentation & tooling. */
export const ASSET_SLOT_SPECS: AssetSlotSpec[] = [
  { key: 'brandLogo', label: 'Brand Emblem / Hanko Mark', path: 'public/assets/brand/shinsou-mark.svg', width: 256, height: 256, aspectRatio: '1:1', format: 'SVG / PNG' },
  { key: 'brandWordmark', label: 'Brand Wordmark Lockup', path: 'public/assets/brand/shinsou-wordmark.svg', width: 640, height: 120, aspectRatio: '16:3', format: 'SVG / PNG' },
  { key: 'appBackdrop', label: 'Ambient Sakura Backdrop', path: 'public/assets/backgrounds/sakura-backdrop.webp', width: 2560, height: 1440, aspectRatio: '16:9', format: 'WebP / PNG' },
  { key: 'bannerHero', label: 'Review / Modal Header Banner', path: 'public/assets/backgrounds/sakura-banner.webp', width: 1600, height: 400, aspectRatio: '4:1', format: 'WebP / PNG' },
  { key: 'petalSprite', label: 'Floating Sakura Petal Sprite', path: 'public/assets/effects/sakura-petal.svg', width: 64, height: 64, aspectRatio: '1:1', format: 'SVG / PNG' },
  { key: 'pieces', label: '12 Chess Pieces (wK..bP)', path: 'public/assets/pieces/sakura-staunton/{piece}.svg', width: 256, height: 256, aspectRatio: '1:1', format: 'SVG / PNG @2x' },
  { key: 'lightSquareTexture', label: 'Board Light Square Tile', path: 'public/assets/boards/{theme}/light.webp', width: 256, height: 256, aspectRatio: '1:1', format: 'WebP / PNG' },
  { key: 'darkSquareTexture', label: 'Board Dark Square Tile', path: 'public/assets/boards/{theme}/dark.webp', width: 256, height: 256, aspectRatio: '1:1', format: 'WebP / PNG' },
  { key: 'boardThumbnail', label: 'Board Theme Thumbnail', path: 'public/assets/boards/{theme}/thumb.webp', width: 240, height: 160, aspectRatio: '3:2', format: 'WebP / PNG' },
  { key: 'engineIcons', label: 'Engine Selector Icons (x3)', path: 'public/assets/engines/{engine}.svg', width: 96, height: 96, aspectRatio: '1:1', format: 'SVG / PNG' },
  { key: 'classificationBadges', label: 'Move Classification Badges (x11)', path: 'public/assets/badges/{type}.svg', width: 64, height: 64, aspectRatio: '1:1', format: 'SVG / PNG' },
];
