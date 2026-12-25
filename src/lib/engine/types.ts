// Pure domain types for the Tome Sheet rules engine.
// No Svelte, no Dexie, no DOM, no I/O.

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];
export type AbilityScores = Record<Ability, number>;

export type RulesetId = '2014' | '2024';

export type StatKey =
  | 'ac'
  | 'initiative'
  | 'speed.walk'
  | 'speed.fly'
  | 'speed.swim'
  | 'speed.climb'
  | 'speed.burrow'
  | 'hp.max'
  | 'prof'
  | 'passive.perception'
  | 'spell.dc'
  | 'spell.attack'
  | 'spell.cantrips'
  | 'spell.prepared'
  | 'attack.melee'
  | 'attack.ranged'
  | `ability.${Ability}`
  | `mod.${Ability}`
  | `save.${Ability}`
  | `skill.${string}`;

export const STANDARD_SKILLS: readonly { key: string; label: string; ability: Ability }[] = [
  { key: 'acrobatics', label: 'Acrobatics', ability: 'dex' },
  { key: 'animal handling', label: 'Animal Handling', ability: 'wis' },
  { key: 'arcana', label: 'Arcana', ability: 'int' },
  { key: 'athletics', label: 'Athletics', ability: 'str' },
  { key: 'deception', label: 'Deception', ability: 'cha' },
  { key: 'history', label: 'History', ability: 'int' },
  { key: 'insight', label: 'Insight', ability: 'wis' },
  { key: 'intimidation', label: 'Intimidation', ability: 'cha' },
  { key: 'investigation', label: 'Investigation', ability: 'int' },
  { key: 'medicine', label: 'Medicine', ability: 'wis' },
  { key: 'nature', label: 'Nature', ability: 'int' },
  { key: 'perception', label: 'Perception', ability: 'wis' },
  { key: 'performance', label: 'Performance', ability: 'cha' },
  { key: 'persuasion', label: 'Persuasion', ability: 'cha' },
  { key: 'religion', label: 'Religion', ability: 'int' },
  { key: 'sleight of hand', label: 'Sleight of Hand', ability: 'dex' },
  { key: 'stealth', label: 'Stealth', ability: 'dex' },
  { key: 'survival', label: 'Survival', ability: 'wis' }
];

const FIXED_STATS = new Set<string>([
  'ac',
  'initiative',
  'speed.walk',
  'speed.fly',
  'speed.swim',
  'speed.climb',
  'speed.burrow',
  'hp.max',
  'prof',
  'passive.perception',
  'spell.dc',
  'spell.attack',
  'spell.cantrips',
  'spell.prepared',
  'attack.melee',
  'attack.ranged'
]);
const ABILITY_SET = new Set<string>(ABILITIES);
const SKILL_SET = new Set<string>(STANDARD_SKILLS.map((s) => s.key));

export function isValidStatKey(key: string): key is StatKey {
  if (FIXED_STATS.has(key)) return true;
  const dot = key.indexOf('.');
  if (dot <= 0) return false;
  const prefix = key.slice(0, dot);
  const rest = key.slice(dot + 1);
  if (prefix === 'ability' || prefix === 'mod' || prefix === 'save') return ABILITY_SET.has(rest);
  if (prefix === 'skill') return SKILL_SET.has(rest);
  return false;
}

export type Expr = string | number;

export type Cond =
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond }
  | { armor: 'none' | 'light' | 'medium' | 'heavy' | 'any' }
  | { shield: boolean }
  | { class: string; min?: number }
  | { toggle: string }
  | { weapon: { prop?: string; category?: string; ranged?: boolean } };

export type ProfKind = 'skill' | 'save' | 'tool' | 'weapon' | 'armor' | 'language';
export type ProfRank = 'none' | 'half' | 'proficient' | 'expertise';
export type GrantKind = 'speed' | 'sense' | 'resist' | 'immune' | 'vuln' | 'adv' | 'dis';
export type RecoverKind = 'short' | 'long' | 'dawn' | 'manual';
export type ActionKind = 'action' | 'bonus' | 'reaction' | 'free';
export type ChoiceKind = 'feat' | 'skill' | 'tool' | 'language' | 'spell' | 'feature' | 'asi';

export type Effect =
  | { t: 'bonus'; stat: StatKey; value: Expr; stack?: string; needs?: Cond; label?: string }
  | { t: 'set'; stat: StatKey; value: Expr; mode: 'max' | 'force'; needs?: Cond; label?: string }
  | { t: 'acFormula'; label: string; base: Expr; adds: Ability[]; maxDex?: number; needs?: Cond }
  | { t: 'prof'; kind: ProfKind; key: string; rank?: Exclude<ProfRank, 'none'>; needs?: Cond }
  | { t: 'grant'; kind: GrantKind; key: string; value?: Expr; needs?: Cond }
  | { t: 'attack'; applies: Cond; bonus?: Expr; damage?: Expr; note?: string; label?: string }
  | { t: 'resource'; id: string; label: string; max: Expr; recover: RecoverKind; needs?: Cond }
  | { t: 'action'; name: string; kind: ActionKind; uses?: { resource: string; cost: number }; needs?: Cond }
  | { t: 'spells'; mode: 'known' | 'always-prepared' | 'innate'; refs: string[]; ability?: Ability; needs?: Cond }
  | { t: 'choice'; id: string; label: string; kind: ChoiceKind; count: Expr; from: string[]; needs?: Cond }
  | { t: 'note'; text: string; needs?: Cond };

