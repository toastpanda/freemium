/**
 * Freemium sounds: Chess.com's own files (see "Chess.com's own sounds" below), with this synthesized set as fallback.
 *
 * Signal chain:  voice → per-voice gain → master gain (user volume) → tanh soft-clipper → destination
 * (A stateless waveshaper instead of a DynamicsCompressor: the compressor starts unsettled, which made
 * the first sound of a session ~10 dB quieter than the rest.)
 *
 * Every board sound is built from three layers so it reads as "wood on wood" rather than a beep:
 *   1. transient  – a 1–3 ms band-passed noise click (the contact of the piece base)
 *   2. body       – a short sine with a fast downward pitch sweep (the thud of the board)
 *   3. resonance  – a couple of damped modal partials (the hollow ring of the wood)
 *
 * Classification cues are deliberately quiet and short, sitting underneath the move sound.
 */

export type ChessSoundType =
  | 'move'
  | 'moveOpponent'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'gameEnd'
  | 'gameStart'
  | 'notify'
  | 'brilliant'
  | 'great'
  | 'mistake'
  | 'blunder'
  | 'tricky'
  | 'retryCorrect'
  | 'retryWrong'
  | 'skillHighlight'
  | 'skillProgress'
  | 'skillMastery'
  | 'skillUnlocked'
  | 'takeaway'
  | 'scrubTick';

type Ctx = BaseAudioContext;

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
/** Output bus per context (live context → master gain; offline renders → their own chain). */
const outputs = new WeakMap<Ctx, AudioNode>();
let noiseBuffer: AudioBuffer | null = null;
let masterVolume = 1;
let lastScrubAt = 0;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx({ latencyHint: 'interactive' });
    masterGain = buildBus(audioCtx, masterVolume);
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

let softClipCurve: Float32Array<ArrayBuffer> | null = null;

/** master gain → tanh soft clip → destination. Registers the gain as the context's output bus. */
function buildBus(ctx: Ctx, volume: number): GainNode {
  if (!softClipCurve) {
    const n = 2048;
    softClipCurve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      softClipCurve[i] = Math.tanh(x * 1.5) / Math.tanh(1.5);
    }
  }
  const gain = ctx.createGain();
  gain.gain.value = volumeToGain(volume);
  const shaper = ctx.createWaveShaper();
  shaper.curve = softClipCurve;
  shaper.oversample = '2x';
  gain.connect(shaper);
  shaper.connect(ctx.destination);
  outputs.set(ctx, gain);
  return gain;
}

/** Perceptual (squared) volume curve so the slider feels linear to the ear. */
function volumeToGain(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  // Full volume matches the level of Chess.com's own files.
  return clamped * clamped * 0.78;
}

/** Sets the master volume (0..1). Safe to call before any sound has played. */
export function setSoundVolume(volume: number): void {
  if (!Number.isFinite(volume)) return;
  masterVolume = Math.max(0, Math.min(1, volume));
  if (audioCtx && masterGain) {
    masterGain.gain.setTargetAtTime(volumeToGain(masterVolume), audioCtx.currentTime, 0.015);
  }
}

export function getSoundVolume(): number {
  return masterVolume;
}

function getNoise(ctx: Ctx): AudioBuffer {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    const len = Math.floor(ctx.sampleRate * 0.5);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

function out(ctx: Ctx): AudioNode {
  return outputs.get(ctx) ?? ctx.destination;
}

/** Band-passed noise burst — the contact "click" of a piece. */
function transient(
  ctx: Ctx,
  t: number,
  opts: { freq: number; q: number; decay: number; gain: number; lowpass?: number },
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = opts.freq;
  bp.Q.value = opts.q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(opts.gain, t + 0.0012);
  env.gain.exponentialRampToValueAtTime(0.0001, t + opts.decay);
  let node: AudioNode = bp;
  src.connect(bp);
  if (opts.lowpass) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = opts.lowpass;
    bp.connect(lp);
    node = lp;
  }
  node.connect(env);
  env.connect(out(ctx));
  const offset = Math.random() * 0.4;
  src.start(t, offset, opts.decay + 0.02);
}

