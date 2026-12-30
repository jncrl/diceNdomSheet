<script lang="ts">
  import type { EquipmentItem } from '../characters/model';
  import type { SheetView } from '../engine/types';
  import { themeEmbeddedFontFaces, themeToStyleString } from '../themes/apply';
  import { getBuiltinTheme } from '../themes/builtin';
  import type { Theme } from '../themes/schema';
  import type { CurrencyKey, PlayState } from './actions';
  import { areasToCss, getBuiltinLayouts, getLayoutPreset, tierColumnCount } from './layouts';
  import AbilitiesPanel from './panels/AbilitiesPanel.svelte';
  import AttacksPanel from './panels/AttacksPanel.svelte';
  import CombatPanel from './panels/CombatPanel.svelte';
  import EquipmentPanel from './panels/EquipmentPanel.svelte';
  import FeaturesPanel from './panels/FeaturesPanel.svelte';
  import IdentityPanel from './panels/IdentityPanel.svelte';
  import NotesPanel from './panels/NotesPanel.svelte';
  import ProficienciesPanel from './panels/ProficienciesPanel.svelte';
  import SavesPanel from './panels/SavesPanel.svelte';
  import SkillsPanel from './panels/SkillsPanel.svelte';
  import SpellcastingPanel from './panels/SpellcastingPanel.svelte';

  let {
    view,
    playState,
    equipment = [],
    notes = '',
    layoutId = 'classic',
    theme,
    themes = [],
    themeOverrideId = '',
    onSelectLayout,
    onSelectThemeOverride,
    onHpDelta,
    onTempHp,
    onSlotUsed,
    onPactSlotsUsed,
    onResourceUsed,
    onToggle,
    onToggleCondition,
    onDeathSave,
    onExhaustion,
    onToggleInspiration,
    onCurrencyChange,
    onShortRest,
    onLongRest,
    onOverride,
    onClearOverride
  }: {
    view: SheetView;
    playState?: PlayState;
    equipment?: EquipmentItem[];
    notes?: string;
    layoutId?: string;
    theme?: Theme;
    themes?: Theme[];
    themeOverrideId?: string;
    onSelectLayout?: (id: string) => void;
    onSelectThemeOverride?: (id: string | undefined) => void;
    onHpDelta?: (delta: number) => void;
    onTempHp?: (temp: number) => void;
    onSlotUsed?: (level: number, used: number, max: number) => void;
    onPactSlotsUsed?: (used: number, max: number) => void;
    onResourceUsed?: (id: string, used: number, max: number) => void;
    onToggle?: (key: string, on: boolean) => void;
    onToggleCondition?: (condition: string) => void;
    onDeathSave?: (kind: 'successes' | 'failures', count: number) => void;
    onExhaustion?: (level: number) => void;
    onToggleInspiration?: () => void;
    onCurrencyChange?: (coin: CurrencyKey, value: number) => void;
    onShortRest?: () => void;
    onLongRest?: () => void;
    onOverride?: (key: string, value: number | string, note?: string) => void;
    onClearOverride?: (key: string) => void;
  } = $props();

  const layouts = getBuiltinLayouts();
  const preset = $derived(getLayoutPreset(layoutId));
  const activeTheme = $derived(theme ?? getBuiltinTheme(undefined));

  const rootStyle = $derived(
    [
      themeToStyleString(activeTheme),
      `--areas-narrow: ${areasToCss(preset.tiers.narrow)}`,
      `--cols-narrow: ${tierColumnCount(preset.tiers.narrow)}`,
      `--areas-medium: ${areasToCss(preset.tiers.medium)}`,
      `--cols-medium: ${tierColumnCount(preset.tiers.medium)}`,
      `--areas-wide: ${areasToCss(preset.tiers.wide)}`,
      `--cols-wide: ${tierColumnCount(preset.tiers.wide)}`
    ].join('; ')
  );

  // Inject validated embedded woff2 @font-face rules only when present.
  $effect(() => {
    const rules = themeEmbeddedFontFaces(activeTheme);
    if (!rules.length || typeof document === 'undefined') return;
    const styleEl = document.createElement('style');
    styleEl.dataset.tomeThemeFonts = activeTheme.id;
    styleEl.textContent = rules.join('\n');
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  });
</script>

<div
  class="sheet-root"
  style={rootStyle}
  data-theme-mode={activeTheme.mode}
  data-theme-frame={activeTheme.panel.frame}
  data-theme-title={activeTheme.panel.title}
  data-theme-density={activeTheme.shape.density}
  aria-label="Character sheet"
