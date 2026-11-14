<script lang="ts">
  import type { Catalog } from './catalog';
  import { splitByRuleset, subclassOptions } from './characters/classes';
  import type { Character, Choice } from './characters/model';
  import EntryPicker from './EntryPicker.svelte';
  import OptionList from './ui/OptionList.svelte';

  // Picks the class (and subclass) for one row of the character's class list.
  // `index` null means a class that has not been added yet.
  let {
    character,
    index,
    onclass,
    onsubclass
  }: {
    character: Character;
    index: number | null;
    onclass: (choice?: Choice) => void;
    onsubclass: (choice?: Choice) => void;
  } = $props();

  const row = $derived(index === null ? undefined : character.choices.classes[index]);
  const ruleset = $derived(character.details.ruleset);
  const entry = (catalog: Catalog, id: string): Choice => ({ name: catalog.byId.get(id)?.name ?? id, ref: id });
  const pickedSubclass = (catalog: Catalog) => (id: string) => onsubclass(id ? entry(catalog, id) : undefined);
</script>

<EntryPicker
  type="class"
  noun="class"
  plural="classes"
  example="e.g. wizard"
  {ruleset}
  selected={row?.class}
  detail={row?.subclass?.name}
  onchoose={onclass}
>
  {#snippet extra(catalog)}
    {@const groups = splitByRuleset(row?.class.ref ? subclassOptions(catalog.list, row.class.ref, ruleset) : [], ruleset)}
    {@const chosen = row?.subclass?.ref}
    {#if groups.own.length || groups.other.length}
      <h3>Subclass</h3>
      <OptionList label="No subclass" options={[{ value: '', label: 'None yet' }]} value={chosen ? undefined : ''} onselect={pickedSubclass(catalog)} />

      {#if groups.own.length}
        <h4>{ruleset} subclasses ({groups.own.length})</h4>
        <OptionList
          label={`${ruleset} subclasses`}
          options={groups.own.map((m) => ({ value: m.id, label: m.name, hint: m.source }))}
          value={chosen}
          onselect={pickedSubclass(catalog)}
        />
      {/if}

      {#if groups.other.length}
        {@const other = ruleset === '2024' ? '2014' : '2024'}
        <h4>{other} subclasses, {other < ruleset ? 'older' : 'newer'} rules ({groups.other.length})</h4>
        <OptionList
          label={`${other} subclasses`}
          options={groups.other.map((m) => ({ value: m.id, label: m.name, hint: m.source }))}
          value={chosen}
          onselect={pickedSubclass(catalog)}
        />
      {/if}
    {/if}
  {/snippet}
</EntryPicker>

<style>
  h3 { font-size: var(--font-size-md); margin: var(--space-2) 0 0; }
  h4 { font-size: var(--font-size-sm); margin: var(--space-3) 0 0; color: var(--color-text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
</style>
