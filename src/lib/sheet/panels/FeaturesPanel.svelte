<script lang="ts">
  import type { SheetView } from '../../engine/types';

  let {
    view,
    toggles = {},
    onResourceUsed,
    onToggle
  }: {
    view: SheetView;
    toggles?: Record<string, boolean>;
    onResourceUsed?: (id: string, used: number, max: number) => void;
    onToggle?: (key: string, on: boolean) => void;
  } = $props();

  const scaleEntries = $derived(Object.entries(view.scales).filter(([k]) => !k.includes('.')));
  const hasRage = $derived(view.resources.some((r) => r.id === 'rage'));
</script>

<section class="sheet-panel">
  <h3>Features &amp; Resources</h3>

  {#if hasRage && onToggle}
    <div class="toggle-row no-print">
      <button
        type="button"
        class="btn-tap"
        aria-pressed={Boolean(toggles.raging)}
        onclick={() => onToggle('raging', !toggles.raging)}
      >
        {toggles.raging ? '✓ Raging (Active)' : 'Toggle Rage'}
      </button>
    </div>
  {/if}

  {#if view.resources.length || scaleEntries.length}
    <ul class="sheet-list">
      {#each view.resources as r}
        {@const rem = Math.max(0, r.max.value - r.used)}
        <li class="row-between">
          <span>{r.label} <small class="muted">({r.recover})</small></span>
          <div class="res-controls">
            <strong>{rem}/{r.max.value}</strong>
            {#if onResourceUsed}
              <button type="button" class="btn-tap no-print" disabled={rem <= 0} onclick={() => onResourceUsed(r.id, r.used + 1, r.max.value)}>Use</button>
              <button type="button" class="btn-tap no-print" disabled={r.used <= 0} onclick={() => onResourceUsed(r.id, r.used - 1, r.max.value)}>+</button>
            {/if}
          </div>
        </li>
      {/each}
      {#each scaleEntries as [k, v]}
        <li class="row-between">
          <span>{k.replace(/_/g, ' ')}</span>
          <strong>{v}</strong>
        </li>
      {/each}
    </ul>
  {/if}

  {#if view.pendingChoices.length}
    <div class="sub-block">
      <h4>Pending Choices</h4>
      <ul class="sheet-list">
        {#each view.pendingChoices as ch}
          <li class="row-between">
            <span>{ch.label}</span>
            <span class="badge">{ch.kind}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if view.features.length}
    <div class="sub-block">
      <h4>Active Sources</h4>
      <ul class="sheet-list">
        {#each view.features as f}
          <li>
            <strong>{f.label}</strong> <small class="muted">({f.kind})</small>
            {#if f.notes.length}<p class="muted">{f.notes.join(' ')}</p>{/if}
          </li>
        {/each}
      </ul>
    </div>
  {:else if !view.resources.length && !scaleEntries.length && !view.pendingChoices.length}
    <p class="muted">No features recorded yet.</p>
  {/if}
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  h4 { margin: 10px 0 4px; font-size: 0.82rem; text-transform: uppercase; color: var(--sheet-muted, #666); }
  .toggle-row { margin-bottom: 8px; }
  .row-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 44px; }
  .res-controls { display: inline-flex; align-items: center; gap: 4px; }
  .btn-tap {
    min-height: 44px; padding: 4px 10px; border: 1px solid var(--sheet-line, #c8c2b4); border-radius: 4px;
    background: transparent; color: var(--sheet-ink, inherit); font: inherit; font-size: 0.82rem; cursor: pointer;
  }
  .btn-tap[aria-pressed='true'] { border-color: var(--sheet-accent, #b3432d); font-weight: 700; }
  .btn-tap:disabled { opacity: 0.45; cursor: not-allowed; }
  .badge { font-size: 0.7rem; border: 1px solid currentColor; border-radius: 3px; padding: 0 4px; }
  .muted { margin: 2px 0 0; font-size: 0.82rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
  .sub-block { margin-top: 6px; }
  @media print { .no-print { display: none !important; } }
</style>
