<script lang="ts">
  import {
    POINT_BUY_BUDGET,
    STANDARD_ARRAY,
    assignmentToScores,
    canLower,
    canRaise,
    emptyAssignment,
    freeIndexes,
    pointBuyStart,
    pointCost,
    pointsLeft,
    rollSet,
    type Assignment
  } from './characters/abilities';
  import { ABILITIES, type AbilityScores } from './characters/model';
  import Button from './ui/Button.svelte';
  import Card from './ui/Card.svelte';
  import Segmented from './ui/Segmented.svelte';
  import Select from './ui/Select.svelte';

  // Sets the six base ability scores by standard array, point buy or rolling. Bonuses from species,
  // background and so on are added separately (BonusStep).
  let { onapply }: { onapply: (scores: AbilityScores) => void } = $props();

  const methods = [
    { value: 'array', label: 'Standard array' },
    { value: 'pointbuy', label: 'Point buy' },
    { value: 'roll', label: 'Roll' }
  ] as const;
  const labels: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

  let method = $state<'array' | 'pointbuy' | 'roll'>('array');
  let assignment = $state<Assignment>(emptyAssignment());
  let bought = $state<AbilityScores>(pointBuyStart());
  let rolled = $state<{ dice: number[]; total: number }[]>([]);
  let applied = $state(false);

  const pool = $derived(method === 'roll' ? rolled.map((r) => r.total) : [...STANDARD_ARRAY]);
  const scores = $derived(method === 'pointbuy' ? bought : assignmentToScores(pool, assignment));

  // Shuffling method or pool invalidates earlier picks.
  function chooseMethod(next: typeof method) {
    method = next;
    assignment = emptyAssignment();
    applied = false;
  }

  function secureRng() {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  }

  function roll() {
    rolled = rollSet(secureRng);
    assignment = emptyAssignment();
    applied = false;
  }

  function assign(ability: keyof Assignment, value: string) {
    assignment[ability] = value === '' ? null : Number(value);
    applied = false;
  }

  function step(ability: keyof AbilityScores, delta: 1 | -1) {
    bought[ability] += delta;
    applied = false;
  }

  function apply() {
    if (!scores) return;
    onapply({ ...scores });
    applied = true;
  }
</script>

<p class="muted">These are base scores. Add species, background and other bonuses on the Ability score bonuses screen.</p>
<Segmented label="Method" options={methods} bind:value={() => method, chooseMethod} />

{#if method === 'pointbuy'}
  <Card title="Point buy">
    <p class="muted">Scores run from 8 to 15. Points left: <strong>{pointsLeft(bought)}</strong> of {POINT_BUY_BUDGET}.</p>
    <div class="rows">
      {#each ABILITIES as ability}
        <div class="row">
          <span class="name">{labels[ability]}</span>
          <Button aria-label={`Lower ${labels[ability]}`} disabled={!canLower(bought, ability)} onclick={() => step(ability, -1)}>-</Button>
          <strong class="score">{bought[ability]}</strong>
          <Button aria-label={`Raise ${labels[ability]}`} disabled={!canRaise(bought, ability)} onclick={() => step(ability, 1)}>+</Button>
          <small>{pointCost(bought[ability])} pts</small>
        </div>
      {/each}
    </div>
  </Card>
{:else}
  <Card title={method === 'array' ? 'Standard array' : 'Roll 4d6, drop the lowest'}>
    {#if method === 'roll'}
      <div class="actions"><Button onclick={roll}>{rolled.length ? 'Roll again' : 'Roll six scores'}</Button></div>
      {#if rolled.length}
        <ul class="dice">
          {#each rolled as r}
            <li><strong>{r.total}</strong> <small>({r.dice[0]} + {r.dice[1]} + {r.dice[2]}, dropped {r.dice[3]})</small></li>
          {/each}
        </ul>
      {:else}
        <p class="muted">Rolls six scores. Then give each one to an ability.</p>
      {/if}
    {:else}
      <p class="muted">Give each of 15, 14, 13, 12, 10 and 8 to one ability.</p>
    {/if}

    {#if pool.length}
      <div class="rows">
        {#each ABILITIES as ability}
          <Select
            label={labels[ability]}
            value={assignment[ability] === null ? '' : String(assignment[ability])}
            options={[{ value: '', label: '-' }, ...freeIndexes(pool, assignment, ability).map((i) => ({ value: String(i), label: String(pool[i]) }))]}
            onchange={(v) => assign(ability, v)}
          />
        {/each}
      </div>
    {/if}
  </Card>
{/if}

<div class="actions">
  <Button variant="primary" disabled={!scores} onclick={apply}>Apply base scores</Button>
  {#if applied}<span class="muted" role="status">Applied. Check the sheet.</span>{/if}
</div>

<style>
  .muted { color: var(--color-text-muted); margin: 0; }
  p { margin: 0 0 var(--space-3); }
  .rows { display: grid; gap: var(--space-3); }
  .row { display: flex; align-items: center; gap: var(--space-3); }
  .name { flex: 1; }
  .score { min-width: 2ch; text-align: center; }
  .actions { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3); }
  .dice { list-style: none; margin: 0 0 var(--space-3); padding: 0; display: grid; gap: var(--space-1); }
</style>
