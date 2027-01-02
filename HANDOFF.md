# Tome Sheet Handoff

> Note: `HANDOFF.md` was not present in the repository when Slice 1 began, so this file was created from the pivot instructions and `docs/ENGINE-DESIGN.md`. The old M4 to M7 plan is superseded by `docs/ENGINE-DESIGN.md`.

## 2. Current State (Slice 4 Complete — Whole-App Theme Fix Applied)

- **Branch:** `antigravity/dev` (never merge directly to `main`; `deploy.yml` untouched).
- **Tag:** `m3-final` marks the post-patch M3 baseline with CI enabled on `antigravity/dev`.
- **Checks:** `npm run check` (0 errors, 0 warnings), `npm test` (124 tests passing across 12 suites), and `npm run build` all pass.
- **In-scope features preserved:** Browse, Characters, Compare (stays in scope permanently), and backup/restore.
- **Slice 5 status:** Not started.

### What is Done (Stage 0 + Slices 1–4 + Whole-App Theme Fix)

1. **Stage 0:** Applied & deleted `tome-sheet-m3-fixes.patch`, added `antigravity/dev` to `.github/workflows/validate.yml`, tagged `m3-final`.
2. **Slice 1 — Engine Proof:** Expression parser (`engine/expr.ts`), types/rulesets/derive pipeline (`engine/types.ts`, `rules5e.ts`, `derive.ts`), golden fixtures (`scripts/fixtures/golden-slice1.json`), 5etools importers (`content/importers/`), pack validator/registry & minimal Slice 1 packs (`content/validate.ts`, `content/packs/registry.ts`, `src/content/effects/`), schema v3 & v2→v3 migration (`characters/model.ts`), book loader (`book/content.ts`), and initial read-only `SheetView`.
3. **Slice 2 — Progression & Spellcasting Depth:** `engine/spellcasting.ts` (single/multiclass/pact slots, 2014 vs 2024 rounding, slot usage, cantrip/prepared/known counts, invariant tests), `engine/progression.ts` (HP gain, Hit Dice pools, non-blocking multiclass warnings, pending choices, pure `shortRest`/`longRest` reducers), extended class importer (`multiclassing.requirements`, `featProgression`, `subclassLevel`, `spellsKnownProgression`, `pactProgression`).
4. **Slice 3 — Modular Sheet Panels, Layout Presets, Overrides & Play State:** Data-driven layout presets (`sheet/layouts/`), container-query CSS grid with sticky Combat panel on narrow screens and `@media print` styles, pure play-state/override reducers (`sheet/actions.ts`), `StatBreakdown.svelte`, 11 modular panels under `sheet/panels/`, and optional `state`/`overrides` persistence on `Character`.
5. **Slice 4 — Whole-App Themes (owner scope fix applied):**
   - Strict schema & safety validator (`themes/schema.ts`: strict hex colours, `builtin:*` font stacks or ≤ 2 embedded woff2 fonts ≤ 300 KB each, PNG/JPEG/WebP data URL backgrounds ≤ 1 MB with SVG & external URLs disallowed, JSON import/export helpers).
   - Four built-in themes under `themes/builtin/`: `Classic Parchment`, `Dark Fantasy`, `Minimalist`, and `Arcane`. Adjusted `Dark Fantasy` (`paper: #1c1714`, `accent: #df654c`, `line: #574a40`, `muted: #a89d8e`) so all four built-ins pass WCAG AA contrast (≥ 4.5:1) across text, muted, accent, and computed `on-accent` foregrounds (enforced by automated test in `scripts/test-themes.ts`).
   - `themes/apply.ts` emits **both** app-wide semantic tokens (`--color-*`, `--font-*`, `--app-bg-image`, `color-scheme`, `<meta name="theme-color">`, embedded `@font-face` rules on `document.head`) and backward-compatible `--sheet-*` variables.
   - **Override lifecycle** (`themes/runtime.svelte.ts` + `activeCharacterId()` in `app/navigation.ts` + `$effect` in `App.svelte`):
     - Device default theme applies app-wide (navigation, Browse, Characters, Compare, Settings, dialogs/menus, and sheet).
     - Opening `#characters/<id>` (or sub-routes like `#characters/<id>/species`) applies that character's theme override to the **entire app** while open.
     - Leaving to `#characters`, `#browse`, `#settings`, or another character immediately reverts to the device default (or the new character's override), with a monotonic request counter preventing stale async overrides.
   - Upgraded IndexedDB (`src/lib/db.ts`) to version 3 adding `themes: 'id, name'` (keeping `meta`, `entities`, `characters` untouched).
   - Renamed Settings card heading from `Sheet themes` to **`Themes`** (`ThemeCard.svelte`), updated copy to whole-app scope, wired live updates to `runtime.svelte.ts`, and added global `@media print` light paper/dark ink override in `src/app.css`. (Feature detail links intentionally deferred.)

## 7. Next Slices & Phone Check

### Next Slices (from `docs/ENGINE-DESIGN.md` section 13)

1. **Next (not started):** Slice 5 — Broader importers and effect packs for remaining classes, subclasses, species, backgrounds, and feats.
2. Pending-choice creation and level-up wizard (plus full schema v3 storage cutover).
3. Backup v3, then dice roller, combat tracker, community packs, and portraits.

### Owner Phone Check (Whole-App Themes)

1. Open **Settings → Themes**: switch **Default theme on this device** across Classic Parchment, Dark Fantasy, Minimalist, and Arcane. Verify header, bottom nav bar, Browse, Compare, Characters list, Settings cards, inputs, selects, buttons, and status bar tint (`theme-color`) all update immediately.
2. Open a character and set its **Theme** override (e.g. `Arcane`) in the Identity header: verify the **whole app** switches to `Arcane` (including header/nav/sub-pickers). Navigate back to **Characters** or **Browse** and verify the whole app reverts to the device default theme. Reload while inside the overridden character to verify persistence.
3. Verify readability/contrast on OLED phone screens in **Dark Fantasy** and **Arcane** (muted text, accents, active buttons, form inputs, `Overridden` badges, native `<select>` menus).
4. In **Settings → Themes**, export a theme as `.tome-theme.json`, and try importing a malformed or SVG-containing file to verify clear validation errors without crashing.
5. Check print preview to confirm both chrome and sheet force light paper (`#fff`) and dark ink (`#111`) with no background image.
6. Confirm Browse, Characters, Compare, and backup export/import still work cleanly.

## 8. Open Questions

*(The Compare open question has been removed — Compare is a requested feature and remains in scope.)*

## Decisions pending owner review

1. **Schema v3 storage cutover timing:** Kept `CHARACTER_SCHEMA_VERSION = 2` in IndexedDB and existing M3 form components/backup v1 untouched during Slice 1 to minimize risk and keep all 43 character + 9 backup tests green. Added `CharacterV3`, `migrateV2ToV3()`, `migrateCharacterToV3()`, and `validateCharacterV3()` in `src/lib/characters/model.ts`, with `CharacterSheet.svelte` deriving live via `migrateV2ToV3()`. Defer full storage/editor/backup v3 cutover to the wizard / backup v3 slice.
2. **2024 multiclass caster rounding:** Defaulted 2024 half-casters to round up (`Math.ceil(level / 2)`) and third-casters to round down (`Math.floor(level / 3)`) in `src/lib/engine/rules5e.ts` pending verification against final PHB 2024 text.
3. **Entity ID prefix casing:** `resolve.ts` generates `classFeature|...` (camelCase prefix, lowercased tail). Importers emit canonical `classFeature|...` matching `resolve.ts`, while `derive()` and `packsToSources()` lowercase lookup keys so case mismatches cannot drop effects.
4. **Effect pack `isKnownExprRef` prefixes:** Validator accepts `prof`, `level`, `ability.<ab>`, `mod.<ab>`, `class.<name>.level`, `scale.<name>` / `scale.<class>.<name>`, and `res.<id>.max`. Unknown stats or expressions fail validation cleanly.
5. **Unproficient/missing-equipment fallback in Slice 1:** Default walk speed is 30 ft when no species speed grant is loaded (e.g., before book sync). Equipment items without `equipped: true` (such as migrated v2 items) do not auto-equip until the equipment editor adds an equipped toggle in the next sheet slice.
6. **Play state & override persistence before v3 cutover:** Added optional `state` and `overrides` fields directly on v2 `Character` (and preserved them in `migrateV2ToV3()`) so HP, slots, resources, conditions, rests, currency, and manual overrides persist in IndexedDB and backups right away without breaking v2 schema validation or existing M3 tests.
7. **Theme & layout preference storage:** Device default theme, per-character theme override, and per-character layout preference remain in `db.meta` (`theme:device`, `theme:char:<id>`, `layout:char:<id>`) while custom themes live in Dexie v3 `themes`. No schema migration needed for the whole-app scope fix; all existing saved themes and preferences continue to work unchanged.