/** Damped sine partials — wood ring, bell, chime. */
function partials(
  ctx: Ctx,
  t: number,
  list: Array<{ freq: number; gain: number; decay: number; attack?: number; type?: OscillatorType }>,
): void {
  for (const p of list) {
    const osc = ctx.createOscillator();
    osc.type = p.type ?? 'sine';
    osc.frequency.value = p.freq;
    const env = ctx.createGain();
    const attack = p.attack ?? 0.002;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(p.gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + attack + p.decay);
    osc.connect(env);
    env.connect(out(ctx));
    osc.start(t);
    osc.stop(t + attack + p.decay + 0.03);
  }
}

/** Soft filtered tone for gentle UI cues. */
function softTone(
  ctx: Ctx,
  t: number,
  opts: {
    from: number;
    to?: number;
    dur: number;
    gain: number;
    type?: OscillatorType;
    cutoff?: number;
    attack?: number;
  },
): void {
  const osc = ctx.createOscillator();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(opts.from, t);
  if (opts.to && opts.to !== opts.from) {
    osc.frequency.exponentialRampToValueAtTime(opts.to, t + opts.dur);
  }
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = opts.cutoff ?? 2400;
  lp.Q.value = 0.4;
  const env = ctx.createGain();
  const attack = opts.attack ?? 0.008;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(opts.gain, t + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
  osc.connect(lp);
  lp.connect(env);
  env.connect(out(ctx));
  osc.start(t);
  osc.stop(t + opts.dur + 0.03);
}

/**
 * One wooden piece set down on a wooden board: a short bright "tok", not a thud.
 * A real placement is a contact click (3–5 kHz) plus the hollow ring of the wood (roughly
 * 0.7–2 kHz, a few inharmonic modes) that dies within ~50 ms, with almost nothing below 250 Hz.
 * `weight` 0..1 shifts it slightly lower and longer (heavier pieces, rook landing in castling).
 */
function woodHit(ctx: Ctx, t: number, weight = 0.5, level = 1): void {
  const w = Math.max(0, Math.min(1, weight));
  // Small random detune so repeated moves never sound machine-identical.
  const j = 1 + (Math.random() - 0.5) * 0.05;
  const pitch = (1 - w * 0.16) * j;
  // Contact click.
  transient(ctx, t, { freq: 4000 * pitch, q: 0.7, decay: 0.008, gain: 0.55 * level, lowpass: 10000 });
  // Hollow knock of the board: resonant bands of noise (wood rings noisily, not like a bell).
  transient(ctx, t + 0.0006, { freq: 1350 * pitch, q: 3.5, decay: 0.04 + w * 0.012, gain: 0.75 * level });
  transient(ctx, t + 0.0006, { freq: 2400 * pitch, q: 4, decay: 0.02, gain: 0.35 * level });
  // Faint tonal wood modes (free wooden bar ratios ~1 : 1.6) for a hint of pitch.
  partials(ctx, t + 0.0005, [
    { freq: 1000 * pitch, gain: 0.08 * level, decay: 0.04 + w * 0.012, attack: 0.001 },
    { freq: 1580 * pitch, gain: 0.05 * level, decay: 0.025, attack: 0.001 },
  ]);
  // A touch of body so it isn't thin, kept well above bass.
  partials(ctx, t, [{ freq: 420 * pitch, gain: 0.04 * level, decay: 0.018, attack: 0.0015 }]);
}

function playMove(ctx: Ctx, t: number): void {
  woodHit(ctx, t, 0.35, 1.15);
}

function playCapture(ctx: Ctx, t: number): void {
  // Piece knocks the captured piece ("clack": brighter, harder), then lands a beat later.
  const j = 1 + (Math.random() - 0.5) * 0.05;
  transient(ctx, t, { freq: 4600 * j, q: 0.9, decay: 0.006, gain: 0.5, lowpass: 11000 });
  transient(ctx, t + 0.0005, { freq: 1650 * j, q: 6, decay: 0.026, gain: 0.45 });
  partials(ctx, t + 0.0005, [
    { freq: 1080 * j, gain: 0.14, decay: 0.03, attack: 0.001 },
    { freq: 1760 * j, gain: 0.08, decay: 0.022, attack: 0.001 },
    { freq: 2700 * j, gain: 0.05, decay: 0.014, attack: 0.001 },
  ]);
  woodHit(ctx, t + 0.022, 0.5, 0.8);
}

function playCastle(ctx: Ctx, t: number): void {
  woodHit(ctx, t, 0.3, 0.95); // king
  woodHit(ctx, t + 0.11, 0.6, 0.85); // rook, a touch lower
}

function playCheck(ctx: Ctx, t: number): void {
  woodHit(ctx, t, 0.5, 0.95);
  // Bright metallic ping with slightly inharmonic partials → unmistakable "check".
  partials(ctx, t + 0.012, [
    { freq: 1318, gain: 0.11, decay: 0.32 },
    { freq: 1318 * 2.01, gain: 0.045, decay: 0.2 },
    { freq: 1318 * 2.76, gain: 0.03, decay: 0.12 },
    { freq: 1318 * 4.07, gain: 0.012, decay: 0.07 },
  ]);
}

function playPromote(ctx: Ctx, t: number): void {
  woodHit(ctx, t, 0.45, 0.9);
  const notes = [784, 988, 1175, 1568];
  notes.forEach((f, i) => {
    partials(ctx, t + 0.05 + i * 0.045, [
      { freq: f, gain: 0.06, decay: 0.28, attack: 0.004 },
      { freq: f * 2, gain: 0.018, decay: 0.15, attack: 0.004 },
    ]);
  });
  partials(ctx, t + 0.22, [{ freq: 3136, gain: 0.012, decay: 0.4, attack: 0.02 }]);
}

function playGameEnd(ctx: Ctx, t: number): void {
  woodHit(ctx, t, 0.6, 1);
  // Soft resolved chord (C major, warm triangle), slight strum.
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    softTone(ctx, t + 0.09 + i * 0.03, {
      from: f,
      dur: 1.1 - i * 0.1,
      gain: 0.055 - i * 0.008,
      type: 'triangle',
      cutoff: 2600,
      attack: 0.012,
    });
  });
}

