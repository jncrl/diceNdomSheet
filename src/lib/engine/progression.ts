import { getRuleset, type Ruleset } from './rules5e';
import type {
  Ability,
  AbilityScores,
  ClassDef,
  EngineCharacter,
  EngineClassLevel,
  EngineFeatEntry,
  EngineHpGain,
  HitDiePool,
  PendingChoice,
  SheetView
} from './types';

export interface ResolvedClass {
  entry: EngineClassLevel;
  def?: ClassDef;
}

/** Pure helper computing HP gained for a single class level (no CON mod). */
export function computeLevelHpGain(
  ruleset: Ruleset,
  hitDie: number,
  isFirstLevel: boolean,
  method: EngineHpGain['method'],
  manualValue?: number
): EngineHpGain {
  if (isFirstLevel && (method === 'max' || method === 'average')) {
    return { method: 'max', value: hitDie };
  }
  if (method === 'max') return { method: 'max', value: hitDie };
  if (method === 'average') return { method: 'average', value: ruleset.averageHpGain(hitDie) };
  const val = Math.max(1, Math.trunc(manualValue ?? ruleset.averageHpGain(hitDie)));
  return { method, value: val };
}

/** Aggregates Hit Dice pools by die size (e.g. d10, d6), largest die first. */
export function computeHitDicePools(
  classes: ResolvedClass[],
  hitDiceUsed: Record<string, number> = {}
): HitDiePool[] {
  const totals = new Map<number, number>();
  for (const { entry, def } of classes) {
    if (!def) continue;
    totals.set(def.hd, (totals.get(def.hd) ?? 0) + entry.level);
  }
  return [...totals.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([faces, total]) => {
      const die = `d${faces}`;
      const used = Math.min(total, Math.max(0, hitDiceUsed[die] ?? 0));
      return { die, faces, total, used, remaining: total - used };
    });
}

function meetsGroup(scores: AbilityScores, group: Partial<Record<Ability, number>>): boolean {
  return Object.entries(group).every(([ab, min]) => (scores[ab as Ability] ?? 0) >= (min ?? 0));
}

function formatGroup(group: Partial<Record<Ability, number>>): string {
  return Object.entries(group)
    .map(([ab, min]) => `${ab.toUpperCase()} ${min}`)
    .join(' and ');
}

/**
 * Checks multiclass ability score prerequisites when a character has 2+ classes.
 * Returns human-readable warnings only — never blocks a character.
 */
export function computeMulticlassWarnings(
  classes: ResolvedClass[],
  scores: AbilityScores
): string[] {
  if (classes.length < 2) return [];
  const warnings: string[] = [];
  for (const { def } of classes) {
    if (!def?.multiclassRequirements) continue;
    const req = def.multiclassRequirements;
    const allOk = !req.all || meetsGroup(scores, req.all);
    const orOk = !req.or || req.or.length === 0 || req.or.some((g) => meetsGroup(scores, g));
    if (!allOk || !orOk) {
      const parts: string[] = [];
      if (req.all && !allOk) parts.push(formatGroup(req.all));
      if (req.or && !orOk) parts.push(req.or.map(formatGroup).join(' or '));
      warnings.push(`${def.name} multiclass prerequisite not met: requires ${parts.join(', ')}`);
    }
  }
  return warnings;
}

