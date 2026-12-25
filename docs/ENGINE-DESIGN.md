# Tome Sheet: engine and sheet design (v0.1 draft)

Place this file at `docs/ENGINE-DESIGN.md`. It is the plan for turning Tome Sheet from a book reference with a manual sheet into a rules-driven, MPMB-style character sheet. Read it fully once. It supersedes the M4 to M7 plan in `HANDOFF.md`. Section 13 is the work to start with.

Status words: **Decided** means do it. **Proposed** means a default the owner can change. **Verify** means check against the book or data before relying on it.

## 1. Goals and non-goals

Goals
- A character sheet that is the main screen and looks like a real D&D sheet: ability scores, saves, skills, combat numbers, attacks, features, equipment, spells.
- Automated calculation for classes, subclasses, multiclassing, feats, equipment and spells, in both 2014 and 2024 rules, driven by the synced 5etools data plus our own effect packs.
- Every derived number can be explained ("AC 19 = 16 chain mail + 2 shield + 1 Defense") and manually overridden.
- Offline-first, autosave, installable PWA on phones, tablets and desktop.
- A theme system and layout presets that are pure data and independent of the rules engine.

Non-goals for now: running MPMB add-on scripts, a DM encounter manager, AI-generated art, multiplayer. Dice rolling, a player-side combat tracker, portraits and community content packs come after the engine is proven (section 13).

## 2. Principles (all Decided)

1. **Pure core.** `derive(character, content) => SheetView` is a pure function with no I/O, no clock, no randomness. Everything else (storage, UI) wraps it.
2. **Automation is progressive.** A feature with no authored effects shows as prose from the book and never blocks a character. Coverage grows over time.
3. **Provenance everywhere.** Every number carries the list of sources that produced it.
4. **Overrides win.** A manual override replaces a derived value and is shown as overridden.
5. **Data, not code.** Content packs, themes and layouts are validated JSON. No `eval`, no `new Function`, no executing third-party scripts.
6. **No book text in this repo.** Effect packs hold our own structured effects keyed by 5etools entity id. Descriptions always come from the synced data at runtime.
7. **One ruleset per character** (2014 or 2024). The edition differences live in data and a small `rules` module.
8. **Don't copy MPMB code or data.** Its repo is GPL-3.0 and the owner has not decided a licence stance. Reading it for ideas is fine.

## 3. Architecture

```
Library (exists)         Content                  Engine (pure)            Sheet UI
sync, catalog, search -> importers + effect  ->   derive(character,   ->   panels, layouts,
entry renderer           packs, scale tables      content)                 themes, actions
                              ^                        ^
                              |                        |
                        user packs (later)       Character (IndexedDB)
```

New directories (existing ones stay as they are):

```
src/lib/engine/      types.ts  expr.ts  derive.ts  rules5e.ts  spellcasting.ts  progression.ts
src/lib/content/     importers/  packs/ (registry)  validate.ts  coverage.ts
src/lib/sheet/       SheetView.svelte  panels/  layouts/  actions.ts  explain/ (breakdown popovers)
src/lib/themes/      schema.ts  apply.ts  builtin/  store.ts
src/content/effects/ 2014/*.json  2024/*.json     (our effect packs, lazy-loaded per class or source)
```

Rules for dependencies: `engine` imports nothing from Svelte, Dexie or `sheet`. `sheet` imports `engine` types and the `SheetView` result only. `themes` imports nothing from `engine`. Components never touch the database (reads go through `src/lib/book/`, a small module to be created for entity reads).

## 4. Character data (schema v3)

The current schema (v2) stores choices and manual numbers. v3 separates three things: what defines the character (`build`), what changes during play (`state`), and manual corrections (`overrides`).