function playGameStart(ctx: Ctx, t: number): void {
  [392, 523.25].forEach((f, i) => {
    softTone(ctx, t + i * 0.08, { from: f, dur: 0.35, gain: 0.09, type: 'triangle', cutoff: 2200 });
  });
}

function playNotify(ctx: Ctx, t: number): void {
  partials(ctx, t, [{ freq: 880, gain: 0.102, decay: 0.16, attack: 0.004 }]);
  partials(ctx, t + 0.07, [{ freq: 1174.7, gain: 0.102, decay: 0.22, attack: 0.004 }]);
}

function playBrilliant(ctx: Ctx, t: number): void {
  // Quick upward pentatonic sparkle with an airy top.
  [1568, 1760, 2093, 2637, 3136].forEach((f, i) => {
    partials(ctx, t + i * 0.034, [
      { freq: f, gain: 0.08, decay: 0.2, attack: 0.003 },
      { freq: f * 1.5, gain: 0.02, decay: 0.12, attack: 0.003 },
    ]);
  });
  softTone(ctx, t, { from: 784, dur: 0.5, gain: 0.05, type: 'sine', cutoff: 3000, attack: 0.04 });
}

function playGreat(ctx: Ctx, t: number): void {
  partials(ctx, t, [{ freq: 987.8, gain: 0.1, decay: 0.2, attack: 0.003 }]);
  partials(ctx, t + 0.06, [{ freq: 1318.5, gain: 0.1, decay: 0.28, attack: 0.003 }]);
}

function playMistake(ctx: Ctx, t: number): void {
  softTone(ctx, t, { from: 233, to: 208, dur: 0.26, gain: 0.132, type: 'triangle', cutoff: 760 });
}

function playBlunder(ctx: Ctx, t: number): void {
  softTone(ctx, t, { from: 247, to: 233, dur: 0.18, gain: 0.112, type: 'triangle', cutoff: 650 });
  softTone(ctx, t + 0.13, { from: 196, to: 165, dur: 0.32, gain: 0.12, type: 'triangle', cutoff: 600 });
}

