import { afterEach, describe, expect, it } from 'vitest';
import { ExtensionEngineClient } from '@/engine/engine-client';

function fakePort() {
  const hub = () => {
    const fns = new Set<(m?: unknown) => void>();
    return {
      addListener: (f: (m?: unknown) => void) => void fns.add(f),
      removeListener: (f: (m?: unknown) => void) => void fns.delete(f),
      fire: (m?: unknown) => [...fns].forEach((f) => f(m)),
    };
  };
  return { onMessage: hub(), onDisconnect: hub(), sent: [] as Array<{ requestId: string }>, postMessage(m: { requestId: string }) { this.sent.push(m); }, disconnect() {} };
}
const request = {
  fens: ['x'], playedMovesUci: [], depth: 16, multipv: 1, workerCount: 1, useLichessCloud: false, onProgress: () => {},
} as unknown as Parameters<ExtensionEngineClient['analyzeGame']>[0];

describe('ExtensionEngineClient', () => {
  const g = globalThis as { chrome?: unknown };
  const original = g.chrome;
  afterEach(() => {
    g.chrome = original;
  });

  it('fails the review when the worker connection drops, then reconnects for the next one', async () => {
    const ports: ReturnType<typeof fakePort>[] = [];
    g.chrome = { runtime: { connect: () => (ports.push(fakePort()), ports[ports.length - 1]) } };
    const client = new ExtensionEngineClient();
    const first = client.analyzeGame(request);
    ports[0].onDisconnect.fire();
    await expect(first).rejects.toThrow('Lost connection');

    const second = client.analyzeGame(request);
    expect(ports).toHaveLength(2);
    ports[1].onMessage.fire({ type: 'ANALYSIS_COMPLETE', requestId: ports[1].sent[0].requestId, evals: [] });
    await expect(second).resolves.toEqual([]);
  });

  it('uses different request ids in different tabs', () => {
    const ports: ReturnType<typeof fakePort>[] = [];
    g.chrome = { runtime: { connect: () => (ports.push(fakePort()), ports[ports.length - 1]) } };
    void new ExtensionEngineClient().analyzeGame(request).catch(() => {});
    void new ExtensionEngineClient().analyzeGame(request).catch(() => {});
    expect(ports[0].sent[0].requestId).not.toBe(ports[1].sent[0].requestId);
  });
});
