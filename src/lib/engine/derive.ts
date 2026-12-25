import { evalExprSource, type ExprValue } from './expr';
import { getRuleset } from './rules5e';
import {
  ABILITIES,
  STANDARD_SKILLS,
  type Ability,
  type ActionView,
  type ArmorDef,
  type AttackRow,
  type ClassDef,
  type ClassSpellcastingView,
  type Cond,
  type DerivedStat,
  type Effect,
  type EffectSource,
  type EngineCharacter,
  type EngineContent,
  type FeatureView,
  type ProfRank,
  type ResourceView,
  type ScaleValue,
  type SheetView,
  type StatKey,
  type StatPart,
  type WeaponDef
} from './types';

interface SourcedEffect {
  sourceId: string;
  sourceLabel: string;
  effect: Effect;
}

interface CondContext {
  armorTypes: Set<'light' | 'medium' | 'heavy'>;
  hasShield: boolean;
  classLevels: Map<string, number>;
  toggles: Record<string, boolean>;
  weapon?: WeaponDef;
}

const PROF_ORDER: Record<ProfRank, number> = {
  none: 0,
  half: 1,
  proficient: 2,
  expertise: 3
};

function higherRank(a: ProfRank, b: ProfRank): ProfRank {
  return PROF_ORDER[b] > PROF_ORDER[a] ? b : a;
}

function evalCond(cond: Cond | undefined, ctx: CondContext): boolean {
  if (!cond) return true;
  if ('all' in cond) return cond.all.every((c) => evalCond(c, ctx));
  if ('any' in cond) return cond.any.some((c) => evalCond(c, ctx));
  if ('not' in cond) return !evalCond(cond.not, ctx);
  if ('armor' in cond) {
    if (cond.armor === 'none') return ctx.armorTypes.size === 0;
    if (cond.armor === 'any') return ctx.armorTypes.size > 0;
    return ctx.armorTypes.has(cond.armor);
  }
  if ('shield' in cond) return ctx.hasShield === cond.shield;
  if ('class' in cond) {
    const lv = ctx.classLevels.get(cond.class.toLowerCase()) ?? 0;
    return lv >= (cond.min ?? 1);
  }
  if ('toggle' in cond) return Boolean(ctx.toggles[cond.toggle]);
  if ('weapon' in cond) {
    const w = ctx.weapon;
    if (!w) return false;
    if (cond.weapon.ranged !== undefined && w.ranged !== cond.weapon.ranged) return false;
    if (cond.weapon.category !== undefined && w.category !== cond.weapon.category) return false;
    if (cond.weapon.prop !== undefined && !w.properties.includes(cond.weapon.prop.toLowerCase())) return false;
    return true;
  }
  return false;
}

function uniqueStrings(list: Iterable<string>): string[] {
  return [...new Set([...list].map((s) => s.toLowerCase()))].sort();
}

function resolveNumber(
  expr: string | number,
  lookup: (ref: string) => ExprValue | undefined,
  errors: string[],
  statErrors: Map<string, string>,
  statKey: string,
  label: string
): number | undefined {
  try {
    const val = evalExprSource(expr, lookup);
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      const msg = `${label}: expected a number from "${expr}", got ${JSON.stringify(val)}`;
      errors.push(msg);
      statErrors.set(statKey, msg);
      return undefined;
    }
    return val;
  } catch (e) {
    const msg = `${label}: ${e instanceof Error ? e.message : String(e)}`;
    errors.push(msg);
    statErrors.set(statKey, msg);
    return undefined;
  }
}

