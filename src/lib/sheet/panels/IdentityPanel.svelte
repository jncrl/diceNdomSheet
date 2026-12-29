<script lang="ts">
  import type { SheetView } from '../../engine/types';
  import StatBreakdown from '../explain/StatBreakdown.svelte';
  import type { LayoutPreset } from '../layouts';

  let {
    view,
    inspiration = false,
    layoutId,
    layouts,
    onToggleInspiration,
    onSelectLayout,
    onOverride,
    onClearOverride
  }: {
    view: SheetView;
    inspiration?: boolean;
    layoutId: string;
    layouts: LayoutPreset[];
    onToggleInspiration?: () => void;
    onSelectLayout?: (id: string) => void;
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
  {#if onSelectLayout && layouts.length > 1}
    <div class="layout-bar no-print">
      <label class="layout-picker">
        <span>Layout</span>
        <select value={layoutId} onchange={(e) => onSelectLayout((e.currentTarget as HTMLSelectElement).value)}>
          {#each layouts as l}
            <option value={l.id}>{l.name}</option>
          {/each}
        </select>
      </label>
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
  h2 { margin: 0 0 2px; font-size: 1.25rem; }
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
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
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
  .layout-bar { margin-top: 8px; }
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