```ts
// Sketch, not final.
interface Character {
  id: string; schemaVersion: 3; createdAt: string; updatedAt: string;
  details: { name: string; ruleset: '2014' | '2024'; notes?: string; portrait?: PortraitRef };
  build: {
    species?: Choice; subspecies?: Choice; background?: Choice;
    classes: ClassLevel[];                 // ClassLevel gains `picks` and `hp` (below)
    baseScores: Record<Ability, number>;   // typed by the player (point buy / array / roll helper later)
    asiChoices: AsiChoice[];               // where 2024 background and species grants are assigned
    feats: { feat: Choice; from: 'asi' | 'background' | 'species' | 'class' | 'other'; level?: number }[];
    skills: SkillChoice[];                 // which proficiencies came from which choice
    spells: SpellEntry[];                  // { ref, classId?, from, prepared?: boolean }
    equipment: EquipmentItem[];            // gains equipped, attuned, container
    enabledSources: string[];              // books this character may draw from
  };
  state: {
    hp: { current: number; temp: number }; hitDiceUsed: Record<string, number>;
    slotsUsed: Record<number, number>; pactSlotsUsed: number;
    resourcesUsed: Record<string, number>; toggles: Record<string, boolean>; // "raging": true
    conditions: string[]; deathSaves: { successes: number; failures: number };
    exhaustion: number; inspiration: boolean; currency: Record<'cp'|'sp'|'ep'|'gp'|'pp', number>;
  };
  overrides: Record<StatKey, { value: number | string; note?: string }>;
  progression: { history: LevelRecord[] };
}
interface ClassLevel {
  class: Choice; subclass?: Choice; level: number;
  picks: Record<string, Choice[]>;   // keyed by choice id, e.g. "fighter.fighting-style", "wizard.spellbook"
  hpGain: { method: 'max' | 'average' | 'rolled' | 'manual'; value: number }[]; // one per level taken in this class
}
```

Migration v2 to v3 is a pure, tested function in `characters/model.ts`: `choices.*` moves to `build.*`, `abilityBonuses` become `asiChoices`, `equipment` moves under `build`, `state` and `overrides` get defaults. Old backups must still import (they pass through `migrateCharacter`). Keep the transaction-wrapped service functions from the review patch.

## 5. Effects and derivation

### 5.1 Effect model

An **effect** is a small data object attached to a **source** (a species trait, a class feature, a feat, an item, a condition). The engine collects effects from the character's sources, resolves their conditions, and applies them in dependency order.

```ts
// Sketch, not final.
type StatKey = 'ac' | 'initiative' | 'speed.walk' | 'speed.fly' | 'hp.max' | 'prof' | `ability.${Ability}` |
  `mod.${Ability}` | `save.${Ability}` | `skill.${string}` | 'passive.perception' | 'spell.dc' | 'spell.attack' | ...;

type Effect =
  | { t: 'bonus'; stat: StatKey; value: Expr; stack?: string }           // additive; same `stack` key applies once
  | { t: 'set'; stat: StatKey; value: Expr; mode: 'max' | 'force' }      // e.g. minimum score 19, forced value
  | { t: 'acFormula'; label: string; base: Expr; adds: Ability[]; needs?: Cond }  // best formula wins
  | { t: 'prof'; kind: 'skill'|'save'|'tool'|'weapon'|'armor'|'language'; key: string; rank?: 'half'|'proficient'|'expertise' }
  | { t: 'grant'; kind: 'speed'|'sense'|'resist'|'immune'|'vuln'|'adv'|'dis'; key: string; value?: Expr | string }
  | { t: 'attack'; applies: AttackSelector; bonus?: Expr; damage?: Expr; note?: string }
  | { t: 'resource'; id: string; label: string; max: Expr; recover: 'short' | 'long' | 'dawn' | 'manual' }
  | { t: 'action'; name: string; kind: 'action'|'bonus'|'reaction'|'free'; uses?: { resource: string; cost: number } }
  | { t: 'spells'; mode: 'known'|'always-prepared'|'innate'; refs: string[]; ability?: Ability; uses?: ... }
  | { t: 'choice'; id: string; label: string; kind: 'feat'|'skill'|'tool'|'language'|'spell'|'feature'|'asi'; count: Expr; from: ChoiceSource }
  | { t: 'note'; text: string };                                          // displayed, never calculated (prose fallback)

type Cond =
  | { all: Cond[] } | { any: Cond[] } | { not: Cond }
  | { armor: 'none' | 'light' | 'medium' | 'heavy' } | { shield: boolean }
  | { class: string; min?: number } | { toggle: string }                  // e.g. { toggle: 'raging' }
  | { weapon: { prop?: string; category?: string; ranged?: boolean } };   // for attack selectors
```

