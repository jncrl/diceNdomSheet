// Offline tests for the character domain, repository and DB upgrade. No network needed.
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import Dexie from 'dexie';

let failed = 0;
const results: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push(`ok   ${name}`);
  } catch (e) {
    failed++;
    results.push(`FAIL ${name}\n     ${(e as Error).message}`);
  }
}

// An existing v1 install: entities already synced before characters existed.
const old = new Dexie('tome-sheet');
old.version(1).stores({ meta: 'key', entities: 'id, type, source, edition, name, level' });
await old.table('entities').put({ id: 'spell|fireball|xphb', type: 'spell', name: 'Fireball', source: 'XPHB', edition: '2024', json: {} });
await old.table('meta').put({ key: 'version', value: '2.41.0' });
old.close();

const { db } = await import('../src/lib/db');
const model = await import('../src/lib/characters/model');
const service = await import('../src/lib/characters/service');
const species = await import('../src/lib/characters/species');
const options = await import('../src/lib/characters/options');
const classes = await import('../src/lib/characters/classes');
const abilities = await import('../src/lib/characters/abilities');
const steps = await import('../src/lib/characters/steps');
const bonuses = await import('../src/lib/characters/bonuses');
const { SKILLS } = await import('../src/lib/characters/skills');
const { countCharacters } = await import('../src/lib/characters/repository');

const elf = { name: 'Elf', ref: 'race|elf|phb' };
const highElf = { name: 'High', ref: 'subrace|high|phb|elf|phb' };
const human = { name: 'Human', ref: 'race|human|phb' };

await test('upgrading a v1 database keeps book data and meta', async () => {
  assert.equal(await db.entities.count(), 1);
  assert.equal((await db.meta.get('version'))?.value, '2.41.0');
  assert.equal(await countCharacters(), 0);
});

await test('newCharacter produces a valid character with defaults', () => {
  const c = model.newCharacter({ name: '  Mira  ', ruleset: '2024' });
  assert.deepEqual(model.validateCharacter(c), []);
  assert.equal(c.details.name, 'Mira');
  assert.equal(c.schemaVersion, model.CHARACTER_SCHEMA_VERSION);
  assert.equal(c.createdAt, c.updatedAt);
  assert.equal(model.totalLevel(c), 0);
});

await test('characterSummary shows species, classes and ruleset', () => {
  const c = model.newCharacter({ name: 'Gus', ruleset: '2014' });
  assert.equal(model.characterSummary(c), 'No class yet · 2014 rules');
  c.choices.species = elf;
  c.choices.classes = [{ class: { name: 'Cleric' }, level: 2 }, { class: { name: 'Wizard' }, level: 1 }];
  assert.equal(model.characterSummary(c), 'Elf · Cleric 2 / Wizard 1 · 2014 rules');
});

await test('create, get and list (most recently updated first)', async () => {
  const a = await service.createCharacter({ name: 'Aldo', ruleset: '2014', now: new Date('2026-01-01T00:00:00Z') });
  const b = await service.createCharacter({ name: 'Brin', ruleset: '2024', now: new Date('2026-01-02T00:00:00Z') });
  assert.equal((await service.getById(a.id))?.details.name, 'Aldo');
  assert.deepEqual((await service.listAll()).map((c) => c.id), [b.id, a.id]);
  await service.updateCharacter(a.id, { details: { ...a.details, notes: 'edited' } }, new Date('2026-01-03T00:00:00Z'));
  assert.deepEqual((await service.listAll()).map((c) => c.id), [a.id, b.id]);
});

await test('update replaces sections, keeps id and createdAt, bumps updatedAt', async () => {
  const c = await service.createCharacter({ name: 'Cora', ruleset: '2024', now: new Date('2026-02-01T00:00:00Z') });
  const choices = { ...c.choices, classes: [{ class: { name: 'Wizard', ref: 'class|wizard|xphb' }, level: 3 }], spells: [{ name: 'Fireball', ref: 'spell|fireball|xphb' }] };
  const u = await service.updateCharacter(c.id, { choices, equipment: [{ name: 'Quarterstaff', quantity: 1 }] }, new Date('2026-02-02T00:00:00Z'));
  assert.equal(u.id, c.id);
  assert.equal(u.createdAt, c.createdAt);
  assert.equal(u.updatedAt, '2026-02-02T00:00:00.000Z');
  assert.equal(model.totalLevel(u), 3);
  assert.deepEqual((await service.getById(c.id))?.equipment, [{ name: 'Quarterstaff', quantity: 1 }]);
});

await test('update rejects invalid data and leaves the stored character unchanged', async () => {
  const c = await service.createCharacter({ name: 'Dex', ruleset: '2014' });
  await assert.rejects(service.updateCharacter(c.id, { equipment: [{ name: 'Rope', quantity: -2 }] }), service.CharacterError);
  assert.deepEqual((await service.getById(c.id))?.equipment, []);
  await assert.rejects(service.updateCharacter(c.id, { choices: { ...c.choices, abilityScores: { ...c.choices.abilityScores, str: 99 } } }), service.CharacterError);
  await assert.rejects(service.updateCharacter('missing-id', {}), /not found/);
});

await test('create rejects an empty name', async () => {
  await assert.rejects(service.createCharacter({ name: '   ', ruleset: '2024' }), service.CharacterError);
});

