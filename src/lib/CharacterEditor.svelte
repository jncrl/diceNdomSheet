<script lang="ts">
  import { onMount } from 'svelte';
  import { navigate } from './app/navigation';
  import { applyClassChoice, applySubclassChoice } from './characters/classes';
  import { guideLabel, guideNeighbours, guideRoute, isGuideStep } from './characters/steps';
  import type { AbilityScores, BonusSource, Character, Choice, ScoreBonus } from './characters/model';
  import { loadCharacter, setAbilityBonus, setAbilityScores, setBackground, setClasses, setSpecies } from './characters/store.svelte';
  import AbilityStep from './AbilityStep.svelte';
  import BonusStep from './BonusStep.svelte';
  import CharacterSheet from './CharacterSheet.svelte';
  import ClassStep from './ClassStep.svelte';
  import EntryPicker from './EntryPicker.svelte';
  import SpeciesStep from './SpeciesStep.svelte';
  import Button from './ui/Button.svelte';

  // route is `<id>` for the sheet, `<id>/<picker>` for a pick-from-book screen,
  // `<id>/class/<row>` (or `<id>/class/new`) for the class picker, and `<id>/guide/<step>` for the
  // guided flow, which shows those same screens one after another.
  let { route }: { route: string } = $props();

  const parse = () => {
    const [id, first = '', arg = ''] = route.split('/');
    const guided = first === 'guide' && isGuideStep(arg);
    return { id, guided, step: guided ? arg : null, picker: guided ? arg : first, row: guided || arg === 'new' || arg === '' ? null : Number(arg) };
  };
  const { id, picker, row, guided, step } = parse();
  let classRow = $state<number | null>(row); // the class row being picked, null until one is added

  let character = $state<Character | null | undefined>(undefined); // undefined while loading, null if not found

  onMount(async () => {
    character = (await loadCharacter(id)) ?? null;
    // In the guide the class step edits the first class, or adds one if there is none yet.
    if (guided && picker === 'class' && character?.choices.classes.length) classRow = 0;
  });

  async function chooseSpecies(species?: Choice, subspecies?: Choice) {
    if (!character) return;
    const updated = await setSpecies(character.id, species, subspecies);
    if (updated) character = updated;
  }

  async function chooseBackground(background?: Choice) {
    if (!character) return;
    const updated = await setBackground(character.id, background);
    if (updated) character = updated;
  }

  // The editor's character is reactive state; take plain copies before building new lists from it.
  async function chooseClass(choice?: Choice) {
    if (!character) return;
    const result = applyClassChoice($state.snapshot(character.choices.classes), classRow, choice);
    const updated = await setClasses(character.id, result.classes);
    if (!updated) return;
    character = updated;
    classRow = result.index;
  }

  async function applyScores(scores: AbilityScores) {
    if (!character) return;
    const updated = await setAbilityScores(character.id, scores);
    if (updated) character = updated;
  }

  async function applyBonus(source: BonusSource, bonus?: ScoreBonus) {
    if (!character) return;
    const updated = await setAbilityBonus(character.id, source, bonus);
    if (updated) character = updated;
  }

  async function chooseSubclass(choice?: Choice) {
    if (!character || classRow === null) return;
    const updated = await setClasses(character.id, applySubclassChoice($state.snapshot(character.choices.classes), classRow, choice));
    if (updated) character = updated;
  }

  const back = () => (picker ? navigate('characters', id) : navigate('characters'));
  const around = step ? guideNeighbours(step) : null;
  const go = (to: Parameters<typeof guideRoute>[1]) => navigate('characters', guideRoute(id, to));
</script>

<div class="bar">
  <Button variant="ghost" onclick={back}>{guided ? 'Leave guide' : picker ? 'Back to sheet' : 'Back to characters'}</Button>
</div>

{#snippet footer()}
  {#if around && step}
    <div class="done guide">
      {#if around.previous}<Button onclick={() => go(around.previous!)}>Back</Button>{/if}
      {#if around.next}
        <Button variant="primary" onclick={() => go(around.next!)}>Next: {guideLabel(around.next)}</Button>
      {:else}
        <Button variant="primary" onclick={() => navigate('characters', id)}>Finish</Button>
      {/if}
    </div>
  {:else}
    <div class="done"><Button variant="primary" onclick={back}>Done</Button></div>
  {/if}
{/snippet}

{#if character === undefined}
  <p class="muted">Loading...</p>
{:else if character === null}
  <p class="muted">This character no longer exists.</p>
{:else}
  <h2>{character.details.name}</h2>
  {#if around && step}<p class="muted">Step {around.number} of {around.total}: {guideLabel(step)}. You can skip any step.</p>{/if}
  {#if picker === 'species'}
    <SpeciesStep {character} onchoose={chooseSpecies} />
    {@render footer()}
  {:else if picker === 'background'}
    <EntryPicker
      type="background"
      noun="background"
      plural="backgrounds"
      example="e.g. sage"
      ruleset={character.details.ruleset}
      selected={character.choices.background}
      onchoose={chooseBackground}
    />
    {@render footer()}
  {:else if picker === 'bonuses'}
    <BonusStep {character} onapply={applyBonus} />
    {@render footer()}
  {:else if picker === 'abilities'}
    <AbilityStep onapply={applyScores} />
    {@render footer()}
  {:else if picker === 'class'}
    <ClassStep {character} index={classRow} onclass={chooseClass} onsubclass={chooseSubclass} />
    {@render footer()}
  {:else}
    <CharacterSheet {character} />
  {/if}
{/if}

<style>
  .bar { display: flex; }
  .done { margin-top: var(--space-2); }
  .guide { display: flex; gap: var(--space-2); flex-wrap: wrap; }
  .muted { color: var(--color-text-muted); margin: 0; }
  h2 { font-size: var(--font-size-lg); }
</style>
