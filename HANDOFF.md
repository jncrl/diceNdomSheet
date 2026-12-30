# Tome Sheet Handoff

> Note: `HANDOFF.md` was not present in the repository when Slice 1 began, so this file was created from the pivot instructions and `docs/ENGINE-DESIGN.md`. The old M4 to M7 plan is superseded by `docs/ENGINE-DESIGN.md`.

## 2. Current State (Slice 4 Complete)

- **Branch:** `antigravity/dev` (never merge directly to `main`; `deploy.yml` untouched).
- **Tag:** `m3-final` marks the post-patch M3 baseline with CI enabled on `antigravity/dev`.
- **Checks:** `npm run check` (0 errors, 0 warnings), `npm test` (122 tests passing across 12 suites), and `npm run build` all pass.
- **In-scope features preserved:** Browse, Characters, Compare (stays in scope permanently), and backup/restore.

### What is Done (Stage 0 + Slices 1–4)

1. **Stage 0:** Applied & deleted `tome-sheet-m3-fixes.patch`, added `antigravity/dev` to `.github/workflows/validate.yml`, tagged `m3-final`.
2. **Slice 1 — Engine Proof:** Expression parser (`engine/expr.ts`), types/rulesets/derive pipeline (`engine/types.ts`, `rules5e.ts`, `derive.ts`), golden fixtures (`scripts/fixtures/golden-slice1.json`), 5etools importers (`content/importers/`), pack validator/registry & minimal Slice 1 packs (`content/validate.ts`, `content/packs/registry.ts`, `src/content/effects/`), schema v3 & v2→v3 migration (`characters/model.ts`), book loader (`book/content.ts`), and initial read-only `SheetView`.
3. **Slice 2 — Progression & Spellcasting Depth:** `engine/spellcasting.ts` (single/multiclass/pact slots, 2014 vs 2024 rounding, slot usage, cantrip/prepared/known counts, invariant tests), `engine/progression.ts` (HP gain, Hit Dice pools, non-blocking multiclass warnings, pending choices, pure `shortRest`/`longRest` reducers), extended class importer (`multiclassing.requirements`, `featProgression`, `subclassLevel`, `spellsKnownProgression`, `pactProgression`).
4. **Slice 3 — Modular Sheet Panels, Layout Presets, Overrides & Play State:** Data-driven layout presets (`sheet/layouts/`), container-query CSS grid with sticky Combat panel on narrow screens and `@media print` styles, pure play-state/override reducers (`sheet/actions.ts`), `StatBreakdown.svelte`, 11 modular panels under `sheet/panels/`, and optional `state`/`overrides` persistence on `Character`.
5. **Slice 4 — Themes (data-only `--sheet-*` tokens):**
   - Added strict schema & safety validator (`themes/schema.ts`: strict hex colours, `builtin:*` font stacks or ≤ 2 embedded woff2 fonts ≤ 300 KB each, PNG/JPEG/WebP data URL backgrounds ≤ 1 MB with SVG & external URLs disallowed, JSON import/export helpers).
   - Added pure CSS variable mapper (`themes/apply.ts`: `--sheet-*` only; app chrome keeps its own tokens; `@media print` always forces light `#fff`/`#111`).
   - Added four built-in themes under `themes/builtin/`: `Classic Parchment`, `Dark Fantasy`, `Minimalist`, and `Arcane`.
   - Upgraded IndexedDB (`src/lib/db.ts`) to version 3 adding `themes: 'id, name'` (keeping `meta`, `entities`, `characters` untouched; upgrade tested in `scripts/test-themes.ts`).
   - Added `themes/store.ts` (custom theme CRUD, device default theme, per-character theme & layout overrides in `meta`), `ThemeCard.svelte` in `Settings.svelte`, per-character Theme selector in `IdentityPanel.svelte`, and `--sheet-*` frame/title/density styling in `SheetView.svelte`. (Feature detail links intentionally deferred.)

