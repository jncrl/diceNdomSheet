<script lang="ts">
  import { ABILITIES, type SheetView } from '../../engine/types';
  import StatBreakdown from '../explain/StatBreakdown.svelte';

  let {
    view,
    onOverride,
    onClearOverride
  }: {
    view: SheetView;
    onOverride?: (key: string, value: number | string, note?: string) => void;
    onClearOverride?: (key: string) => void;
  } = $props();

  const abLabel: Record<string, string> = {
    str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA'
  };
  const signed = (n: number | string) =>
    typeof n === 'number' ? (n > 0 ? `+${n}` : String(n)) : n;
</script>

<section class="sheet-panel">
  <h3>Abilities</h3>
  <div class="abil-grid">
    {#each ABILITIES as ab}
      {@const pair = view.abilities[ab]}
      <div class="abil-card">
        <StatBreakdown
          statKey={`ability.${ab}`}
          label={`${abLabel[ab]} · ${pair.score.value}`}
          stat={pair.score}
          displayValue={signed(pair.mod.value)}
          {onOverride}
          {onClearOverride}
        />
      </div>
    {/each}
  </div>
</section>

<style>
  h3 { margin: 0 0 8px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .abil-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }
  .abil-card { min-width: 0; }
</style>
