<script lang="ts">
  import type { SheetView } from '../../engine/types';
  import type { Theme } from '../../themes/schema';
  import StatBreakdown from '../explain/StatBreakdown.svelte';
  import type { LayoutPreset } from '../layouts';

  let {
    view,
    inspiration = false,
    layoutId,
    layouts,
    themes = [],
    themeOverrideId = '',
    onToggleInspiration,
    onSelectLayout,
    onSelectThemeOverride,
    onOverride,
    onClearOverride
  }: {
    view: SheetView;
    inspiration?: boolean;
    layoutId: string;
    layouts: LayoutPreset[];
    themes?: Theme[];
    themeOverrideId?: string;
    onToggleInspiration?: () => void;
    onSelectLayout?: (id: string) => void;
    onSelectThemeOverride?: (id: string | undefined) => void;
    onOverride?: (key: string, value: number | string, note?: string) => void;
    onClearOverride?: (key: string) => void;
  } = $props();

  const signed = (n: number | string) =>
    typeof n === 'number' ? (n > 0 ? `+${n}` : String(n)) : n;
</script>

<header class="sheet-panel identity-panel">
  <div class="identity-main">
    <div>
      <h2>{view.name || 'Unnamed character'}</h2>
      <p class="muted">{view.classesLabel} · {view.ruleset} rules</p>
    </div>
    <div class="identity-controls">
      <div class="prof-box">
        <StatBreakdown
          statKey="prof"
          label="Prof"
          stat={view.prof}
          displayValue={signed(view.prof.value)}
          {onOverride}
          {onClearOverride}
        />
      </div>
      {#if onToggleInspiration}
        <button
          type="button"
          class="insp-btn no-print"
          aria-pressed={inspiration}
          onclick={onToggleInspiration}
        >
          {inspiration ? '★ Inspired' : '☆ Inspire'}
        </button>
      {/if}
    </div>
  </div>
  {#if (onSelectLayout && layouts.length > 1) || (onSelectThemeOverride && themes.length > 0)}
    <div class="layout-bar no-print">
      {#if onSelectLayout && layouts.length > 1}
        <label class="layout-picker">
          <span>Layout</span>
          <select value={layoutId} onchange={(e) => onSelectLayout((e.currentTarget as HTMLSelectElement).value)}>
            {#each layouts as l}
              <option value={l.id}>{l.name}</option>
            {/each}
          </select>
        </label>
      {/if}
      {#if onSelectThemeOverride && themes.length > 0}
        <label class="layout-picker">
          <span>Theme</span>
          <select
            value={themeOverrideId}
            onchange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value;
              onSelectThemeOverride(v || undefined);
            }}
          >
            <option value="">Device default</option>
            {#each themes as t}
              <option value={t.id}>{t.name}</option>
            {/each}
          </select>
        </label>
      {/if}
    </div>
  {/if}
</header>

<style>
  .identity-main {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    flex-wrap: wrap;
  }
  h2 {
    margin: 0 0 2px;
    font-size: 1.35rem;
    font-family: var(--sheet-font-display, inherit);
  }
  .muted { margin: 0; font-size: 0.85rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
  .identity-controls {
    display: flex;
    align-items: stretch;
    gap: 8px;
  }
  .prof-box { min-width: 72px; }
  .insp-btn {
    min-height: 44px;
    padding: 6px 12px;
    border: var(--sheet-border, 1px) solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: var(--sheet-radius, 4px);
    background: transparent;
    color: var(--sheet-ink, inherit);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }
  .insp-btn[aria-pressed='true'] {
    border-color: var(--sheet-accent, #b3432d);
    font-weight: 700;
  }
  .layout-bar { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 10px; }
  .layout-picker {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.82rem;
    color: var(--sheet-muted, var(--color-text-muted, #666));
  }
  .layout-picker select {
    min-height: 44px;
    padding: 4px 8px;
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: 4px;
    background: var(--sheet-paper, #fff);
    color: var(--sheet-ink, inherit);
    font: inherit;
  }
  @media print {
    .no-print { display: none !important; }
  }
</style>