await test('manual and homebrew entries are accepted and stored as typed', async () => {
  const c = await service.createCharacter({ name: 'Kit', ruleset: '2024' });
  const u = await service.updateCharacter(c.id, {
    choices: {
      ...c.choices,
      species: { name: 'Star Wisp' },
      background: { name: 'Lighthouse Keeper' },
      classes: [{ class: { name: 'Gloomstalker' }, subclass: { name: 'Umbral Path' }, level: 4 }],
      feats: [{ name: 'Moon Touched' }],
      skills: ['stealth', 'arcana']
    },
    equipment: [{ name: 'Lantern of Echoes', quantity: 1, notes: 'homebrew' }]
  });
  assert.equal(u.choices.species?.ref, undefined);
  const stored = await service.getById(c.id);
  assert.equal(stored?.choices.classes[0].subclass?.name, 'Umbral Path');
  assert.deepEqual(stored?.choices.skills, ['stealth', 'arcana']);
});

await test('normalizing trims text and drops blank rows instead of failing', async () => {
  const c = await service.createCharacter({ name: 'Lio', ruleset: '2024' });
  const u = await service.updateCharacter(c.id, {
    choices: {
      ...c.choices,
      species: { name: '  Elf  ', ref: 'race|elf|xphb' },
      background: { name: '   ' },
      classes: [{ class: { name: '' }, level: 1 }, { class: { name: ' Rogue ' }, subclass: { name: '' }, level: 2 }],
      feats: [{ name: '' }, { name: 'Alert ' }]
    },
    equipment: [{ name: '', quantity: 1 }, { name: ' Rope ', quantity: 1, notes: '  ' }]
  });
  assert.equal(u.choices.species?.name, 'Elf');
  assert.equal('background' in u.choices, false);
  assert.deepEqual(u.choices.classes, [{ class: { name: 'Rogue' }, level: 2 }]);
  assert.deepEqual(u.choices.feats, [{ name: 'Alert' }]);
  assert.deepEqual(u.equipment, [{ name: 'Rope', quantity: 1 }]);
});

await test('withName keeps a book pick until its text is edited', () => {
  assert.equal(model.withName(elf, 'Elf'), elf);
  assert.deepEqual(model.withName(elf, 'Elf of the Mist'), { name: 'Elf of the Mist' });
  assert.equal(model.withName(elf, '   '), undefined);
  assert.deepEqual(model.withName(undefined, 'Genasi'), { name: 'Genasi' });
});

const meta = (id: string, type: string, name: string, source: string, edition: '2014' | '2024') => ({ id, type, name, source, edition });
const catalog = [
  meta('race|elf|phb', 'race', 'Elf', 'PHB', '2014'),
  meta('race|aarakocra|eepc', 'race', 'Aarakocra', 'EEPC', '2014'),
  meta('race|human|phb', 'race', 'Human', 'PHB', '2014'),
  meta('subrace|high|phb|elf|phb', 'subrace', 'High', 'PHB', '2014'),
  meta('subrace|drow|phb|elf|phb', 'subrace', 'Drow', 'PHB', '2014'),
  meta('subrace|drow|mtf|elf|phb', 'subrace', 'Drow', 'MTF', '2014'),
  meta('race|elf|xphb', 'race', 'Elf', 'XPHB', '2024'),
  meta('race|dwarf|wow', 'race', 'Dwarf', 'WoW', '2024')
];

await test('speciesOptions filters by ruleset and lists core books first', () => {
  assert.deepEqual(species.speciesOptions(catalog, '2014').map((m) => m.id), ['race|elf|phb', 'race|human|phb', 'race|aarakocra|eepc']);
  assert.deepEqual(species.speciesOptions(catalog, '2024').map((m) => m.id), ['race|elf|xphb', 'race|dwarf|wow']);
});

await test('subrace ids map to their parent species', () => {
  assert.equal(species.baseSpeciesId('subrace|drow|phb|elf|phb'), 'race|elf|phb');
  assert.equal(species.baseSpeciesId('race|elf|phb'), null);
  assert.deepEqual(species.subspeciesOptions(catalog, 'race|elf|phb').map((m) => m.id), ['subrace|drow|mtf|elf|phb', 'subrace|drow|phb|elf|phb', 'subrace|high|phb|elf|phb']);
  assert.deepEqual(species.subspeciesOptions(catalog, 'race|elf|xphb'), []);
});

await test('chooseSpecies saves species and subrace, and changing species clears the subrace', async () => {
  const c = await service.createCharacter({ name: 'Hana', ruleset: '2014' });
  const a = await service.chooseSpecies(c.id, elf, highElf);
  assert.deepEqual(a.choices.species, elf);
  assert.deepEqual(a.choices.subspecies, highElf);
  const b = await service.chooseSpecies(c.id, human);
  assert.deepEqual(b.choices.species, human);
  assert.equal(b.choices.subspecies, undefined);
  const cleared = await service.chooseSpecies(c.id);
  assert.equal(cleared.choices.species, undefined);
});

await test('pickableOptions works for backgrounds: ruleset filter, core books first', () => {
  const bg = [
    meta('background|acolyte|phb', 'background', 'Acolyte', 'PHB', '2014'),
    meta('background|archaeologist|toa', 'background', 'Archaeologist', 'ToA', '2014'),
    meta('background|sage|phb', 'background', 'Sage', 'PHB', '2014'),
    meta('background|acolyte|xphb', 'background', 'Acolyte', 'XPHB', '2024'),
    meta('race|elf|phb', 'race', 'Elf', 'PHB', '2014')
  ];
  assert.deepEqual(options.pickableOptions(bg, 'background', '2014').map((m) => m.id), ['background|acolyte|phb', 'background|sage|phb', 'background|archaeologist|toa']);
  assert.deepEqual(options.pickableOptions(bg, 'background', '2024').map((m) => m.id), ['background|acolyte|xphb']);
});

