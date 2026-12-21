import { afterEach, describe, expect, it, vi } from 'vitest';
import { expressionForClassification, resolveCoachAssetUrl } from '@/ui/assets/coach-avatar';
import { detectChessComHeadingFont } from '@/chesscom/theme-detector';

describe('coach-avatar helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps every move classification to the expected coach expression', () => {
    expect(expressionForClassification('brilliant')).toBe('excited');
    expect(expressionForClassification('great')).toBe('excited');
    expect(expressionForClassification('best')).toBe('happy');
    expect(expressionForClassification('excellent')).toBe('happy');
    expect(expressionForClassification('good')).toBe('happy');
    expect(expressionForClassification('book')).toBe('reading');
    expect(expressionForClassification('inaccuracy')).toBe('concerned');
    expect(expressionForClassification('mistake')).toBe('concerned');
    expect(expressionForClassification('miss')).toBe('shocked');
    expect(expressionForClassification('blunder')).toBe('shocked');
    expect(expressionForClassification(null)).toBe('neutral');
    expect(expressionForClassification(undefined)).toBe('neutral');
  });

  it('resolves relative URLs outside extension contexts and uses chrome.runtime.getURL when available', () => {
    expect(resolveCoachAssetUrl('happy-112.webp')).toBe('./coach/happy-112.webp');

    vi.stubGlobal('chrome', {
      runtime: {
        getURL: (p: string) => `chrome-extension://abc123/${p}`,
      },
    });
    expect(resolveCoachAssetUrl('happy-112.webp')).toBe(
      'chrome-extension://abc123/coach/happy-112.webp',
    );
  });
});

describe('detectChessComHeadingFont', () => {
  it('prefers loaded Chess Sans and falls back to Montserrat', () => {
    const docChessSans = {
      fonts: [
        { family: '"Montserrat"', status: 'loaded' },
        { family: '"Chess Sans"', status: 'loaded' },
      ],
      querySelector: () => null,
    } as unknown as Document;
    expect(detectChessComHeadingFont(docChessSans)).toBe('Chess Sans');

    const docMontserrat = {
      fonts: [{ family: '"Montserrat"', status: 'loaded' }],
      querySelector: () => null,
    } as unknown as Document;
    expect(detectChessComHeadingFont(docMontserrat)).toBe('Montserrat');

    const docNone = {
      fonts: [{ family: '"Arial"', status: 'loaded' }],
      querySelector: () => null,
    } as unknown as Document;
    expect(detectChessComHeadingFont(docNone)).toBeUndefined();
  });
});
