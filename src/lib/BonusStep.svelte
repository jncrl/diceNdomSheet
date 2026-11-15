<script lang="ts">
  import BonusSourceCard from './BonusSourceCard.svelte';
  import { ABILITIES, type BonusSource, type Character, type ScoreBonus } from './characters/model';
  import Card from './ui/Card.svelte';
  import NumberField from './ui/NumberField.svelte';

  let { character, onapply }: { character: Character; onapply: (source: BonusSource, bonus?: ScoreBonus) => void } = $props();

  const species = $derived(character.choices.species);
  const subspecies = $derived(character.choices.subspecies);
  const background = $derived(character.choices.background);
  const bonuses = $derived(character.choices.abilityBonuses ?? {});

  // Manual bonuses: feats, ability score improvements, items, homebrew.
  const initial = () => character.choices.abilityBonuses?.other;
  let other = $state<Record<(typeof ABILITIES)[number], number>>({
    str: initial()?.str ?? 0, dex: initial()?.dex ?? 0, con: initial()?.con ?? 0, int: initial()?.int ?? 0, wis: initial()?.wis ?? 0, cha: initial()?.cha ?? 0
  });
  const labels: Record<string, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
</script>

<p class="muted">
  Bonuses are added on top of the base scores, which you set on the sheet or with the generator. The sheet shows each total.
  Picking a different species, variant or background removes the bonus that came from the old one.
</p>

{#if species?.ref}
  <BonusSourceCard title={`Species: ${species.name}`} entityId={species.ref} current={bonuses.species} onapply={(b) => onapply('species', b)} />
{/if}
{#if subspecies?.ref && !subspecies.ref.includes('::')}
  <BonusSourceCard title={`Variant: ${subspecies.name}`} entityId={subspecies.ref} current={bonuses.subspecies} onapply={(b) => onapply('subspecies', b)} />
{/if}
{#if background?.ref}
  <BonusSourceCard title={`Background: ${background.name}`} entityId={background.ref} current={bonuses.background} onapply={(b) => onapply('background', b)} />
{/if}
{#if !species?.ref && !background?.ref}
  <p class="muted">Choose a species or background from the book to get its bonuses here. Anything else goes in Other.</p>
{/if}

<Card title="Other bonuses">
  <p class="muted">Feats, ability score improvements, magic items, homebrew. Use a minus sign for penalties.</p>
  <div class="grid">
    {#each ABILITIES as ability}
      <NumberField label={labels[ability]} min={-10} max={20} bind:value={other[ability]} onchange={() => onapply('other', { ...other })} />
    {/each}
  </div>
</Card>

<style>
  .muted { color: var(--color-text-muted); margin: 0 0 var(--space-3); }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-3); }
</style>
