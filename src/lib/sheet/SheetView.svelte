<script lang="ts">
  import { ABILITIES, type DerivedStat, type SheetView } from '../engine/types';

  let { view }: { view: SheetView } = $props();

  const signed = (n: number | string) =>
    typeof n === 'number' ? (n > 0 ? `+${n}` : String(n)) : n;

  const formatDelta = (d: number | string) =>
    typeof d === 'number' ? (d >= 0 ? `+${d}` : String(d)) : d;

  const abLabel: Record<string, string> = {
    str: 'STR',
    dex: 'DEX',
    con: 'CON',
    int: 'INT',
    wis: 'WIS',
    cha: 'CHA'
  };

  function partsText(stat: DerivedStat<number | string>): string {
    return stat.parts.map((p) => `${p.label} ${formatDelta(p.delta)}`).join(' · ');
  }

  const scaleEntries = $derived(
    Object.entries(view.scales).filter(([k]) => !k.includes('.'))
  );
  const skillList = $derived(Object.values(view.skills));
</script>

<section class="sheet-view" aria-label="Derived character sheet">
  <header class="panel">
    <div class="row-between">
      <div>
        <h2>{view.name || 'Unnamed character'}</h2>
        <p class="muted">{view.classesLabel} · {view.ruleset} rules</p>
      </div>
      <details class="stat-pill">
        <summary>
          <span class="label">Prof</span>
          <strong>{signed(view.prof.value)}</strong>
          {#if view.prof.overridden}<span class="badge">Overridden</span>{/if}
        </summary>
        <p class="breakdown">{partsText(view.prof)}</p>
      </details>
    </div>
  </header>

  {#if view.errors.length}
    <div class="panel notice" role="alert">
      <strong>Calculation notes:</strong>
      <ul>
        {#each view.errors as err}
          <li>{err}</li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if view.multiclassWarnings.length}
    <div class="panel notice" role="status">
      <strong>Multiclass notes:</strong>
      <ul>
        {#each view.multiclassWarnings as warn}
          <li>{warn}</li>
        {/each}
      </ul>
    </div>
  {/if}

  <div class="panel">
    <h3>Combat</h3>
    <div class="combat-grid">
      <details class="stat-box">
        <summary>
          <span class="label">AC</span>
          <strong class="big">{view.ac.value}</strong>
          {#if view.ac.overridden}<span class="badge">Overridden</span>{/if}
        </summary>
        <p class="breakdown">{partsText(view.ac)}</p>
      </details>

      <details class="stat-box">
        <summary>
          <span class="label">Init</span>
          <strong class="big">{signed(view.initiative.value)}</strong>
          {#if view.initiative.overridden}<span class="badge">Overridden</span>{/if}
        </summary>
        <p class="breakdown">{partsText(view.initiative)}</p>
      </details>

      <details class="stat-box">
        <summary>
          <span class="label">Speed</span>
          <strong class="big">{view.speed.walk.value} ft</strong>
          {#if view.speed.walk.overridden}<span class="badge">Overridden</span>{/if}
        </summary>
        <p class="breakdown">{partsText(view.speed.walk)}</p>
      </details>

      <details class="stat-box">
        <summary>
          <span class="label">HP Max</span>
          <strong class="big">{view.hp.max.value}</strong>
          {#if view.hp.max.overridden}<span class="badge">Overridden</span>{/if}
        </summary>
        <p class="breakdown">{partsText(view.hp.max)}</p>
      </details>
    </div>
    {#if view.hitDice.length}
      <p class="muted hit-dice">
        Hit Dice: {view.hitDice.map((h) => `${h.remaining}/${h.total} ${h.die}`).join(' · ')}
      </p>
    {/if}
  </div>

  <div class="panel">
    <h3>Abilities</h3>
    <div class="abil-grid">
      {#each ABILITIES as ab}
        {@const pair = view.abilities[ab]}
        <details class="stat-box">
          <summary>
            <span class="label">{abLabel[ab]}</span>
            <strong class="big">{signed(pair.mod.value)}</strong>
            <span class="sub">Score {pair.score.value}</span>
            {#if pair.score.overridden || pair.mod.overridden}<span class="badge">Overridden</span>{/if}
          </summary>
          <p class="breakdown">Score: {partsText(pair.score)}</p>
        </details>
      {/each}
    </div>
  </div>

  <div class="panel">
    <h3>Saving Throws</h3>
    <ul class="compact-list">
      {#each ABILITIES as ab}
        {@const s = view.saves[ab]}
        <li>
          <details>
            <summary class="row-between">
              <span>{abLabel[ab]}{#if s.overridden} <span class="badge">Overridden</span>{/if}</span>
              <strong>{signed(s.value)}</strong>
            </summary>
            <p class="breakdown">{partsText(s)}</p>
          </details>
        </li>
      {/each}
    </ul>
  </div>

  <div class="panel">
    <div class="row-between">
      <h3>Skills</h3>
      <span class="muted">Passive Perception {view.passivePerception.value}</span>
    </div>
    <ul class="compact-list">
      {#each skillList as sk}
        <li>
          <details>
            <summary class="row-between">
              <span>
                {sk.label}
                <small class="muted">({abLabel[sk.ability]})</small>
                {#if sk.rank === 'expertise'}<span class="badge">Exp</span>
                {:else if sk.rank === 'proficient'}<span class="badge">Prof</span>
                {:else if sk.rank === 'half'}<span class="badge">Half</span>{/if}
                {#if sk.stat.overridden}<span class="badge">Overridden</span>{/if}
              </span>
              <strong>{signed(sk.stat.value)}</strong>
            </summary>
            <p class="breakdown">{partsText(sk.stat)}</p>
          </details>
        </li>
      {/each}
    </ul>
  </div>

  {#if view.attacks.length}
    <div class="panel">
      <h3>Attacks</h3>
      <ul class="compact-list">
        {#each view.attacks as atk}
          <li>
            <details>
              <summary class="row-between">
                <span>{atk.name}</span>
                <strong>{signed(atk.toHit.value)} · {atk.damage}{atk.damageBonus.value ? signed(atk.damageBonus.value) : ''}</strong>
              </summary>
              <p class="breakdown">To hit: {partsText(atk.toHit)} | Damage: {partsText(atk.damageBonus)}</p>
              {#if atk.notes.length}<p class="muted">{atk.notes.join(' ')}</p>{/if}
            </details>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if view.spellcasting.byClass.length}
    <div class="panel">
      <h3>Spellcasting</h3>
      {#each view.spellcasting.byClass as sc}
        <p class="spell-row">
          <strong>{sc.className}</strong> ({abLabel[sc.ability]}) ·
          DC <strong>{sc.dc.value}</strong> ·
          Attack <strong>{signed(sc.attack.value)}</strong> ·
          Cantrips {sc.cantripsSelected}/{sc.cantrips.value} ·
          {sc.preparedMode === 'known' ? 'Known' : 'Prepared'} {sc.spellsPreparedOrKnown}/{sc.prepared.value}
        </p>
      {/each}
      {#if view.spellcasting.slotLevels.length}
        <p class="muted">
          Slots (caster lv {view.spellcasting.casterLevel}):
          {view.spellcasting.slotLevels.map((s) => `L${s.level}: ${s.remaining}/${s.max}`).join(' · ')}
        </p>
      {/if}
      {#if view.spellcasting.pactSlots}
        <p class="muted">
          Pact Magic: {view.spellcasting.pactSlots.remaining}/{view.spellcasting.pactSlots.slots} (L{view.spellcasting.pactSlots.level})
        </p>
      {/if}
    </div>
  {/if}

  {#if view.pendingChoices.length}
    <div class="panel">
      <h3>Pending Choices</h3>
      <ul class="compact-list">
        {#each view.pendingChoices as ch}
          <li class="row-between">
            <span>{ch.label}</span>
            <span class="badge">{ch.kind}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if view.resources.length || scaleEntries.length}
    <div class="panel">
      <h3>Resources &amp; Scaling</h3>
      <ul class="compact-list">
        {#each view.resources as r}
          <li class="row-between">
            <span>{r.label} <small class="muted">({r.recover})</small></span>
            <strong>{Math.max(0, r.max.value - r.used)} / {r.max.value}</strong>
          </li>
        {/each}
        {#each scaleEntries as [k, v]}
          <li class="row-between">
            <span>{k.replace(/_/g, ' ')}</span>
            <strong>{v}</strong>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</section>

<style>
  .sheet-view {
    display: grid;
    gap: var(--space-3, 12px);
    margin-bottom: var(--space-4, 16px);
  }
  .panel {
    border: 1px solid var(--color-border, #c8c2b4);
    border-radius: 6px;
    padding: 12px;
    background: var(--color-surface, transparent);
  }
  .notice {
    border-color: var(--color-danger, #b3432d);
  }
  h2, h3 {
    margin: 0 0 6px;
    font-size: 1rem;
  }
  h2 { font-size: 1.15rem; }
  .muted {
    color: var(--color-text-muted, #666);
    margin: 0;
    font-size: 0.85rem;
  }
  .row-between {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .combat-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .abil-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .stat-box, .stat-pill {
    border: 1px solid var(--color-border, #c8c2b4);
    border-radius: 4px;
    padding: 6px 8px;
  }
  summary {
    cursor: pointer;
    min-height: 44px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    list-style: none;
  }
  summary.row-between {
    flex-direction: row;
    min-height: 44px;
  }
  .label {
    font-size: 0.75rem;
    text-transform: uppercase;
    color: var(--color-text-muted, #666);
  }
  .big { font-size: 1.25rem; }
  .sub { font-size: 0.75rem; color: var(--color-text-muted, #666); }
  .badge {
    display: inline-block;
    font-size: 0.7rem;
    border: 1px solid currentColor;
    border-radius: 3px;
    padding: 0 4px;
    margin-left: 4px;
    vertical-align: middle;
  }
  .breakdown {
    margin: 4px 0 0;
    font-size: 0.8rem;
    color: var(--color-text-muted, #666);
  }
  .compact-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .compact-list li + li {
    border-top: 1px solid var(--color-border, #e0dad0);
  }
  .spell-row {
    margin: 4px 0;
    font-size: 0.9rem;
  }
  .hit-dice {
    margin-top: 8px;
  }
  @media (min-width: 640px) {
    .combat-grid { grid-template-columns: repeat(4, 1fr); }
    .abil-grid { grid-template-columns: repeat(6, 1fr); }
  }
</style>