### 5.2 Stacking (Proposed)
- `bonus` effects stack unless they share a `stack` key, in which case only the largest applies (use this for same-named bonuses).
- `acFormula` effects compete: take the highest result. Armour from equipment is itself an `acFormula`.
- `set` with `max` takes the larger of current and given value. `force` wins over everything except a manual override.
- Duplicate sources are applied once (the same feat taken twice is one source unless the feat is repeatable).

### 5.3 Pipeline
1. **Sources.** Walk `build` and `state` to list sources: species, subspecies, background, each class level's features up to that level, subclass features, chosen feats, equipped and attuned items, active conditions.
2. **Effects.** Look up each source's effects: first from the effect pack, then from importer-generated effects (section 6.2). Sources with neither contribute a `note` effect built from the feature name.
3. **Scale values.** Class table columns become named values by level (section 6.3). Expressions can read them.
4. **Conditions.** Evaluate `Cond` against armour, toggles and levels, and drop inactive effects.
5. **Compute** in dependency order over a small graph: ability scores, modifiers, proficiency bonus, saves and skills, equipment and AC, speeds and senses, HP, attacks, spellcasting. Detect cycles and fail the one stat with an error note, not the whole sheet.
6. **Overrides** are applied last and flagged.
7. **Output** `SheetView`: every stat is `{ value, parts: [{ label, delta, source }], overridden?: boolean }`, plus grouped feature lists, resource lists, attack rows and spell lists.

`derive` should take well under 10 ms on a mid-range phone for a level 20 multiclass. Memoise per `updatedAt`.

### 5.4 Expression language (Decided: own, tiny, no eval)
- Literals: integers and dice strings kept as text (`"2d6"`), strings.
- References: `prof`, `level`, `mod.dex`, `ability.str`, `class.fighter.level`, `scale.rage_damage`, `res.rage.max`.
- Operators: `+ - * /` (integer division), unary `-`, comparison, `?:`.
- Functions (whitelist): `floor`, `ceil`, `min`, `max`, `half`, `third`.
- Parse once at pack load into an AST with a hand-written parser. Unknown identifiers are a validation error at load time, never a runtime crash.
- 5etools strings like `<$level$> + <$int_mod$>` (2014 `preparedSpells`) are translated by an importer, not interpreted at runtime.

## 6. Content

### 6.1 Three layers
1. **Book data** (existing): 5etools entities, synced, never committed.
2. **Importers** (code, tested): turn the structured parts of 5etools entities into effects automatically.
3. **Effect packs** (JSON, ours): hand-authored effects for what the data only describes in prose. Keyed by entity id.

User packs (homebrew and community content) use the same schema and are a later phase.

### 6.2 What importers can generate from today's data
Measured on the synced data: species, backgrounds and feats are 95 to 100% structured. Class and subclass features are only 3% and 9%.
- **Species:** size, `speed`, `darkvision`, `traitTags`, `resist`, `languageProficiencies`, `additionalSpells` (innate spells by level), and 2014 `ability` bonuses with `choose` options.
- **Backgrounds:** `skillProficiencies`, `toolProficiencies`, `languageProficiencies`, `feats` (origin feat), `startingEquipment`, and for 2024 the weighted `ability` choice (2/1 or 1/1/1).
- **Feats:** `ability` (ASI), `skillProficiencies`, `resist`, `additionalSpells`, `prerequisite` as warnings, `category`.
- **Classes:** `hd`, saving-throw `proficiency`, `startingProficiencies` (with skill `choose`), `multiclassing.proficienciesGained` and requirements, `casterProgression`, `spellcastingAbility`, cantrip and prepared-spell progressions, `rowsSpellProgression` (slots per level), `featProgression`, `primaryAbility`.
- **Items:** weapon `dmg1`, `dmg2`, `dmgType`, `property`, `mastery`, `weaponCategory`; armour `type`, `ac`, `stealth`, `strength`; `weight`, `value`.

### 6.3 Class table columns become scale values
`classTableGroups` has typed cells per level: plain numbers or strings ("Rages"), `{ type: 'bonus', value: 2 }` ("Rage Damage"), `{ type: 'dice', toRoll: [{ number: 3, faces: 6 }] }` ("Sneak Attack"). An importer turns each column into a named scale table (`scale.rage_damage` at level 7 is 2, `scale.sneak_attack` at level 5 is `3d6`). Effect packs then say "rage damage bonus equals `scale.rage_damage`" without restating the numbers. Slot tables come from `rowsSpellProgression`.

