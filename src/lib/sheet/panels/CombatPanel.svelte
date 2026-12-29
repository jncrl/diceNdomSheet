<script lang="ts">
  import type { SheetView } from '../../engine/types';
  import { COMMON_CONDITIONS, type PlayState } from '../actions';
  import StatBreakdown from '../explain/StatBreakdown.svelte';

  let {
    view,
    playState,
    onHpDelta,
    onTempHp,
    onToggleCondition,
    onDeathSave,
    onExhaustion,
    onShortRest,
    onLongRest,
    onOverride,
    onClearOverride
  }: {
    view: SheetView;
    playState?: PlayState;
    onHpDelta?: (delta: number) => void;
    onTempHp?: (temp: number) => void;
    onToggleCondition?: (condition: string) => void;
    onDeathSave?: (kind: 'successes' | 'failures', count: number) => void;
    onExhaustion?: (level: number) => void;
    onShortRest?: () => void;
    onLongRest?: () => void;
    onOverride?: (key: string, value: number | string, note?: string) => void;
    onClearOverride?: (key: string) => void;
  } = $props();

  let hpStep = $state(1);
  let showConditions = $state(false);

  const signed = (n: number | string) =>
    typeof n === 'number' ? (n > 0 ? `+${n}` : String(n)) : n;

  const currentHp = $derived(playState?.hp.current ?? view.hp.current);
  const tempHp = $derived(playState?.hp.temp ?? view.hp.temp);
  const conditions = $derived(playState?.conditions ?? []);
  const deathSaves = $derived(playState?.deathSaves ?? { successes: 0, failures: 0 });
  const exhaustion = $derived(playState?.exhaustion ?? 0);
</script>

<section class="sheet-panel combat-panel">
  <div class="combat-grid">
    <StatBreakdown statKey="ac" label="AC" stat={view.ac} displayValue={String(view.ac.value)} {onOverride} {onClearOverride} />
    <StatBreakdown statKey="initiative" label="Init" stat={view.initiative} displayValue={signed(view.initiative.value)} {onOverride} {onClearOverride} />
    <StatBreakdown statKey="speed.walk" label="Speed" stat={view.speed.walk} displayValue={`${view.speed.walk.value} ft`} {onOverride} {onClearOverride} />
    <StatBreakdown statKey="hp.max" label="HP Max" stat={view.hp.max} displayValue={String(view.hp.max.value)} {onOverride} {onClearOverride} />
  </div>

  {#if onHpDelta}
    <div class="hp-bar no-print">
      <div class="hp-readout">
        <strong>HP {currentHp} / {view.hp.max.value}</strong>
        {#if tempHp > 0}<span class="badge">+{tempHp} temp</span>{/if}
      </div>
      <div class="hp-controls">
        <button type="button" class="btn-tap" aria-label="Subtract HP" onclick={() => onHpDelta(-hpStep)}>-{hpStep}</button>
        <input class="step-input" type="number" min="1" max="999" bind:value={hpStep} aria-label="HP amount" />
        <button type="button" class="btn-tap" aria-label="Add HP" onclick={() => onHpDelta(hpStep)}>+{hpStep}</button>
        {#if onTempHp}
          <button type="button" class="btn-tap" onclick={() => onTempHp(tempHp + hpStep)}>Temp</button>
          {#if tempHp > 0}
            <button type="button" class="btn-tap" onclick={() => onTempHp(0)}>Clear temp</button>
          {/if}
        {/if}
      </div>
    </div>
  {/if}

  <div class="meta-row">
    {#if view.hitDice.length}
      <span class="meta-text">Hit Dice: {view.hitDice.map((h) => `${h.remaining}/${h.total} ${h.die}`).join(' · ')}</span>
    {/if}
    {#if onShortRest || onLongRest}
      <div class="rest-btns no-print">
        {#if onShortRest}<button type="button" class="btn-tap" onclick={onShortRest}>Short Rest</button>{/if}
        {#if onLongRest}<button type="button" class="btn-tap" onclick={onLongRest}>Long Rest</button>{/if}
      </div>
    {/if}
  </div>

  {#if onDeathSave}
    <div class="meta-row no-print">
      <span class="meta-text">Death Saves:</span>
      <button type="button" class="btn-tap" onclick={() => onDeathSave('successes', (deathSaves.successes + 1) % 4)}>
        ✓ {deathSaves.successes}/3
      </button>
      <button type="button" class="btn-tap" onclick={() => onDeathSave('failures', (deathSaves.failures + 1) % 4)}>
        ✗ {deathSaves.failures}/3
      </button>
      {#if onExhaustion}
        <button type="button" class="btn-tap" onclick={() => onExhaustion((exhaustion + 1) % 7)}>
          Exh {exhaustion}
        </button>
      {/if}
    </div>
  {/if}

  <div class="cond-area">
    <div class="cond-header">
      <span class="meta-text">
        Conditions: {conditions.length ? conditions.join(', ') : 'None'}
      </span>
      {#if onToggleCondition}
        <button type="button" class="btn-tap no-print" onclick={() => (showConditions = !showConditions)}>
          {showConditions ? 'Done' : 'Edit'}
        </button>
      {/if}
    </div>
    {#if showConditions && onToggleCondition}
      <div class="cond-grid no-print">
        {#each COMMON_CONDITIONS as cond}
          {@const active = conditions.some((c) => c.toLowerCase() === cond.toLowerCase())}
          <button
            type="button"
            class="btn-tap cond-chip"
            aria-pressed={active}
            onclick={() => onToggleCondition(cond)}
          >
            {active ? `✓ ${cond}` : cond}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</section>

<style>
  .combat-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .hp-bar, .meta-row, .cond-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 8px;
  }
  .hp-readout {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .hp-controls, .rest-btns {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    align-items: center;
  }
  .step-input {
    width: 56px;
    min-height: 44px;
    padding: 4px 6px;
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: 4px;
    background: var(--sheet-paper, #fff);
    color: var(--sheet-ink, inherit);
    font: inherit;
    text-align: center;
  }
  .btn-tap {
    min-height: 44px;
    padding: 4px 10px;
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: 4px;
    background: transparent;
    color: var(--sheet-ink, inherit);
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .cond-chip[aria-pressed='true'] {
    border-color: var(--sheet-accent, #b3432d);
    font-weight: 700;
  }
  .cond-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }
  .meta-text {
    font-size: 0.82rem;
    color: var(--sheet-muted, var(--color-text-muted, #666));
  }
  .badge {
    font-size: 0.72rem;
    border: 1px solid currentColor;
    border-radius: 3px;
    padding: 0 4px;
  }
  @media print {
    .no-print { display: none !important; }
  }
</style>
