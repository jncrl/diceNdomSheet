import { evalExprSource, type ExprValue } from './expr';
import type { Ruleset } from './rules5e';
import type {
  Ability,
  ClassDef,
  ClassSpellcastingView,
  DerivedStat,
  EngineClassLevel,
  EngineSpellEntry,
  SlotLevelView,
  SpellcastingView,
  StatKey,
  StatPart
} from './types';

export interface SpellcastingInput {
  ruleset: Ruleset;
  spellClasses: { entry: EngineClassLevel; def: ClassDef }[];
  prof: number;
  abilityMod: (ab: Ability) => number;
  lookup: (ref: string) => ExprValue | undefined;
  spells: EngineSpellEntry[];
  alwaysPreparedByClass: Map<string, string[]>;
  slotsUsed: Record<number, number>;
  pactSlotsUsed: number;
  applyModifiers: (statKey: StatKey, baseParts: StatPart[], baseValue: number) => DerivedStat;
  onError?: (statKey: string, message: string) => void;
}

/**
 * Pure spellcasting calculator:
 * - Single non-pact casting class uses its own `rowsSpellProgression` (falling back to multiclass table).
 * - Two or more non-pact casting classes combine caster levels using ruleset rounding rules.
 * - Warlock Pact Magic stays completely separate.
 * - Tracks slot usage (remaining/max) and cantrip/prepared/known counts per class.
 */
export function computeSpellcasting(input: SpellcastingInput): SpellcastingView {
  const {
    ruleset,
    spellClasses,
    prof,
    abilityMod,
    lookup,
    spells,
    alwaysPreparedByClass,
    slotsUsed,
    pactSlotsUsed,
    applyModifiers,
    onError
  } = input;

  const nonPact = spellClasses.filter(({ def }) => def.casterProgression !== 'pact');
  let casterLevel = 0;
  let slots: number[] = [];

  if (nonPact.length === 1) {
    const { entry, def } = nonPact[0];
    casterLevel = ruleset.multiclassCasterContribution(def.casterProgression, entry.level);
    const row = def.rowsSpellProgression?.[entry.level - 1];
    slots = row ? [...row] : ruleset.multiclassSlots(casterLevel);
  } else if (nonPact.length >= 2) {
    for (const { entry, def } of nonPact) {
      casterLevel += ruleset.multiclassCasterContribution(def.casterProgression, entry.level);
    }
    slots = ruleset.multiclassSlots(casterLevel);
  }

  // Trim trailing zeros to match MULTICLASS_SLOT_TABLE shape.
  while (slots.length > 0 && slots[slots.length - 1] === 0) slots.pop();

  const slotLevels: SlotLevelView[] = slots.map((max, i) => {
    const level = i + 1;
    const rawUsed = Math.max(0, slotsUsed[level] ?? 0);
    const used = Math.min(rawUsed, max);
    return { level, max, used, remaining: Math.max(0, max - used) };
  });

  let pactSlots: SpellcastingView['pactSlots'];
  for (const { entry, def } of spellClasses) {
    if (def.casterProgression === 'pact' && def.pactProgression) {
      const pact = def.pactProgression[entry.level - 1];
      if (pact && pact.slots > 0) {
        const used = Math.min(Math.max(0, pactSlotsUsed), pact.slots);
        pactSlots = {
          slots: pact.slots,
          level: pact.level,
          used,
          remaining: Math.max(0, pact.slots - used)
        };
      }
    }
  }

  const byClass: ClassSpellcastingView[] = spellClasses.map(({ entry, def }) => {
    const ab = def.spellcastingAbility!;
    const mod = abilityMod(ab);
    const dcParts: StatPart[] = [
      { label: 'Base', delta: 8, source: 'base' },
      { label: 'Proficiency', delta: prof, source: 'prof' },
      { label: `${ab.toUpperCase()} mod`, delta: mod, source: `mod.${ab}` }
    ];
    const atkParts: StatPart[] = [
      { label: 'Proficiency', delta: prof, source: 'prof' },
      { label: `${ab.toUpperCase()} mod`, delta: mod, source: `mod.${ab}` }
    ];
    const cantripsVal = def.cantripsKnown?.[entry.level - 1] ?? 0;

    let preparedMode: ClassSpellcastingView['preparedMode'] = 'none';
    let preparedVal = 0;
    if (def.preparedCount?.[entry.level - 1] !== undefined) {
      preparedMode = 'prepared';
      preparedVal = def.preparedCount[entry.level - 1];
    } else if (def.preparedFormula) {
      preparedMode = 'prepared';
      const classLookup = (ref: string) => (ref === 'level' ? entry.level : lookup(ref));
      try {
        const res = evalExprSource(def.preparedFormula, classLookup);
        if (typeof res === 'number' && Number.isFinite(res)) preparedVal = res;
        else onError?.('spell.prepared', `${def.name} prepared: expected a number from "${def.preparedFormula}"`);
      } catch (e) {
        onError?.('spell.prepared', `${def.name} prepared: ${e instanceof Error ? e.message : String(e)}`);
      }
    } else if (def.spellsKnown?.[entry.level - 1] !== undefined) {
      preparedMode = 'known';
      preparedVal = def.spellsKnown[entry.level - 1];
    }

    const classKey = def.ref.toLowerCase();
    const classSpells = spells.filter((s) => s.classId?.toLowerCase() === classKey);
    const cantripsSelected = classSpells.filter((s) => s.isCantrip).length;
    const spellsPreparedOrKnown = classSpells.filter((s) => {
      if (s.isCantrip) return false;
      if (preparedMode === 'prepared') return s.prepared === true;
      return s.prepared !== false;
    }).length;
    const alwaysPrepared = [...new Set(alwaysPreparedByClass.get(classKey) ?? [])].sort();

    return {
      classRef: def.ref,
      className: def.name,
      ability: ab,
      dc: applyModifiers('spell.dc', dcParts, 8 + prof + mod),
      attack: applyModifiers('spell.attack', atkParts, prof + mod),
      cantrips: applyModifiers(
        'spell.cantrips',
        [{ label: `${def.name} ${entry.level}`, delta: cantripsVal, source: def.ref }],
        cantripsVal
      ),
      prepared: applyModifiers(
        'spell.prepared',
        [{ label: `${def.name} ${entry.level}`, delta: preparedVal, source: def.ref }],
        preparedVal
      ),
      preparedMode,
      cantripsSelected,
      spellsPreparedOrKnown,
      alwaysPrepared
    };
  });

  return {
    casterLevel,
    slots,
    slotLevels,
    ...(pactSlots ? { pactSlots } : {}),
    byClass
  };
}