/** Lists pending choices (subclass, ASI/feat levels, and unfilled choice effects). */
export function computePendingChoices(
  classes: ResolvedClass[],
  feats: EngineFeatEntry[],
  choiceEffects: {
    id: string;
    label: string;
    kind: PendingChoice['kind'];
    count: number;
    from: string[];
    source: string;
  }[]
): PendingChoice[] {
  const pending: PendingChoice[] = [];

  for (const { entry, def } of classes) {
    if (!def) continue;
    if (def.subclassLevel !== undefined && entry.level >= def.subclassLevel && !entry.subclass) {
      pending.push({
        id: `${def.ref}.subclass`,
        kind: 'subclass',
        label: def.subclassTitle ? `Choose ${def.name} ${def.subclassTitle}` : `Choose ${def.name} subclass`,
        classRef: def.ref,
        className: def.name,
        level: def.subclassLevel,
        count: 1,
        source: def.ref
      });
    }
    if (def.featProgression) {
      for (const lv of def.featProgression) {
        if (lv > entry.level) continue;
        const pickKey = `asi.${lv}`;
        const pickedInClass = (entry.picks?.[pickKey]?.length ?? 0) > 0;
        const pickedAsFeat = feats.some((f) => f.from === 'asi' && f.level === lv);
        if (!pickedInClass && !pickedAsFeat) {
          pending.push({
            id: `${def.ref}.asi.${lv}`,
            kind: 'asi',
            label: `${def.name} ${lv}: Ability Score Improvement or Feat`,
            classRef: def.ref,
            className: def.name,
            level: lv,
            count: 1,
            source: def.ref
          });
        }
      }
    }
  }

  for (const ce of choiceEffects) {
    const picked = classes.reduce((sum, { entry }) => sum + (entry.picks?.[ce.id]?.length ?? 0), 0);
    if (picked < ce.count) {
      pending.push({
        id: ce.id,
        kind: ce.kind,
        label: ce.label,
        count: ce.count - picked,
        from: ce.from,
        source: ce.source
      });
    }
  }

  return pending;
}

export interface HitDieSpend {
  die: string;
  count: number;
  healed: number;
}

/** Pure reducer applying a short rest to character play state. */
export function shortRest(
  state: EngineCharacter['state'],
  view: Pick<SheetView, 'hp' | 'hitDice' | 'resources'>,
  spend: HitDieSpend[] = []
): EngineCharacter['state'] {
  const resourcesUsed = { ...state.resourcesUsed };
  for (const r of view.resources) {
    if (r.recover === 'short') resourcesUsed[r.id] = 0;
  }

  const hitDiceUsed = { ...(state.hitDiceUsed ?? {}) };
  let hpCurrent = state.hp.current;
  for (const s of spend) {
    const pool = view.hitDice.find((p) => p.die === s.die);
    if (!pool || s.count <= 0) continue;
    const actual = Math.min(pool.remaining, Math.trunc(s.count));
    if (actual <= 0) continue;
    hitDiceUsed[s.die] = (hitDiceUsed[s.die] ?? 0) + actual;
    hpCurrent = Math.min(view.hp.max.value, hpCurrent + Math.max(0, Math.trunc(s.healed)));
  }

  return {
    ...state,
    hp: { ...state.hp, current: hpCurrent },
    hitDiceUsed,
    pactSlotsUsed: 0,
    resourcesUsed
  };
}

/** Pure reducer applying a long rest to character play state. */
export function longRest(
  state: EngineCharacter['state'],
  view: Pick<SheetView, 'ruleset' | 'hp' | 'hitDice' | 'resources'>
): EngineCharacter['state'] {
  const ruleset = getRuleset(view.ruleset);
  const resourcesUsed = { ...state.resourcesUsed };
  for (const r of view.resources) {
    if (r.recover === 'short' || r.recover === 'long' || r.recover === 'dawn') {
      resourcesUsed[r.id] = 0;
    }
  }

  const totalDice = view.hitDice.reduce((sum, p) => sum + p.total, 0);
  let budget = ruleset.hitDiceRecoveredOnLongRest(totalDice);
  const hitDiceUsed = { ...(state.hitDiceUsed ?? {}) };
  // Recover largest Hit Dice first when budget is limited (2014).
  for (const pool of [...view.hitDice].sort((a, b) => b.faces - a.faces)) {
    if (budget <= 0) break;
    const used = Math.max(0, hitDiceUsed[pool.die] ?? 0);
    const recover = Math.min(used, budget);
    hitDiceUsed[pool.die] = used - recover;
    budget -= recover;
  }

  return {
    ...state,
    hp: { current: view.hp.max.value, temp: 0 },
    hitDiceUsed,
    slotsUsed: {},
    pactSlotsUsed: 0,
    resourcesUsed,
    deathSaves: { successes: 0, failures: 0 },
    exhaustion: Math.max(0, (state.exhaustion ?? 0) - 1)
  };
}
