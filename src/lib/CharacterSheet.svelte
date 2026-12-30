<script lang="ts">
  import { downloadText } from './app/files';
  import { characterFileName } from './characters/backup';
  import { navigate } from './app/navigation';
  import { guideRoute } from './characters/steps';
  import { ABILITIES, abilityBonusTotals, abilityModifier, defaultCharacterState, migrateV2ToV3, withName, type Character } from './characters/model';
  import { loadEngineContent } from './book/content';
  import { derive } from './engine/derive';
  import type { EngineContent } from './engine/types';
  import {
    adjustHp,
    applyLongRest,
    applyShortRest,
    clearStatOverride,
    setCurrency,
    setDeathSave,
    setExhaustion,
    setPactSlotsUsed,
    setResourceUsed,
    setSlotUsed,
    setStatOverride,
    setTempHp,
    setToggle,
    toggleCondition,
    toggleInspiration,
    type CurrencyKey,
    type PlayState
  } from './sheet/actions';
  import SheetView from './sheet/SheetView.svelte';
  import { getBuiltinTheme, getBuiltinThemes } from './themes/builtin';
  import type { Theme } from './themes/schema';
  import {
    getCharacterLayoutId,
    resolveEffectiveTheme,
    setCharacterLayoutId,
    setCharacterThemeOverride
  } from './themes/store';
  import { SKILLS } from './characters/skills';
  import { exportBackup, saveSections } from './characters/store.svelte';
  import Button from './ui/Button.svelte';
  import Card from './ui/Card.svelte';
  import Checkbox from './ui/Checkbox.svelte';
  import EditableList from './ui/EditableList.svelte';
  import Input from './ui/Input.svelte';
  import NumberField from './ui/NumberField.svelte';
  import TextArea from './ui/TextArea.svelte';

  let { character }: { character: Character } = $props();

  // The sheet edits a private copy and saves whole sections after each change.
  const initial = () => character;
  let draft = $state<Character>(structuredClone($state.snapshot(initial())));
  let status = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  let layoutId = $state('classic');
  let themes = $state<Theme[]>(getBuiltinThemes());
  let activeTheme = $state<Theme>(getBuiltinTheme(undefined));
  let themeOverrideId = $state('');

  $effect(() => {
    const id = draft.id;
    let active = true;
    Promise.all([resolveEffectiveTheme(id), getCharacterLayoutId(id)])
      .then(([res, savedLayout]) => {
        if (!active) return;
        themes = res.all;
        activeTheme = res.theme;
        themeOverrideId = res.overrideId ?? '';
        layoutId = savedLayout ?? res.theme.layout ?? 'classic';
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  });

  async function handleSelectThemeOverride(id: string | undefined) {
    themeOverrideId = id ?? '';
    await setCharacterThemeOverride(draft.id, id);
    const res = await resolveEffectiveTheme(draft.id);
    themes = res.all;
    activeTheme = res.theme;
  }

  async function handleSelectLayout(id: string) {
    layoutId = id;
    await setCharacterLayoutId(draft.id, id);
  }

  async function save() {
    status = 'saving';
    const snap = $state.snapshot(draft);
    const saved = await saveSections(snap.id, {
      details: snap.details,
      choices: snap.choices,
      equipment: snap.equipment,
      state: snap.state,
      overrides: snap.overrides
    });
    status = saved ? 'saved' : 'error';
  }

  function currentPlayState(): PlayState {
    const base = defaultCharacterState();
    const s = draft.state;
    return s ? { ...base, ...s, hp: { ...base.hp, ...s.hp }, deathSaves: { ...base.deathSaves, ...s.deathSaves }, currency: { ...base.currency, ...s.currency } } : base;
  }

  function updatePlayState(fn: (s: PlayState) => PlayState) {
    draft.state = fn(currentPlayState());
    void save();
  }

  function handleOverride(key: string, value: number | string, note?: string) {
    draft.overrides = setStatOverride(draft.overrides ?? {}, key, value, note);
    void save();
  }

  function handleClearOverride(key: string) {
    draft.overrides = clearStatOverride(draft.overrides ?? {}, key);
    void save();
  }

  async function guide() {
    await save();
    navigate('characters', guideRoute(character.id, 'species'));
  }

  async function exportThis() {
    await save();
    const result = await exportBackup([character.id]);
    if (result?.count) downloadText(characterFileName(draft), result.text);
  }

  async function chooseFromBook(step: string) {
    await save();
    navigate('characters', `${character.id}/${step}`);
  }

  // Position of a sheet row among the rows that are saved (blank rows are dropped on save).
  const savedClassIndex = (i: number) => draft.choices.classes.slice(0, i).filter((k) => k.class.name.trim() !== '').length;

  function toggleSkill(key: string, on: boolean) {
    const rest = draft.choices.skills.filter((k) => k !== key);
    draft.choices.skills = on ? [...rest, key] : rest;
    void save();
  }

  const bonusTotals = $derived(abilityBonusTotals(draft));
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

  let engineContent = $state<EngineContent>({ sources: {}, classes: {}, items: {} });
  $effect(() => {
    const ruleset = draft.details.ruleset;
    let active = true;
    loadEngineContent(ruleset)
      .then((loaded) => {
        if (active) engineContent = loaded;
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  });
  const derivedView = $derived(derive(migrateV2ToV3($state.snapshot(draft)), engineContent));

  const labels: Record<string, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
  const statusText = $derived({ idle: '', saving: 'Saving...', saved: 'All changes saved', error: 'Could not save' }[status]);
</script>

<p class="status" role="status">{statusText}</p>

<SheetView
  view={derivedView}
  playState={currentPlayState()}
  equipment={draft.equipment}
  notes={draft.details.notes ?? ''}
  {layoutId}
  theme={activeTheme}
  {themes}
  {themeOverrideId}
  onSelectLayout={handleSelectLayout}
  onSelectThemeOverride={handleSelectThemeOverride}
  onHpDelta={(d) => updatePlayState((s) => adjustHp(s, d, derivedView.hp.max.value))}
  onTempHp={(t) => updatePlayState((s) => setTempHp(s, t))}
  onSlotUsed={(lv, u, m) => updatePlayState((s) => setSlotUsed(s, lv, u, m))}
  onPactSlotsUsed={(u, m) => updatePlayState((s) => setPactSlotsUsed(s, u, m))}
  onResourceUsed={(id, u, m) => updatePlayState((s) => setResourceUsed(s, id, u, m))}
  onToggle={(k, on) => updatePlayState((s) => setToggle(s, k, on))}
  onToggleCondition={(c) => updatePlayState((s) => toggleCondition(s, c))}
  onDeathSave={(kind, cnt) => updatePlayState((s) => setDeathSave(s, kind, cnt))}
  onExhaustion={(lv) => updatePlayState((s) => setExhaustion(s, lv))}
  onToggleInspiration={() => updatePlayState((s) => toggleInspiration(s))}
  onCurrencyChange={(coin: CurrencyKey, val: number) => updatePlayState((s) => setCurrency(s, coin, val))}
  onShortRest={() => updatePlayState((s) => applyShortRest(s, derivedView))}
  onLongRest={() => updatePlayState((s) => applyLongRest(s, derivedView))}
  onOverride={handleOverride}
  onClearOverride={handleClearOverride}
/>

<Card title="Identity">
  <div class="stack">
    <div class="add">
      <Button onclick={() => guide()}>Walk me through creation</Button>
      <Button onclick={exportThis}>Export this character</Button>
    </div>
    <Input label="Name" bind:value={draft.details.name} maxlength={60} onchange={save} />
    <p class="muted">{draft.details.ruleset} rules</p>

    <Input
      label="Species"
      bind:value={() => draft.choices.species?.name ?? '', (v) => (draft.choices.species = withName(draft.choices.species, v))}
      onchange={save}
    />
    <Input
      label="Variant (optional)"
      bind:value={() => draft.choices.subspecies?.name ?? '', (v) => (draft.choices.subspecies = withName(draft.choices.subspecies, v))}
      onchange={save}
    />
    <div><Button onclick={() => chooseFromBook('species')}>Choose species from book</Button></div>

    <Input
      label="Background"
      bind:value={() => draft.choices.background?.name ?? '', (v) => (draft.choices.background = withName(draft.choices.background, v))}
      onchange={save}
    />
    <div><Button onclick={() => chooseFromBook('background')}>Choose background from book</Button></div>
  </div>
</Card>

<Card title="Classes">
  <div class="add"><Button onclick={() => chooseFromBook('class/new')}>Add class from book</Button></div>
  <EditableList
    items={draft.choices.classes}
    addLabel="Add class"
    empty="No class yet."
    onadd={() => draft.choices.classes.push({ class: { name: '' }, level: 1 })}
    onremove={(i) => { draft.choices.classes.splice(i, 1); void save(); }}
  >
    {#snippet row(_, i)}
      <Input
        label="Class"
        bind:value={() => draft.choices.classes[i].class.name, (v) => (draft.choices.classes[i].class = withName(draft.choices.classes[i].class, v) ?? { name: '' })}
        onchange={save}
      />
      <Input
        label="Subclass"
        bind:value={() => draft.choices.classes[i].subclass?.name ?? '', (v) => (draft.choices.classes[i].subclass = withName(draft.choices.classes[i].subclass, v))}
        onchange={save}
      />
      <NumberField label="Level" min={1} max={20} bind:value={draft.choices.classes[i].level} onchange={save} />
      {#if draft.choices.classes[i].class.name.trim()}
        <div><Button onclick={() => chooseFromBook(`class/${savedClassIndex(i)}`)}>Choose class and subclass from book</Button></div>
      {/if}
    {/snippet}
  </EditableList>
</Card>

<Card title="Ability scores">
  <p class="muted">The fields are base scores. Bonuses from species, background and so on are added below each one.</p>
  <div class="add">
    <Button onclick={() => chooseFromBook('abilities')}>Set base scores: standard array, point buy or roll</Button>
    <Button onclick={() => chooseFromBook('bonuses')}>Ability score bonuses</Button>
  </div>
  <div class="abilities">
    {#each ABILITIES as ability}
      {@const total = draft.choices.abilityScores[ability] + bonusTotals[ability]}
      <div class="ability">
        <NumberField label={labels[ability]} min={1} max={30} bind:value={draft.choices.abilityScores[ability]} onchange={save} />
        <small class="total">
          {#if bonusTotals[ability]}{signed(bonusTotals[ability])} bonus, {/if}total <strong>{total}</strong> ({signed(abilityModifier(total))})
        </small>
      </div>
    {/each}
  </div>
</Card>

<Card title="Skill proficiencies">
  {#each SKILLS as skill}
    <Checkbox label={skill.label} hint={skill.ability} checked={draft.choices.skills.includes(skill.key)} onchange={(on) => toggleSkill(skill.key, on)} />
  {/each}
</Card>

<Card title="Feats">
  <EditableList
    items={draft.choices.feats}
    addLabel="Add feat"
    empty="No feats yet."
    onadd={() => draft.choices.feats.push({ name: '' })}
    onremove={(i) => { draft.choices.feats.splice(i, 1); void save(); }}
  >
    {#snippet row(_, i)}
      <Input label="Feat" bind:value={() => draft.choices.feats[i].name, (v) => (draft.choices.feats[i] = withName(draft.choices.feats[i], v) ?? { name: '' })} onchange={save} />
    {/snippet}
  </EditableList>
</Card>

<Card title="Equipment">
  <EditableList
    items={draft.equipment}
    addLabel="Add item"
    empty="No equipment yet."
    onadd={() => draft.equipment.push({ name: '', quantity: 1 })}
    onremove={(i) => { draft.equipment.splice(i, 1); void save(); }}
  >
    {#snippet row(_, i)}
      <Input label="Item" bind:value={draft.equipment[i].name} onchange={save} />
      <NumberField label="Quantity" min={0} max={9999} bind:value={draft.equipment[i].quantity} onchange={save} />
      <Input label="Notes" bind:value={() => draft.equipment[i].notes ?? '', (v) => (draft.equipment[i].notes = v)} onchange={save} />
    {/snippet}
  </EditableList>
</Card>

<Card title="Notes">
  <TextArea label="Notes" bind:value={() => draft.details.notes ?? '', (v) => (draft.details.notes = v)} rows={6} onchange={save} />
</Card>

<style>
  .stack { display: grid; gap: var(--space-3); }
  .abilities { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-3); }
  .status { margin: 0; min-height: 1.2em; color: var(--color-text-muted); font-size: var(--font-size-sm); }
  .muted { margin: 0; color: var(--color-text-muted); }
  .add { margin-bottom: var(--space-3); display: flex; gap: var(--space-2); flex-wrap: wrap; }
  .ability { display: grid; gap: var(--space-1); align-content: start; }
  .total { color: var(--color-text-muted); font-size: var(--font-size-sm); }
</style>
