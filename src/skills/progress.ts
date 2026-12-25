import { SKILL_BY_ID, SKILLS } from './catalog';
import type { SkillAward, SkillCategory, SkillDefinition, SkillId, SkillProgress } from './types';

const STORAGE_KEY = 'openreview_skills_v1';
/** Claims are only needed while a game can still give points, so old games are dropped. */
const MAX_GAMES = 60;

export const EMPTY_PROGRESS: SkillProgress = { points: {}, claimed: {} };

export const pointsIn = (id: SkillId, progress: SkillProgress): number =>
  Math.min(SKILL_BY_ID[id].target, progress.points[id] ?? 0);

export const isMastered = (id: SkillId, progress: SkillProgress): boolean =>
  pointsIn(id, progress) >= SKILL_BY_ID[id].target;

/** The first Skill of a category is open from the start; mastering one opens the next. */
export function isUnlocked(id: SkillId, progress: SkillProgress): boolean {
  const own = SKILLS.filter((s) => s.category === SKILL_BY_ID[id].category);
  const i = own.findIndex((s) => s.id === id);
  return own.slice(0, i).every((s) => isMastered(s.id, progress));
}

/** Menu order: the ones you're working on, then mastered ones, then locked ones. */
export function menuOrder(category: SkillCategory, progress: SkillProgress): SkillDefinition[] {
  const rank = (s: SkillDefinition) => (isMastered(s.id, progress) ? 1 : isUnlocked(s.id, progress) ? 0 : 2);
  return SKILLS.filter((s) => s.category === category)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i)
    .map(({ s }) => s);
}

export interface ClaimResult {
  progress: SkillProgress;
  skill: SkillDefinition;
  points: number;
  mastered: boolean;
  /** Skills that opened because this one was mastered. */
  unlocked: SkillDefinition[];
}

/** Adds one point for a move. Null if that move already gave its point. */
export function claim(progress: SkillProgress, gameKey: string, award: SkillAward): ClaimResult | null {
  const plies = progress.claimed[gameKey] ?? [];
  if (plies.includes(award.ply)) return null;
  const skill = SKILL_BY_ID[award.skill];
  const points = Math.min(skill.target, (progress.points[award.skill] ?? 0) + 1);
  // Newest game last, so trimming drops the oldest.
  const { [gameKey]: _current, ...others } = progress.claimed;
  const games = [...Object.entries(others), [gameKey, [...plies, award.ply]] as [string, number[]]].slice(-MAX_GAMES);
  const next: SkillProgress = {
    points: { ...progress.points, [award.skill]: points },
    claimed: Object.fromEntries(games),
  };
  return {
    progress: next,
    skill,
    points,
    mastered: points >= skill.target,
    unlocked: SKILLS.filter((s) => !isUnlocked(s.id, progress) && isUnlocked(s.id, next)),
  };
}

function clean(raw: unknown): SkillProgress {
  const data = (raw ?? {}) as Partial<SkillProgress>;
  const points: SkillProgress['points'] = {};
  for (const s of SKILLS) {
    const n = Number(data.points?.[s.id]);
    if (Number.isFinite(n) && n > 0) points[s.id] = Math.min(s.target, Math.floor(n));
  }
  const claimed: SkillProgress['claimed'] = {};
  for (const [key, plies] of Object.entries(data.claimed ?? {})) {
    if (Array.isArray(plies)) claimed[key] = plies.filter((p) => Number.isInteger(p));
  }
  return { points, claimed };
}

const inExtension = () => typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

export async function loadSkillProgress(): Promise<SkillProgress> {
  try {
    if (inExtension()) return clean((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]);
    if (/(^|\.)chess\.com$/.test(window.location.hostname)) return EMPTY_PROGRESS;
    return clean(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return EMPTY_PROGRESS;
  }
}

export async function saveSkillProgress(progress: SkillProgress): Promise<void> {
  try {
    if (inExtension()) await chrome.storage.local.set({ [STORAGE_KEY]: progress });
    else if (!/(^|\.)chess\.com$/.test(window.location.hostname)) localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // The page outlived an extension update; the point shows but isn't kept.
  }
}
