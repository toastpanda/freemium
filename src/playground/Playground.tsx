import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { DirectWorkerEngineClient } from '@/engine/engine-client';
import type { ExtractedGame } from '@/shared/types';
import { PuzzleSource } from '@/puzzles/source';
import { PuzzleWorkspace } from '@/ui/PuzzleWorkspace';
import { ReviewWorkspace } from '@/ui/ReviewWorkspace';
import { Icon } from '@/ui/components/Icons';

const SAMPLE_GAMES: ExtractedGame[] = [
  {
    id: 'opera-game-1858',
    white: { username: 'Paul Morphy', rating: 2700, title: 'GM', color: 'w' },
    black: { username: 'Duke Karl / Count Isouard', rating: 1950, color: 'b' },
    result: '1-0',
    timeControl: 'Classical',
    date: '1858.11.02',
    userColor: 'w',
    isFinished: true,
    source: 'manual',
    pgn: `[Event "Opera Game"]
[Site "Paris"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: 'club-blunder-demo',
    white: { username: 'AlexClub', rating: 1240, color: 'w' },
    black: { username: 'SamRapid', rating: 1265, color: 'b' },
    result: '1-0',
    timeControl: '600',
    date: '2026.12.20',
    userColor: 'w',
    isFinished: true,
    source: 'manual',
    pgn: `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.20"]
[White "AlexClub"]
[Black "SamRapid"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. bxc3 d5 10. Ba3 dxc4 11. Re1 f5 12. Nd2 Kf7 13. Nxe4 fxe4 14. Rxe4 Re8 15. Qf3+ Qf6 16. Rf4 1-0`,
  },
  {
    id: 'italian-miniature',
    white: { username: 'WhitePlayer', rating: 1580, color: 'w' },
    black: { username: 'BlackPlayer', rating: 1605, color: 'b' },
    result: '0-1',
    timeControl: '300',
    date: '2026.12.19',
    userColor: 'b',
    isFinished: true,
    source: 'manual',
    pgn: `[Event "Blitz"]
[White "WhitePlayer"]
[Black "BlackPlayer"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 Bc5 5. Nxf7 Bxf2+ 6. Kxf2 Nxe4+ 7. Kg1 Qh4 8. g3 Nxg3 9. hxg3 Qxg3+ 10. Kf1 Rf8 11. Qh5 d5 12. Bxd5 Bg4 13. Qh2 Rxf7+ 14. Bxf7+ Kxf7 15. Qxg3 0-1`,
  },
];

function hashPgn(pgn: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < pgn.length; i++) {
    hash ^= pgn.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function parseCustomPgn(pgn: string): ExtractedGame | null {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    if (chess.history().length === 0) return null;
    const h = chess.getHeaders();
    const known = (v: string | undefined) => (v && !/^\?+$/.test(v) ? v : undefined);
    const res =
      h.Result === '1-0' || h.Result === '0-1' || h.Result === '1/2-1/2'
        ? h.Result
        : '*';
    return {
      id: `custom-${hashPgn(pgn)}`,
      pgn,
      white: {
        username: known(h.White) || 'White',
        rating: Number(h.WhiteElo) || undefined,
        color: 'w',
      },
      black: {
        username: known(h.Black) || 'Black',
        rating: Number(h.BlackElo) || undefined,
        color: 'b',
      },
      result: res,
      timeControl: h.TimeControl,
      date: h.Date,
      userColor: 'w',
      isFinished: true,
      source: 'manual',
    };
  } catch {
    return null;
  }
}

export const Playground: React.FC = () => {
  const [selectedGame, setSelectedGame] = useState<ExtractedGame>(SAMPLE_GAMES[0]);
  const [pgnInput, setPgnInput] = useState('');
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<'games' | 'pgn' | null>(null);
  const [puzzles, setPuzzles] = useState(() => window.location.hash === '#puzzles');
  const puzzleSource = useMemo(() => new PuzzleSource(), []);

  const engineClient = useMemo(() => new DirectWorkerEngineClient(), []);

  useEffect(() => {
    return () => {
      engineClient.dispose();
    };
  }, [engineClient]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const handleLoadCustom = () => {
    const parsed = parseCustomPgn(pgnInput.trim());
    if (!parsed) {
      setPgnError("That PGN couldn't be read. Paste a standard PGN with at least one move.");
      return;
    }
    setPgnError(null);
    setSelectedGame(parsed);
    setPuzzles(false);
    setDrawer(null);
  };

  const toggle = (which: 'games' | 'pgn') => setDrawer((d) => (d === which ? null : which));

  return (
    <div className="or-root or-playground">
      <nav className="or-rail" aria-label="Playground">
        <div className="or-rail-logo" title="OpenReview playground">
          <Icon name="review" size={26} />
        </div>
        <button
          type="button"
          className={`or-rail-item${drawer === 'games' ? ' is-active' : ''}`}
          onClick={() => toggle('games')}
          aria-expanded={drawer === 'games'}
        >
          <Icon name="games" size={24} />
          <span>Games</span>
        </button>
        <button
          type="button"
          className={`or-rail-item${drawer === 'pgn' ? ' is-active' : ''}`}
          onClick={() => toggle('pgn')}
          aria-expanded={drawer === 'pgn'}
        >
          <Icon name="paste" size={24} />
          <span>PGN</span>
        </button>
        <button
          type="button"
          className={`or-rail-item${puzzles ? ' is-active' : ''}`}
          onClick={() => {
            setDrawer(null);
            setPuzzles((v) => !v);
          }}
          aria-pressed={puzzles}
        >
          <Icon name="bulb" size={24} />
          <span>Puzzles</span>
        </button>
      </nav>

      {drawer && (
        <>
          <div className="or-drawer-scrim" onClick={() => setDrawer(null)} />
          <aside className="or-drawer" aria-label={drawer === 'games' ? 'Sample games' : 'Paste a PGN'}>
            {drawer === 'games' ? (
              <>
                <h2 className="or-drawer-title">Sample games</h2>
                <div className="or-drawer-list">
                  {SAMPLE_GAMES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`or-game-item${selectedGame.id === g.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setSelectedGame(g);
                        setPuzzles(false);
                        setDrawer(null);
                      }}
                    >
                      <span className="or-game-players">
                        <span className="or-game-dot is-white" />
                        {g.white.username}
                        {g.white.rating ? <em>({g.white.rating})</em> : null}
                      </span>
                      <span className="or-game-players">
                        <span className="or-game-dot is-black" />
                        {g.black.username}
                        {g.black.rating ? <em>({g.black.rating})</em> : null}
                      </span>
                      <span className="or-game-result">{g.result}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2 className="or-drawer-title">Review any game</h2>
                <p className="or-drawer-text">Paste a PGN from any site. Headers are optional.</p>
                <textarea
                  className="or-pgn-input"
                  rows={10}
                  placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 …"
                  value={pgnInput}
                  onChange={(e) => {
                    setPgnInput(e.target.value);
                    if (pgnError) setPgnError(null);
                  }}
                  autoFocus
                />
                {pgnError && <div className="or-drawer-error">{pgnError}</div>}
                <button
                  type="button"
                  className="or-btn-primary"
                  disabled={!pgnInput.trim()}
                  onClick={handleLoadCustom}
                >
                  Review this game
                </button>
              </>
            )}
          </aside>
        </>
      )}

      <main className="or-playground-main">
        {puzzles ? (
          <PuzzleWorkspace
            engineClient={engineClient}
            source={puzzleSource}
            detectedBoardTheme="green"
            mode="playground"
          />
        ) : (
          <ReviewWorkspace
            key={selectedGame.id}
            game={selectedGame}
            engineClient={engineClient}
            detectedBoardTheme="green"
            mode="playground"
          />
        )}
      </main>
    </div>
  );
};
