<script lang="ts">
  import type { SheetView } from '../../engine/types';

  let { view }: { view: SheetView } = $props();

  const senses = $derived(Object.entries(view.grants.senses));
</script>

<section class="sheet-panel">
  <h3>Proficiencies &amp; Languages</h3>
  <dl class="prof-grid">
    <dt>Armor</dt><dd>{view.grants.armors.join(', ') || '—'}</dd>
    <dt>Weapons</dt><dd>{view.grants.weapons.join(', ') || '—'}</dd>
    <dt>Tools</dt><dd>{view.grants.tools.join(', ') || '—'}</dd>
    <dt>Languages</dt><dd>{view.grants.languages.join(', ') || '—'}</dd>
    {#if senses.length}
      <dt>Senses</dt><dd>{senses.map(([k, v]) => `${k} ${v}`).join(', ')}</dd>
    {/if}
    {#if view.grants.resists.length}
      <dt>Resistances</dt><dd>{view.grants.resists.join(', ')}</dd>
    {/if}
  </dl>
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .prof-grid {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
    margin: 0;
    font-size: 0.85rem;
  }
  dt { font-weight: 600; color: var(--sheet-muted, var(--color-text-muted, #666)); }
  dd { margin: 0; }
</style>
