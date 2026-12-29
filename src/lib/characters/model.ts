import type { Edition } from '../edition';
import { isSubclassOf } from './classes';
import { isSubspeciesOf } from './species';

// Character domain model. Pure data and rules: no Svelte, no database, no styling.
// Persistence lives in repository.ts, orchestration in service.ts.

/**
 * Version of the character record shape. Backups carry their own, separate format
 * version (added with backup/restore) so the two can evolve independently of the
 * IndexedDB schema version in db.ts.
 *
 * 1: selections stored as bare book ids.
 * 2: selections stored as `Choice` ({ name, ref? }) so homebrew and manual entries work.
 */
export const CHARACTER_SCHEMA_VERSION = 2;

/** Id of an entity in the book-data store, e.g. `spell|fireball|xphb`. */
export type EntityRef = string;

/**
 * A selection on the sheet. `name` is always present and is what the sheet shows, so it works
 * offline and for homebrew. `ref` links to book data when the player picked from the books.
 */
export interface Choice {
  name: string;
  ref?: EntityRef;
}

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];
export type AbilityScores = Record<Ability, number>;

/** Increases to some abilities, e.g. `{ dex: 2, wis: 1 }`. */
export type ScoreBonus = Partial<Record<Ability, number>>;

/** Where a bonus came from. `other` is for feats, ability score improvements, items and homebrew. */
export const BONUS_SOURCES = ['species', 'subspecies', 'background', 'other'] as const;
export type BonusSource = (typeof BONUS_SOURCES)[number];
export type AbilityBonuses = Partial<Record<BonusSource, ScoreBonus>>;

/** One entry per class so multiclassing needs no schema change later. */
export interface ClassLevel {
  class: Choice;
  subclass?: Choice;
  level: number;
}

export interface EquipmentItem {
  item?: EntityRef; // omitted for custom items
  name: string;
  quantity: number;
  notes?: string;
}

export interface LevelRecord {
  level: number; // total character level reached
  class?: EntityRef; // class that gained the level
  at: string; // ISO timestamp
}

export interface Character {
  id: string;
  schemaVersion: number;
  createdAt: string; // ISO timestamps
  updatedAt: string;
  details: {
    name: string;
    ruleset: Edition;
    notes?: string;
  };
  choices: {
    species?: Choice;
    subspecies?: Choice; // 2014 subrace; a `ref` here must belong to the species `ref`
    background?: Choice;
    classes: ClassLevel[];
    abilityScores: AbilityScores; // base scores; bonuses are kept separately and added on top
    abilityBonuses?: AbilityBonuses;
    skills: string[]; // proficient skills, 5etools keys such as `athletics`
    feats: Choice[];
    spells: Choice[];
  };
  equipment: EquipmentItem[];
  state?: CharacterStateV3;
  overrides?: Record<string, { value: number | string; note?: string }>;
  progression: {
    history: LevelRecord[];
  };
}

export interface NewCharacterInput {
  name: string;
  ruleset: Edition;
  id?: string;
  now?: Date;
}

export function newCharacter({ name, ruleset, id, now = new Date() }: NewCharacterInput): Character {
  const stamp = now.toISOString();
  return {
    id: id ?? crypto.randomUUID(),
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    createdAt: stamp,
    updatedAt: stamp,
    details: { name: name.trim(), ruleset },
    choices: {
      classes: [],
      abilityScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      skills: [],
      feats: [],
      spells: []
    },
    equipment: [],
    progression: { history: [] }
  };
}

export const abilityModifier = (score: number) => Math.floor((score - 10) / 2);

/** Sum of all bonuses per ability. */
export function abilityBonusTotals(c: Character): AbilityScores {
  const totals = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  for (const bonus of Object.values(c.choices.abilityBonuses ?? {})) for (const a of ABILITIES) totals[a] += bonus?.[a] ?? 0;
  return totals;
}

/** Base scores plus every bonus. */
export function finalScores(c: Character): AbilityScores {
  const bonus = abilityBonusTotals(c);
  const scores = { ...c.choices.abilityScores };
  for (const a of ABILITIES) scores[a] += bonus[a];
  return scores;
}