export interface EffectPackEntry {
  coverage: 'full' | 'partial' | 'prose';
  effects: Effect[];
}

export interface EffectPack {
  schema: 1;
  ruleset: RulesetId;
  pack: string;
  entries: Record<string, EffectPackEntry>;
}

export type SourceKind =
  | 'base'
  | 'species'
  | 'subspecies'
  | 'background'
  | 'class'
  | 'subclass'
  | 'feat'
  | 'item'
  | 'condition';

export interface EffectSource {
  id: string;
  label: string;
  kind: SourceKind;
  effects: Effect[];
}

export type ScaleValue = number | string;
export type ScaleTable = Record<string, Record<number, ScaleValue>>;

export type CasterProgression = 'full' | '1/2' | 'artificer' | '1/3' | 'pact' | 'none';

export interface ClassFeatureDef {
  ref: string;
  name: string;
  level: number;
  subclass?: string;
}

export interface MulticlassRequirement {
  all?: Partial<Record<Ability, number>>;
  or?: Partial<Record<Ability, number>>[];
}

export interface ClassDef {
  ref: string;
  name: string;
  ruleset: RulesetId;
  hd: number; // e.g. 6, 8, 10, 12
  saves: Ability[];
  armorProficiencies: string[];
  weaponProficiencies: string[];
  toolProficiencies: string[];
  multiclassArmorProficiencies?: string[];
  multiclassWeaponProficiencies?: string[];
  multiclassRequirements?: MulticlassRequirement;
  /** Levels in this class that grant an Ability Score Improvement / Feat. */
  featProgression?: number[];
  /** Level at which this class chooses its subclass. */
  subclassLevel?: number;
  subclassTitle?: string;
  casterProgression: CasterProgression;
  spellcastingAbility?: Ability;
  /** Cantrips known indexed by class level (1-based: index 0 = level 1). */
  cantripsKnown?: number[];
  /** Fixed spells known indexed by class level (1-based: index 0 = level 1). */
  spellsKnown?: number[];
  /** Fixed spells prepared/known indexed by class level (1-based: index 0 = level 1). */
  preparedCount?: number[];
  /** Translated expression for spells prepared (e.g. "max(1, level + mod.int)"). */
  preparedFormula?: string;
  /** Slot counts per class level (outer: level-1, inner: slot level-1). */
  rowsSpellProgression?: number[][];
  /** Pact magic slots per class level (number of slots and slot level). */
  pactProgression?: { slots: number; level: number }[];
  /** Named scale tables keyed by normalized snake_case column name. */
  scaleTables: ScaleTable;
  features: ClassFeatureDef[];
}

export interface WeaponDef {
  kind: 'weapon';
  ref: string;
  name: string;
  damage: string;
  damageType?: string;
  versatile?: string;
  category: 'simple' | 'martial';
  ranged: boolean;
  properties: string[]; // lowercased 5etools codes: 'f', 't', 'l', 'h', '2h', 'v', 'a', 'ld', 'r'
  mastery?: string[];
}

export interface ArmorDef {
  kind: 'armor';
  ref: string;
  name: string;
  armorType: 'light' | 'medium' | 'heavy' | 'shield';
  baseAc: number;
  maxDex?: number;
  stealthDisadvantage?: boolean;
  minStr?: number;
}

export type ItemDef = WeaponDef | ArmorDef;

export interface EngineContent {
  /** Effects authored in packs or produced by importers, keyed by entity ref. */
  sources: Record<string, EffectSource>;
  /** Class definitions keyed by class ref (lowercase). */
  classes: Record<string, ClassDef>;
  /** Item definitions (weapons, armor, shields) keyed by item ref (lowercase). */
  items: Record<string, ItemDef>;
}

// Structural input expected by derive() (compatible with schema v3 Character).
export interface EngineChoice {
  name: string;
  ref?: string;
}

export interface EngineHpGain {
  method: 'max' | 'average' | 'rolled' | 'manual';
  value: number;
}

export interface EngineClassLevel {
  class: EngineChoice;
  subclass?: EngineChoice;
  level: number;
  picks?: Record<string, EngineChoice[]>;
  hpGain?: EngineHpGain[];
}

export interface EngineEquipmentItem {
  item?: string;
  name: string;
  quantity: number;
  equipped?: boolean;
  attuned?: boolean;
  notes?: string;
}

export interface EngineAsiChoice {
  source: 'species' | 'subspecies' | 'background' | 'asi' | 'feat' | 'other';
  bonuses: Partial<Record<Ability, number>>;
}

