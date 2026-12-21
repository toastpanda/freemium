import { describe, expect, it } from 'vitest';
import { generateLocalCoachComment } from '@/coach/local-coach';
import { CLASSIFICATION_ORDER } from '@/shared/constants';
import type { MoveReview } from '@/shared/types';

function makeBaseMove(classification: MoveReview['classification']): MoveReview {
  return {
    ply: 12,
    moveNumber: 6,
    color: 'w',
    san: 'Nxf7',
    uci: 'e5f7',
    from: 'e5',
    to: 'f7',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1',
    evalBefore: { type: 'cp', value: 50 },
    evalAfter: { type: 'cp', value: 120 },
    winPercentBefore: 55,
    winPercentAfter: 61,
    winPercentLoss: 0,
    accuracy: 99,
    classification,
    bestMoveUci: 'd2d4',
    bestMoveSan: 'd4',
    bestLineUci: ['d2d4', 'd7d5'],
    bestLineSan: ['d4', 'd5'],
    opening: { eco: 'C50', name: 'Italian Game' },
    phase: 'middlegame',
    motifs: [{ kind: 'sacrifice', summary: 'sacrifices the knight for tactical initiative' }],
    localCoachHeadline: '',
    localCoachComment: '',
  };
}

describe('local-coach', () => {
  it('produces readable headline and commentary for all 10 classifications', () => {
    for (const cls of CLASSIFICATION_ORDER) {
      const move = makeBaseMove(cls);
      const { headline, comment } = generateLocalCoachComment(move);
      expect(headline.length).toBeGreaterThan(4);
      expect(comment.length).toBeGreaterThan(10);
    }
  });
});

describe('local-coach wording', () => {
  it('never repeats the best move inside its own continuation', () => {
    const comments = (['mistake', 'blunder', 'inaccuracy'] as const).map(
      (cls) =>
        generateLocalCoachComment({ ...makeBaseMove(cls), bestMoveSan: 'Ng3', bestMoveUci: '', bestLineUci: [], bestLineSan: ['Ng3', 'Rf2', 'g5'], motifs: [] })
          .comment,
    );
    for (const c of comments) expect(c).not.toMatch(/continuing Ng3/);
    expect(comments.some((c) => c.includes('Ng3 (continuing Rf2 g5)'))).toBe(true);
  });
});
