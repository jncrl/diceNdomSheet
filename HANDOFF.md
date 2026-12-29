# Tome Sheet Handoff

> Note: `HANDOFF.md` was not present in the repository when Slice 1 began, so this file was created from the pivot instructions and `docs/ENGINE-DESIGN.md`. The old M4 to M7 plan is superseded by `docs/ENGINE-DESIGN.md`.

## 2. Current State (Slice 3 Complete)

- **Branch:** `antigravity/dev` (never merge directly to `main`; `deploy.yml` untouched).
- **Tag:** `m3-final` marks the post-patch M3 baseline with CI enabled on `antigravity/dev`.
- **Checks:** `npm run check` (0 errors, 0 warnings), `npm test` (116 tests passing across 11 suites), and `npm run build` all pass.
- **In-scope features preserved:** Browse, Characters, Compare (stays in scope permanently), and backup/restore.

### What is Done (Stage 0 + Slice 1 + Slice 2 + Slice 3)

1. **Stage 0:** Applied & deleted `tome-sheet-m3-fixes.patch`, added `antigravity/dev` to `.github/workflows/validate.yml`, tagged `m3-final`.
2. **Slice 1 — Engine Proof:** Expression parser (`engine/expr.ts`), types/rulesets/derive pipeline (`engine/types.ts`, `rules5e.ts`, `derive.ts`), golden fixtures (`scripts/fixtures/golden-slice1.json`), 5etools importers (`content/importers/`), pack validator/registry & minimal Slice 1 packs (`content/validate.ts`, `content/packs/registry.ts`, `src/content/effects/`), schema v3 & v2→v3 migration (`characters/model.ts`), book loader (`book/content.ts`), and initial read-only `SheetView`.
3. **Slice 2 — Progression & Spellcasting Depth:** `engine/spellcasting.ts` (single/multiclass/pact slots, 2014 vs 2024 rounding, slot usage, cantrip/prepared/known counts, invariant tests), `engine/progression.ts` (HP gain, Hit Dice pools, non-blocking multiclass warnings, pending choices, pure `shortRest`/`longRest` reducers), extended class importer (`multiclassing.requirements`, `featProgression`, `subclassLevel`, `spellsKnownProgression`, `pactProgression`).
4. **Slice 3 — Modular Sheet Panels, Layout Presets, Overrides & Play State:**
   - Added data-driven layout presets (`sheet/layouts/schema.ts`, `classic.json`, `compact.json`, `index.ts`) validated by unit tests; uses CSS grid areas with **container queries** (`container-type: inline-size`), sticky Combat panel on narrow screens, and `@media print` three-column light print styles.
   - Added pure play-time state & override command reducers (`sheet/actions.ts`: damage absorbing temp HP first, healing cap, slot/pact/resource steppers, toggles, conditions, death saves, exhaustion, inspiration, currency, short/long rests, stat overrides) tested in `scripts/test-sheet.ts`.
   - Built `sheet/explain/StatBreakdown.svelte` (tap-to-explain provenance + inline override/clear form with explicit "Overridden" marker) and all 11 modular panels under `sheet/panels/`.
   - Added optional `state` and `overrides` fields on `Character` (preserved through `migrateV2ToV3()`) and wired live transactional persistence into `CharacterSheet.svelte` via `CharacterPatch`.

## 7. Next Slices & Phone Check

### Next Slices (from `docs/ENGINE-DESIGN.md` section 13)

1. **Next:** Themes (data-only `--sheet-*` tokens, validation, four built-in themes).
2. Broader importers and effect packs for remaining classes, subclasses, species, backgrounds, and feats.
3. Pending-choice creation and level-up wizard (plus full schema v3 storage cutover).
4. Backup v3, then dice roller, combat tracker, community packs, and portraits.

### Owner Phone Check (Slice 3)

1. Open a character on the phone: confirm the **Combat** panel sticks to the top while scrolling on narrow widths and all controls have comfortable ≥ 44 px tap targets.
2. Switch the **Layout** dropdown between `Classic three-column` and `Play-first compact`; on tablet/desktop width confirm the grid reorders cleanly via container queries.
3. Tap **AC**, **Initiative**, **Speed**, **HP Max**, a Save, or a Skill: confirm breakdown parts expand, set a manual **Override** with a note, confirm the `Overridden` badge stays after refreshing the page, then **Clear override**.
4. Test **HP** `-`/`+`, **Temp**, **Conditions**, **Death Saves**, **Inspiration**, **Currency**, **Spell Slot Use/Restore**, **Resource Use/+**, **Toggle Rage** (if Barbarian), **Short Rest**, and **Long Rest**; reload to confirm IndexedDB persists play state.
5. Confirm Browse, Characters, Compare, and backup export/import still work cleanly.

## 8. Open Questions

*(The Compare open question has been removed — Compare is a requested feature and remains in scope.)*

## Decisions pending owner review

1. **Schema v3 storage cutover timing:** Kept `CHARACTER_SCHEMA_VERSION = 2` in IndexedDB and existing M3 form components/backup v1 untouched during Slice 1 to minimize risk and keep all 43 character + 9 backup tests green. Added `CharacterV3`, `migrateV2ToV3()`, `migrateCharacterToV3()`, and `validateCharacterV3()` in `src/lib/characters/model.ts`, with `CharacterSheet.svelte` deriving live via `migrateV2ToV3()`. Defer full storage/editor/backup v3 cutover to the wizard / backup v3 slice.
2. **2024 multiclass caster rounding:** Defaulted 2024 half-casters to round up (`Math.ceil(level / 2)`) and third-casters to round down (`Math.floor(level / 3)`) in `src/lib/engine/rules5e.ts` pending verification against final PHB 2024 text.
3. **Entity ID prefix casing:** `resolve.ts` generates `classFeature|...` (camelCase prefix, lowercased tail). Importers emit canonical `classFeature|...` matching `resolve.ts`, while `derive()` and `packsToSources()` lowercase lookup keys so case mismatches cannot drop effects.
4. **Effect pack `isKnownExprRef` prefixes:** Validator accepts `prof`, `level`, `ability.<ab>`, `mod.<ab>`, `class.<name>.level`, `scale.<name>` / `scale.<class>.<name>`, and `res.<id>.max`. Unknown stats or expressions fail validation cleanly.
5. **Unproficient/missing-equipment fallback in Slice 1:** Default walk speed is 30 ft when no species speed grant is loaded (e.g., before book sync). Equipment items without `equipped: true` (such as migrated v2 items) do not auto-equip until the equipment editor adds an equipped toggle in the next sheet slice.
6. **Play state & override persistence before v3 cutover:** Added optional `state` and `overrides` fields directly on v2 `Character` (and preserved them in `migrateV2ToV3()`) so HP, slots, resources, conditions, rests, currency, and manual overrides persist in IndexedDB and backups right away without breaking v2 schema validation or existing M3 tests. Layout selection currently lives in component state; persisting per-device/per-character layout preference moves into the Themes slice.