### 6.4 Effect pack format (Proposed)

```json
{
  "schema": 1, "ruleset": "2024", "pack": "core-barbarian",
  "entries": {
    "classFeature|rage|xphb|barbarian|xphb|1": {
      "coverage": "full",
      "effects": [
        { "t": "resource", "id": "rage", "label": "Rage", "max": "scale.rages", "recover": "long" },
        { "t": "action", "name": "Rage", "kind": "bonus", "uses": { "resource": "rage", "cost": 1 } },
        { "t": "attack", "applies": { "all": [{ "toggle": "raging" }, { "weapon": { "ranged": false } }] }, "damage": "scale.rage_damage", "note": "Strength-based melee attacks while raging" }
      ]
    },
    "classFeature|unarmored defense|xphb|barbarian|xphb|1": {
      "coverage": "full",
      "effects": [{ "t": "acFormula", "label": "Unarmored Defense", "base": "10", "adds": ["dex", "con"], "needs": { "all": [{ "armor": "none" }] } }]
    }
  }
}
```

Rules for packs: ids must exist in the synced data (checked by an on-demand network test); `coverage` is `full`, `partial` (some effects authored, the rest prose) or `prose`; no book text.

### 6.5 Coverage tracking
`scripts/coverage.ts` (network, on demand) lists every class feature, subclass feature and feat per class and edition with its coverage level and writes `docs/COVERAGE.md`. Authoring work is prioritised by this report. There are about 690 class features and 1,560 subclass features in the data. Most are descriptive and need no effects.

## 7. Progression and spellcasting

- **Proficiency bonus** from total level (`2 + floor((level - 1) / 4)`).
- **Hit points:** level 1 of the first class is the maximum die. Later levels use the recorded `hpGain` (average by default, rolled or manual allowed). Constitution modifier applies per level and updates automatically if CON changes. The total can be overridden.
- **Ability Score Improvements and feats:** class `featProgression` and the class feature list identify the levels. They produce pending `choice` effects. The creation and level-up wizard is driven by "what choices are pending", not by hard-coded steps.
- **Subclass:** pending choice at the level its feature says. Features of non-chosen subclasses are not collected.
- **Multiclassing:** requirements from the data are shown as warnings, never blocks. Proficiencies from `multiclassing.proficienciesGained` apply only to classes after the first.
- **Spell slots:** a single casting class uses its own `rowsSpellProgression`. With two or more casting classes use the multiclass table keyed by combined caster level. Combine full casters at full level, half casters at half, third casters at a third, with rounding per ruleset (**Verify:** 2014 rounds half-caster levels down; 2024 rounds them up). Pact Magic slots stay separate. Put the multiclass table and rounding rules in `rules5e.ts` with a comment citing the book.
- **Spells known or prepared:** counts come from class progressions. 2014 prepared counts translate formulas like `level + INT mod`. 2024 uses the class table.
- **Spellcasting numbers:** DC = 8 + proficiency + ability modifier. Attack = proficiency + ability modifier. Show per casting class.
- **Resources and rests:** resources reset on short or long rest buttons. A rest also restores slots (long) and pact slots (short), and Hit Dice per the ruleset.
- **Ruleset differences** the data does not carry go in `rules5e.ts` behind one `Ruleset` interface, not scattered through the engine.

## 8. Sheet UI

The sheet is the main screen. Characters list and Browse remain, but opening a character opens the sheet.

### 8.1 Panels
Identity header, Abilities (score and modifier, large), Proficiency and Inspiration, Saving Throws, Skills (all 18, passive Perception), Combat strip (AC, Initiative, Speed, HP with temp, Hit Dice, Death Saves, Conditions), Attacks and Cantrips, Spellcasting (DC, attack, slots by level), Features and Traits (grouped by source, expandable to book text), Proficiencies and Languages, Equipment and Currency, Notes and Backstory. Each panel is one Svelte component that receives its slice of `SheetView` and dispatches commands through `sheet/actions.ts`. Panels never read the database.

### 8.2 Layout as data (Proposed)
A layout preset is JSON: for each width tier, the number of columns and the panel order or grid areas.