await test('chooseBackground saves, replaces and clears, and keeps other choices', async () => {
  const c = await service.createCharacter({ name: 'Nia', ruleset: '2014' });
  await service.chooseSpecies(c.id, elf);
  const a = await service.chooseBackground(c.id, { name: 'Sage', ref: 'background|sage|phb' });
  assert.deepEqual(a.choices.background, { name: 'Sage', ref: 'background|sage|phb' });
  assert.deepEqual(a.choices.species, elf);
  const b = await service.chooseBackground(c.id, { name: 'Lighthouse Keeper' });
  assert.deepEqual((await service.getById(c.id))?.choices.background, { name: 'Lighthouse Keeper' });
  assert.equal(b.choices.background?.ref, undefined);
  const cleared = await service.chooseBackground(c.id);
  assert.equal('background' in cleared.choices, false);
  assert.deepEqual(cleared.choices.species, elf);
});

const classMeta = [
  meta('class|wizard|phb', 'class', 'Wizard', 'PHB', '2014'),
  meta('class|artificer|tce', 'class', 'Artificer', 'TCE', '2014'),
  meta('class|wizard|xphb', 'class', 'Wizard', 'XPHB', '2024'),
  meta('class|barbarian|xphb', 'class', 'Barbarian', 'XPHB', '2024'),
  meta('subclass|school of evocation|phb|evocation|wizard|phb', 'subclass', 'School of Evocation', 'PHB', '2014'),
  meta('subclass|school of abjuration|phb|abjuration|wizard|phb', 'subclass', 'School of Abjuration', 'PHB', '2014'),
  meta('subclass|evoker|xphb|evoker|wizard|xphb', 'subclass', 'Evoker', 'XPHB', '2024'),
  meta('subclass|school of evocation|phb|evocation|wizard|xphb', 'subclass', 'School of Evocation', 'PHB', '2014'),
  meta('subclass|path of the berserker|xphb|berserker|barbarian|xphb', 'subclass', 'Path of the Berserker', 'XPHB', '2024')
];

await test('class and subclass options: ruleset filter, parent class, own ruleset first', () => {
  assert.deepEqual(classes.classOptions(classMeta, '2014').map((m) => m.id), ['class|wizard|phb', 'class|artificer|tce']);
  assert.deepEqual(classes.classOptions(classMeta, '2024').map((m) => m.id), ['class|barbarian|xphb', 'class|wizard|xphb']);
  assert.equal(classes.baseClassId('subclass|school of evocation|phb|evocation|wizard|xphb'), 'class|wizard|xphb');
  assert.equal(classes.baseClassId('class|wizard|phb'), null);
  assert.deepEqual(classes.subclassOptions(classMeta, 'class|wizard|phb', '2014').map((m) => m.id), [
    'subclass|school of abjuration|phb|abjuration|wizard|phb', 'subclass|school of evocation|phb|evocation|wizard|phb'
  ]);
  // a 2024 class lists its own subclasses first, then the 2014 ones written for it
  assert.deepEqual(classes.subclassOptions(classMeta, 'class|wizard|xphb', '2024').map((m) => m.id), [
    'subclass|evoker|xphb|evoker|wizard|xphb', 'subclass|school of evocation|phb|evocation|wizard|xphb'
  ]);
});

await test('splitByRuleset divides subclass options into the character\'s ruleset and the other one', () => {
  const split = classes.splitByRuleset(classes.subclassOptions(classMeta, 'class|wizard|xphb', '2024'), '2024');
  assert.deepEqual(split.own.map((m) => m.id), ['subclass|evoker|xphb|evoker|wizard|xphb']);
  assert.deepEqual(split.other.map((m) => m.id), ['subclass|school of evocation|phb|evocation|wizard|xphb']);
  const old = classes.splitByRuleset(classes.subclassOptions(classMeta, 'class|wizard|phb', '2014'), '2014');
  assert.equal(old.own.length, 2);
  assert.equal(old.other.length, 0);
});

await test('applyClassChoice adds, replaces (dropping a mismatched subclass), keeps level, and clears', () => {
  const wiz = { name: 'Wizard', ref: 'class|wizard|phb' };
  const evo = { name: 'School of Evocation', ref: 'subclass|school of evocation|phb|evocation|wizard|phb' };
  const added = classes.applyClassChoice([], null, wiz);
  assert.deepEqual(added, { classes: [{ class: wiz, level: 1 }], index: 0 });
  assert.deepEqual(classes.applyClassChoice([], null, undefined), { classes: [], index: null });
  const withSub = classes.applySubclassChoice([{ class: wiz, level: 5 }], 0, evo);
  assert.deepEqual(withSub, [{ class: wiz, level: 5, subclass: evo }]);
  const same = classes.applyClassChoice(withSub, 0, wiz);
  assert.deepEqual(same.classes, withSub); // same class keeps its subclass
  const other = classes.applyClassChoice(withSub, 0, { name: 'Artificer', ref: 'class|artificer|tce' });
  assert.deepEqual(other.classes, [{ class: { name: 'Artificer', ref: 'class|artificer|tce' }, level: 5 }]);
  assert.deepEqual(classes.applySubclassChoice(withSub, 0, undefined), [{ class: wiz, level: 5 }]);
  assert.deepEqual(classes.applyClassChoice(withSub, 0, undefined), { classes: [], index: null });
  assert.deepEqual(classes.applyClassChoice(withSub, 3, wiz).index, null);
});

