# Tome Sheet Handoff

> Note: `HANDOFF.md` was not present in the repository when Slice 1 began, so this file was created from the pivot instructions and `docs/ENGINE-DESIGN.md`. The old M4 to M7 plan is superseded by `docs/ENGINE-DESIGN.md`.

## 2. Current State (Slice 2 Complete)

- **Branch:** `antigravity/dev` (never merge directly to `main`; `deploy.yml` untouched).
- **Tag:** `m3-final` marks the post-patch M3 baseline with CI enabled on `antigravity/dev`.
- **Checks:** `npm run check` (0 errors, 0 warnings), `npm test` (109 tests passing across 10 suites), and `npm run build` all pass.
- **In-scope features preserved:** Browse, Characters, Compare (stays in scope permanently), and backup/restore.

### What is Done (Stage 0 + Slice 1 + Slice 2)

1. Applied `tome-sheet-m3-fixes.patch` (deleting the patch file in the same commit), added `antigravity/dev` to `.github/workflows/validate.yml`, and tagged `m3-final`.
2. Added `src/lib/engine/expr.ts` — pure recursive-descent expression parser, validator, and evaluator (no `eval`, dice strings, dotted refs, integer division, comparisons, ternary, whitelisted functions) with tests in `scripts/test-engine-expr.ts`.
3. Added `src/lib/engine/types.ts`, `src/lib/engine/rules5e.ts` (2014 & 2024 rulesets, multiclass slot table, long-rest Hit Dice recovery rule), and `src/lib/engine/derive.ts` (pure derivation pipeline, provenance parts, stacking, AC formulas, HP, attacks, resources, spellcasting, manual overrides, per-stat error isolation).
4. Added golden fixtures in `scripts/fixtures/golden-slice1.json` and tests in `scripts/test-engine-derive.ts` covering all 5 golden cases (Fighter 1 2024, Wizard 5 2014, Wizard 3/Cleric 2 multiclass, Barbarian 3 2014, Rogue 5 2024), overrides, stacking, Archery, and bad-expression error capture.
5. Added 5etools importers under `src/lib/content/importers/` (class core, `classTableGroups` scale values, `preparedSpells` translation, `multiclassing.requirements`, `featProgression`, `subclassLevel`, `spellsKnownProgression`, Warlock `pactProgression`, species, background, baseitem weapons/armor) with tests in `scripts/test-importers.ts`.
6. Added effect pack validator (`src/lib/content/validate.ts`), built-in registry (`src/lib/content/packs/registry.ts`), and minimal Slice 1 packs (`src/content/effects/2014/slice1.json`, `src/content/effects/2024/slice1.json`) with tests in `scripts/test-packs.ts` (no book prose).
7. Added schema v3 types (`CharacterV3`), `defaultCharacterState()`, pure `migrateV2ToV3()` / `migrateCharacterToV3()` (handling v1→v2→v3 and old backups), and `validateCharacterV3()` in `src/lib/characters/model.ts` with tests in `scripts/test-schema-v3.ts`.
8. Added `src/lib/book/content.ts` and read-only `src/lib/sheet/SheetView.svelte`, wired as a live preview at the top of `CharacterSheet.svelte`.
9. **Slice 2 — Progression & Spellcasting Depth:**
   - Added `src/lib/engine/spellcasting.ts` (single/multiclass slot calculation, 2014 vs 2024 rounding, Warlock Pact Magic separate from standard slots, `slotLevels` remaining/max, cantrip/prepared/known counts, `always-prepared` tracking) with invariant tests (`scripts/test-spellcasting.ts`).
   - Added `src/lib/engine/progression.ts` (`computeLevelHpGain`, `computeHitDicePools`, non-blocking `computeMulticlassWarnings`, `computePendingChoices` for subclass/ASI/choice effects, and pure `shortRest` / `longRest` reducers) with tests (`scripts/test-progression.ts`).
   - Wired both into `derive.ts`, extended `content/importers/class.ts`, and displayed Hit Dice, multiclass notes, slot `remaining/max`, Pact Magic, prepared/known counts, and pending choices in `SheetView.svelte`.

## 7. Next Slices & Phone Check

### Next Slices (from `docs/ENGINE-DESIGN.md` section 13)

1. **Next:** Sheet panels and layout presets (CSS grid container queries) with interactive overrides, rest buttons, and play-time state controls.
2. Themes (data-only `--sheet-*` tokens, validation, four built-in themes).
3. Broader importers and effect packs for remaining classes, subclasses, species, backgrounds, and feats.
4. Pending-choice creation and level-up wizard (plus full schema v3 storage cutover).
5. Backup v3, then dice roller, combat tracker, community packs, and portraits.

### Owner Phone Check (Slice 2)

1. Open a character with synced book data and confirm the Combat panel shows **Hit Dice** (e.g. `1/1 d10` or `5/5 d6`).
2. Open a Fighter/Wizard/Barbarian at level 3+ without a subclass or level 4+ without an ASI/feat and confirm **Pending Choices** lists them clearly.
3. Open a spellcaster and confirm Spellcasting shows `Cantrips X/Y`, `Prepared X/Y` (or `Known X/Y` for Warlock), `Slots L1: X/Y`, and separate **Pact Magic** if Warlock.
4. Open a multiclass character that does not meet prerequisites (e.g. Fighter + Paladin with CHA 12) and confirm **Multiclass notes** appears as a non-blocking warning (character still saves/renders).
5. Confirm Browse, Characters, Compare, and backup export/import still work cleanly.

## 8. Open Questions

*(The Compare open question has been removed — Compare is a requested feature and remains in scope.)*

## Decisions pending owner review

1. **Schema v3 storage cutover timing:** Kept `CHARACTER_SCHEMA_VERSION = 2` in IndexedDB and existing M3 form components/backup v1 untouched during Slice 1 to minimize risk and keep all 43 character + 9 backup tests green. Added `CharacterV3`, `migrateV2ToV3()`, `migrateCharacterToV3()`, and `validateCharacterV3()` in `src/lib/characters/model.ts`, with `CharacterSheet.svelte` deriving live via `migrateV2ToV3()`. Defer full storage/editor/backup v3 cutover to the wizard / backup v3 slice.
2. **2024 multiclass caster rounding:** Defaulted 2024 half-casters to round up (`Math.ceil(level / 2)`) and third-casters to round down (`Math.floor(level / 3)`) in `src/lib/engine/rules5e.ts` pending verification against final PHB 2024 text.
3. **Entity ID prefix casing:** `resolve.ts` generates `classFeature|...` (camelCase prefix, lowercased tail). Importers emit canonical `classFeature|...` matching `resolve.ts`, while `derive()` and `packsToSources()` lowercase lookup keys so case mismatches cannot drop effects.
4. **Effect pack `isKnownExprRef` prefixes:** Validator accepts `prof`, `level`, `ability.<ab>`, `mod.<ab>`, `class.<name>.level`, `scale.<name>` / `scale.<class>.<name>`, and `res.<id>.max`. Unknown stats or expressions fail validation cleanly.
5. **Unproficient/missing-equipment fallback in Slice 1:** Default walk speed is 30 ft when no species speed grant is loaded (e.g., before book sync). Equipment items without `equipped: true` (such as migrated v2 items) do not auto-equip until the equipment editor adds an equipped toggle in the next sheet slice.