/** Removes the bonuses from the given sources (used when the book pick they came from changes). */
export function dropBonuses(bonuses: AbilityBonuses | undefined, sources: BonusSource[]): AbilityBonuses | undefined {
  if (!bonuses) return undefined;
  const rest = { ...bonuses };
  for (const s of sources) delete rest[s];
  return Object.keys(rest).length ? rest : undefined;
}

export const totalLevel = (c: Character) => c.choices.classes.reduce((sum, k) => sum + k.level, 0);

export function characterSummary(c: Character): string {
  const classes = c.choices.classes.map((k) => `${k.class.name} ${k.level}`).join(' / ');
  return [c.choices.species?.name, classes || 'No class yet', `${c.details.ruleset} rules`].filter(Boolean).join(' · ');
}

// ---- Choices -------------------------------------------------------------------------------

/** A readable name for a book id, used when upgrading records that only stored the id. */
export const nameFromRef = (ref: EntityRef) => (ref.split('|')[1] ?? ref).replace(/\b\w/g, (ch) => ch.toUpperCase());

/**
 * Applies text typed by the player to a selection. Editing the name of a book pick turns it into a
 * custom entry, because the book link would no longer describe what is on the sheet.
 */
export function withName(choice: Choice | undefined, name: string): Choice | undefined {
  if (name.trim() === '') return undefined;
  return choice && choice.name === name ? choice : { name };
}

// ---- Normalising and migrating -------------------------------------------------------------

const cleanChoice = (c: Choice | undefined): Choice | undefined => {
  const name = typeof c?.name === 'string' ? c.name.trim() : '';
  return name ? (c?.ref ? { name, ref: c.ref } : { name }) : undefined;
};
const cleanChoices = (list: Choice[]) => list.map(cleanChoice).filter((c): c is Choice => !!c);

/** Drops zero increases and empty sources. Anything else is left for validation to reject. */
function cleanBonuses(bonuses: AbilityBonuses | undefined): AbilityBonuses | undefined {
  if (!bonuses) return undefined;
  const out: Record<string, unknown> = {};
  for (const [source, bonus] of Object.entries(bonuses)) {
    if (typeof bonus === 'object' && bonus !== null) {
      const kept = Object.entries(bonus).filter(([, n]) => n !== 0);
      if (kept.length) out[source] = Object.fromEntries(kept);
    } else out[source] = bonus;
  }
  return Object.keys(out).length ? (out as AbilityBonuses) : undefined;
}

/**
 * Tidies a character before it is saved: trims text, drops blank rows (a half-typed row on the
 * sheet is not an error) and removes a subrace book link that no longer matches the species.
 */
export function normalizeCharacter(c: Character): Character {
  const species = cleanChoice(c.choices.species);
  let subspecies = cleanChoice(c.choices.subspecies);
  if (subspecies?.ref && !(species?.ref && isSubspeciesOf(subspecies.ref, species.ref))) subspecies = { name: subspecies.name };

  const choices: Character['choices'] = {
    ...c.choices,
    species,
    subspecies,
    background: cleanChoice(c.choices.background),
    classes: c.choices.classes.flatMap((k) => {
      const cls = cleanChoice(k.class);
      if (!cls) return [];
      let subclass = cleanChoice(k.subclass);
      if (subclass?.ref && !(cls.ref && isSubclassOf(subclass.ref, cls.ref))) subclass = { name: subclass.name };
      return [{ ...k, class: cls, subclass }];
    }),
    feats: cleanChoices(c.choices.feats),
    spells: cleanChoices(c.choices.spells)
  };
  for (const key of ['species', 'subspecies', 'background'] as const) if (!choices[key]) delete choices[key];
  for (const k of choices.classes) if (!k.subclass) delete k.subclass;

  const bonuses = cleanBonuses(c.choices.abilityBonuses);
  if (bonuses) choices.abilityBonuses = bonuses;
  else delete choices.abilityBonuses;

  const equipment = c.equipment.flatMap((e) => {
    const name = e.name.trim();
    if (!name) return [];
    const notes = e.notes?.trim();
    const { notes: _drop, ...rest } = e;
    return [{ ...rest, name, ...(notes ? { notes } : {}) }];
  });

  return { ...c, details: { ...c.details, name: c.details.name.trim() }, choices, equipment };
}