await test('setClasses saves book and custom classes; a subclass from another class is unlinked', async () => {
  const c = await service.createCharacter({ name: 'Oro', ruleset: '2014' });
  const wiz = { name: 'Wizard', ref: 'class|wizard|phb' };
  const evo = { name: 'School of Evocation', ref: 'subclass|school of evocation|phb|evocation|wizard|phb' };
  const a = await service.setClasses(c.id, [{ class: wiz, subclass: evo, level: 3 }, { class: { name: 'Gloomstalker' }, level: 1 }]);
  assert.deepEqual(a.choices.classes[0], { class: wiz, subclass: evo, level: 3 });
  assert.equal(model.totalLevel(a), 4);
  const wrong = await service.setClasses(c.id, [{ class: { name: 'Artificer', ref: 'class|artificer|tce' }, subclass: evo, level: 2 }]);
  assert.deepEqual(wrong.choices.classes[0].subclass, { name: 'School of Evocation' });
  const bare = model.newCharacter({ name: 'Pia', ruleset: '2014' });
  bare.choices.classes = [{ class: { name: 'Artificer', ref: 'class|artificer|tce' }, subclass: evo, level: 1 }];
  assert.ok(model.validateCharacter(bare).length > 0);
});

const elf24 = { name: 'Elf', ref: 'race|elf|xphb' };
const drowLineage = { name: 'Drow Lineage', ref: 'race|elf|xphb::Elf; Drow Lineage' };

await test('lineages in species entries: plain versions, templates, labels and swapped-in traits', () => {
  const trait = (name: string) => ({ type: 'entries', name, entries: [`${name} text`] });
  const elf = { _versions: [
    { name: 'Elf; Drow Lineage', source: 'XPHB', _mod: { entries: [{ mode: 'replaceArr', replace: 'Elven Lineage', items: trait('Elven Lineage (Drow)') }] }, darkvision: 120 },
    { name: 'Elf; High Elf Lineage', source: 'XPHB', _mod: { entries: [{ mode: 'replaceArr', replace: 'Elven Lineage', items: trait('Elven Lineage (High Elf)') }] } }
  ] };
  const l = species.lineageOptions(elf);
  assert.deepEqual(l.map((x) => [x.key, x.label]), [['Elf; Drow Lineage', 'Drow Lineage'], ['Elf; High Elf Lineage', 'High Elf Lineage']]);
  assert.equal((l[0].trait as any).name, 'Elven Lineage (Drow)');

  // a single (non-array) change, as Goliath and Tiefling use
  const goliath = { _versions: [{ name: 'Goliath; Cloud Giant Ancestry', _mod: { entries: { mode: 'replaceArr', replace: 'Giant Ancestry', items: trait('Giant Ancestry (Cloud)') } } }] };
  assert.equal((species.lineageOptions(goliath)[0].trait as any).name, 'Giant Ancestry (Cloud)');

  // Dragonborn style: one abstract template filled in once per colour
  const dragon = { _versions: [{
    _abstract: { name: 'Dragonborn ({{color}})', _mod: { entries: [{ mode: 'replaceArr', replace: 'Breath Weapon', items: { type: 'entries', name: 'Breath Weapon', entries: ['{{damageType}} damage'] } }] } },
    _implementations: [{ _variables: { color: 'Black', damageType: 'Acid' } }, { _variables: { color: 'Blue', damageType: 'Lightning' } }]
  }] };
  const d = species.lineageOptions(dragon);
  assert.deepEqual(d.map((x) => [x.key, x.label]), [['Dragonborn (Black)', 'Black'], ['Dragonborn (Blue)', 'Blue']]);
  assert.deepEqual((d[1].trait as any).entries, ['Lightning damage']);
  const chromatic = { _versions: [{ _abstract: { name: 'Dragonborn (Chromatic; {{color}})' }, _implementations: [{ _variables: { color: 'Red' } }] }] };
  assert.deepEqual(species.lineageOptions(chromatic).map((x) => x.label), ['Red']);

  // versions without a swapped-in trait, and entries with no versions
  const kobold = { _versions: [{ name: 'Kobold; Craftiness', _mod: { name: 'x' } }] };
  assert.equal(species.lineageOptions(kobold)[0].trait, undefined);
  assert.deepEqual(species.lineageOptions({}), []);
  assert.deepEqual(species.lineageOptions({ _versions: [{ _abstract: { name: 'X' } }, 7, null] }), []);
});