function playRetryCorrect(ctx: Ctx, t: number): void {
  [659.25, 830.6, 987.8].forEach((f, i) => {
    partials(ctx, t + i * 0.07, [
      { freq: f, gain: 0.112, decay: 0.32, attack: 0.004 },
      { freq: f * 2, gain: 0.024, decay: 0.18, attack: 0.004 },
    ]);
  });
}

function playRetryWrong(ctx: Ctx, t: number): void {
  // Filtered triangle softens the harsh buzz of a raw square wave while keeping the gentle low cue.
  softTone(ctx, t, { from: 155, dur: 0.09, gain: 0.125, type: 'triangle', cutoff: 580 });
  softTone(ctx, t + 0.11, { from: 146, dur: 0.12, gain: 0.125, type: 'triangle', cutoff: 520 });
}

// ---- Chess.com's own sounds -----------------------------------------------------------------
// On chess.com the review plays the site's own sound files, loaded at runtime from its CDN (the
// same files the page itself plays; nothing is bundled). The synthesized set below is the
// fallback for the playground and for any file that fails to load.

/** Chess.com's default sound theme. */
export const CHESSCOM_SOUND_BASE = 'https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/';

/** The sound theme the page itself loaded (accounts can pick another one), or the default. */
export function detectSoundBase(
  urls: string[] = typeof performance === 'undefined'
    ? []
    : performance.getEntriesByType('resource').map((e) => e.name),
): string {
  for (let i = urls.length - 1; i >= 0; i--) {
    const m = urls[i].match(
      /^https:\/\/images\.chesscomfiles\.com\/chess-themes\/sounds\/_[A-Z0-9]+_\/([\w-]+)\/[\w-]+\.\w+/,
    );
    if (m) return `https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/${m[1]}/`;
  }
  return CHESSCOM_SOUND_BASE;
}

const SAMPLE_FILES: Partial<Record<ChessSoundType, string>> = {
  move: 'move-self',
  moveOpponent: 'move-opponent',
  capture: 'capture',
  castle: 'castle',
  check: 'move-check',
  promote: 'promote',
  gameEnd: 'game-end',
  gameStart: 'game-start',
  notify: 'notify',
  retryCorrect: 'correct',
  retryWrong: 'incorrect',
};

/** Sounds that aren't part of a sound theme: the review's key moves, Skills and takeaways. */
const REVIEW_BASE = 'https://assets-ds.chess.com/sounds/';
const REVIEW_FILES: Partial<Record<ChessSoundType, string>> = {
  brilliant: 'key-moves/brilliant-84f659b',
  tricky: 'key-moves/tricky-ab80995',
  blunder: 'key-moves/blunder-5edeea1',
  skillHighlight: 'skills/skill-highlight-0feb65b',
  skillProgress: 'skills/skill-progress-ed0134d',
  skillMastery: 'skills/skill-mastery-5235b3a',
  skillUnlocked: 'skills/skill-unlocked-92da641',
  takeaway: 'game-actions/takeaway-navigate-4f46772',
};

let sampleBase: string | null = null;
const sampleBuffers = new Map<ChessSoundType, AudioBuffer>();
let sampleGain: GainNode | null = null;

/**
 * Switches to sample playback from `base` (a folder of `<name>.mp3` files), or back to the
 * synthesized set with `null`. Files load in the background; until one has loaded, that
 * sound falls back to its synthesized version.
 */
export function setSampleSoundBase(base: string | null): void {
  if (base === sampleBase) return;
  sampleBase = base;
  sampleBuffers.clear();
  if (!base) return;
  const ctx = getCtx();
  if (!ctx || typeof fetch === 'undefined') return;
  const files = [
    ...Object.entries(SAMPLE_FILES).map(([sound, file]) => [sound, `${base}${file}.mp3`]),
    ...Object.entries(REVIEW_FILES).map(([sound, file]) => [sound, `${REVIEW_BASE}${file}.mp3`]),
  ] as Array<[ChessSoundType, string]>;
  for (const [sound, url] of files) {
    void fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        if (sampleBase === base) sampleBuffers.set(sound, buffer);
      })
      .catch(() => {
        // Keep the synthesized fallback for this sound.
      });
  }
}

