import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluatePositionRemote } from '@/engine/remote-engine';

const SAMPLE_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

describe('remote-engine', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when disabled or URL invalid', async () => {
    expect(
      await evaluatePositionRemote(SAMPLE_FEN, 14, 2, {
        enabled: false,
        preset: 'custom',
        url: 'http://localhost:8080/analyze',
        apiKey: '',
      }),
    ).toBeNull();

    expect(
      await evaluatePositionRemote(SAMPLE_FEN, 14, 2, {
        enabled: true,
        preset: 'custom',
        url: 'not-a-url',
        apiKey: '',
      }),
    ).toBeNull();
  });

  it('parses stockfish.online responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          evaluation: 0.24,
          mate: null,
          bestmove: 'bestmove g8f6 ponder d2d3',
          continuation: 'g8f6 d2d3 f8c5',
        }),
      }),
    );

    const res = await evaluatePositionRemote(SAMPLE_FEN, 16, 2, {
      enabled: true,
      preset: 'stockfish-online',
      url: '',
      apiKey: '',
    });

    expect(res).not.toBeNull();
    expect(res?.depth).toBe(15);
    expect(res?.lines[0].score).toEqual({ type: 'cp', value: 24 });
    expect(res?.lines[0].pvUci).toEqual(['g8f6', 'd2d3', 'f8c5']);
    expect(res?.lines[0].pvSan[0]).toBe('Nf6');
  });

  it('parses custom MultiPV lines and chess-api flat format', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          depth: 18,
          lines: [
            { multipv: 1, cp: 15, pv: ['g8f6', 'd2d3'] },
            { multipv: 2, cp: 22, pv: 'f8c5 d2d3' },
          ],
        }),
      }),
    );

    const custom = await evaluatePositionRemote(SAMPLE_FEN, 18, 2, {
      enabled: true,
      preset: 'custom',
      url: 'http://localhost:8080/analyze',
      apiKey: 'secret',
    });

    expect(custom?.lines).toHaveLength(2);
    expect(custom?.lines[0].pvSan[0]).toBe('Nf6');
    expect(custom?.lines[1].pvSan[0]).toBe('Bc5');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          depth: 17,
          eval: -0.3,
          move: 'g8f6',
          continuationArr: ['g8f6', 'd2d3'],
        }),
      }),
    );

    const chessApi = await evaluatePositionRemote(SAMPLE_FEN, 17, 1, {
      enabled: true,
      preset: 'chess-api',
      url: '',
      apiKey: '',
    });
    expect(chessApi?.lines[0].score).toEqual({ type: 'cp', value: -30 });
    expect(chessApi?.lines[0].pvUci).toEqual(['g8f6', 'd2d3']);
  });

  it('gracefully returns null on HTTP error or network rejection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    expect(
      await evaluatePositionRemote(SAMPLE_FEN, 14, 1, {
        enabled: true,
        preset: 'stockfish-online',
        url: '',
        apiKey: '',
      }),
    ).toBeNull();

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(
      await evaluatePositionRemote(SAMPLE_FEN, 14, 1, {
        enabled: true,
        preset: 'chess-api',
        url: '',
        apiKey: '',
      }),
    ).toBeNull();
  });
});