```json
{ "id": "classic", "name": "Classic three-column",
  "tiers": {
    "wide":   { "min": 960, "areas": ["id id id", "abil combat attacks", "saves combat attacks", "skills feat spells", "prof equip notes"] },
    "medium": { "min": 640, "areas": ["id id", "abil combat", "saves skills", "attacks spells", "feat equip", "prof notes"] },
    "narrow": { "min": 0,   "areas": ["id", "combat", "abil", "saves", "skills", "attacks", "spells", "feat", "equip", "prof", "notes"] } } }
```

Use CSS grid areas with **container queries** on the sheet root (`container-type: inline-size`) so layout follows available width, not the window. On the narrow tier the combat strip is sticky at the top, sections are expanded by default (information-dense, no hiding behind menus), and long lists (skills) use compact rows. A `@media print` style uses a print preset (light colours, three columns, page-fit) so the sheet can be printed.

### 8.3 Interaction
- Tap a number to see its breakdown. A separate action overrides it, with an optional note and a visible "overridden" marker.
- Play-time values (HP, slots, resource uses, conditions, toggles like Rage) change inline with large steppers and one tap.
- Feature text is the live book text by `ref`, with a saved fallback (name plus trimmed text) stored on the character for offline use and for data changes. This keeps the earlier "live link with saved copy" decision.
- Touch targets at least 44 px. Never use colour alone to signal state.

## 9. Themes (Decided: data only)

A theme is versioned JSON validated against a schema.

```json
{ "schema": 1, "id": "dark-fantasy", "name": "Dark Fantasy", "author": "built-in", "mode": "dark",
  "tokens": { "paper": "#14110f", "ink": "#e8dfcf", "accent": "#b3432d", "line": "#3a312b", "muted": "#9a8f80" },
  "fonts": { "display": "builtin:serif-display", "body": "builtin:humanist", "mono": "builtin:mono" },
  "shape": { "radius": 2, "border": 1, "density": "compact" },
  "background": { "color": "#14110f", "image": null, "opacity": 1 },
  "panel": { "frame": "ornate", "title": "small-caps-rule" },
  "layout": "classic" }
```

- **Application:** set CSS custom properties (`--sheet-*`) on the sheet root. App chrome keeps its own tokens. A theme can suggest an accent for chrome but cannot restyle it.
- **Safety:** colours must match a strict pattern. Fonts are either a built-in stack key or an embedded font (woff2, capped around 300 KB, at most two). Images are `data:` URLs with a PNG, JPEG or WebP allowlist, capped near 1 MB total. SVG is disallowed in community themes. No raw CSS strings and no external URLs, ever.
- **Independence:** themes know panel ids and layout preset ids, nothing about characters or rules. The engine knows nothing about themes. Panels use only `--sheet-*` variables.
- **Storage and sharing:** a `themes` table, selected theme per device with an optional per-character override, export and import as `.json`. Four built-ins: Classic Parchment, Dark Fantasy, Minimalist, Arcane. Fonts and textures must be offline-capable and licence-clean.
- Layout options beyond presets (drag to rearrange panels) are a later feature, not part of themes.

## 10. Reuse map

| Existing | Action |
|---|---|
| `pipeline`, `resolve`, `edition`, `tags`, `search`, `catalog`, `data.svelte`, `Browse`, `Detail`, `Entries`, `Rich`, `Compare` | Keep. They are the Library. Add `src/lib/book/` for entity reads and route component reads through it. |
| `db.ts` | Extend with `themes` and `packs` tables (new Dexie version). Never touch `entities` or `characters` semantics. |
| `characters/model`, `service`, `repository`, `backup` | Extend to schema v3 with migration, keep transactions, extend backup to v3. |
| `characters/abilities`, `bonuses`, `skills`, `species`, `classes` | Fold their logic into `engine/` and importers, keep the tests alive. |
| `CharacterSheet.svelte` (form) | Replace with `sheet/`. Its edit forms become the build editor. |
| `ClassStep`, `SpeciesStep`, `AbilityStep`, `BonusStep` | Replace with a wizard driven by pending choices. |
| `ui/*` primitives and `tokens.css` | Keep for app chrome and editors. Sheet uses `--sheet-*` tokens. |
| M4 pinning | Retired as specified. Its live-plus-saved-copy idea moves into the Features panel. |

## 11. Testing

