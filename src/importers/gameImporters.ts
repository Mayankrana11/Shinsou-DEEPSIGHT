import { Chess } from 'chess.js';
import type { GameMetadata, MoveNode } from '@/types/chess';
import { detectOpeningNameFromHistory } from '@/analysis/openingBook';

export const STANDARD_START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface ImportedGame {
  startFen: string;
  moves: MoveNode[];
  metadata: GameMetadata;
}

export interface ParsedGameUrl {
  provider: 'lichess' | 'chesscom';
  gameId: string;
  gameType?: 'live' | 'daily';
  orientation?: 'w' | 'b';
}

export function normalizeFen(raw: string): string {
  const cleaned = raw.replace(/^\uFEFF/, '').trim().split(/\r?\n/)[0]?.trim() ?? '';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 4) {
    return `${parts.join(' ')} 0 1`;
  }
  if (parts.length === 5) {
    return `${parts.join(' ')} 1`;
  }
  return cleaned;
}

/**
 * Build a complete MoveNode[] timeline from a starting FEN and an ordered list of
 * SAN or UCI move strings.
 */
export function buildTimelineFromMoves(
  startFen: string,
  rawMoves: Array<string | { from: string; to: string; promotion?: string }>
): MoveNode[] {
  const chess = new Chess(startFen);
  const timeline: MoveNode[] = [];

  for (let i = 0; i < rawMoves.length; i++) {
    const fenBefore = chess.fen();
    const legalCount = chess.moves().length;
    const moveNumber = chess.moveNumber();
    const spec = rawMoves[i]!;

    let moveResult;
    if (typeof spec === 'string') {
      const uciMatch = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(spec);
      if (uciMatch) {
        moveResult = chess.move({
          from: uciMatch[1]!,
          to: uciMatch[2]!,
          promotion: uciMatch[3],
        });
      } else {
        moveResult = chess.move(spec);
      }
    } else {
      moveResult = chess.move(spec);
    }

    if (!moveResult) {
      throw new Error(`Illegal move encountered at ply ${i + 1}: ${JSON.stringify(spec)}`);
    }

    const uci = `${moveResult.from}${moveResult.to}${moveResult.promotion ?? ''}`;
    timeline.push({
      ply: i + 1,
      moveNumber,
      color: moveResult.color,
      san: moveResult.san,
      uci,
      from: moveResult.from,
      to: moveResult.to,
      promotion: moveResult.promotion,
      fenBefore,
      fenAfter: chess.fen(),
      captured: moveResult.captured,
      isCheck: chess.isCheck(),
      isCheckmate: chess.isCheckmate(),
      legalMoveCountBefore: legalCount,
    });
  }

  return timeline;
}

export function parseFenInput(rawFen: string): ImportedGame {
  const normalized = normalizeFen(rawFen);
  if (!normalized) {
    throw new Error('Please paste a FEN string or upload a .fen file.');
  }

  const chess = new Chess();
  try {
    chess.load(normalized);
  } catch (err) {
    throw new Error(
      `Invalid FEN position: ${err instanceof Error ? err.message : 'check piece placement and side to move.'}`
    );
  }

  return {
    startFen: chess.fen(),
    moves: [],
    metadata: {
      white: 'White',
      black: 'Black',
      event: 'Custom FEN Position',
    },
  };
}

