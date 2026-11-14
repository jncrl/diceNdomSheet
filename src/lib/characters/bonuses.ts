import { ABILITIES as ABILITY_NAMES } from '../format';
import { ABILITIES, type Ability, type ScoreBonus } from './model';

// Ability score increases listed by the books (species, subraces, backgrounds). Pure functions.
//
// Book data lists increases as alternatives. Each alternative has fixed increases (`{ dex: 2 }`)
// and, optionally, one choice: pick distinct abilities from a list and give each a set amount
// (`{ choose: { from: [...], count: 2 } }` for +1 and +1, or `weighted: { weights: [2, 1] }`).

export interface BonusOption {
  fixed: ScoreBonus;
  choose?: { from: Ability[]; amounts: number[] };
}

const isAbility = (k: string): k is Ability => (ABILITIES as readonly string[]).includes(k);
const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const name = (a: Ability) => ABILITY_NAMES[a] ?? a.toUpperCase();

/** Reads the `ability` field of a book entry. Anything unrecognisable is skipped. */
export function parseAbilityOptions(ability: unknown): BonusOption[] {
  if (!Array.isArray(ability)) return [];
  const options: BonusOption[] = [];
  for (const o of ability) {
    if (!isObj(o)) continue;
    const fixed: ScoreBonus = {};
    for (const [k, v] of Object.entries(o)) if (isAbility(k) && typeof v === 'number' && v !== 0) fixed[k] = v;

    let choose: BonusOption['choose'];
    const c = o.choose;
    if (isObj(c)) {
      const weighted = isObj(c.weighted) ? c.weighted : undefined;
      const from = ((weighted ?? c).from as unknown[] | undefined ?? []).filter((x): x is Ability => typeof x === 'string' && isAbility(x));
      const amounts: number[] = weighted
        ? ((weighted.weights as unknown[] | undefined) ?? []).filter((n): n is number => typeof n === 'number')
        : Array(Math.max(1, Math.floor(Number(c.count ?? 1)))).fill(typeof c.amount === 'number' ? c.amount : 1);
      if (from.length && amounts.length) choose = { from, amounts };
    }
    if (Object.keys(fixed).length || choose) options.push({ fixed, ...(choose ? { choose } : {}) });
  }
  return options;
}

/** The bonus for one alternative once the player has picked abilities, or null if the picks are not valid. */
export function resolveBonus(option: BonusOption, picks: readonly (Ability | '')[]): ScoreBonus | null {
  const bonus: ScoreBonus = { ...option.fixed };
  if (option.choose) {
    const { from, amounts } = option.choose;
    if (picks.length !== amounts.length) return null;
    const seen = new Set<string>();
    for (let i = 0; i < amounts.length; i++) {
      const pick = picks[i];
      if (pick === '' || !from.includes(pick) || seen.has(pick)) return null;
      seen.add(pick);
      bonus[pick] = (bonus[pick] ?? 0) + amounts[i];
    }
  }
  return bonus;
}

/** `Dexterity +2, Wisdom +1`, or `None` for an empty bonus. */
export function describeBonus(bonus: ScoreBonus | undefined): string {
  const parts = ABILITIES.filter((a) => bonus?.[a]).map((a) => `${name(a)} ${signed(bonus![a]!)}`);
  return parts.length ? parts.join(', ') : 'None';
}

export function describeOption(option: BonusOption): string {
  const parts: string[] = [];
  if (Object.keys(option.fixed).length) parts.push(describeBonus(option.fixed));
  if (option.choose) {
    const { from, amounts } = option.choose;
    parts.push(`${amounts.map(signed).join(', ')} to ${from.length >= ABILITIES.length ? 'scores of your choice' : from.map(name).join('/')}`);
  }
  return parts.join(', ');
}