/**
 * Upgrades an older record to the current shape. Apply it to anything read from storage or from
 * a backup; records already current, or not recognisably a character, are returned unchanged.
 */
export function migrateCharacter(raw: unknown): unknown {
  if (!isObject(raw) || raw.schemaVersion !== 1 || !isObject(raw.choices)) return raw;
  const toChoice = (v: unknown) => (typeof v === 'string' ? ({ name: nameFromRef(v), ref: v } satisfies Choice) : v);
  const list = (v: unknown) => (Array.isArray(v) ? v.map(toChoice) : v);
  const old = raw.choices;
  return {
    ...raw,
    schemaVersion: 2,
    choices: {
      ...old,
      species: toChoice(old.species),
      subspecies: toChoice(old.subspecies),
      background: toChoice(old.background),
      classes: Array.isArray(old.classes)
        ? old.classes.map((k) => (isObject(k) ? { ...k, class: toChoice(k.class), subclass: toChoice(k.subclass) } : k))
        : old.classes,
      feats: list(old.feats),
      spells: list(old.spells)
    }
  };
}

// ---- Validation ----------------------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max = Infinity): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isIso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isChoice = (v: unknown): boolean => isObject(v) && typeof v.name === 'string' && v.name.trim() !== '' && (v.ref === undefined || typeof v.ref === 'string');

/** Returns a list of problems; an empty list means the value is a usable Character. */
export function validateCharacter(value: unknown): string[] {
  if (!isObject(value)) return ['Character must be an object'];
  const errors: string[] = [];
  const bad = (msg: string) => errors.push(msg);

  if (typeof value.id !== 'string' || !value.id) bad('id must be a non-empty string');
  if (!isInt(value.schemaVersion, 1)) bad('schemaVersion must be a positive integer');
  else if ((value.schemaVersion as number) > CHARACTER_SCHEMA_VERSION) bad('Character was saved by a newer version of the app');
  if (!isIso(value.createdAt)) bad('createdAt must be an ISO timestamp');
  if (!isIso(value.updatedAt)) bad('updatedAt must be an ISO timestamp');

  const d = value.details;
  if (!isObject(d)) bad('details must be an object');
  else {
    if (typeof d.name !== 'string' || !d.name.trim()) bad('details.name must be a non-empty string');
    if (d.ruleset !== '2014' && d.ruleset !== '2024') bad('details.ruleset must be "2014" or "2024"');
    if (d.notes !== undefined && typeof d.notes !== 'string') bad('details.notes must be a string');
  }

  const c = value.choices;
  if (!isObject(c)) bad('choices must be an object');
  else {
    for (const key of ['species', 'subspecies', 'background'] as const) {
      if (c[key] !== undefined && !isChoice(c[key])) bad(`choices.${key} needs a name and an optional book id`);
    }
    const sub = c.subspecies;
    const sp = c.species;
    if (isObject(sub) && typeof sub.ref === 'string' && !(isObject(sp) && typeof sp.ref === 'string' && isSubspeciesOf(sub.ref, sp.ref))) {
      bad('choices.subspecies must belong to the chosen species');
    }
    if (!Array.isArray(c.classes)) bad('choices.classes must be an array');
    else
      c.classes.forEach((k, i) => {
        if (!isObject(k) || !isChoice(k.class) || !isInt(k.level, 1, 20)) bad(`choices.classes[${i}] needs a class name and a level from 1 to 20`);
        else if (k.subclass !== undefined && !isChoice(k.subclass)) bad(`choices.classes[${i}].subclass needs a name`);
        else if (isObject(k.subclass) && typeof k.subclass.ref === 'string' && !(isObject(k.class) && typeof k.class.ref === 'string' && isSubclassOf(k.subclass.ref, k.class.ref))) {
          bad(`choices.classes[${i}].subclass must belong to the chosen class`);
        }
      });
    const scores = c.abilityScores;
    if (!isObject(scores)) bad('choices.abilityScores must be an object');
    else for (const a of ABILITIES) if (!isInt(scores[a], 1, 30)) bad(`choices.abilityScores.${a} must be an integer from 1 to 30`);
    if (c.abilityBonuses !== undefined) {
      if (!isObject(c.abilityBonuses)) bad('choices.abilityBonuses must be an object');
      else
        for (const [source, bonus] of Object.entries(c.abilityBonuses)) {
          if (!(BONUS_SOURCES as readonly string[]).includes(source) || !isObject(bonus)) bad(`choices.abilityBonuses.${source} is not valid`);
          else
            for (const [a, n] of Object.entries(bonus)) {
              if (!(ABILITIES as readonly string[]).includes(a) || !isInt(n, -10, 20)) bad(`choices.abilityBonuses.${source}.${a} must be a whole number from -10 to 20`);
            }
        }
    }
    if (!isStringArray(c.skills)) bad('choices.skills must be an array of strings');
    for (const key of ['feats', 'spells'] as const) {
      if (!Array.isArray(c[key]) || !(c[key] as unknown[]).every(isChoice)) bad(`choices.${key} must be a list of named entries`);
    }
  }

  if (!Array.isArray(value.equipment)) bad('equipment must be an array');
  else
    value.equipment.forEach((e, i) => {
      if (!isObject(e) || typeof e.name !== 'string' || !e.name || !isInt(e.quantity, 0)) bad(`equipment[${i}] needs a name and a non-negative whole quantity`);
      else if ((e.item !== undefined && typeof e.item !== 'string') || (e.notes !== undefined && typeof e.notes !== 'string')) bad(`equipment[${i}] has an invalid item or notes`);
    });

  const p = value.progression;
  if (!isObject(p) || !Array.isArray(p.history)) bad('progression.history must be an array');
  else
    p.history.forEach((h, i) => {
      if (!isObject(h) || !isInt(h.level, 1) || !isIso(h.at) || (h.class !== undefined && typeof h.class !== 'string')) bad(`progression.history[${i}] is invalid`);
    });

  return errors;
}

