<script lang="ts">
  import type { DerivedStat } from '../../engine/types';

  let {
    statKey,
    label,
    stat,
    displayValue,
    compact = false,
    onOverride,
    onClearOverride
  }: {
    statKey: string;
    label: string;
    stat: DerivedStat<number | string>;
    displayValue: string;
    compact?: boolean;
    onOverride?: (key: string, value: number | string, note?: string) => void;
    onClearOverride?: (key: string) => void;
  } = $props();

  let editing = $state(false);
  let draftValue = $state('');
  let draftNote = $state('');

  const formatDelta = (d: number | string) =>
    typeof d === 'number' ? (d >= 0 ? `+${d}` : String(d)) : d;

  const partsText = $derived(
    stat.parts.map((p) => `${p.label} ${formatDelta(p.delta)}`).join(' · ')
  );

  function startEdit() {
    draftValue = String(stat.value);
    draftNote = stat.overrideNote ?? '';
    editing = true;
  }

  function submitOverride(e: Event) {
    e.preventDefault();
    const raw = draftValue.trim();
    if (!raw || !onOverride) return;
    const parsed = /^-?\d+$/.test(raw) ? Number.parseInt(raw, 10) : raw;
    onOverride(statKey, parsed, draftNote.trim() || undefined);
    editing = false;
  }
</script>

<details class="stat-disclosure" class:compact>
  <summary class="stat-summary" class:row={compact}>
    <span class="label-group">
      <span class="stat-label">{label}</span>
      {#if stat.overridden}
        <span class="badge" aria-label="Overridden">Overridden</span>
      {/if}
    </span>
    <strong class="stat-val" class:big={!compact}>{displayValue}</strong>
  </summary>

  <div class="stat-detail">
    <p class="breakdown">{partsText || 'No parts recorded'}</p>
    {#if stat.error}
      <p class="err" role="alert">{stat.error}</p>
    {/if}
    {#if onOverride}
      {#if editing}
        <form class="override-form" onsubmit={submitOverride}>
          <label>
            Value
            <input type="text" bind:value={draftValue} inputmode="numeric" />
          </label>
          <label>
            Note (optional)
            <input type="text" bind:value={draftNote} placeholder="Reason" />
          </label>
          <div class="override-actions">
            <button type="submit" class="btn-small">Save</button>
            <button type="button" class="btn-small" onclick={() => (editing = false)}>Cancel</button>
          </div>
        </form>
      {:else}
        <div class="override-actions no-print">
          <button type="button" class="btn-small" onclick={startEdit}>
            {stat.overridden ? 'Edit override' : 'Override'}
          </button>
          {#if stat.overridden && onClearOverride}
            <button type="button" class="btn-small" onclick={() => onClearOverride(statKey)}>
              Clear override
            </button>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</details>

<style>
  .stat-disclosure {
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: var(--sheet-radius, 4px);
    background: var(--sheet-surface, transparent);
  }
  .stat-disclosure.compact {
    border: none;
    border-radius: 0;
    background: transparent;
  }
  summary.stat-summary {
    cursor: pointer;
    min-height: 44px;
    padding: 6px 8px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    list-style: none;
  }
  summary.stat-summary::-webkit-details-marker {
    display: none;
  }
  summary.stat-summary.row {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding: 4px 2px;
    gap: 8px;
  }
  .label-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .stat-label {
    font-size: 0.78rem;
    color: var(--sheet-muted, var(--color-text-muted, #666));
  }
  .stat-disclosure:not(.compact) .stat-label {
    text-transform: uppercase;
    font-size: 0.72rem;
  }
  .stat-val.big {
    font-size: 1.25rem;
  }
  .badge {
    font-size: 0.68rem;
    border: 1px solid currentColor;
    border-radius: 3px;
    padding: 0 4px;
    text-transform: uppercase;
  }
  .stat-detail {
    padding: 0 8px 8px;
  }
  .breakdown {
    margin: 0;
    font-size: 0.8rem;
    color: var(--sheet-muted, var(--color-text-muted, #666));
  }
  .err {
    margin: 4px 0 0;
    font-size: 0.8rem;
    color: var(--sheet-accent, #b3432d);
  }
  .override-actions {
    display: flex;
    gap: 6px;
    margin-top: 6px;
    flex-wrap: wrap;
  }
  .override-form {
    display: grid;
    gap: 6px;
    margin-top: 6px;
  }
  .override-form label {
    display: grid;
    gap: 2px;
    font-size: 0.78rem;
  }
  .override-form input {
    min-height: 44px;
    padding: 6px 8px;
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: 4px;
    font: inherit;
    background: var(--sheet-paper, #fff);
    color: var(--sheet-ink, inherit);
  }
  .btn-small {
    min-height: 44px;
    padding: 4px 10px;
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: 4px;
    background: transparent;
    color: var(--sheet-ink, inherit);
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  @media print {
    .no-print { display: none !important; }
  }
</style>