## 7. Next Slices & Phone Check

### Next Slices (from `docs/ENGINE-DESIGN.md` section 13)

1. **Next:** Broader importers and effect packs for remaining classes, subclasses, species, backgrounds, and feats.
2. Pending-choice creation and level-up wizard (plus full schema v3 storage cutover).
3. Backup v3, then dice roller, combat tracker, community packs, and portraits.

### Owner Phone Check (Slice 4)

1. Open **Settings → Sheet themes**: change the **Default theme on this device** between Classic Parchment, Dark Fantasy, Minimalist, and Arcane, then open a character to verify only the sheet restyles while app chrome keeps its own colours.
2. Inside a character's Identity header, switch the **Theme** dropdown to a specific override (e.g. `Arcane`) and switch **Layout**, reload the page, and confirm both persist; switch Theme back to `Device default` to confirm fallback.
3. In **Settings → Sheet themes**, tap **Export selected** to verify `.tome-theme.json` downloads, and try importing a malformed or SVG-containing JSON file to confirm clear validation errors are shown without crashing.
4. Check Dark Fantasy and Arcane readability on the phone (stat text, overridden badges, breakdown `<details>`, buttons ≥ 44 px) and verify print preview still uses light paper/dark ink.
5. Confirm Browse, Characters, Compare, and backup export/import still work cleanly.

## 8. Open Questions

*(The Compare open question has been removed — Compare is a requested feature and remains in scope.)*

## Decisions pending owner review

1. **Schema v3 storage cutover timing:** Kept `CHARACTER_SCHEMA_VERSION = 2` in IndexedDB and existing M3 form components/backup v1 untouched during Slice 1 to minimize risk and keep all 43 character + 9 backup tests green. Added `CharacterV3`, `migrateV2ToV3()`, `migrateCharacterToV3()`, and `validateCharacterV3()` in `src/lib/characters/model.ts`, with `CharacterSheet.svelte` deriving live via `migrateV2ToV3()`. Defer full storage/editor/backup v3 cutover to the wizard / backup v3 slice.
2. **2024 multiclass caster rounding:** Defaulted 2024 half-casters to round up (`Math.ceil(level / 2)`) and third-casters to round down (`Math.floor(level / 3)`) in `src/lib/engine/rules5e.ts` pending verification against final PHB 2024 text.
3. **Entity ID prefix casing:** `resolve.ts` generates `classFeature|...` (camelCase prefix, lowercased tail). Importers emit canonical `classFeature|...` matching `resolve.ts`, while `derive()` and `packsToSources()` lowercase lookup keys so case mismatches cannot drop effects.
4. **Effect pack `isKnownExprRef` prefixes:** Validator accepts `prof`, `level`, `ability.<ab>`, `mod.<ab>`, `class.<name>.level`, `scale.<name>` / `scale.<class>.<name>`, and `res.<id>.max`. Unknown stats or expressions fail validation cleanly.
5. **Unproficient/missing-equipment fallback in Slice 1:** Default walk speed is 30 ft when no species speed grant is loaded (e.g., before book sync). Equipment items without `equipped: true` (such as migrated v2 items) do not auto-equip until the equipment editor adds an equipped toggle in the next sheet slice.
6. **Play state & override persistence before v3 cutover:** Added optional `state` and `overrides` fields directly on v2 `Character` (and preserved them in `migrateV2ToV3()`) so HP, slots, resources, conditions, rests, currency, and manual overrides persist in IndexedDB and backups right away without breaking v2 schema validation or existing M3 tests.
7. **Theme & layout preference storage:** Device default theme, per-character theme override, and per-character layout preference are stored in `db.meta` (`theme:device`, `theme:char:<id>`, `layout:char:<id>`) while custom themes live in the new Dexie v3 `themes` table. Keeps `themes` decoupled from `characters` and avoids altering backup v1 until backup v3.