// ---- Schema v3 (engine-ready shape; migration is pure and non-breaking for v2 UI) -----------

export const CHARACTER_V3_SCHEMA_VERSION = 3;

export interface HpGainV3 {
  method: 'max' | 'average' | 'rolled' | 'manual';
  value: number;
}

export interface ClassLevelV3 {
  class: Choice;
  subclass?: Choice;
  level: number;
  picks: Record<string, Choice[]>;
  hpGain: HpGainV3[];
}

export interface AsiChoiceV3 {
  source: 'species' | 'subspecies' | 'background' | 'asi' | 'feat' | 'other';
  bonuses: ScoreBonus;
}

export interface FeatEntryV3 {
  feat: Choice;
  from: 'asi' | 'background' | 'species' | 'class' | 'other';
  level?: number;
}

export interface SkillChoiceV3 {
  key: string;
  rank: 'half' | 'proficient' | 'expertise';
  from?: string;
}

export interface SpellEntryV3 {
  ref: Choice;
  classId?: string;
  from: string;
  prepared?: boolean;
}

export interface EquipmentItemV3 extends EquipmentItem {
  equipped?: boolean;
  attuned?: boolean;
  container?: string;
}

export interface CharacterStateV3 {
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

export interface CharacterV3 {
  id: string;
  schemaVersion: 3;
  createdAt: string;
  updatedAt: string;
  details: Character['details'];
  build: {
    species?: Choice;
    subspecies?: Choice;
    background?: Choice;
    classes: ClassLevelV3[];
    baseScores: AbilityScores;
    asiChoices: AsiChoiceV3[];
    feats: FeatEntryV3[];
    skills: SkillChoiceV3[];
    spells: SpellEntryV3[];
    equipment: EquipmentItemV3[];
    enabledSources: string[];
  };
  state: CharacterStateV3;
  overrides: Record<string, { value: number | string; note?: string }>;
  progression: { history: LevelRecord[] };
}

export const defaultCharacterState = (): CharacterStateV3 => ({
  hp: { current: 0, temp: 0 },
  hitDiceUsed: {},
  slotsUsed: {},
  pactSlotsUsed: 0,
  resourcesUsed: {},
  toggles: {},
  conditions: [],
  deathSaves: { successes: 0, failures: 0 },
  exhaustion: 0,
  inspiration: false,
  currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 }
});

