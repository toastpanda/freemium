import { describe, expect, it } from 'vitest';
import { decodeTcn, decodeTcnToPgn } from '@/chesscom/tcn-decoder';

describe('tcn-decoder', () => {
  it('decodes standard Chess.com opening moves (1. e4 e5 2. Nf3 Nc6)', () => {
    // e2(12)=m, e4(28)=C | e7(52)=0, e5(36)=K | g1(6)=g, f3(21)=v | b8(57)=5, c6(42)=Q
    const { sans } = decodeTcnToPgn('mC0Kgv5Q');
    expect(sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('decodes pawn promotion to queen and knight', () => {
    // a7(48)=W, straight queen promo (~ = index 65) -> a7a8q
    const qPromo = decodeTcn('W~');
    expect(qPromo).toEqual([{ from: 'a7', to: 'a8', promotion: 'q' }]);

    // b7(49)=X, capture-left knight promo (( = index 67) -> b7a8n
    const nPromo = decodeTcn('X(');
    expect(nPromo).toEqual([{ from: 'b7', to: 'a8', promotion: 'n' }]);

    const { sans } = decodeTcnToPgn('W~', undefined, '4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(sans).toEqual(['a8=Q+']);
  });

  it('throws cleanly on malformed TCN', () => {
    expect(() => decodeTcn('??')).not.toThrow(); // valid indices 63,63 (h8h8) at raw decode
    expect(() => decodeTcnToPgn('??')).toThrow(); // illegal chess move caught by chess.js
  });
});