function applyStatModifiers(
  statKey: StatKey,
  baseParts: StatPart[],
  baseValue: number,
  effects: SourcedEffect[],
  lookup: (ref: string) => ExprValue | undefined,
  errors: string[],
  statErrors: Map<string, string>
): DerivedStat {
  const parts = [...baseParts];
  let total = baseValue;
  const stacked = new Map<string, { value: number; part: StatPart }>();

  for (const se of effects) {
    const ef = se.effect;
    if (ef.t !== 'bonus' || ef.stat !== statKey) continue;
    const label = ef.label ?? se.sourceLabel;
    const delta = resolveNumber(ef.value, lookup, errors, statErrors, statKey, label);
    if (delta === undefined) continue;
    const part: StatPart = { label, delta, source: se.sourceId };
    if (ef.stack) {
      const prev = stacked.get(ef.stack);
      if (!prev || delta > prev.value) stacked.set(ef.stack, { value: delta, part });
    } else {
      total += delta;
      parts.push(part);
    }
  }
  for (const entry of stacked.values()) {
    total += entry.value;
    parts.push(entry.part);
  }

  for (const se of effects) {
    const ef = se.effect;
    if (ef.t !== 'set' || ef.stat !== statKey) continue;
    const label = ef.label ?? se.sourceLabel;
    const val = resolveNumber(ef.value, lookup, errors, statErrors, statKey, label);
    if (val === undefined) continue;
    if (ef.mode === 'max') {
      if (val > total) {
        parts.push({ label: `${label} (min ${val})`, delta: val - total, source: se.sourceId });
        total = val;
      }
    } else if (ef.mode === 'force') {
      parts.length = 0;
      parts.push({ label: `${label} (set)`, delta: val, source: se.sourceId });
      total = val;
    }
  }

  const err = statErrors.get(statKey);
  return { value: total, parts, ...(err ? { error: err } : {}) };
}

