<script lang="ts">
  import type { SheetView } from '../../engine/types';

  let { view }: { view: SheetView } = $props();

  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  const formatDelta = (d: number | string) =>
    typeof d === 'number' ? (d >= 0 ? `+${d}` : String(d)) : d;
</script>

<section class="sheet-panel">
  <h3>Attacks</h3>
  {#if view.attacks.length === 0}
    <p class="muted">No equipped weapons yet.</p>
  {:else}
    <ul class="sheet-list">
      {#each view.attacks as atk}
        <li>
          <details>
            <summary class="row-between">
              <span>{atk.name}</span>
              <strong>{signed(atk.toHit.value)} · {atk.damage}{atk.damageBonus.value ? signed(atk.damageBonus.value) : ''}</strong>
            </summary>
            <p class="breakdown">
              To hit: {atk.toHit.parts.map((p) => `${p.label} ${formatDelta(p.delta)}`).join(' · ')}
              | Damage: {atk.damageBonus.parts.map((p) => `${p.label} ${formatDelta(p.delta)}`).join(' · ')}
            </p>
            {#if atk.notes.length}<p class="muted">{atk.notes.join(' ')}</p>{/if}
          </details>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  summary { min-height: 44px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; gap: 8px; list-style: none; }
  .breakdown, .muted { margin: 4px 0 0; font-size: 0.82rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
</style>
