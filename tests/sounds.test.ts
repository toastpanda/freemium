import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import { migrate } from '@/storage/settings';
import { CHESSCOM_SOUND_BASE, detectSoundBase, pickSoundForSan } from '@/ui/audio/sound';

// Recorded from chess.com stepping through live game 188603346288 (Dec 2026).
const SANS =
  'e4 d5 e5 Nf6 d4 Bg4 f3 Bf5 Nc3 e6 Bd3 Bxd3 Qxd3 Nfd7 f4 c5 Nf3 Nc6 dxc5 Bxc5 Be3 Rc8 Bxc5 Nxc5 Qd2 d4 Ne2 d3 Nc3 Nb4 O-O dxc2 Qxd8+ Rxd8 Rac1 Ncd3 Rce1 Nxe1 Rxe1 Nd3 Ne2 Nxe1 Nc1 Nxf3+ gxf3 Rd1+ Kg2 Rxc1 Kg3 Rd1 Kg4 c1=Q Kg5 h5 h4 Rg1#';
const HEARD =
  'move move move move move move move move move move move capture capture move move move move move capture capture move move capture capture move move move move move move castle capture check capture move move move capture capture move move capture move check capture check move capture move move move promote move move move check';

describe('sounds match Chess.com', () => {
  it('plays the same file for every move of a recorded game', () => {
    expect(SANS.split(' ').map(pickSoundForSan)).toEqual(HEARD.split(' '));
  });

  it("follows the page's sound theme, else the default one", () => {
    const base = 'https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/';
    expect(detectSoundBase([`${base}nature/capture.mp3`, 'https://x.test/a.js'])).toBe(`${base}nature/`);
    expect(detectSoundBase([])).toBe(CHESSCOM_SOUND_BASE);
    expect(detectSoundBase(['https://evil.test/chess-themes/sounds/_MP3_/x/capture.mp3'])).toBe(CHESSCOM_SOUND_BASE);
  });

  it("starts at Chess.com's level, keeps a chosen volume, and lifts only the old default", () => {
    expect(migrate(undefined).soundVolume).toBe(1);
    expect(migrate({ soundVolume: 0.7 }).soundVolume).toBe(1);
    expect(migrate({ soundVolume: 0.4 }).soundVolume).toBe(0.4);
    expect(migrate({ soundVolume: 0.7, settingsRev: DEFAULT_SETTINGS.settingsRev }).soundVolume).toBe(0.7);
  });
});