>
  {#if view.errors.length}
    <div class="sheet-notice" role="alert">
      <strong>Calculation notes:</strong>
      <ul>
        {#each view.errors as err}<li>{err}</li>{/each}
      </ul>
    </div>
  {/if}

  {#if view.multiclassWarnings.length}
    <div class="sheet-notice" role="status">
      <strong>Multiclass notes:</strong>
      <ul>
        {#each view.multiclassWarnings as warn}<li>{warn}</li>{/each}
      </ul>
    </div>
  {/if}

  <div class="sheet-grid">
    <div class="area-id">
      <IdentityPanel
        {view}
        inspiration={playState?.inspiration ?? false}
        layoutId={preset.id}
        {layouts}
        {themes}
        {themeOverrideId}
        {onToggleInspiration}
        {onSelectLayout}
        {onSelectThemeOverride}
        {onOverride}
        {onClearOverride}
      />
    </div>

    <div class="area-combat" class:sticky-narrow={preset.tiers.narrow.sticky === 'combat'}>
      <CombatPanel
        {view}
        {playState}
        {onHpDelta}
        {onTempHp}
        {onToggleCondition}
        {onDeathSave}
        {onExhaustion}
        {onShortRest}
        {onLongRest}
        {onOverride}
        {onClearOverride}
      />
    </div>

    <div class="area-abil"><AbilitiesPanel {view} {onOverride} {onClearOverride} /></div>
    <div class="area-saves"><SavesPanel {view} {onOverride} {onClearOverride} /></div>
    <div class="area-skills"><SkillsPanel {view} {onOverride} {onClearOverride} /></div>
    <div class="area-attacks"><AttacksPanel {view} /></div>
    <div class="area-spells">
      <SpellcastingPanel {view} {onSlotUsed} {onPactSlotsUsed} {onOverride} {onClearOverride} />
    </div>
    <div class="area-feat">
      <FeaturesPanel {view} toggles={playState?.toggles ?? {}} {onResourceUsed} {onToggle} />
    </div>
    <div class="area-equip">
      <EquipmentPanel {equipment} currency={playState?.currency} {onCurrencyChange} />
    </div>
    <div class="area-prof"><ProficienciesPanel {view} /></div>
    <div class="area-notes"><NotesPanel {notes} /></div>
  </div>
</div>

<style>
  .sheet-root {
    container-type: inline-size;
    container-name: sheet;
    color: var(--sheet-ink, inherit);
    background-color: var(--sheet-bg-color, transparent);
    background-image: var(--sheet-bg-image, none);
    background-size: cover;
    background-position: center;
    font-family: var(--sheet-font-body, inherit);
    padding: var(--sheet-gap, 8px);
    border-radius: var(--sheet-radius, 6px);
    margin-bottom: var(--space-4, 16px);
  }
  .sheet-notice {
    border: var(--sheet-border, 1px) solid var(--sheet-accent, #b3432d);
    border-radius: var(--sheet-radius, 6px);
    padding: 10px 12px;
    margin-bottom: var(--sheet-gap, 10px);
    background: var(--sheet-paper, transparent);
    font-size: 0.85rem;
  }
  .sheet-notice ul { margin: 4px 0 0; padding-left: 18px; }

  .sheet-grid {
    display: grid;
    gap: var(--sheet-gap, 12px);
    grid-template-columns: repeat(var(--cols-narrow), minmax(0, 1fr));
    grid-template-areas: var(--areas-narrow);
    align-items: start;
  }

  .area-id { grid-area: id; }
  .area-combat { grid-area: combat; }
  .area-abil { grid-area: abil; }
  .area-saves { grid-area: saves; }
  .area-skills { grid-area: skills; }
  .area-attacks { grid-area: attacks; }
  .area-spells { grid-area: spells; }
  .area-feat { grid-area: feat; }
  .area-equip { grid-area: equip; }
  .area-prof { grid-area: prof; }
  .area-notes { grid-area: notes; }

  .sheet-grid :global(.sheet-panel) {
    border: var(--sheet-border, 1px) solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: var(--sheet-radius, 6px);
    padding: var(--sheet-pad, 12px);
    background: var(--sheet-paper, var(--color-surface, #fff));
  }
  .sheet-root[data-theme-frame='ornate'] .sheet-grid :global(.sheet-panel) {
    box-shadow: inset 0 0 0 1px var(--sheet-line, #c8c2b4);
  }
  .sheet-root[data-theme-frame='ruled'] .sheet-grid :global(.sheet-panel) {
    border-left-width: 3px;
    border-left-color: var(--sheet-accent, #8b7cf6);
  }
  .sheet-root[data-theme-frame='sharp'] .sheet-grid :global(.sheet-panel) {
    border-radius: 0;
  }

  .sheet-root[data-theme-title='small-caps-rule'] .sheet-grid :global(.sheet-panel h3) {
    font-family: var(--sheet-font-display, inherit);
    font-variant: small-caps;
    letter-spacing: 0.06em;
    border-bottom: 1px solid var(--sheet-accent, var(--sheet-line, #c8c2b4));
    padding-bottom: 3px;
    color: var(--sheet-ink, inherit);
  }
  .sheet-root[data-theme-title='plain'] .sheet-grid :global(.sheet-panel h3) {
    text-transform: none;
    letter-spacing: 0;
  }

  .sheet-grid :global(.sheet-list) {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .sheet-grid :global(.sheet-list li + li) {
    border-top: 1px solid var(--sheet-line, #e0dad0);
  }

  @container sheet (max-width: 639px) {
    .sticky-narrow {
      position: sticky;
      top: 0;
      z-index: 5;
    }
  }

  @container sheet (min-width: 640px) {
    .sheet-grid {
      grid-template-columns: repeat(var(--cols-medium), minmax(0, 1fr));
      grid-template-areas: var(--areas-medium);
    }
  }

  @container sheet (min-width: 960px) {
    .sheet-grid {
      grid-template-columns: repeat(var(--cols-wide), minmax(0, 1fr));
      grid-template-areas: var(--areas-wide);
    }
  }

  @media print {
    .sheet-root {
      --sheet-paper: #ffffff !important;
      --sheet-surface: #ffffff !important;
      --sheet-ink: #111111 !important;
      --sheet-line: #888888 !important;
      --sheet-muted: #444444 !important;
      --sheet-bg-color: #ffffff !important;
      --sheet-bg-image: none !important;
      background: #ffffff !important;
      color: #111111 !important;
      padding: 0;
    }
    .sheet-grid {
      grid-template-columns: repeat(var(--cols-wide), minmax(0, 1fr));
      grid-template-areas: var(--areas-wide);
      gap: 8px;
    }
    .sticky-narrow { position: static; }
  }
</style>