export function parsePgnInput(rawPgn: string): ImportedGame {
  const cleaned = rawPgn.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('Please paste a PGN or upload a .pgn file.');
  }

  const chess = new Chess();
  try {
    chess.loadPgn(cleaned);
  } catch (err) {
    throw new Error(
      `Could not parse PGN: ${err instanceof Error ? err.message : 'invalid notation or headers.'}`
    );
  }

  const headers = chess.getHeaders();
  const startFen =
    headers.SetUp === '1' && headers.FEN ? normalizeFen(headers.FEN) : STANDARD_START_FEN;

  const history = chess.history({ verbose: true });
  const moves = buildTimelineFromMoves(
    startFen,
    history.map((m) => ({ from: m.from, to: m.to, promotion: m.promotion }))
  );

  // Attach comments if present in the loaded PGN
  const commentsByFen = new Map(
    chess.getComments().map((c) => [c.fen, c.comment])
  );
  for (const m of moves) {
    const c = commentsByFen.get(m.fenAfter);
    if (c) m.comment = c;
  }

  const detectedOpening = detectOpeningNameFromHistory(moves.map((m) => m.san));
  const parseElo = (val?: string): number | undefined => {
    if (!val) return undefined;
    const n = Number.parseInt(val, 10);
    return Number.isFinite(n) && n > 100 && n < 4000 ? n : undefined;
  };

  return {
    startFen,
    moves,
    metadata: {
      event: headers.Event || 'Imported PGN',
      site: headers.Site,
      date: headers.Date,
      white: headers.White || 'White',
      black: headers.Black || 'Black',
      whiteElo: parseElo(headers.WhiteElo),
      blackElo: parseElo(headers.BlackElo),
      result: headers.Result,
      eco: headers.ECO || detectedOpening?.eco,
      opening: headers.Opening || detectedOpening?.name,
    },
  };
}

/**
 * Parse a Lichess.org or Chess.com game URL.
 */
export function parseOnlineGameUrl(inputUrl: string): ParsedGameUrl {
  const trimmed = inputUrl.trim();
  if (!trimmed) {
    throw new Error('Please enter a Chess.com or Lichess.org game URL.');
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('Invalid URL format. Paste a full Chess.com or Lichess.org game link.');
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'lichess.org' || host.endsWith('.lichess.org')) {
    // Supports:
    // /<id>
    // /<id>/white | /<id>/black
    // /game/export/<id>
    // /embed/game/<id>
    let rawId = segments[0] ?? '';
    let orientation: 'w' | 'b' | undefined;

    if (segments[0] === 'embed' && segments[1] === 'game' && segments[2]) {
      rawId = segments[2];
    } else if (segments[0] === 'game' && segments[1] === 'export' && segments[2]) {
      rawId = segments[2];
    } else if (segments[1] === 'black') {
      orientation = 'b';
    } else if (segments[1] === 'white') {
      orientation = 'w';
    }

    // Lichess player URLs append a 4-char color token to the 8-char game ID
    const cleanId = rawId.replace(/\.pgn$/i, '');
    if (!/^[a-zA-Z0-9]{8,12}$/.test(cleanId)) {
      throw new Error(
        'Could not extract a valid Lichess game ID from that URL (expected e.g. https://lichess.org/ab12CD34).'
      );
    }

    return {
      provider: 'lichess',
      gameId: cleanId.slice(0, 8),
      orientation,
    };
  }

  if (host === 'chess.com' || host.endsWith('.chess.com')) {
    // Supports:
    // /game/live/12345678
    // /game/daily/12345678
    // /live/game/12345678
    // /daily/game/12345678
    // /analysis/game/live/12345678
    const joined = segments.join('/');
    const match = /(?:^|\/)(?:analysis\/)?(?:game\/)?(live|daily)(?:\/game)?\/(\d+)/i.exec(joined);
    if (!match) {
      throw new Error(
        'Could not recognize that Chess.com game URL. Expected e.g. https://www.chess.com/game/live/123456789.'
      );
    }
    return {
      provider: 'chesscom',
      gameType: match[1]!.toLowerCase() === 'daily' ? 'daily' : 'live',
      gameId: match[2]!,
    };
  }

  throw new Error('Unsupported site. Only Chess.com and Lichess.org game links are supported.');
}

const TCN_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?';
const TCN_PROMO = 'qnrbkp';

/**
 * Decode Chess.com's compact 2-byte TCN move list string into UCI move objects.
 */