/** Pure migration from a v2 Character to schema v3. */
export function migrateV2ToV3(c: Character): CharacterV3 {
  const asiChoices: AsiChoiceV3[] = [];
  for (const [source, bonuses] of Object.entries(c.choices.abilityBonuses ?? {})) {
    if (bonuses && Object.keys(bonuses).length > 0) {
      asiChoices.push({ source: source as AsiChoiceV3['source'], bonuses: { ...bonuses } });
    }
  }
  const coreSources = c.details.ruleset === '2024' ? ['XPHB'] : ['PHB'];
  return {
    id: c.id,
    schemaVersion: 3,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    details: { ...c.details },
    build: {
      ...(c.choices.species ? { species: { ...c.choices.species } } : {}),
      ...(c.choices.subspecies ? { subspecies: { ...c.choices.subspecies } } : {}),
      ...(c.choices.background ? { background: { ...c.choices.background } } : {}),
      classes: c.choices.classes.map((k) => ({
        class: { ...k.class },
        ...(k.subclass ? { subclass: { ...k.subclass } } : {}),
        level: k.level,
        picks: {},
        hpGain: []
      })),
      baseScores: { ...c.choices.abilityScores },
      asiChoices,
      feats: c.choices.feats.map((feat) => ({ feat: { ...feat }, from: 'other' })),
      skills: c.choices.skills.map((key) => ({ key, rank: 'proficient' })),
      spells: c.choices.spells.map((ref) => ({ ref: { ...ref }, from: 'manual' })),
      equipment: c.equipment.map((e) => ({ ...e })),
      enabledSources: coreSources
    },
    state: c.state ? { ...defaultCharacterState(), ...c.state } : defaultCharacterState(),
    overrides: c.overrides ? { ...c.overrides } : {},
    progression: { history: [...c.progression.history] }
  };
}

/** Upgrades v1 -> v2 -> v3 or v2 -> v3; leaves v3 or unrecognized records unchanged. */
export function migrateCharacterToV3(raw: unknown): unknown {
  const v2 = migrateCharacter(raw);
  if (!isObject(v2)) return v2;
  if (v2.schemaVersion === 3) return v2;
  if (v2.schemaVersion === 2 && validateCharacter(v2).length === 0) {
    return migrateV2ToV3(v2 as unknown as Character);
  }
  return v2;
}

/** Validates a schema v3 character record. */
export function validateCharacterV3(value: unknown): string[] {
  if (!isObject(value)) return ['CharacterV3 must be an object'];
  const errors: string[] = [];
  const bad = (msg: string) => errors.push(msg);

  if (typeof value.id !== 'string' || !value.id) bad('id must be a non-empty string');
  if (value.schemaVersion !== CHARACTER_V3_SCHEMA_VERSION) bad('schemaVersion must be 3');
  if (!isIso(value.createdAt)) bad('createdAt must be an ISO timestamp');
  if (!isIso(value.updatedAt)) bad('updatedAt must be an ISO timestamp');

  if (!isObject(value.details)) bad('details must be an object');
  else {
    if (typeof value.details.name !== 'string' || !value.details.name.trim()) bad('details.name must be a non-empty string');
    if (value.details.ruleset !== '2014' && value.details.ruleset !== '2024') bad('details.ruleset must be "2014" or "2024"');
  }

  if (!isObject(value.build)) bad('build must be an object');
  else {
    if (!Array.isArray(value.build.classes)) bad('build.classes must be an array');
    if (!isObject(value.build.baseScores)) bad('build.baseScores must be an object');
    else for (const a of ABILITIES) if (!isInt(value.build.baseScores[a], 1, 30)) bad(`build.baseScores.${a} must be an integer from 1 to 30`);
    if (!Array.isArray(value.build.asiChoices)) bad('build.asiChoices must be an array');
    if (!Array.isArray(value.build.feats)) bad('build.feats must be an array');
    if (!Array.isArray(value.build.skills)) bad('build.skills must be an array');
    if (!Array.isArray(value.build.spells)) bad('build.spells must be an array');
    if (!Array.isArray(value.build.equipment)) bad('build.equipment must be an array');
  }

  if (!isObject(value.state)) bad('state must be an object');
  if (!isObject(value.overrides)) bad('overrides must be an object');
  if (!isObject(value.progression) || !Array.isArray(value.progression.history)) bad('progression.history must be an array');

  return errors;
}