await test('a lineage is a valid variant of its own species only', async () => {
  assert.equal(species.lineageRef('race|elf|xphb', 'Elf; Drow Lineage'), drowLineage.ref);
  assert.equal(species.baseSpeciesId(drowLineage.ref), 'race|elf|xphb');
  assert.equal(species.baseSpeciesId('subrace|drow|phb|elf|phb'), 'race|elf|phb');
  assert.equal(species.baseSpeciesId('spell|x::y'), null);
  assert.equal(species.isLineageRef(drowLineage.ref), true);
  assert.equal(species.isLineageRef('subrace|drow|phb|elf|phb'), false);
  const c = model.newCharacter({ name: 'Vee', ruleset: '2024' });
  c.choices.species = elf24;
  c.choices.subspecies = drowLineage;
  assert.deepEqual(model.validateCharacter(c), []);
  c.choices.species = { name: 'Dwarf', ref: 'race|dwarf|xphb' };
  assert.ok(model.validateCharacter(c).length > 0);
  const made = await service.createCharacter({ name: 'Wyn', ruleset: '2024' });
  const u = await service.chooseSpecies(made.id, elf24, drowLineage);
  assert.deepEqual(u.choices.subspecies, drowLineage);
  assert.deepEqual((await service.chooseSpecies(made.id, elf24, undefined)).choices.subspecies, undefined);
  // switching species drops the lineage; custom species keeps the typed lineage name but loses the link
  await service.chooseSpecies(made.id, elf24, drowLineage);
  const custom = await service.updateCharacter(made.id, { choices: { ...(await service.getById(made.id))!.choices, species: { name: 'Moon Elf' } } });
  assert.deepEqual(custom.choices.subspecies, { name: 'Drow Lineage' });
});

await test('a subrace from a different species is rejected by validation', () => {
  const c = model.newCharacter({ name: 'Ivo', ruleset: '2014' });
  c.choices.species = human;
  c.choices.subspecies = highElf;
  assert.ok(model.validateCharacter(c).length > 0);
  c.choices.species = elf;
  assert.deepEqual(model.validateCharacter(c), []);
});

await test('renaming a book species to a custom one keeps the variant name but drops its book link', async () => {
  const c = await service.createCharacter({ name: 'Jun', ruleset: '2014' });
  await service.chooseSpecies(c.id, elf, highElf);
  const stored = (await service.getById(c.id))!;
  const u = await service.updateCharacter(c.id, { choices: { ...stored.choices, species: model.withName(stored.choices.species, 'Moon Elf') } });
  assert.deepEqual(u.choices.species, { name: 'Moon Elf' });
  assert.deepEqual(u.choices.subspecies, { name: 'High' });
});

await test('a version 1 record is upgraded when read', async () => {
  const legacy = {
    id: 'legacy-1',
    schemaVersion: 1,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-02T00:00:00.000Z',
    details: { name: 'Old Timer', ruleset: '2014' },
    choices: {
      species: 'race|elf|phb',
      subspecies: 'subrace|high|phb|elf|phb',
      background: 'background|sage|phb',
      classes: [{ class: 'class|wizard|phb', subclass: 'subclass|school of evocation|phb|evocation|wizard|phb', level: 3 }],
      abilityScores: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
      skills: [],
      feats: ['feat|alert|phb'],
      spells: ['spell|fireball|phb']
    },
    equipment: [{ name: 'Spellbook', quantity: 1 }],
    progression: { history: [] }
  };
  await db.characters.put(legacy as any);
  const c = (await service.getById('legacy-1'))!;
  assert.equal(c.schemaVersion, 2);
  assert.deepEqual(c.choices.species, { name: 'Elf', ref: 'race|elf|phb' });
  assert.deepEqual(c.choices.classes[0].class, { name: 'Wizard', ref: 'class|wizard|phb' });
  assert.deepEqual(c.choices.feats, [{ name: 'Alert', ref: 'feat|alert|phb' }]);
  assert.deepEqual(model.validateCharacter(c), []);
  assert.ok((await service.listAll()).some((x) => x.id === 'legacy-1' && x.schemaVersion === 2));
  // saving writes the upgraded shape back
  await service.updateCharacter('legacy-1', {});
  assert.equal(((await db.characters.get('legacy-1')) as any).schemaVersion, 2);
  await service.removeCharacter('legacy-1');
});

await test('remove deletes only that character', async () => {
  const before = await countCharacters();
  const c = await service.createCharacter({ name: 'Eli', ruleset: '2024' });
  await service.removeCharacter(c.id);
  assert.equal(await service.getById(c.id), undefined);
  assert.equal(await countCharacters(), before);
});

await test('the skill list has the 18 standard skills with unique keys', () => {
  assert.equal(SKILLS.length, 18);
  assert.equal(new Set(SKILLS.map((s) => s.key)).size, 18);
  assert.ok(SKILLS.every((s) => model.ABILITIES.includes(s.ability)));
});

await test('validateCharacter rejects malformed and newer-version records', () => {
  const ok = model.newCharacter({ name: 'Fay', ruleset: '2024' });
  const clone = () => structuredClone(ok) as any;
  assert.ok(model.validateCharacter(null).length);
  assert.ok(model.validateCharacter('x').length);
  const cases: [string, (c: any) => void][] = [
    ['missing id', (c) => delete c.id],
    ['bad ruleset', (c) => (c.details.ruleset = '2025')],
    ['ability 0', (c) => (c.choices.abilityScores.str = 0)],
    ['ability 31', (c) => (c.choices.abilityScores.dex = 31)],
    ['fractional level', (c) => (c.choices.classes = [{ class: { name: 'Rogue' }, level: 1.5 }])],
    ['level 21', (c) => (c.choices.classes = [{ class: { name: 'Rogue' }, level: 21 }])],
    ['class as bare string', (c) => (c.choices.classes = [{ class: 'class|rogue|xphb', level: 1 }])],
    ['species as bare string', (c) => (c.choices.species = 'race|elf|phb')],
    ['blank feat name', (c) => (c.choices.feats = [{ name: '' }])],
    ['skills not strings', (c) => (c.choices.skills = [1])],
    ['bad timestamp', (c) => (c.updatedAt = 'yesterday')],
    ['newer schema', (c) => (c.schemaVersion = model.CHARACTER_SCHEMA_VERSION + 1)],
    ['bad history', (c) => (c.progression.history = [{ level: 0, at: 'x' }])]
  ];
  for (const [label, mutate] of cases) {
    const c = clone();
    mutate(c);
    assert.ok(model.validateCharacter(c).length > 0, `expected "${label}" to be rejected`);
  }
});

