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
  <h3>Saving Throws</h3>
  <ul class="sheet-list">
    {#each ABILITIES as ab}
      <li>
        <StatBreakdown
          statKey={`save.${ab}`}
          label={abLabel[ab]}
          stat={view.saves[ab]}
          displayValue={signed(view.saves[ab].value)}
          compact
          {onOverride}
          {onClearOverride}
        />
      </li>
    {/each}
  </ul>
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
</style>
