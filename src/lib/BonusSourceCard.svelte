<script lang="ts">
  import { onMount } from 'svelte';
  import { describeBonus, describeOption, parseAbilityOptions, resolveBonus, type BonusOption } from './characters/bonuses';
  import type { Ability, ScoreBonus } from './characters/model';
  import { db } from './db';
  import { ABILITIES as NAMES } from './format';
  import Button from './ui/Button.svelte';
  import Card from './ui/Card.svelte';
  import OptionList from './ui/OptionList.svelte';
  import Select from './ui/Select.svelte';

  // Applies the ability score increases a book entry lists (a species, variant or background).
  // Fixed increases apply as written; where the book lets you choose, pick the abilities here.
  let {
    title,
    entityId,
    current,
    onapply
  }: {
    title: string;
    entityId: string;
    current?: ScoreBonus;
    onapply: (bonus?: ScoreBonus) => void;
  } = $props();

  let options = $state<BonusOption[] | null>(null); // null while loading
  let optionIndex = $state(0);
  let picks = $state<(Ability | '')[]>([]);

  const option = $derived(options?.[optionIndex]);
  const resolved = $derived(option ? resolveBonus(option, picks) : null);
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

  function resetPicks() {
    const choose = option?.choose;
    // When the book leaves no real choice (as many abilities as there are in the list), fill it in.
    picks = choose ? (choose.amounts.length >= choose.from.length ? choose.from.slice(0, choose.amounts.length) : choose.amounts.map(() => '' as const)) : [];
  }

  onMount(async () => {
    const entry = await db.entities.get(entityId);
    options = parseAbilityOptions(entry?.json.ability);
    resetPicks();
  });

  function chooseOption(index: number) {
    optionIndex = index;
    resetPicks();
  }
</script>

<Card {title}>
  <p class="muted">Applied: <strong>{describeBonus(current)}</strong></p>

  {#if options === null}
    <p class="muted">Loading...</p>
  {:else if options.length === 0}
    <p class="muted">The book lists no ability score increases for this. Use Other below for anything you add by hand.</p>
  {:else}
    {#if options.length > 1}
      <OptionList
        label={`${title} options`}
        options={options.map((o, i) => ({ value: String(i), label: describeOption(o) }))}
        value={String(optionIndex)}
        onselect={(v) => chooseOption(Number(v))}
      />
    {:else if option}
      <p>{describeOption(option)}</p>
    {/if}

    {#if option?.choose}
      <div class="picks">
        {#each option.choose.amounts as amount, i}
          <Select
            label={`${signed(amount)} to`}
            value={picks[i] ?? ''}
            options={[
              { value: '', label: '-' },
              ...option.choose.from.filter((a) => !picks.some((p, j) => j !== i && p === a)).map((a) => ({ value: a, label: NAMES[a] ?? a }))
            ]}
            onchange={(v) => (picks[i] = v as Ability | '')}
          />
        {/each}
      </div>
    {/if}

    <div class="actions">
      <Button variant="primary" disabled={!resolved} onclick={() => resolved && onapply(resolved)}>Apply {resolved ? describeBonus(resolved) : ''}</Button>
      {#if current}<Button variant="ghost" onclick={() => onapply(undefined)}>Remove</Button>{/if}
    </div>
  {/if}
</Card>

<style>
  .muted { color: var(--color-text-muted); margin: 0 0 var(--space-3); }
  p { margin: 0 0 var(--space-3); }
  .picks { display: grid; gap: var(--space-3); margin: var(--space-3) 0; }
  .actions { display: flex; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-3); }
</style>
