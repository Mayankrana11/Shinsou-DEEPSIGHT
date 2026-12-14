export interface OpeningLookupResult {
  inBook: boolean;
  eco?: string;
  name?: string;
  source: 'lichess-masters' | 'lichess-db' | 'local-eco' | 'none';
}

interface EcoBookEntry {
  eco: string;
  name: string;
  moves: string[];
}

/**
 * Strip any leading ECO code prefix (e.g. "D06 Queen's Gambit" -> "Queen's Gambit").
 */
export function formatOpeningName(rawName?: string | null): string | undefined {
  if (!rawName) return undefined;
  const cleaned = rawName.trim().replace(/^[A-E]\d{2}\s*[-:]?\s+/i, '').trim();
  return cleaned || undefined;
}

/**
 * Progressive opening milestone dictionary (ordered from broad openings to deep variations).
 * Every entry defines the exact SAN move sequence where that opening / variation name begins,
 * so the displayed name evolves cleanly as the game enters deeper lines
 * (e.g. Queen's Pawn Game -> Queen's Gambit -> Queen's Gambit Declined -> Semi-Slav Defense).
 */
const BUNDLED_ECO_OPENINGS: EcoBookEntry[] = [
  // 1. e4 openings
  { eco: 'B00', name: "King's Pawn Game", moves: ['e4'] },
  { eco: 'C20', name: "King's Pawn Game", moves: ['e4', 'e5'] },
  { eco: 'C40', name: "King's Knight Opening", moves: ['e4', 'e5', 'Nf3'] },
  { eco: 'C41', name: 'Philidor Defense', moves: ['e4', 'e5', 'Nf3', 'd6'] },
  { eco: 'C42', name: "Petrov's Defense", moves: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { eco: 'C44', name: 'Scotch Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { eco: 'C45', name: 'Scotch Game: Classical Variation', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5'] },
  { eco: 'C45', name: 'Scotch Game: Schmidt Variation', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6'] },
  { eco: 'C46', name: 'Three Knights Opening', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'] },
  { eco: 'C47', name: 'Four Knights Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { eco: 'C50', name: 'Italian Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { eco: 'C50', name: 'Italian Game: Giuoco Piano', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
  { eco: 'C51', name: 'Italian Game: Evans Gambit', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'] },
  { eco: 'C53', name: 'Italian Game: Giuoco Piano', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3'] },
  { eco: 'C54', name: 'Italian Game: Giuoco Pianissimo', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6'] },
  { eco: 'C55', name: 'Italian Game: Two Knights Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { eco: 'C57', name: 'Italian Game: Fried Liver Attack', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7'] },
  { eco: 'C60', name: 'Ruy Lopez', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { eco: 'C68', name: 'Ruy Lopez: Exchange Variation', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'] },
  { eco: 'C70', name: 'Ruy Lopez: Morphy Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'] },
  { eco: 'C78', name: 'Ruy Lopez: Morphy Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'] },
  { eco: 'C25', name: 'Vienna Game', moves: ['e4', 'e5', 'Nc3'] },
  { eco: 'C29', name: 'Vienna Gambit', moves: ['e4', 'e5', 'Nc3', 'Nf6', 'f4'] },
  { eco: 'C30', name: "King's Gambit", moves: ['e4', 'e5', 'f4'] },
  { eco: 'C33', name: "King's Gambit Accepted", moves: ['e4', 'e5', 'f4', 'exf4'] },
  { eco: 'C30', name: "King's Gambit Declined", moves: ['e4', 'e5', 'f4', 'Bc5'] },
  { eco: 'C31', name: "King's Gambit Declined: Falkbeer Countergambit", moves: ['e4', 'e5', 'f4', 'd5'] },
  { eco: 'C23', name: "Bishop's Opening", moves: ['e4', 'e5', 'Bc4'] },

  // Sicilian Defense
  { eco: 'B20', name: 'Sicilian Defense', moves: ['e4', 'c5'] },
  { eco: 'B21', name: 'Sicilian Defense: Smith-Morra Gambit', moves: ['e4', 'c5', 'd4', 'cxd4', 'c3'] },
  { eco: 'B22', name: 'Sicilian Defense: Alapin Variation', moves: ['e4', 'c5', 'c3'] },
  { eco: 'B23', name: 'Sicilian Defense: Closed', moves: ['e4', 'c5', 'Nc3'] },
  { eco: 'B30', name: 'Sicilian Defense: Rossolimo Variation', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'B51', name: 'Sicilian Defense: Moscow Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'Bb5+'] },
  { eco: 'B32', name: 'Sicilian Defense: Open', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B33', name: 'Sicilian Defense: Sveshnikov Variation', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'] },
  { eco: 'B40', name: 'Sicilian Defense: Open', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B50', name: 'Sicilian Defense: Open', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B70', name: 'Sicilian Defense: Dragon Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { eco: 'B80', name: 'Sicilian Defense: Scheveningen Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6'] },
  { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },

  // French, Caro-Kann, Scandinavian, Pirc, Alekhine
  { eco: 'C00', name: 'French Defense', moves: ['e4', 'e6'] },
  { eco: 'C01', name: 'French Defense: Exchange Variation', moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5'] },
  { eco: 'C02', name: 'French Defense: Advance Variation', moves: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { eco: 'C03', name: 'French Defense: Tarrasch Variation', moves: ['e4', 'e6', 'd4', 'd5', 'Nd2'] },
  { eco: 'C11', name: 'French Defense: Classical System', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'] },
  { eco: 'C15', name: 'French Defense: Winawer Variation', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'] },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: ['e4', 'c6'] },
  { eco: 'B12', name: 'Caro-Kann Defense: Advance Variation', moves: ['e4', 'c6', 'd4', 'd5', 'e5'] },
  { eco: 'B13', name: 'Caro-Kann Defense: Exchange Variation', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'] },
  { eco: 'B13', name: 'Caro-Kann Defense: Panov Attack', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'c4'] },
  { eco: 'B18', name: 'Caro-Kann Defense: Classical Variation', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },
  { eco: 'B01', name: 'Scandinavian Defense', moves: ['e4', 'd5'] },
  { eco: 'B02', name: "Alekhine's Defense", moves: ['e4', 'Nf6'] },
  { eco: 'B06', name: 'Modern Defense', moves: ['e4', 'g6'] },
  { eco: 'B07', name: 'Pirc Defense', moves: ['e4', 'd6', 'd4', 'Nf6'] },

  // 1. d4 & Queen's Gambit family (progressive variations!)
  { eco: 'A40', name: "Queen's Pawn Game", moves: ['d4'] },
  { eco: 'D00', name: "Queen's Pawn Game", moves: ['d4', 'd5'] },
  { eco: 'D02', name: 'London System', moves: ['d4', 'd5', 'Bf4'] },
  { eco: 'D02', name: 'London System', moves: ['d4', 'Nf6', 'Bf4'] },
  { eco: 'D02', name: 'London System', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'] },
  { eco: 'A45', name: 'Trompowsky Attack', moves: ['d4', 'Nf6', 'Bg5'] },
  { eco: 'D06', name: "Queen's Gambit", moves: ['d4', 'd5', 'c4'] },
  { eco: 'D07', name: "Queen's Gambit Declined: Chigorin Defense", moves: ['d4', 'd5', 'c4', 'Nc6'] },
  { eco: 'D08', name: "Queen's Gambit Declined: Albin Countergambit", moves: ['d4', 'd5', 'c4', 'e5'] },
  { eco: 'D06', name: "Queen's Gambit Declined: Marshall Defense", moves: ['d4', 'd5', 'c4', 'Nf6'] },
  { eco: 'D10', name: 'Slav Defense', moves: ['d4', 'd5', 'c4', 'c6'] },
  { eco: 'D13', name: 'Slav Defense: Exchange Variation', moves: ['d4', 'd5', 'c4', 'c6', 'cxd5', 'cxd5'] },
  { eco: 'D15', name: 'Slav Defense: Main Line', moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3'] },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: ['d4', 'd5', 'c4', 'dxc4'] },
  { eco: 'D24', name: "Queen's Gambit Accepted: Classical Variation", moves: ['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3'] },
  { eco: 'D30', name: "Queen's Gambit Declined", moves: ['d4', 'd5', 'c4', 'e6'] },
  { eco: 'D32', name: "Queen's Gambit Declined: Tarrasch Defense", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'c5'] },
  { eco: 'D35', name: "Queen's Gambit Declined: Exchange Variation", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5'] },
  { eco: 'D37', name: "Queen's Gambit Declined: Classical Variation", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7'] },
  { eco: 'D43', name: 'Semi-Slav Defense', moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'c6'] },
  { eco: 'D43', name: 'Semi-Slav Defense', moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6'] },
  { eco: 'D43', name: 'Semi-Slav Defense', moves: ['d4', 'd5', 'c4', 'e6', 'Nf3', 'Nf6', 'Nc3', 'c6'] },

  // Indian Defenses, Catalan, Benoni, Dutch
  { eco: 'A45', name: 'Indian Defense', moves: ['d4', 'Nf6'] },
  { eco: 'A56', name: 'Benoni Defense', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5'] },
  { eco: 'A57', name: 'Benko Gambit', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'] },
  { eco: 'E00', name: 'Catalan Opening', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3'] },
  { eco: 'E04', name: 'Catalan Opening: Open Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'dxc4'] },
  { eco: 'E06', name: 'Catalan Opening: Closed', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7'] },
  { eco: 'E11', name: 'Bogo-Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'Bb4+'] },
  { eco: 'E12', name: "Queen's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { eco: 'E60', name: "King's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'g6'] },
  { eco: 'D80', name: 'Grünfeld Defense', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'] },
  { eco: 'A80', name: 'Dutch Defense', moves: ['d4', 'f5'] },

  // Flank openings
  { eco: 'A10', name: 'English Opening', moves: ['c4'] },
  { eco: 'A20', name: 'English Opening: Reversed Sicilian', moves: ['c4', 'e5'] },
  { eco: 'A30', name: 'English Opening: Symmetrical Variation', moves: ['c4', 'c5'] },
  { eco: 'A04', name: 'Réti Opening', moves: ['Nf3'] },
  { eco: 'A09', name: 'Réti Opening', moves: ['Nf3', 'd5', 'c4'] },
  { eco: 'A02', name: "Bird's Opening", moves: ['f4'] },
];

// Exact sequence -> opening name (ensures e.g. 1. d4 is "Queen's Pawn Game", 2. c4 is "Queen's Gambit",
// 2... dxc4 is "Queen's Gambit Accepted", 2... e6 is "Queen's Gambit Declined", 2... c6 is "Slav Defense"!)
const EXACT_OPENING_MAP = new Map<string, { eco: string; name: string }>();
// Prefix set for fast offline Book eligibility checks
const LOCAL_BOOK_PREFIX_SET = new Set<string>();

for (const entry of BUNDLED_ECO_OPENINGS) {
  const fullKey = entry.moves.join(' ');
  EXACT_OPENING_MAP.set(fullKey, { eco: entry.eco, name: entry.name });

  const acc: string[] = [];
  for (const mv of entry.moves) {
    acc.push(mv);
    LOCAL_BOOK_PREFIX_SET.add(acc.join(' '));
  }
}

/** Maximum number of plies eligible for Book classification (8 plies = 4 full moves). */
export const MAX_BOOK_PLIES = 8;

/**
 * Find the deepest exact opening/variation name matched up to the current ply.
 * Returns both the opening name (without ECO prefix) and the ply depth it matched at.
 */
export function detectOpeningNameFromHistory(
  sanHistory: string[]
): { eco?: string; name?: string; matchedPly: number } | null {
  for (let len = Math.min(sanHistory.length, 16); len >= 1; len--) {
    const hit = EXACT_OPENING_MAP.get(sanHistory.slice(0, len).join(' '));
    if (hit) {
      return {
        eco: hit.eco,
        name: formatOpeningName(hit.name),
        matchedPly: len,
      };
    }
  }
  return null;
}

export function lookupLocalOpeningBook(sanHistory: string[]): OpeningLookupResult {
  if (sanHistory.length === 0 || sanHistory.length > MAX_BOOK_PLIES) {
    return { inBook: false, source: 'none' };
  }
  const key = sanHistory.join(' ');
  if (LOCAL_BOOK_PREFIX_SET.has(key)) {
    const detected = detectOpeningNameFromHistory(sanHistory);
    return {
      inBook: true,
      eco: detected?.eco,
      name: detected?.name,
      source: 'local-eco',
    };
  }
  return { inBook: false, source: 'none' };
}

interface ExplorerCacheEntry {
  result: OpeningLookupResult;
  fetchedAt: number;
}

const explorerCache = new Map<string, ExplorerCacheEntry>();
let remoteExplorerBlockedUntil = 0;

interface LichessExplorerResponse {
  white?: number;
  draws?: number;
  black?: number;
  opening?: { eco?: string; name?: string } | null;
}

/**
 * Checks whether a position reached after `sanHistory` is established opening theory.
 * Queries Lichess Masters Opening Explorer API (CORS-enabled, free) with graceful
 * rate-limit protection and instant fallback to the bundled ECO book.
 */
export async function lookupOpeningTheory(
  fenAfter: string,
  sanHistory: string[],
  options?: { allowNetwork?: boolean; signal?: AbortSignal }
): Promise<OpeningLookupResult> {
  // Cap Book move classification at max 4 full moves (8 plies)
  if (sanHistory.length === 0 || sanHistory.length > MAX_BOOK_PLIES) {
    return { inBook: false, source: 'none' };
  }

  // Normalize FEN key (piece placement + turn + castling + ep)
  const fenKey = fenAfter.split(' ').slice(0, 4).join(' ');
  const cached = explorerCache.get(fenKey);
  if (cached) {
    return cached.result;
  }

  const localHit = lookupLocalOpeningBook(sanHistory);

  // If offline mode or recently rate-limited, return local ECO book immediately
  const allowNetwork = options?.allowNetwork !== false;
  if (!allowNetwork || Date.now() < remoteExplorerBlockedUntil || typeof fetch === 'undefined') {
    return localHit;
  }

  try {
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => controller.abort(), 2400);
    const onAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onAbort, { once: true });

    const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fenAfter)}&moves=1&topGames=0`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    globalThis.clearTimeout(timeout);
    options?.signal?.removeEventListener('abort', onAbort);

    if (res.status === 429) {
      remoteExplorerBlockedUntil = Date.now() + 60_000;
      return localHit;
    }

    if (res.ok) {
      const data = (await res.json()) as LichessExplorerResponse;
      const totalGames = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
      const isMastersBook =
        (sanHistory.length <= 6 && totalGames >= 3) ||
        (sanHistory.length <= MAX_BOOK_PLIES && totalGames >= 15);

      const cleanedRemoteName = formatOpeningName(data.opening?.name);
      const result: OpeningLookupResult = isMastersBook
        ? {
            inBook: true,
            eco: data.opening?.eco ?? localHit.eco,
            name: cleanedRemoteName ?? localHit.name,
            source: 'lichess-masters',
          }
        : localHit;

      explorerCache.set(fenKey, { result, fetchedAt: Date.now() });
      return result;
    }
  } catch {
    // Network unreachable or aborted — fall back cleanly to local ECO book
  }

  return localHit;
}