/** Pure derivation pipeline: EngineCharacter + EngineContent -> SheetView. */
export function derive(character: EngineCharacter, content: EngineContent): SheetView {
  const ruleset = getRuleset(character.details.ruleset);
  const errors: string[] = [];
  const statErrors = new Map<string, string>();
  const sources: EffectSource[] = [];
  const seenSourceIds = new Set<string>();

  const addSource = (src: EffectSource) => {
    if (seenSourceIds.has(src.id)) return;
    seenSourceIds.add(src.id);
    sources.push(src);
  };

  // ---- 1. Collect class levels, scale values, and active equipment metadata ----
  const classLevels = new Map<string, number>();
  const resolvedClasses: { entry: EngineCharacter['build']['classes'][number]; def?: ClassDef }[] = [];
  let totalLevel = 0;
  const scales: Record<string, ScaleValue> = {};

  for (const entry of character.build.classes) {
    totalLevel += entry.level;
    const key = entry.class.name.toLowerCase();
    classLevels.set(key, (classLevels.get(key) ?? 0) + entry.level);
    const ref = entry.class.ref?.toLowerCase();
    const def = ref ? content.classes[ref] : undefined;
    resolvedClasses.push({ entry, def });
    if (def) {
      for (const [col, table] of Object.entries(def.scaleTables)) {
        const val = table[entry.level];
        if (val !== undefined) {
          scales[col] = val;
          scales[`${key}.${col}`] = val;
        }
      }
    }
  }

  const equippedArmors: ArmorDef[] = [];
  const equippedWeapons: WeaponDef[] = [];
  const armorTypes = new Set<'light' | 'medium' | 'heavy'>();
  let hasShield = false;
  let shieldDef: ArmorDef | undefined;

  for (const eq of character.build.equipment) {
    if (!eq.equipped) continue;
    const ref = eq.item?.toLowerCase();
    const def = ref ? content.items[ref] : undefined;
    if (!def) continue;
    if (def.kind === 'armor') {
      if (def.armorType === 'shield') {
        hasShield = true;
        if (!shieldDef || def.baseAc > shieldDef.baseAc) shieldDef = def;
      } else {
        equippedArmors.push(def);
        armorTypes.add(def.armorType);
      }
    } else if (def.kind === 'weapon') {
      equippedWeapons.push(def);
    }
  }

  const baseCondCtx: CondContext = {
    armorTypes,
    hasShield,
    classLevels,
    toggles: character.state.toggles ?? {}
  };

  // ---- 2. Gather sources & effects ----
  const pushRefSource = (ref: string | undefined, fallbackLabel: string, kind: EffectSource['kind']) => {
    if (!ref) return;
    const src = content.sources[ref.toLowerCase()];
    if (src) addSource(src);
    else addSource({ id: ref.toLowerCase(), label: fallbackLabel, kind, effects: [] });
  };

  if (character.build.species) pushRefSource(character.build.species.ref, character.build.species.name, 'species');
  if (character.build.subspecies) pushRefSource(character.build.subspecies.ref, character.build.subspecies.name, 'subspecies');
  if (character.build.background) pushRefSource(character.build.background.ref, character.build.background.name, 'background');

  resolvedClasses.forEach(({ entry, def }, idx) => {
    if (!def) return;
    const classEffects: Effect[] = [];
    if (idx === 0) {
      for (const ab of def.saves) classEffects.push({ t: 'prof', kind: 'save', key: ab });
      for (const a of def.armorProficiencies) classEffects.push({ t: 'prof', kind: 'armor', key: a });
      for (const w of def.weaponProficiencies) classEffects.push({ t: 'prof', kind: 'weapon', key: w });
      for (const t of def.toolProficiencies) classEffects.push({ t: 'prof', kind: 'tool', key: t });
    } else {
      for (const a of def.multiclassArmorProficiencies ?? []) classEffects.push({ t: 'prof', kind: 'armor', key: a });
      for (const w of def.multiclassWeaponProficiencies ?? []) classEffects.push({ t: 'prof', kind: 'weapon', key: w });
    }
    addSource({ id: def.ref, label: def.name, kind: 'class', effects: classEffects });

    const subclassRef = entry.subclass?.ref?.toLowerCase();
    for (const f of def.features) {
      if (f.level > entry.level) continue;
      if (f.subclass && f.subclass.toLowerCase() !== subclassRef) continue;
      const fSrc = content.sources[f.ref.toLowerCase()];
      if (fSrc) addSource(fSrc);
      else addSource({ id: f.ref.toLowerCase(), label: f.name, kind: f.subclass ? 'subclass' : 'class', effects: [{ t: 'note', text: f.name }] });
    }
  });

  for (const f of character.build.feats) {
    pushRefSource(f.feat.ref, f.feat.name, 'feat');
  }
  for (const eq of character.build.equipment) {
    if (eq.equipped && eq.item) {
      const src = content.sources[eq.item.toLowerCase()];
      if (src) addSource(src);
    }
  }
  for (const cond of character.state.conditions) {
    pushRefSource(`condition|${cond.toLowerCase()}`, cond, 'condition');
  }

  const allEffects: SourcedEffect[] = [];
  const features: FeatureView[] = [];
  for (const src of sources) {
    const notes: string[] = [];
    for (const effect of src.effects) {
      // Weapon-specific attack effects are evaluated per attack row later.
      if (effect.t === 'attack') {
        allEffects.push({ sourceId: src.id, sourceLabel: src.label, effect });
        continue;
      }
      if ('needs' in effect && effect.needs && !evalCond(effect.needs, baseCondCtx)) continue;
      if (effect.t === 'note') notes.push(effect.text);
      allEffects.push({ sourceId: src.id, sourceLabel: src.label, effect });
    }
    if (src.kind !== 'base') {
      features.push({ id: src.id, label: src.label, kind: src.kind, notes });
    }
  }

  // ---- 3. Build expression lookup progressively ----
  const vars = new Map<string, ExprValue>();
  const lookup = (ref: string) => vars.get(ref);
  vars.set('level', totalLevel);
  for (const [cls, lv] of classLevels) vars.set(`class.${cls}.level`, lv);
  for (const [k, v] of Object.entries(scales)) vars.set(`scale.${k}`, v);

  // Proficiency bonus
  const baseProf = ruleset.proficiencyBonus(totalLevel);
  const prof = applyStatModifiers(
    'prof',
    [{ label: `Level ${totalLevel}`, delta: baseProf, source: 'base' }],
    baseProf,
    allEffects,
    lookup,
    errors,
    statErrors
  );
  vars.set('prof', prof.value);

  // Ability scores & modifiers
  const abilities = {} as Record<Ability, { score: DerivedStat; mod: DerivedStat }>;
  for (const ab of ABILITIES) {
    const base = character.build.baseScores[ab] ?? 10;
    const parts: StatPart[] = [{ label: 'Base', delta: base, source: 'base' }];
    let total = base;
    for (const asi of character.build.asiChoices) {
      const inc = asi.bonuses[ab];
      if (inc) {
        total += inc;
        parts.push({ label: asi.source, delta: inc, source: `asi:${asi.source}` });
      }
    }
    const score = applyStatModifiers(`ability.${ab}`, parts, total, allEffects, lookup, errors, statErrors);
    vars.set(`ability.${ab}`, score.value);
    const baseMod = ruleset.abilityModifier(score.value);
    const mod = applyStatModifiers(
      `mod.${ab}`,
      [{ label: `${ab.toUpperCase()} ${score.value}`, delta: baseMod, source: 'base' }],
      baseMod,
      allEffects,
      lookup,
      errors,
      statErrors
    );
    vars.set(`mod.${ab}`, mod.value);
    abilities[ab] = { score, mod };
  }

  // ---- 4. Collect proficiencies and grants ----
  const saveProfs = new Set<Ability>();
  const skillRanks = new Map<string, ProfRank>();
  const toolProfs = new Set<string>();
  const weaponProfs = new Set<string>();
  const armorProfs = new Set<string>();
  const languages = new Set<string>();
  const senses: Record<string, number | string> = {};
  const resists = new Set<string>();
  const immunes = new Set<string>();
  const vulns = new Set<string>();
  const adv = new Set<string>();
  const dis = new Set<string>();
  const speedGrants: Record<string, number> = {};

  for (const sk of character.build.skills) {
    const k = sk.key.toLowerCase();
    skillRanks.set(k, higherRank(skillRanks.get(k) ?? 'none', sk.rank ?? 'proficient'));
  }

  for (const se of allEffects) {
    const ef = se.effect;
    if (ef.t === 'prof') {
      const key = ef.key.toLowerCase();
      if (ef.kind === 'save' && (ABILITIES as readonly string[]).includes(key)) saveProfs.add(key as Ability);
      else if (ef.kind === 'skill') skillRanks.set(key, higherRank(skillRanks.get(key) ?? 'none', ef.rank ?? 'proficient'));
      else if (ef.kind === 'tool') toolProfs.add(key);
      else if (ef.kind === 'weapon') weaponProfs.add(key);
      else if (ef.kind === 'armor') armorProfs.add(key);
      else if (ef.kind === 'language') languages.add(key);
    } else if (ef.t === 'grant') {
      const key = ef.key.toLowerCase();
      if (ef.kind === 'speed' && ef.value !== undefined) {
        const val = resolveNumber(ef.value, lookup, errors, statErrors, `speed.${key}`, se.sourceLabel);
        if (val !== undefined) speedGrants[key] = Math.max(speedGrants[key] ?? 0, val);
      } else if (ef.kind === 'sense') {
        senses[key] = ef.value ?? 'yes';
      } else if (ef.kind === 'resist') resists.add(key);
      else if (ef.kind === 'immune') immunes.add(key);
      else if (ef.kind === 'vuln') vulns.add(key);
      else if (ef.kind === 'adv') adv.add(key);
      else if (ef.kind === 'dis') dis.add(key);
    }
  }

  // ---- 5. Saves, skills, passive perception, initiative, speed ----
  const saves = {} as Record<Ability, DerivedStat>;
  for (const ab of ABILITIES) {
    const parts: StatPart[] = [{ label: `${ab.toUpperCase()} mod`, delta: abilities[ab].mod.value, source: `mod.${ab}` }];
    let val = abilities[ab].mod.value;
    if (saveProfs.has(ab)) {
      val += prof.value;
      parts.push({ label: 'Proficiency', delta: prof.value, source: 'prof' });
    }
    saves[ab] = applyStatModifiers(`save.${ab}`, parts, val, allEffects, lookup, errors, statErrors);
  }

  const skills: Record<string, SheetView['skills'][string]> = {};
  for (const sk of STANDARD_SKILLS) {
    const rank = skillRanks.get(sk.key) ?? 'none';
    const mod = abilities[sk.ability].mod.value;
    const parts: StatPart[] = [{ label: `${sk.ability.toUpperCase()} mod`, delta: mod, source: `mod.${sk.ability}` }];
    let val = mod;
    if (rank === 'half') {
      const half = Math.floor(prof.value / 2);
      val += half;
      parts.push({ label: 'Half proficiency', delta: half, source: 'prof' });
    } else if (rank === 'proficient') {
      val += prof.value;
      parts.push({ label: 'Proficiency', delta: prof.value, source: 'prof' });
    } else if (rank === 'expertise') {
      val += prof.value * 2;
      parts.push({ label: 'Expertise', delta: prof.value * 2, source: 'prof' });
    }
    const stat = applyStatModifiers(`skill.${sk.key}`, parts, val, allEffects, lookup, errors, statErrors);
    skills[sk.key] = { key: sk.key, label: sk.label, ability: sk.ability, rank, stat };
  }

  const passivePerception = applyStatModifiers(
    'passive.perception',
    [
      { label: 'Base', delta: 10, source: 'base' },
      { label: 'Perception', delta: skills.perception.stat.value, source: 'skill.perception' }
    ],
    10 + skills.perception.stat.value,
    allEffects,
    lookup,
    errors,
    statErrors
  );

  const initiative = applyStatModifiers(
    'initiative',
    [{ label: 'DEX mod', delta: abilities.dex.mod.value, source: 'mod.dex' }],
    abilities.dex.mod.value,
    allEffects,
    lookup,
    errors,
    statErrors
  );

  const speed: Record<string, DerivedStat> = {};
  const walkBase = speedGrants.walk ?? 30;
  speed.walk = applyStatModifiers(
    'speed.walk',
    [{ label: speedGrants.walk !== undefined ? 'Species' : 'Default', delta: walkBase, source: 'base' }],
    walkBase,
    allEffects,
    lookup,
    errors,
    statErrors
  );
  for (const kind of ['fly', 'swim', 'climb', 'burrow'] as const) {
    if (speedGrants[kind] !== undefined) {
      speed[kind] = applyStatModifiers(
        `speed.${kind}`,
        [{ label: 'Base', delta: speedGrants[kind], source: 'base' }],
        speedGrants[kind],
        allEffects,
        lookup,
        errors,
        statErrors
      );
    }
  }

  // ---- 6. Armor Class ----
  const acCandidates: { value: number; parts: StatPart[] }[] = [
    {
      value: 10 + abilities.dex.mod.value,
      parts: [
        { label: 'Unarmored', delta: 10, source: 'base' },
        { label: 'DEX mod', delta: abilities.dex.mod.value, source: 'mod.dex' }
      ]
    }
  ];

  for (const armor of equippedArmors) {
    const parts: StatPart[] = [{ label: armor.name, delta: armor.baseAc, source: armor.ref }];
    let val = armor.baseAc;
    if (armor.armorType === 'light') {
      val += abilities.dex.mod.value;
      parts.push({ label: 'DEX mod', delta: abilities.dex.mod.value, source: 'mod.dex' });
    } else if (armor.armorType === 'medium') {
      const dexAdd = Math.min(abilities.dex.mod.value, armor.maxDex ?? 2);
      val += dexAdd;
      parts.push({ label: `DEX mod (max ${armor.maxDex ?? 2})`, delta: dexAdd, source: 'mod.dex' });
    }
    acCandidates.push({ value: val, parts });
  }

  for (const se of allEffects) {
    const ef = se.effect;
    if (ef.t !== 'acFormula') continue;
    const baseVal = resolveNumber(ef.base, lookup, errors, statErrors, 'ac', ef.label);
    if (baseVal === undefined) continue;
    const parts: StatPart[] = [{ label: ef.label, delta: baseVal, source: se.sourceId }];
    let val = baseVal;
    for (const ab of ef.adds) {
      let mod = abilities[ab].mod.value;
      if (ab === 'dex' && ef.maxDex !== undefined) mod = Math.min(mod, ef.maxDex);
      val += mod;
      parts.push({ label: `${ab.toUpperCase()} mod`, delta: mod, source: `mod.${ab}` });
    }
    acCandidates.push({ value: val, parts });
  }

  let bestAc = acCandidates[0];
  for (const cand of acCandidates) if (cand.value > bestAc.value) bestAc = cand;

  const acEffects: SourcedEffect[] = [...allEffects];
  if (shieldDef) {
    acEffects.push({
      sourceId: shieldDef.ref,
      sourceLabel: shieldDef.name,
      effect: { t: 'bonus', stat: 'ac', value: shieldDef.baseAc, stack: 'shield', label: shieldDef.name }
    });
  }
  const ac = applyStatModifiers('ac', bestAc.parts, bestAc.value, acEffects, lookup, errors, statErrors);

  // ---- 7. Hit Points ----
  const hpParts: StatPart[] = [];
  let hpBase = 0;
  let isFirstLevel = true;
  for (const { entry, def } of resolvedClasses) {
    if (!def) continue;
    for (let i = 0; i < entry.level; i++) {
      const recorded = entry.hpGain?.[i];
      let gain: number;
      let label: string;
      if (isFirstLevel) {
        gain = recorded?.value ?? def.hd;
        label = `${def.name} 1 (d${def.hd} max)`;
        isFirstLevel = false;
      } else if (recorded) {
        gain = recorded.value;
        label = `${def.name} ${i + 1} (${recorded.method})`;
      } else {
        gain = ruleset.averageHpGain(def.hd);
        label = `${def.name} ${i + 1} (avg)`;
      }
      hpBase += gain;
      hpParts.push({ label, delta: gain, source: def.ref });
    }
  }
  if (totalLevel > 0 && abilities.con.mod.value !== 0) {
    const conTotal = totalLevel * abilities.con.mod.value;
    hpBase += conTotal;
    hpParts.push({ label: `CON (${abilities.con.mod.value} × ${totalLevel})`, delta: conTotal, source: 'mod.con' });
  }
  const hpMax = applyStatModifiers('hp.max', hpParts, hpBase, allEffects, lookup, errors, statErrors);

  // ---- 8. Resources and actions ----
  const resources: ResourceView[] = [];
  for (const se of allEffects) {
    const ef = se.effect;
    if (ef.t !== 'resource') continue;
    const maxVal = resolveNumber(ef.max, lookup, errors, statErrors, `res.${ef.id}.max`, ef.label) ?? 0;
    const maxStat: DerivedStat = { value: maxVal, parts: [{ label: ef.label, delta: maxVal, source: se.sourceId }] };
    vars.set(`res.${ef.id}.max`, maxVal);
    resources.push({
      id: ef.id,
      label: ef.label,
      max: maxStat,
      used: character.state.resourcesUsed[ef.id] ?? 0,
      recover: ef.recover,
      source: se.sourceId
    });
  }

  const actions: ActionView[] = [];
  for (const se of allEffects) {
    if (se.effect.t === 'action') {
      actions.push({ name: se.effect.name, kind: se.effect.kind, uses: se.effect.uses, source: se.sourceId });
    }
  }

  // ---- 9. Attacks from equipped weapons ----
  const attacks: AttackRow[] = equippedWeapons.map((w) => {
    const hasFinesse = w.properties.includes('f');
    let ab: Ability = w.ranged ? 'dex' : 'str';
    if (hasFinesse) ab = abilities.dex.mod.value >= abilities.str.mod.value ? 'dex' : 'str';
    const proficient =
      weaponProfs.has(w.category) ||
      weaponProfs.has(w.name.toLowerCase()) ||
      weaponProfs.has('all');

    const hitParts: StatPart[] = [{ label: `${ab.toUpperCase()} mod`, delta: abilities[ab].mod.value, source: `mod.${ab}` }];
    let hitVal = abilities[ab].mod.value;
    if (proficient) {
      hitVal += prof.value;
      hitParts.push({ label: 'Proficiency', delta: prof.value, source: 'prof' });
    }

    const dmgParts: StatPart[] = [{ label: `${ab.toUpperCase()} mod`, delta: abilities[ab].mod.value, source: `mod.${ab}` }];
    let dmgVal = abilities[ab].mod.value;
    const notes: string[] = [];

    const weaponCtx: CondContext = { ...baseCondCtx, weapon: w };
    for (const se of allEffects) {
      const ef = se.effect;
      if (ef.t !== 'attack') continue;
      if (!evalCond(ef.applies, weaponCtx)) continue;
      const label = ef.label ?? se.sourceLabel;
      if (ef.bonus !== undefined) {
        const b = resolveNumber(ef.bonus, lookup, errors, statErrors, `attack.${w.name}`, label);
        if (b !== undefined) {
          hitVal += b;
          hitParts.push({ label, delta: b, source: se.sourceId });
        }
      }
      if (ef.damage !== undefined) {
        const d = resolveNumber(ef.damage, lookup, errors, statErrors, `attack.${w.name}`, label);
        if (d !== undefined) {
          dmgVal += d;
          dmgParts.push({ label, delta: d, source: se.sourceId });
        }
      }
      if (ef.note) notes.push(ef.note);
    }

    return {
      name: w.name,
      ref: w.ref,
      proficient,
      ability: ab,
      toHit: { value: hitVal, parts: hitParts },
      damage: w.damage,
      damageBonus: { value: dmgVal, parts: dmgParts },
      damageType: w.damageType,
      properties: w.properties,
      notes
    };
  });

  // ---- 10. Spellcasting ----
  const spellClasses = resolvedClasses.filter(({ def }) => def && def.casterProgression !== 'none' && def.spellcastingAbility);
  const nonPactClasses = spellClasses.filter(({ def }) => def!.casterProgression !== 'pact');
  let casterLevel = 0;
  let slots: number[] = [];
  let pactSlots: { slots: number; level: number } | undefined;

  if (nonPactClasses.length === 1) {
    const { entry, def } = nonPactClasses[0];
    casterLevel = ruleset.multiclassCasterContribution(def!.casterProgression, entry.level);
    const row = def!.rowsSpellProgression?.[entry.level - 1];
    slots = row ? [...row] : ruleset.multiclassSlots(casterLevel);
  } else if (nonPactClasses.length >= 2) {
    for (const { entry, def } of nonPactClasses) {
      casterLevel += ruleset.multiclassCasterContribution(def!.casterProgression, entry.level);
    }
    slots = ruleset.multiclassSlots(casterLevel);
  }

  for (const { entry, def } of spellClasses) {
    if (def!.casterProgression === 'pact' && def!.pactProgression) {
      pactSlots = def!.pactProgression[entry.level - 1];
    }
  }

  const byClass: ClassSpellcastingView[] = spellClasses.map(({ entry, def }) => {
    const ab = def!.spellcastingAbility!;
    const mod = abilities[ab].mod.value;
    const dcParts: StatPart[] = [
      { label: 'Base', delta: 8, source: 'base' },
      { label: 'Proficiency', delta: prof.value, source: 'prof' },
      { label: `${ab.toUpperCase()} mod`, delta: mod, source: `mod.${ab}` }
    ];
    const atkParts: StatPart[] = [
      { label: 'Proficiency', delta: prof.value, source: 'prof' },
      { label: `${ab.toUpperCase()} mod`, delta: mod, source: `mod.${ab}` }
    ];
    const cantripsVal = def!.cantripsKnown?.[entry.level - 1] ?? 0;
    let preparedVal = 0;
    if (def!.preparedCount?.[entry.level - 1] !== undefined) {
      preparedVal = def!.preparedCount[entry.level - 1];
    } else if (def!.preparedFormula) {
      const classLookup = (ref: string) => (ref === 'level' ? entry.level : lookup(ref));
      preparedVal = resolveNumber(def!.preparedFormula, classLookup, errors, statErrors, 'spell.prepared', `${def!.name} prepared`) ?? 0;
    }

    return {
      classRef: def!.ref,
      className: def!.name,
      ability: ab,
      dc: applyStatModifiers('spell.dc', dcParts, 8 + prof.value + mod, allEffects, lookup, errors, statErrors),
      attack: applyStatModifiers('spell.attack', atkParts, prof.value + mod, allEffects, lookup, errors, statErrors),
      cantrips: applyStatModifiers('spell.cantrips', [{ label: `${def!.name} ${entry.level}`, delta: cantripsVal, source: def!.ref }], cantripsVal, allEffects, lookup, errors, statErrors),
      prepared: applyStatModifiers('spell.prepared', [{ label: `${def!.name} ${entry.level}`, delta: preparedVal, source: def!.ref }], preparedVal, allEffects, lookup, errors, statErrors)
    };
  });

  // ---- 11. Flat stat index & apply manual overrides last ----
  const stats: Record<string, DerivedStat<number | string>> = {
    ac,
    initiative,
    'hp.max': hpMax,
    prof,
    'passive.perception': passivePerception
  };
  for (const [k, s] of Object.entries(speed)) stats[`speed.${k}`] = s;
  for (const ab of ABILITIES) {
    stats[`ability.${ab}`] = abilities[ab].score;
    stats[`mod.${ab}`] = abilities[ab].mod;
    stats[`save.${ab}`] = saves[ab];
  }
  for (const [k, sk] of Object.entries(skills)) stats[`skill.${k}`] = sk.stat;
  if (byClass[0]) {
    stats['spell.dc'] = byClass[0].dc;
    stats['spell.attack'] = byClass[0].attack;
    stats['spell.cantrips'] = byClass[0].cantrips;
    stats['spell.prepared'] = byClass[0].prepared;
  }

  for (const [key, ov] of Object.entries(character.overrides ?? {})) {
    const existing = stats[key];
    const overriddenStat: DerivedStat<any> = {
      value: ov.value,
      parts: [
        ...(existing?.parts ?? []),
        { label: ov.note ? `Override (${ov.note})` : 'Override', delta: ov.value, source: 'override' }
      ],
      overridden: true,
      ...(ov.note ? { overrideNote: ov.note } : {})
    };
    stats[key] = overriddenStat;
    if (key === 'ac') Object.assign(ac, overriddenStat);
    else if (key === 'initiative') Object.assign(initiative, overriddenStat);
    else if (key === 'hp.max') Object.assign(hpMax, overriddenStat);
    else if (key === 'prof') Object.assign(prof, overriddenStat);
    else if (key === 'passive.perception') Object.assign(passivePerception, overriddenStat);
    else if (key.startsWith('speed.')) speed[key.slice(6)] = overriddenStat;
    else if (key.startsWith('ability.')) abilities[key.slice(8) as Ability].score = overriddenStat;
    else if (key.startsWith('mod.')) abilities[key.slice(4) as Ability].mod = overriddenStat;
    else if (key.startsWith('save.')) saves[key.slice(5) as Ability] = overriddenStat;
    else if (key.startsWith('skill.') && skills[key.slice(6)]) skills[key.slice(6)].stat = overriddenStat;
    else if (byClass[0] && key === 'spell.dc') byClass[0].dc = overriddenStat;
    else if (byClass[0] && key === 'spell.attack') byClass[0].attack = overriddenStat;
    else if (byClass[0] && key === 'spell.cantrips') byClass[0].cantrips = overriddenStat;
    else if (byClass[0] && key === 'spell.prepared') byClass[0].prepared = overriddenStat;
  }

  const classesLabel =
    character.build.classes.map((k) => `${k.class.name} ${k.level}`).join(' / ') || 'No class yet';

  return {
    name: character.details.name,
    ruleset: character.details.ruleset,
    totalLevel,
    classesLabel,
    prof,
    abilities,
    saves,
    skills,
    passivePerception,
    initiative,
    speed,
    ac,
    hp: { max: hpMax, current: character.state.hp.current, temp: character.state.hp.temp },
    attacks,
    spellcasting: { casterLevel, slots, ...(pactSlots ? { pactSlots } : {}), byClass },
    resources,
    actions,
    scales,
    features,
    grants: {
      senses,
      resists: uniqueStrings(resists),
      immunes: uniqueStrings(immunes),
      vulns: uniqueStrings(vulns),
      adv: uniqueStrings(adv),
      dis: uniqueStrings(dis),
      languages: uniqueStrings(languages),
      tools: uniqueStrings(toolProfs),
      weapons: uniqueStrings(weaponProfs),
      armors: uniqueStrings(armorProfs)
    },
    stats,
    overrides: character.overrides ?? {},
    errors
  };
}
