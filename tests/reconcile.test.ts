import { describe, expect, it } from 'vitest';
import { reconcileEvals } from '@/analysis/reconcile';
import { decidedness } from '@/analysis/review-builder';
import type { EvalScore, PositionEval } from '@/shared/types';

const W = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
const B = '4k3/8/8/8/8/8/8/4K1R1 b - - 1 1';
const cp = (value: number): EvalScore => ({ type: 'cp', value });
const ev = (fen: string, lines: Array<[string, EvalScore]>, source: PositionEval['source'] = 'stockfish'): PositionEval => ({
  fen,
  depth: 16,
  source,
  lines: lines.map(([uci, score], i) => ({ multipv: i + 1, depth: 16, score, pvUci: [uci], pvSan: [] })),
});

describe('reconcileEvals', () => {
  it("never leaves the engine's own best move looking like a blunder", () => {
    const [before] = reconcileEvals(
      [ev(W, [['h1g1', cp(300)], ['h1h7', cp(50)]]), ev(B, [['e8e7', cp(0)]])],
      ['h1g1'],
    );
    expect(before.lines[0].pvUci[0]).toBe('h1h7');
    expect(before.lines[1].pvUci[0]).toBe('h1g1');
  });

  it('promotes a played move that turned out better than the "best" one', () => {
    const [before] = reconcileEvals(
      [ev(W, [['h1h7', cp(50)]]), ev(B, [['e8e7', { type: 'mate', value: 3 }]])],
      ['h1g1'],
    );
    expect(before.lines[0].pvUci[0]).toBe('h1g1');
    expect(before.lines[0].score).toEqual({ type: 'mate', value: 4 });
  });

  it('leaves agreeing evaluations and deeper cloud results alone', () => {
    const agree = [ev(W, [['h1g1', cp(50)]]), ev(B, [['e8e7', cp(45)]])];
    expect(reconcileEvals(agree, ['h1g1'])[0]).toBe(agree[0]);
    const cloud = [ev(W, [['h1g1', cp(300)]], 'lichess-cloud'), ev(B, [['e8e7', cp(0)]])];
    expect(reconcileEvals(cloud, ['h1g1'])[0]).toBe(cloud[0]);
  });
});

describe('decidedness', () => {
  it('fades in smoothly, with no jump, and treats both sides alike', () => {
    expect(decidedness(50)).toBe(0);
    expect(decidedness(80)).toBe(0);
    expect(decidedness(96)).toBe(1);
    for (let w = 50; w < 100; w += 0.5) {
      const step = decidedness(w + 0.5) - decidedness(w);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.08);
      expect(decidedness(100 - w)).toBeCloseTo(decidedness(w));
    }
  });
});