/** Plain perceptual gain for recorded samples (they are already mastered; no soft clip). */
function sampleOut(ctx: AudioContext): GainNode {
  if (!sampleGain) {
    sampleGain = ctx.createGain();
    sampleGain.connect(ctx.destination);
  }
  sampleGain.gain.value = Math.max(0, Math.min(1, masterVolume)) ** 2;
  return sampleGain;
}

function playScrubTick(ctx: Ctx, t: number): void {
  transient(ctx, t, { freq: 3600, q: 1.6, decay: 0.01, gain: 0.303 });
  partials(ctx, t, [{ freq: 2400, gain: 0.017, decay: 0.012 }]);
}

/**
 * Plays one Freemium sound. `enabled=false` is a no-op so call sites can pass the
 * user's mute setting directly.
 */
export function playChessSound(sound: ChessSoundType, enabled = true, delaySec = 0): void {
  if (!enabled || masterVolume <= 0) return;
  if (sound === 'scrubTick') {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastScrubAt < 45) return;
    lastScrubAt = now;
  }
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime + 0.005 + Math.max(0, delaySec);
  if (sampleBase) {
    const buffer = sampleBuffers.get(sound);
    if (buffer) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(sampleOut(ctx));
      src.start(t);
      return;
    }
    // Chess.com has no sound for the rest (great moves, mistakes, scrubbing): stay silent.
    if (!(sound in SAMPLE_FILES) && !(sound in REVIEW_FILES)) return;
  }
  schedule(ctx, sound, t);
}

function schedule(ctx: Ctx, sound: ChessSoundType, t: number): void {
  switch (sound) {
    case 'move':
    case 'moveOpponent':
      return playMove(ctx, t);
    case 'capture':
      return playCapture(ctx, t);
    case 'castle':
      return playCastle(ctx, t);
    case 'check':
      return playCheck(ctx, t);
    case 'promote':
      return playPromote(ctx, t);
    case 'gameEnd':
      return playGameEnd(ctx, t);
    case 'gameStart':
      return playGameStart(ctx, t);
    case 'notify':
      return playNotify(ctx, t);
    case 'brilliant':
      return playBrilliant(ctx, t);
    case 'great':
      return playGreat(ctx, t);
    case 'mistake':
      return playMistake(ctx, t);
    case 'blunder':
      return playBlunder(ctx, t);
    case 'retryCorrect':
      return playRetryCorrect(ctx, t);
    case 'retryWrong':
      return playRetryWrong(ctx, t);
    case 'tricky':
      return playGreat(ctx, t);
    case 'skillHighlight':
    case 'takeaway':
      return playNotify(ctx, t);
    case 'skillProgress':
      return playGreat(ctx, t);
    case 'skillMastery':
    case 'skillUnlocked':
      return playBrilliant(ctx, t);
    case 'scrubTick':
      return playScrubTick(ctx, t);
  }
}

export const ALL_SOUNDS: ChessSoundType[] = [
  'move',
  'moveOpponent',
  'capture',
  'castle',
  'check',
  'promote',
  'gameEnd',
  'gameStart',
  'notify',
  'brilliant',
  'great',
  'mistake',
  'blunder',
  'tricky',
  'retryCorrect',
  'retryWrong',
  'skillHighlight',
  'skillProgress',
  'skillMastery',
  'skillUnlocked',
  'takeaway',
  'scrubTick',
];

/**
 * Renders one sound through the same bus (gain + compressor) into an OfflineAudioContext.
 * Used by the sound QA script to measure loudness/duration without speakers.
 */
export async function renderChessSoundOffline(
  sound: ChessSoundType,
  volume = 1,
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * 1.6), sampleRate);
  buildBus(ctx, volume);
  schedule(ctx, sound, 0.005);
  return ctx.startRendering();
}

export function pickSoundForSan(san: string): ChessSoundType {
  // Stepping onto a mate on Chess.com plays the check sound and nothing else.
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}

/** Subtle cue layered after the move sound for key classifications (or null for none). */
export function pickClassificationCue(classification: string): ChessSoundType | null {
  switch (classification) {
    case 'brilliant':
      return 'brilliant';
    case 'great':
      return 'great';
    case 'tricky':
      return 'tricky';
    case 'mistake':
    case 'miss':
      return 'mistake';
    case 'blunder':
      return 'blunder';
    default:
      return null;
  }
}