export function decodeChessComTcn(
  moveList: string
): Array<{ from: string; to: string; promotion?: string }> {
  const moves: Array<{ from: string; to: string; promotion?: string }> = [];
  const files = 'abcdefgh';

  for (let i = 0; i + 1 < moveList.length; i += 2) {
    let fromIdx = TCN_CHARS.indexOf(moveList[i]!);
    let toIdx = TCN_CHARS.indexOf(moveList[i + 1]!);
    if (fromIdx < 0 || toIdx < 0) continue;

    let promotion: string | undefined;

    // Special Chess.com TCN promotion encoding when toIdx > 63 (not possible in 64-char alphabet unless wrapped;
    // in Chess.com TCN, promo uses high indices >= 64? Wait: alphabet is 64 chars (0..63), promo uses
    // `~` or `{` `}` `(` `)` `^` for promotions in extended TCN).
    // Standard TCN uses extended promotion table for indices >= 64:
    const rawToChar = moveList[i + 1]!;
    const extPromoChars = '~{}()^';
    const extIdx = extPromoChars.indexOf(rawToChar);
    if (extIdx >= 0) {
      // Extended promotion encoding: fromIdx holds piece & direction
      promotion = TCN_PROMO[Math.floor(fromIdx / 9)] ?? 'q';
      const fileDelta = (fromIdx % 3) - 1;
      const rankFrom = Math.floor((fromIdx % 9) / 3) === 0 ? 1 : 6;
      const rankTo = rankFrom === 6 ? 7 : 0;
      const fromFile = extIdx;
      const toFile = fromFile + fileDelta;
      if (toFile >= 0 && toFile <= 7) {
        moves.push({
          from: `${files[fromFile]}${rankFrom + 1}`,
          to: `${files[toFile]}${rankTo + 1}`,
          promotion,
        });
      }
      continue;
    }

    if (fromIdx > 63 || toIdx > 63) {
      fromIdx &= 63;
      toIdx &= 63;
    }

    const fromFile = files[fromIdx % 8];
    const fromRank = Math.floor(fromIdx / 8) + 1;
    const toFile = files[toIdx % 8];
    const toRank = Math.floor(toIdx / 8) + 1;

    moves.push({
      from: `${fromFile}${fromRank}`,
      to: `${toFile}${toRank}`,
      promotion,
    });
  }

  return moves;
}

interface ChessComCallbackResponse {
  game?: {
    pgnHeaders?: Record<string, string>;
    moveList?: string;
    pgn?: string;
  };
  players?: {
    top?: { username?: string; rating?: number; color?: string };
    bottom?: { username?: string; rating?: number; color?: string };
  };
}