// A fake dice source that hands out a fixed sequence of faces (1-6).
const dice = (...faces: number[]) => {
  let i = 0;
  return () => (faces[i++ % faces.length] - 1) / 6 + 0.001;
};

await test('rolling 4d6 drops the lowest die', () => {
  assert.deepEqual(abilities.rollAbility(dice(6, 5, 1, 4)), { dice: [6, 5, 4, 1], total: 15 });
  assert.equal(abilities.rollAbility(dice(1, 1, 1, 1)).total, 3);
  assert.equal(abilities.rollAbility(dice(6, 6, 6, 6)).total, 18);
  const set = abilities.rollSet(dice(3, 4, 5, 6));
  assert.equal(set.length, 6);
  assert.ok(set.every((r) => r.total >= 3 && r.total <= 18));
  const live = abilities.rollSet(Math.random);
  assert.ok(live.every((r) => r.dice.length === 4 && r.total === r.dice[0] + r.dice[1] + r.dice[2]));
});

await test('point buy: costs, 27 point budget, 8 to 15 range', () => {
  const s = abilities.pointBuyStart();
  assert.equal(abilities.pointsLeft(s), 27);
  assert.deepEqual([8, 9, 10, 11, 12, 13, 14, 15].map(abilities.pointCost), [0, 1, 2, 3, 4, 5, 7, 9]);
  assert.equal(abilities.canLower(s, 'str'), false);
  const classic = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }; // the standard array costs exactly 27
  assert.equal(abilities.pointBuySpent(classic), 27);
  assert.equal(abilities.canRaise(classic, 'cha'), false);
  assert.equal(abilities.canRaise(classic, 'str'), false); // already 15
  assert.equal(abilities.canLower(classic, 'str'), true);
  const spent14 = { ...abilities.pointBuyStart(), str: 15, dex: 15, con: 15 }; // 27 points
  assert.equal(abilities.pointsLeft(spent14), 0);
  assert.equal(abilities.canRaise(spent14, 'int'), false);
  const one = { ...abilities.pointBuyStart(), str: 14 }; // 7 spent
  assert.equal(abilities.canRaise(one, 'str'), true); // 14 to 15 costs 2
  const nearly = { ...abilities.pointBuyStart(), str: 15, dex: 15, con: 14 }; // 9 + 9 + 7 = 25 spent, 2 left
  assert.equal(abilities.canRaise(nearly, 'con'), true); // 14 to 15 costs exactly 2
  assert.equal(abilities.canRaise(nearly, 'int'), true); // 8 to 9 costs 1
  assert.equal(abilities.canRaise({ ...nearly, con: 13, int: 10 }, 'con'), true);
});

