import type { CasterProgression, RulesetId } from './types';

// Edition-specific rules not carried directly in 5etools data.
// Keeping them behind one interface avoids scattering edition checks through the engine.

export interface Ruleset {
  id: RulesetId;
  proficiencyBonus(totalLevel: number): number;
  abilityModifier(score: number): number;
  averageHpGain(hitDie: number): number;
  /** Contribution of one class level to combined multiclass caster level. */
  multiclassCasterContribution(progression: CasterProgression, level: number): number;
  /** Spell slot counts (1..9) for a combined multiclass caster level. */
  multiclassSlots(casterLevel: number): number[];
  /** Number of spent Hit Dice recovered at the end of a long rest. */
  hitDiceRecoveredOnLongRest(totalDice: number): number;
}

// Standard multiclass spell slot table (PHB 2014 p. 165; PHB 2024 p. 45).
// Index 0 corresponds to caster level 1.
export const MULTICLASS_SLOT_TABLE: readonly (readonly number[])[] = [
  [2],                         // 1
  [3],                         // 2
  [4, 2],                      // 3
  [4, 3],                      // 4
  [4, 3, 2],                   // 5
  [4, 3, 3],                   // 6
  [4, 3, 3, 1],                // 7
  [4, 3, 3, 2],                // 8
  [4, 3, 3, 3, 1],             // 9
  [4, 3, 3, 3, 2],             // 10
  [4, 3, 3, 3, 2, 1],          // 11
  [4, 3, 3, 3, 2, 1],          // 12
  [4, 3, 3, 3, 2, 1, 1],       // 13
  [4, 3, 3, 3, 2, 1, 1],       // 14
  [4, 3, 3, 3, 2, 1, 1, 1],    // 15
  [4, 3, 3, 3, 2, 1, 1, 1],    // 16
  [4, 3, 3, 3, 2, 1, 1, 1, 1], // 17
  [4, 3, 3, 3, 3, 1, 1, 1, 1], // 18
  [4, 3, 3, 3, 3, 2, 1, 1, 1], // 19
  [4, 3, 3, 3, 3, 2, 2, 1, 1]  // 20
];

export const proficiencyBonus = (totalLevel: number) =>
  totalLevel <= 0 ? 2 : 2 + Math.floor((totalLevel - 1) / 4);

export const abilityModifier = (score: number) => Math.floor((score - 10) / 2);

export const averageHpGain = (hitDie: number) => Math.floor(hitDie / 2) + 1;

export function multiclassSlots(casterLevel: number): number[] {
  const clamped = Math.max(0, Math.min(20, Math.floor(casterLevel)));
  return clamped === 0 ? [] : [...MULTICLASS_SLOT_TABLE[clamped - 1]];
}

const RULESET_2014: Ruleset = {
  id: '2014',
  proficiencyBonus,
  abilityModifier,
  averageHpGain,
  multiclassCasterContribution(progression, level) {
    // PHB 2014 p. 164: full = 1, half = floor(level/2), third = floor(level/3), pact = separate.
    // Artificer (TCoE p. 10) rounds half-caster levels up.
    switch (progression) {
      case 'full': return level;
      case '1/2': return Math.floor(level / 2);
      case 'artificer': return Math.ceil(level / 2);
      case '1/3': return Math.floor(level / 3);
      case 'pact':
      case 'none': return 0;
    }
  },
  multiclassSlots,
  hitDiceRecoveredOnLongRest(totalDice) {
    // PHB 2014 p. 186: regain spent Hit Dice up to half total (minimum 1).
    return totalDice <= 0 ? 0 : Math.max(1, Math.floor(totalDice / 2));
  }
};

const RULESET_2024: Ruleset = {
  id: '2024',
  proficiencyBonus,
  abilityModifier,
  averageHpGain,
  multiclassCasterContribution(progression, level) {
    // Verify against final PHB 2024 p. 44: half-casters round up; third-casters round up/down.
    // Default per ENGINE-DESIGN.md section 7: 2024 rounds half-caster levels up.
    switch (progression) {
      case 'full': return level;
      case '1/2':
      case 'artificer': return Math.ceil(level / 2);
      case '1/3': return Math.floor(level / 3);
      case 'pact':
      case 'none': return 0;
    }
  },
  multiclassSlots,
  hitDiceRecoveredOnLongRest(totalDice) {
    // PHB 2024 Long Rest: regain all spent Hit Dice. (Verify against final print.)
    return Math.max(0, totalDice);
  }
};

export function getRuleset(id: RulesetId): Ruleset {
  return id === '2024' ? RULESET_2024 : RULESET_2014;
}
