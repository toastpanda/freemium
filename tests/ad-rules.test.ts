import { describe, expect, it } from 'vitest';
import manifest from '../public/manifest.json';
import rules from '../public/rules/ads.json';

describe('ad blocking rules', () => {
  it('only ever block, and only on Chess.com', () => {
    expect(manifest.declarative_net_request.rule_resources[0].path).toBe('rules/ads.json');
    expect(manifest.permissions).toContain('declarativeNetRequest');
    for (const rule of rules) {
      expect(rule.action.type).toBe('block');
      expect(rule.condition.initiatorDomains).toEqual(['chess.com']);
      expect(rule.condition.resourceTypes).not.toContain('main_frame');
    }
  });

  it('leave Chess.com, cookie consent, captcha and our own sources alone', () => {
    const blocked: string[] = rules.flatMap((r) => r.condition.requestDomains);
    const hit = (host: string) => blocked.some((d) => host === d || host.endsWith(`.${d}`));
    for (const host of ['www.chess.com', 'api.chess.com', 'images.chesscomfiles.com', 'cdn.cookielaw.org', 'challenges.cloudflare.com', 'www.google.com', 'lichess.org']) {
      expect(hit(host), host).toBe(false);
    }
    expect(hit('securepubads.g.doubleclick.net')).toBe(true);
    expect(blocked.every((d) => /^[a-z0-9.-]+$/.test(d))).toBe(true);
  });
});