export interface EngineFeatEntry {
  feat: EngineChoice;
  from: 'asi' | 'background' | 'species' | 'class' | 'other';
  level?: number;
}

export interface EngineSkillChoice {
  key: string;
  rank?: Exclude<ProfRank, 'none'>;
  from?: string;
}

export interface EngineSpellEntry {
  ref: EngineChoice;
  classId?: string;
  from: string;
  prepared?: boolean;
  /** True for cantrips (level 0) when known without needing a book lookup. */
  isCantrip?: boolean;
}

export interface EngineCharacter {
  id: string;
  updatedAt?: string;
  details: {
    name: string;
    ruleset: RulesetId;
    notes?: string;
  };
  build: {
    species?: EngineChoice;
    subspecies?: EngineChoice;
    background?: EngineChoice;
    classes: EngineClassLevel[];
    baseScores: AbilityScores;
    asiChoices: EngineAsiChoice[];
    feats: EngineFeatEntry[];
    skills: EngineSkillChoice[];
    spells?: EngineSpellEntry[];
    equipment: EngineEquipmentItem[];
  };
  state: {
    hp: { current: number; temp: number };
    hitDiceUsed?: Record<string, number>;
    slotsUsed?: Record<number, number>;
    pactSlotsUsed?: number;
    toggles: Record<string, boolean>;
    conditions: string[];
    resourcesUsed: Record<string, number>;
    deathSaves?: { successes: number; failures: number };
    exhaustion?: number;
  };
  overrides: Record<string, { value: number | string; note?: string }>;
}

// ---- SheetView output ----------------------------------------------------------------------

export interface StatPart {
  label: string;
  delta: number | string;
  source: string;
}

export interface DerivedStat<T = number> {
  value: T;
  parts: StatPart[];
  overridden?: boolean;
  overrideNote?: string;
  error?: string;
}

export interface SkillView {
  key: string;
  label: string;
  ability: Ability;
  rank: ProfRank;
  stat: DerivedStat;
}

export interface AttackRow {
  name: string;
  ref?: string;
  proficient: boolean;
  ability: Ability;
  toHit: DerivedStat;
  damage: string;
  damageBonus: DerivedStat;
  damageType?: string;
  properties: string[];
  notes: string[];
}

export interface HitDiePool {
  die: string; // e.g. "d10"
  faces: number;
  total: number;
  used: number;
  remaining: number;
}

export interface SlotLevelView {
  level: number;
  max: number;
  used: number;
  remaining: number;
}

export interface PendingChoice {
  id: string;
  kind: 'subclass' | 'asi' | 'feat' | 'skill' | 'tool' | 'language' | 'spell' | 'feature';
  label: string;
  classRef?: string;
  className?: string;
  level?: number;
  count: number;
  from?: string[];
  source: string;
}

export interface ClassSpellcastingView {
  classRef: string;
  className: string;
  ability: Ability;
  dc: DerivedStat;
  attack: DerivedStat;
  cantrips: DerivedStat;
  prepared: DerivedStat;
  preparedMode: 'prepared' | 'known' | 'none';
  cantripsSelected: number;
  spellsPreparedOrKnown: number;
  alwaysPrepared: string[];
}

export interface SpellcastingView {
  casterLevel: number;
  slots: number[]; // slot counts for spell levels 1..9 (trailing zeros trimmed)
  slotLevels: SlotLevelView[];
  pactSlots?: { slots: number; level: number; used: number; remaining: number };
  byClass: ClassSpellcastingView[];
}

export interface ResourceView {
  id: string;
  label: string;
  max: DerivedStat;
  used: number;
  recover: RecoverKind;
  source: string;
}

export interface ActionView {
  name: string;
  kind: ActionKind;
  uses?: { resource: string; cost: number };
  source: string;
}

export interface FeatureView {
  id: string;
  label: string;
  kind: SourceKind;
  notes: string[];
}

export interface SheetView {
  name: string;
  ruleset: RulesetId;
  totalLevel: number;
  classesLabel: string;
  prof: DerivedStat;
  abilities: Record<Ability, { score: DerivedStat; mod: DerivedStat }>;
  saves: Record<Ability, DerivedStat>;
  skills: Record<string, SkillView>;
  passivePerception: DerivedStat;
  initiative: DerivedStat;
  speed: Record<string, DerivedStat>;
  ac: DerivedStat;
  hp: { max: DerivedStat; current: number; temp: number };
  hitDice: HitDiePool[];
  attacks: AttackRow[];
  spellcasting: SpellcastingView;
  resources: ResourceView[];
  actions: ActionView[];
  scales: Record<string, ScaleValue>;
  features: FeatureView[];
  pendingChoices: PendingChoice[];
  multiclassWarnings: string[];
  grants: {
    senses: Record<string, number | string>;
    resists: string[];
    immunes: string[];
    vulns: string[];
    adv: string[];
    dis: string[];
    languages: string[];
    tools: string[];
    weapons: string[];
    armors: string[];
  };
  stats: Record<string, DerivedStat<number | string>>;
  overrides: Record<string, { value: number | string; note?: string }>;
  errors: string[];
}