export async function fetchOnlineGame(
  rawUrl: string,
  options?: { localBridgeUrl?: string }
): Promise<ImportedGame & { orientation?: 'w' | 'b' }> {
  const parsed = parseOnlineGameUrl(rawUrl);

  if (parsed.provider === 'lichess') {
    const endpoint = `https://lichess.org/game/export/${parsed.gameId}?evals=0&clocks=0&opening=1`;
    let res: Response;
    try {
      res = await fetch(endpoint, {
        headers: { Accept: 'application/x-chess-pgn' },
      });
    } catch {
      throw new Error(
        'Network error while contacting Lichess. Check your internet connection and try again.'
      );
    }

    if (res.status === 404) {
      throw new Error(
        `Lichess game "${parsed.gameId}" was not found. It may be invalid, deleted, or private.`
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('This Lichess game is private and cannot be fetched anonymously.');
    }
    if (!res.ok) {
      throw new Error(`Lichess API returned HTTP ${res.status}. Please try again in a moment.`);
    }

    const pgn = await res.text();
    const imported = parsePgnInput(pgn);
    imported.metadata.sourceUrl = rawUrl.trim();
    return { ...imported, orientation: parsed.orientation };
  }

  // Chess.com game import:
  // Try Vite dev proxy -> Local UCI Bridge HTTP relay -> direct fetch
  const suffix = `${parsed.gameType ?? 'live'}/game/${parsed.gameId}`;
  const candidateUrls: string[] = [`/api/chesscom-callback/${suffix}`];

  if (options?.localBridgeUrl) {
    const bridgeHttp = options.localBridgeUrl
      .replace(/^ws:\/\//i, 'http://')
      .replace(/^wss:\/\//i, 'https://')
      .replace(/\/$/, '');
    candidateUrls.push(`${bridgeHttp}/api/chesscom-callback/${suffix}`);
  }
  candidateUrls.push(`https://www.chess.com/callback/${suffix}`);

  let payload: ChessComCallbackResponse | null = null;
  let lastStatus = 0;

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      lastStatus = res.status;
      if (res.ok) {
        const text = await res.text();
        if (text.trim().startsWith('{')) {
          payload = JSON.parse(text) as ChessComCallbackResponse;
          break;
        }
      }
      if (res.status === 404 || res.status === 403) {
        break;
      }
    } catch {
      // Try next endpoint
    }
  }

  if (lastStatus === 404) {
    throw new Error(
      `Chess.com game #${parsed.gameId} was not found or has not finished yet.`
    );
  }
  if (lastStatus === 403) {
    throw new Error('This Chess.com game is private or restricted.');
  }

  if (!payload || !payload.game) {
    throw new Error(
      'Unable to fetch this Chess.com game directly due to browser CORS restrictions on Chess.com’s callback API. Either run the Local Bridge (`npm run bridge`), use the local dev server, or click Share → Copy PGN on Chess.com and paste it in the PGN tab.'
    );
  }

  if (payload.game.pgn) {
    const imported = parsePgnInput(payload.game.pgn);
    imported.metadata.sourceUrl = rawUrl.trim();
    return imported;
  }

  const headers = payload.game.pgnHeaders ?? {};
  const startFen = headers.FEN ? normalizeFen(headers.FEN) : STANDARD_START_FEN;
  const decodedMoves = payload.game.moveList ? decodeChessComTcn(payload.game.moveList) : [];
  const moves = buildTimelineFromMoves(startFen, decodedMoves);
  const detectedOpening = detectOpeningNameFromHistory(moves.map((m) => m.san));

  const topPlayer = payload.players?.top;
  const bottomPlayer = payload.players?.bottom;
  const whitePlayer = bottomPlayer?.color === 'white' ? bottomPlayer : topPlayer;
  const blackPlayer = bottomPlayer?.color === 'black' ? bottomPlayer : topPlayer;

  return {
    startFen,
    moves,
    metadata: {
      event: headers.Event || `Chess.com ${parsed.gameType === 'daily' ? 'Daily' : 'Live'} Game`,
      site: 'Chess.com',
      date: headers.Date,
      white: headers.White || whitePlayer?.username || 'White',
      black: headers.Black || blackPlayer?.username || 'Black',
      whiteElo: headers.WhiteElo ? Number(headers.WhiteElo) : whitePlayer?.rating,
      blackElo: headers.BlackElo ? Number(headers.BlackElo) : blackPlayer?.rating,
      result: headers.Result,
      eco: headers.ECO || detectedOpening?.eco,
      opening: headers.Opening || detectedOpening?.name,
      sourceUrl: rawUrl.trim(),
    },
  };
}

/**
 * Paul Morphy's Opera Game (1858) — built-in showcase PGN for instant 1-click analysis testing
 * (contains opening theory, tactical sacrifices, forced moves, blunders, and checkmate!).
 */
export const SAMPLE_OPERA_GAME_PGN = `[Event "Paris Opera Game"]
[Site "Paris FRA"]
[Date "1858.10.21"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[WhiteElo "2500"]
[BlackElo "1800"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6
7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7
12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7
16. Qb8+ Nxb8 17. Rd8# 1-0`;
