<script lang="ts">
  import { onMount } from 'svelte';
  import type { Choice } from './characters/model';
  import { lineageOptions, lineageRef, type Lineage } from './characters/species';
  import { db } from './db';
  import type { Edition } from './edition';
  import Entries from './Entries.svelte';
  import Card from './ui/Card.svelte';
  import OptionList from './ui/OptionList.svelte';

  // Lineages, ancestries and legacies that live inside a species entry (2024 Elf, Goliath, Tiefling...).
  let {
    speciesId,
    selected,
    onselect
  }: {
    speciesId: string;
    selected?: Choice; // the current lineage, if one is chosen
    onselect: (choice?: Choice) => void;
  } = $props();

  let lineages = $state<Lineage[]>([]);
  let edition = $state<Edition>('2024');

  onMount(async () => {
    const entry = await db.entities.get(speciesId);
    if (!entry) return;
    edition = entry.edition;
    lineages = lineageOptions(entry.json);
  });

  const chosen = $derived(lineages.find((l) => lineageRef(speciesId, l.key) === selected?.ref));
</script>

{#if lineages.length}
  <h3>Lineage</h3>
  <OptionList
    label="Lineage"
    options={[{ value: '', label: 'None (base species)' }, ...lineages.map((l) => ({ value: l.key, label: l.label }))]}
    value={chosen?.key ?? ''}
    onselect={(key) => {
      const lineage = lineages.find((l) => l.key === key);
      onselect(lineage ? { name: lineage.label, ref: lineageRef(speciesId, lineage.key) } : undefined);
    }}
  />
  {#if chosen?.trait}
    <Card title={chosen.label}><Entries entry={chosen.trait} {edition} /></Card>
  {/if}
{/if}

<style>
  h3 { font-size: var(--font-size-md); margin: var(--space-2) 0 0; }
</style>
