<script lang="ts">
  let { notes = '' }: { notes?: string } = $props();
</script>

<section class="sheet-panel">
  <h3>Notes</h3>
  {#if notes.trim()}
    <p class="notes-text">{notes}</p>
  {:else}
    <p class="muted">No notes yet.</p>
  {/if}
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .notes-text { margin: 0; white-space: pre-wrap; font-size: 0.88rem; }
  .muted { margin: 0; font-size: 0.82rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
</style>
