<script lang="ts">
  import type { SheetView } from '../../engine/types';
  import StatBreakdown from '../explain/StatBreakdown.svelte';

  let {
    view,
    onSlotUsed,
    onPactSlotsUsed,
    onOverride,
    onClearOverride
  }: {
    view: SheetView;
    onSlotUsed?: (level: number, used: number, max: number) => void;
    onPactSlotsUsed?: (used: number, max: number) => void;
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
  <h3>Spellcasting</h3>
  {#if view.spellcasting.byClass.length === 0}
    <p class="muted">No spellcasting classes yet.</p>
  {:else}
    {#each view.spellcasting.byClass as sc, idx}
      <div class="caster-block">
        <p class="caster-head"><strong>{sc.className}</strong> ({abLabel[sc.ability]})</p>
        <div class="spell-stats">
          {#if idx === 0}
            <StatBreakdown statKey="spell.dc" label="DC" stat={sc.dc} displayValue={String(sc.dc.value)} {onOverride} {onClearOverride} />
            <StatBreakdown statKey="spell.attack" label="Attack" stat={sc.attack} displayValue={signed(sc.attack.value)} {onOverride} {onClearOverride} />
          {:else}
            <div class="mini-stat"><span>DC</span><strong>{sc.dc.value}</strong></div>
            <div class="mini-stat"><span>Attack</span><strong>{signed(sc.attack.value)}</strong></div>
          {/if}
        </div>
        <p class="muted">
          Cantrips {sc.cantripsSelected}/{sc.cantrips.value} ·
          {sc.preparedMode === 'known' ? 'Known' : 'Prepared'} {sc.spellsPreparedOrKnown}/{sc.prepared.value}
        </p>
      </div>
    {/each}

    {#if view.spellcasting.slotLevels.length}
      <div class="slots">
        <p class="muted">Spell slots (caster lv {view.spellcasting.casterLevel})</p>
        {#each view.spellcasting.slotLevels as s}
          <div class="slot-row">
            <span>L{s.level}: <strong>{s.remaining}/{s.max}</strong></span>
            {#if onSlotUsed}
              <div class="slot-btns no-print">
                <button type="button" class="btn-tap" disabled={s.remaining <= 0} onclick={() => onSlotUsed(s.level, s.used + 1, s.max)}>Use</button>
                <button type="button" class="btn-tap" disabled={s.used <= 0} onclick={() => onSlotUsed(s.level, s.used - 1, s.max)}>Restore</button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}

    {#if view.spellcasting.pactSlots}
      {@const p = view.spellcasting.pactSlots}
      <div class="slot-row">
        <span>Pact (L{p.level}): <strong>{p.remaining}/{p.slots}</strong></span>
        {#if onPactSlotsUsed}
          <div class="slot-btns no-print">
            <button type="button" class="btn-tap" disabled={p.remaining <= 0} onclick={() => onPactSlotsUsed(p.used + 1, p.slots)}>Use</button>
            <button type="button" class="btn-tap" disabled={p.used <= 0} onclick={() => onPactSlotsUsed(p.used - 1, p.slots)}>Restore</button>
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .caster-block + .caster-block { margin-top: 10px; }
  .caster-head { margin: 0 0 4px; font-size: 0.9rem; }
  .spell-stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-bottom: 4px; }
  .mini-stat { border: 1px solid var(--sheet-line, #c8c2b4); border-radius: 4px; padding: 6px 8px; display: flex; flex-direction: column; }
  .slots { margin-top: 8px; }
  .slot-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 44px; border-top: 1px solid var(--sheet-line, #e0dad0); }
  .slot-btns { display: flex; gap: 4px; }
  .btn-tap {
    min-height: 44px; padding: 4px 10px; border: 1px solid var(--sheet-line, #c8c2b4); border-radius: 4px;
    background: transparent; color: var(--sheet-ink, inherit); font: inherit; font-size: 0.82rem; cursor: pointer;
  }
  .btn-tap:disabled { opacity: 0.45; cursor: not-allowed; }
  .muted { margin: 2px 0; font-size: 0.82rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
  @media print { .no-print { display: none !important; } }
</style>