await test('assigning a pool: each entry used once, scores only when all six are set', () => {
  const pool = [15, 14, 13, 12, 10, 8];
  const a = abilities.emptyAssignment();
  assert.deepEqual(abilities.freeIndexes(pool, a, 'str'), [0, 1, 2, 3, 4, 5]);
  a.str = 0;
  assert.deepEqual(abilities.freeIndexes(pool, a, 'dex'), [1, 2, 3, 4, 5]);
  assert.deepEqual(abilities.freeIndexes(pool, a, 'str'), [0, 1, 2, 3, 4, 5]); // its own pick stays available
  assert.equal(abilities.assignmentToScores(pool, a), null);
  Object.assign(a, { dex: 1, con: 2, int: 3, wis: 4, cha: 5 });
  assert.deepEqual(abilities.assignmentToScores(pool, a), { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
  a.cha = 0; // reusing an entry is not a complete, valid assignment
  assert.equal(abilities.assignmentToScores(pool, a), null);
  const dupes = [14, 14, 12, 12, 10, 9]; // rolled sets can repeat totals; entries are told apart by position
  const b = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5 };
  assert.deepEqual(abilities.assignmentToScores(dupes, b), { str: 14, dex: 14, con: 12, int: 12, wis: 10, cha: 9 });
});

await test('setAbilityScores saves valid scores and rejects out-of-range ones', async () => {
  const c = await service.createCharacter({ name: 'Quin', ruleset: '2024' });
  const u = await service.setAbilityScores(c.id, { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
  assert.equal(u.choices.abilityScores.dex, 14);
  assert.equal((await service.getById(c.id))?.choices.abilityScores.cha, 8);
  await assert.rejects(service.setAbilityScores(c.id, { str: 0, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }), service.CharacterError);
  assert.equal((await service.getById(c.id))?.choices.abilityScores.str, 15);
});

await test('book ability increases are read in every shape the data uses', () => {
  const p = bonuses.parseAbilityOptions;
  assert.deepEqual(p([{ dex: 2, wis: 2 }]), [{ fixed: { dex: 2, wis: 2 } }]);
  // Half-Elf style: fixed Charisma, plus two other scores of your choice
  assert.deepEqual(p([{ cha: 2, choose: { from: ['str', 'dex', 'con', 'int', 'wis'], count: 2 } }]), [{ fixed: { cha: 2 }, choose: { from: ['str', 'dex', 'con', 'int', 'wis'], amounts: [1, 1] } }]);
  // Custom Lineage style: amount only, count defaults to one
  assert.deepEqual(p([{ choose: { from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], amount: 2 } }])[0].choose?.amounts, [2]);
  // Tiefling variant style: fixed plus one score from two, worth 2
  assert.deepEqual(p([{ int: 1, choose: { from: ['dex', 'cha'], count: 1, amount: 2 } }]), [{ fixed: { int: 1 }, choose: { from: ['dex', 'cha'], amounts: [2] } }]);
  // 2024 background style: two weighted alternatives
  const bg = p([{ choose: { weighted: { from: ['int', 'wis', 'cha'], weights: [2, 1] } } }, { choose: { weighted: { from: ['int', 'wis', 'cha'], weights: [1, 1, 1] } } }]);
  assert.deepEqual(bg.map((o) => o.choose?.amounts), [[2, 1], [1, 1, 1]]);
  // fields that are not increases are ignored, and nothing usable gives no options
  assert.deepEqual(p([{ choose: { from: ['str'], amount: 1 }, hidden: true, max: 30 }]), [{ fixed: {}, choose: { from: ['str'], amounts: [1] } }]);
  assert.deepEqual(p(undefined), []);
  assert.deepEqual(p([{ dex: 0 }, 'x', { choose: { from: [], count: 1 } }]), []);
  assert.deepEqual(p([{ dex: -2, wis: 1 }]), [{ fixed: { dex: -2, wis: 1 } }]);
});

await test('resolving a choice needs the right number of distinct allowed abilities', () => {
  const half = bonuses.parseAbilityOptions([{ cha: 2, choose: { from: ['str', 'dex', 'con', 'int', 'wis'], count: 2 } }])[0];
  assert.deepEqual(bonuses.resolveBonus(half, ['dex', 'wis']), { cha: 2, dex: 1, wis: 1 });
  assert.equal(bonuses.resolveBonus(half, ['dex']), null);
  assert.equal(bonuses.resolveBonus(half, ['dex', 'dex']), null);
  assert.equal(bonuses.resolveBonus(half, ['dex', 'cha']), null); // charisma is not in the list
  assert.equal(bonuses.resolveBonus(half, ['dex', '']), null);
  const fixedOnly = bonuses.parseAbilityOptions([{ str: 2, dex: 1 }])[0];
  assert.deepEqual(bonuses.resolveBonus(fixedOnly, []), { str: 2, dex: 1 });
  const weighted = bonuses.parseAbilityOptions([{ choose: { weighted: { from: ['int', 'wis', 'cha'], weights: [2, 1] } } }])[0];
  assert.deepEqual(bonuses.resolveBonus(weighted, ['wis', 'int']), { wis: 2, int: 1 });
});

await test('bonuses are described in words', () => {
  assert.equal(bonuses.describeBonus({ dex: 2, wis: 1 }), 'Dexterity +2, Wisdom +1');
  assert.equal(bonuses.describeBonus({}), 'None');
  assert.equal(bonuses.describeBonus({ str: -2 }), 'Strength -2');
  const opts = bonuses.parseAbilityOptions([{ cha: 2, choose: { from: ['str', 'dex', 'con', 'int', 'wis'], count: 2 } }, { choose: { weighted: { from: ['int', 'wis', 'cha'], weights: [2, 1] } } }]);
  assert.equal(bonuses.describeOption(opts[0]), 'Charisma +2, +1, +1 to Strength/Dexterity/Constitution/Intelligence/Wisdom');
  assert.equal(bonuses.describeOption(opts[1]), '+2, +1 to Intelligence/Wisdom/Charisma');
});

await test('totals add bonuses to base scores; modifiers round down', async () => {
  const c = await service.createCharacter({ name: 'Rue', ruleset: '2014' });
  await service.setAbilityScores(c.id, { str: 8, dex: 14, con: 12, int: 10, wis: 11, cha: 15 });
  await service.setAbilityBonus(c.id, 'species', { dex: 2, wis: 1 });
  await service.setAbilityBonus(c.id, 'background', { dex: 1, con: 2 });
  const u = await service.setAbilityBonus(c.id, 'other', { str: 1, cha: -1 });
  assert.deepEqual(model.abilityBonusTotals(u), { str: 1, dex: 3, con: 2, int: 0, wis: 1, cha: -1 });
  assert.deepEqual(model.finalScores(u), { str: 9, dex: 17, con: 14, int: 10, wis: 12, cha: 14 });
  assert.deepEqual(u.choices.abilityScores, { str: 8, dex: 14, con: 12, int: 10, wis: 11, cha: 15 }); // base untouched
  assert.deepEqual([1, 8, 9, 10, 11, 12, 15, 20, 30].map(model.abilityModifier), [-5, -1, -1, 0, 0, 1, 2, 5, 10]);
});

await test('zero and empty bonuses are dropped; clearing a source removes it', async () => {
  const c = await service.createCharacter({ name: 'Sol', ruleset: '2014' });
  const a = await service.setAbilityBonus(c.id, 'species', { dex: 2, str: 0 });
  assert.deepEqual(a.choices.abilityBonuses, { species: { dex: 2 } });
  const b = await service.setAbilityBonus(c.id, 'species', { str: 0 });
  assert.equal('abilityBonuses' in b.choices, false);
  await service.setAbilityBonus(c.id, 'background', { int: 1 });
  const cleared = await service.setAbilityBonus(c.id, 'background');
  assert.equal('abilityBonuses' in cleared.choices, false);
});

await test('invalid bonuses are rejected', async () => {
  const c = await service.createCharacter({ name: 'Tam', ruleset: '2014' });
  await assert.rejects(service.setAbilityBonus(c.id, 'species', { dex: 99 }), service.CharacterError);
  await assert.rejects(service.setAbilityBonus(c.id, 'species', { dex: 1.5 } as any), service.CharacterError);
  await assert.rejects(service.setAbilityBonus(c.id, 'luck' as any, { dex: 1 }), service.CharacterError);
  await assert.rejects(service.setAbilityBonus(c.id, 'species', { agility: 1 } as any), service.CharacterError);
  assert.equal('abilityBonuses' in (await service.getById(c.id))!.choices, false);
});

await test('changing the book species, variant or background clears only the bonuses that came from it', async () => {
  const c = await service.createCharacter({ name: 'Una', ruleset: '2014' });
  await service.chooseSpecies(c.id, elf, highElf);
  await service.chooseBackground(c.id, { name: 'Sage', ref: 'background|sage|phb' });
  await service.setAbilityBonus(c.id, 'species', { dex: 2 });
  await service.setAbilityBonus(c.id, 'subspecies', { int: 1 });
  await service.setAbilityBonus(c.id, 'background', { int: 1 });
  await service.setAbilityBonus(c.id, 'other', { str: 1 });
  // choosing the same species and variant again keeps everything
  let u = await service.chooseSpecies(c.id, elf, highElf);
  assert.deepEqual(Object.keys(u.choices.abilityBonuses!).sort(), ['background', 'other', 'species', 'subspecies']);
  // a different variant clears the variant bonus only
  u = await service.chooseSpecies(c.id, elf, { name: 'Wood', ref: 'subrace|wood|phb|elf|phb' });
  assert.deepEqual(Object.keys(u.choices.abilityBonuses!).sort(), ['background', 'other', 'species']);
  // a different species clears the species bonus
  u = await service.chooseSpecies(c.id, human);
  assert.deepEqual(Object.keys(u.choices.abilityBonuses!).sort(), ['background', 'other']);
  // a different background clears that one; the same background keeps it
  u = await service.chooseBackground(c.id, { name: 'Sage', ref: 'background|sage|phb' });
  assert.ok(u.choices.abilityBonuses!.background);
  u = await service.chooseBackground(c.id, { name: 'Soldier', ref: 'background|soldier|phb' });
  assert.deepEqual(Object.keys(u.choices.abilityBonuses!), ['other']);
  // setting base scores and classes keeps bonuses
  u = await service.setAbilityScores(c.id, { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 });
  assert.deepEqual(u.choices.abilityBonuses, { other: { str: 1 } });
});

await test('the guided flow visits the pick screens in order and knows its ends', () => {
  assert.deepEqual(steps.GUIDE_STEPS.map((s) => s.id), ['species', 'background', 'class', 'abilities', 'bonuses']);
  assert.deepEqual(steps.guideNeighbours('species'), { number: 1, total: 5, previous: null, next: 'background' });
  assert.deepEqual(steps.guideNeighbours('class'), { number: 3, total: 5, previous: 'background', next: 'abilities' });
  assert.deepEqual(steps.guideNeighbours('bonuses'), { number: 5, total: 5, previous: 'abilities', next: null });
  assert.equal(steps.guideRoute('abc', 'class'), 'abc/guide/class');
  assert.equal(steps.isGuideStep('abilities'), true);
  assert.equal(steps.isGuideStep('skills'), false);
  assert.equal(steps.guideLabel('bonuses'), 'Ability score bonuses');
});

await test('syncing book data does not touch characters', async () => {
  const before = await countCharacters();
  assert.ok(before > 0);
  // Mirrors the sync in data.svelte.ts: only the entities store is replaced.
  await db.transaction('rw', db.entities, db.meta, async () => {
    await db.entities.clear();
    await db.entities.bulkPut([{ id: 'x', type: 'spell', name: 'X', source: 'XPHB', edition: '2024', json: {} }]);
  });
  assert.equal(await countCharacters(), before);
});

await test('edits made at the same time are all kept', async () => {
  for (let i = 0; i < 25; i++) {
    const c = await service.createCharacter({ name: 'Racer', ruleset: '2024' });
    await Promise.all([
      service.chooseBackground(c.id, { name: 'Acolyte' }),
      service.setAbilityScores(c.id, { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }),
      service.setClasses(c.id, [{ class: { name: 'Wizard' }, level: 3 }])
    ]);
    const r = (await service.getById(c.id))!;
    assert.equal(r.choices.background?.name, 'Acolyte');
    assert.equal(r.choices.abilityScores.str, 15);
    assert.equal(r.choices.classes[0]?.class.name, 'Wizard');
  }
});

await test('saving several characters writes all of them or none', async () => {
  const { saveCharacters, countCharacters: count } = await import('../src/lib/characters/repository');
  const before = await count();
  const broken = { ...model.newCharacter({ name: 'Broken' }), id: undefined } as any;
  await assert.rejects(saveCharacters([model.newCharacter({ name: 'Fine' }), broken]));
  assert.equal(await count(), before);
});

await test('a choice with no name is dropped instead of crashing the save', async () => {
  const c = await service.createCharacter({ name: 'Tidy', ruleset: '2014' });
  const saved = await service.updateCharacter(c.id, { choices: { ...c.choices, species: {} as any } });
  assert.equal(saved.choices.species, undefined);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
