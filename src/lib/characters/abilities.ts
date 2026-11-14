import { ABILITIES, type Ability, type AbilityScores } from './model';

// Ability score generation: standard array, point buy and rolled scores. Pure functions: no
// Svelte, no database. The random source is passed in so rolls can be tested.

export const STANDARD_ARRAY: readonly number[] = [15, 14, 13, 12, 10, 8];

// ---- Point buy -----------------------------------------------------------------------------

export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_MIN = 8;
export const POINT_BUY_MAX = 15;
const COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

export const pointBuyStart = (): AbilityScores => ({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 });

export const pointCost = (score: number) => COST[score] ?? 0;

export const pointBuySpent = (scores: AbilityScores) => ABILITIES.reduce((sum, a) => sum + pointCost(scores[a]), 0);

export const pointsLeft = (scores: AbilityScores) => POINT_BUY_BUDGET - pointBuySpent(scores);

export const canRaise = (scores: AbilityScores, ability: Ability) =>
  scores[ability] < POINT_BUY_MAX && pointCost(scores[ability] + 1) - pointCost(scores[ability]) <= pointsLeft(scores);

export const canLower = (scores: AbilityScores, ability: Ability) => scores[ability] > POINT_BUY_MIN;

// ---- Rolling -------------------------------------------------------------------------------

/** Returns a number in [0, 1), like Math.random. */
export type Rng = () => number;

const d6 = (rng: Rng) => Math.floor(rng() * 6) + 1;

/** Rolls 4d6 and drops the lowest die. `dice` is sorted high to low, the last one dropped. */
export function rollAbility(rng: Rng): { dice: number[]; total: number } {
  const dice = [d6(rng), d6(rng), d6(rng), d6(rng)].sort((a, b) => b - a);
  return { dice, total: dice[0] + dice[1] + dice[2] };
}

export const rollSet = (rng: Rng) => ABILITIES.map(() => rollAbility(rng));

// ---- Assigning a pool of numbers (standard array or rolled) to the six abilities ------------

/** For each ability, the index of the pool entry assigned to it, or null. */
export type Assignment = Record<Ability, number | null>;

export const emptyAssignment = (): Assignment => ({ str: null, dex: null, con: null, int: null, wis: null, cha: null });

/** Pool entries this ability may take: everything not already used by a different ability. */
export function freeIndexes(pool: readonly number[], assignment: Assignment, ability: Ability): number[] {
  const used = new Set(ABILITIES.filter((a) => a !== ability).map((a) => assignment[a]));
  return pool.map((_, i) => i).filter((i) => !used.has(i));
}

/** The scores once every ability has a pool entry, otherwise null. */
export function assignmentToScores(pool: readonly number[], assignment: Assignment): AbilityScores | null {
  const scores = {} as AbilityScores;
  for (const a of ABILITIES) {
    const index = assignment[a];
    if (index === null || index < 0 || index >= pool.length) return null;
    scores[a] = pool[index];
  }
  return new Set(ABILITIES.map((a) => assignment[a])).size === ABILITIES.length ? scores : null;
}
