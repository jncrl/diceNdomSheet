<script lang="ts">
  import type { SheetView } from '../../engine/types';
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
  const rankTag = (rank: string) =>
    rank === 'expertise' ? ' [Exp]' : rank === 'proficient' ? ' [Prof]' : rank === 'half' ? ' [Half]' : '';
  const skills = $derived(Object.values(view.skills));
</script>

<section class="sheet-panel">
  <div class="header-row">
    <h3>Skills</h3>
    <span class="passive">Passive Per {view.passivePerception.value}</span>
  </div>
  <ul class="sheet-list">
    {#each skills as sk}
      <li>
        <StatBreakdown
          statKey={`skill.${sk.key}`}
          label={`${sk.label} (${abLabel[sk.ability]})${rankTag(sk.rank)}`}
          stat={sk.stat}
          displayValue={signed(sk.stat.value)}
          compact
          {onOverride}
          {onClearOverride}
        />
      </li>
    {/each}
  </ul>
</section>

<style>
  .header-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 6px;
  }
  h3 { margin: 0; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .passive { font-size: 0.8rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
</style>
