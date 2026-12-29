import { longRest, shortRest, type HitDieSpend } from '../engine/progression';
import type { SheetView } from '../engine/types';

export interface PlayState {
  hp: { current: number; temp: number };
  hitDiceUsed: Record<string, number>;
  slotsUsed: Record<number, number>;
  pactSlotsUsed: number;
  resourcesUsed: Record<string, number>;
  toggles: Record<string, boolean>;
  conditions: string[];
  deathSaves: { successes: number; failures: number };
  exhaustion: number;
  inspiration: boolean;
  currency: Record<'cp' | 'sp' | 'ep' | 'gp' | 'pp', number>;
}

export type OverrideMap = Record<string, { value: number | string; note?: string }>;

export const COMMON_CONDITIONS = [
  'Blinded',
  'Charmed',
  'Deafened',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Invisible',
  'Paralyzed',
  'Petrified',
  'Poisoned',
  'Prone',
  'Restrained',
  'Stunned',
  'Unconscious'
] as const;

export const CURRENCIES = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;
export type CurrencyKey = (typeof CURRENCIES)[number];

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(n)));

/** Applies damage (negative delta, absorbs temp HP first) or healing (positive delta, capped at maxHp). */
export function adjustHp(state: PlayState, delta: number, maxHp: number): PlayState {
  const safeMax = Math.max(0, Math.trunc(maxHp));
  const d = Math.trunc(delta);
  if (d === 0) return state;
  if (d > 0) {
    return {
      ...state,
      hp: { ...state.hp, current: Math.min(safeMax, Math.max(0, state.hp.current) + d) }
    };
  }
  const damage = -d;
  const absorbed = Math.min(Math.max(0, state.hp.temp), damage);
  const remaining = damage - absorbed;
  return {
    ...state,
    hp: {
      current: Math.max(0, state.hp.current - remaining),
      temp: Math.max(0, state.hp.temp - absorbed)
    }
  };
}

export function setCurrentHp(state: PlayState, value: number, maxHp: number): PlayState {
  return { ...state, hp: { ...state.hp, current: clamp(value, 0, Math.max(0, maxHp)) } };
}

export function setTempHp(state: PlayState, value: number): PlayState {
  return { ...state, hp: { ...state.hp, temp: Math.max(0, Math.trunc(value)) } };
}

export function setSlotUsed(state: PlayState, level: number, used: number, max: number): PlayState {
  const next = clamp(used, 0, Math.max(0, max));
  return { ...state, slotsUsed: { ...state.slotsUsed, [level]: next } };
}

export function setPactSlotsUsed(state: PlayState, used: number, max: number): PlayState {
  return { ...state, pactSlotsUsed: clamp(used, 0, Math.max(0, max)) };
}

export function setResourceUsed(state: PlayState, id: string, used: number, max: number): PlayState {
  return { ...state, resourcesUsed: { ...state.resourcesUsed, [id]: clamp(used, 0, Math.max(0, max)) } };
}

export function setToggle(state: PlayState, key: string, on: boolean): PlayState {
  return { ...state, toggles: { ...state.toggles, [key]: on } };
}

export function toggleCondition(state: PlayState, condition: string): PlayState {
  const exists = state.conditions.some((c) => c.toLowerCase() === condition.toLowerCase());
  const conditions = exists
    ? state.conditions.filter((c) => c.toLowerCase() !== condition.toLowerCase())
    : [...state.conditions, condition];
  return { ...state, conditions };
}

export function setDeathSave(state: PlayState, kind: 'successes' | 'failures', count: number): PlayState {
  return {
    ...state,
    deathSaves: { ...state.deathSaves, [kind]: clamp(count, 0, 3) }
  };
}

export function setExhaustion(state: PlayState, level: number): PlayState {
  return { ...state, exhaustion: clamp(level, 0, 6) };
}

export function toggleInspiration(state: PlayState): PlayState {
  return { ...state, inspiration: !state.inspiration };
}

export function setCurrency(state: PlayState, coin: CurrencyKey, value: number): PlayState {
  return { ...state, currency: { ...state.currency, [coin]: Math.max(0, Math.trunc(value)) } };
}

export function applyShortRest(
  state: PlayState,
  view: Pick<SheetView, 'hp' | 'hitDice' | 'resources'>,
  spend: HitDieSpend[] = []
): PlayState {
  const updated = shortRest(state, view, spend);
  return {
    ...state,
    hp: updated.hp,
    hitDiceUsed: { ...state.hitDiceUsed, ...(updated.hitDiceUsed ?? {}) },
    pactSlotsUsed: updated.pactSlotsUsed ?? 0,
    resourcesUsed: updated.resourcesUsed
  };
}

export function applyLongRest(
  state: PlayState,
  view: Pick<SheetView, 'ruleset' | 'hp' | 'hitDice' | 'resources'>
): PlayState {
  const updated = longRest(state, view);
  return {
    ...state,
    hp: updated.hp,
    hitDiceUsed: { ...state.hitDiceUsed, ...(updated.hitDiceUsed ?? {}) },
    slotsUsed: updated.slotsUsed ?? {},
    pactSlotsUsed: updated.pactSlotsUsed ?? 0,
    resourcesUsed: updated.resourcesUsed,
    deathSaves: updated.deathSaves ?? { successes: 0, failures: 0 },
    exhaustion: updated.exhaustion ?? 0
  };
}

export function setStatOverride(
  overrides: OverrideMap,
  statKey: string,
  value: number | string,
  note?: string
): OverrideMap {
  const trimmedNote = note?.trim();
  return {
    ...overrides,
    [statKey]: trimmedNote ? { value, note: trimmedNote } : { value }
  };
}

export function clearStatOverride(overrides: OverrideMap, statKey: string): OverrideMap {
  if (!(statKey in overrides)) return overrides;
  const next = { ...overrides };
  delete next[statKey];
  return next;
}