- **Unit tests** for the expression parser and evaluator, each effect type, stacking, the pipeline order, spell slot tables, HP, migration v2 to v3, and theme validation.
- **Golden characters** as JSON fixtures with expected `SheetView` values, including breakdown parts, run offline.
- **Invariant:** for full-caster classes at each level, the multiclass slot table at that class level equals the class's own `rowsSpellProgression`.
- **Pack validation:** every pack parses and validates offline. An on-demand network test checks every pack id exists in the synced data.
- **Oracle:** the owner builds a few characters in MPMB and supplies the numbers. Store them as fixtures with a note of origin. Do not commit MPMB files.
- **Phone check:** component rendering is not automated. Each slice ends with a short list of things the owner verifies on the phone.

## 12. Risks

- **Authoring volume** is the main cost, not the UI. Mitigated by importers, scale tables, prose fallback and the coverage report.
- **Edition rules** differ in more places than the data shows (weapon mastery, 2024 prepared spells, 2024 multiclass rounding, background ASIs). Keep them in `rules5e.ts` and mark unverified rules.
- **Licence:** MPMB is GPL-3.0. No copying until decided. Book text stays out of the repo, as today.
- **Scope creep:** each later feature (dice, combat tracker, avatars, community packs) is a separate slice after Slice 1 passes.
- **Performance** on older phones. Keep `derive` pure and memoised, lazy-load effect packs by class.

Open questions for the owner, with Proposed defaults
1. Licence stance on MPMB material. Default: reference only.
2. Sources enabled by default for a new character. Default: the core books of the chosen ruleset only.
3. Should the sheet enforce legality? Default: warnings only, never blocking.
4. Include Unearthed Arcana (`AU`) content? Default: hidden unless a source is enabled.
5. Level-up UX: per-level wizard, or edit the class level directly? Default: both.

## 13. Slice 1 (start here)

Goal: prove the engine end to end on a small, verifiable scope before any content scaling.

**Build**
1. `engine/expr.ts` with tests.
2. `engine/types.ts`, `derive.ts`, `rules5e.ts`: abilities and modifiers, proficiency, saves, skills, initiative, speed, AC (armour, shield, formulas), HP, attacks from equipped weapons, spell slots (single class and multiclass), spell DC and attack.
3. Importers for: class core (hit die, save proficiencies, starting proficiencies, spellcasting and slot tables), class table scale values, species and background grants, baseitem weapons and armour.
4. A minimal effect pack for the slice, plus the pack loader and validator.
5. Schema v3 and the v2 to v3 migration. Keep all existing tests green.
6. A first `SheetView` consumer: a plain read-only panel layout, not final styling, so the owner can see real numbers on the phone.

**Scope of content:** Fighter and Wizard in both editions, Barbarian (Unarmored Defense, Rage), one species per edition, two backgrounds, three feats (Alert, Defense fighting style, Archery), PHB/XPHB weapons and armour.

**Golden cases to encode** (checked by hand; recheck before relying on them)
- Fighter 1, 2024: STR 16, DEX 12, CON 14. Proficiency +2, STR save +5, CON save +4, initiative +1. Chain mail (16) and shield (+2) with Defense (+1) gives AC 19. HP 12.
- Wizard 5, 2014: INT 16, CON 14. Proficiency +3, spell save DC 14, spell attack +6, 4 cantrips, prepared spells 8, slots 4/3/2. HP 32 using average rolls.
- Wizard 3 and Cleric 2 (multiclass): caster level 5 gives slots 4/3/2. Proficiency +3.
- Barbarian 3, 2014, no armour: DEX 14, CON 16 gives AC 15. Rage damage +2, 3 rages.
- Rogue 5, 2024: Sneak Attack shows 3d6 from the scale table.

**Acceptance:** `npm run check`, `npm test` and `npm run build` pass. Every golden case passes with correct breakdown parts. A manual override on any stat shows as overridden. An effect with an unknown stat or bad expression fails validation with a clear message, never a crash. Old v2 characters and backups open and migrate. List what the owner must check on the phone.

**After Slice 1** (separate prompts, in order): progression and spellcasting depth, sheet panels and layout presets with overrides and play state, themes, importers plus packs for more classes, creation and level-up wizard, backup v3, then dice and the combat tracker, community packs, and portraits.
