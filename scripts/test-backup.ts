// Offline tests for backup and restore. No network needed.
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';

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

const { db } = await import('../src/lib/db');
const model = await import('../src/lib/characters/model');
const backup = await import('../src/lib/characters/backup');
const service = await import('../src/lib/characters/service');

const now = new Date('2026-11-15T09:30:00Z');

// A fully filled-in character, so a round trip proves nothing is lost.
async function richCharacter(name: string) {
  const c = await service.createCharacter({ name, ruleset: '2014', now: new Date('2026-05-01T00:00:00Z') });
  await service.chooseSpecies(c.id, { name: 'Elf', ref: 'race|elf|phb' }, { name: 'High', ref: 'subrace|high|phb|elf|phb' });
  await service.chooseBackground(c.id, { name: 'Sage', ref: 'background|sage|phb' });
  await service.setClasses(c.id, [{ class: { name: 'Wizard', ref: 'class|wizard|phb' }, subclass: { name: 'School of Evocation', ref: 'subclass|school of evocation|phb|evocation|wizard|phb' }, level: 3 }, { class: { name: 'Gloomstalker' }, level: 1 }]);
  await service.setAbilityScores(c.id, { str: 8, dex: 14, con: 12, int: 15, wis: 10, cha: 10 });
  await service.setAbilityBonus(c.id, 'species', { dex: 2 });
  await service.setAbilityBonus(c.id, 'other', { int: 1, cha: -1 });
  return service.updateCharacter(c.id, {
    choices: { ...(await service.getById(c.id))!.choices, skills: ['arcana', 'history'], feats: [{ name: 'Alert', ref: 'feat|alert|phb' }, { name: 'Moon Touched' }] },
    equipment: [{ name: 'Quarterstaff', quantity: 1 }, { item: 'rope|phb', name: 'Hempen rope', quantity: 2, notes: '50 ft' }],
    details: { name, ruleset: '2014', notes: 'Likes lighthouses.' },
    progression: { history: [{ level: 2, class: 'class|wizard|phb', at: '2026-06-01T00:00:00.000Z' }] }
  });
}

await test('a backup has its own format and version, separate from the schema versions', () => {
  const c = model.newCharacter({ name: 'Ada', ruleset: '2024' });
  const b = backup.createBackup([c], now);
  assert.equal(b.format, 'tome-sheet-backup');
  assert.equal(b.formatVersion, backup.BACKUP_FORMAT_VERSION);
  assert.equal(b.exportedAt, '2026-11-15T09:30:00.000Z');
  assert.equal(b.characters[0].schemaVersion, model.CHARACTER_SCHEMA_VERSION);
  const parsed = backup.parseBackup(backup.backupToText(b));
  assert.deepEqual(parsed, { ok: true, exportedAt: '2026-11-15T09:30:00.000Z', characters: [c] });
});

await test('unreadable, foreign and newer backups are refused with a clear reason', () => {
  const err = (text: string) => (backup.parseBackup(text) as { error: string }).error;
  assert.match(err('not json {'), /not valid JSON/);
  assert.match(err('[]'), /not a Tome Sheet backup/);
  assert.match(err('"hello"'), /not a Tome Sheet backup/);
  assert.match(err(JSON.stringify({ format: 'something-else', formatVersion: 1, characters: [] })), /not a Tome Sheet backup/);
  assert.match(err(JSON.stringify({ format: 'tome-sheet-backup', characters: [] })), /format version/);
  assert.match(err(JSON.stringify({ format: 'tome-sheet-backup', formatVersion: 0, characters: [] })), /format version/);
  assert.match(err(JSON.stringify({ format: 'tome-sheet-backup', formatVersion: 1.5, characters: [] })), /format version/);
  assert.match(err(JSON.stringify({ format: 'tome-sheet-backup', formatVersion: backup.BACKUP_FORMAT_VERSION + 1, characters: [] })), /newer version/);
  assert.match(err(JSON.stringify({ format: 'tome-sheet-backup', formatVersion: 1 })), /list of characters/);
  assert.equal(backup.parseBackup(JSON.stringify({ format: 'tome-sheet-backup', formatVersion: 1, characters: [] })).ok, true);
});

await test('file names are readable and safe', () => {
  assert.equal(backup.backupFileName(now), 'tome-sheet-backup-2026-11-15.json');
  assert.equal(backup.characterFileName({ details: { name: "Mira Ōtsuki / the 3rd!" } } as any, now), 'mira-tsuki-the-3rd-2026-11-15.tome-sheet.json');
  assert.equal(backup.characterFileName({ details: { name: '***' } } as any, now), 'character-2026-11-15.tome-sheet.json');
});

await test('exporting and importing returns every part of every character unchanged', async () => {
  const a = await richCharacter('Aldo');
  const b = await richCharacter('Brin');
  const { text, count } = await service.exportBackup();
  assert.equal(count, 2);
  const originals = [a, b].map((c) => structuredClone(c));
  await db.characters.clear();
  const preview = await service.previewImport(text);
  assert.ok(preview.ok);
  assert.deepEqual((preview as any).plan.items.map((i: any) => i.status), ['new', 'new']);
  const result = await service.importCharacters((preview as any).plan, 'copy');
  assert.deepEqual(result, { imported: 2, skipped: 0 });
  for (const original of originals) assert.deepEqual(await service.getById(original.id), original);
});

await test('a single character can be exported on its own', async () => {
  const all = await service.listAll();
  const { text, count } = await service.exportBackup([all[0].id]);
  assert.equal(count, 1);
  assert.equal(JSON.parse(text).characters[0].id, all[0].id);
  assert.equal((await service.exportBackup(['no-such-id'])).count, 0);
});

await test('duplicate ids: the plan says which characters already exist and which copy is newer', async () => {
  const [mine] = await service.listAll();
  const { text } = await service.exportBackup([mine.id]);
  const newer = JSON.parse(text);
  newer.characters[0].updatedAt = '2099-01-01T00:00:00.000Z';
  const older = JSON.parse(text);
  older.characters[0].updatedAt = '2000-01-01T00:00:00.000Z';
  const planNewer = (await service.previewImport(JSON.stringify(newer)) as any).plan;
  assert.equal(planNewer.items[0].status, 'duplicate');
  assert.equal(planNewer.items[0].fileIsNewer, true);
  assert.equal(planNewer.items[0].existing.name, mine.details.name);
  assert.equal((await service.previewImport(JSON.stringify(older)) as any).plan.items[0].fileIsNewer, false);
});

await test('duplicate policies: keep both, replace, or skip', async () => {
  const before = await service.listAll();
  const target = before[0];
  const edited = JSON.parse((await service.exportBackup([target.id])).text);
  edited.characters[0].details.name = 'Backup Version';
  const plan = (await service.previewImport(JSON.stringify(edited)) as any).plan;

  assert.deepEqual(await service.importCharacters(plan, 'skip'), { imported: 0, skipped: 1 });
  assert.equal((await service.listAll()).length, before.length);
  assert.equal((await service.getById(target.id))!.details.name, target.details.name);

  assert.deepEqual(await service.importCharacters(plan, 'copy'), { imported: 1, skipped: 0 });
  const afterCopy = await service.listAll();
  assert.equal(afterCopy.length, before.length + 1);
  const copy = afterCopy.find((c) => c.details.name === 'Backup Version (imported)')!;
  assert.notEqual(copy.id, target.id);
  assert.equal(copy.createdAt, target.createdAt);
  assert.deepEqual(copy.choices, target.choices);
  assert.equal((await service.getById(target.id))!.details.name, target.details.name);
  await service.removeCharacter(copy.id);

  assert.deepEqual(await service.importCharacters(plan, 'replace'), { imported: 1, skipped: 0 });
  assert.equal((await service.listAll()).length, before.length);
  assert.equal((await service.getById(target.id))!.details.name, 'Backup Version');
});

await test('records from older versions are upgraded; unusable ones are reported, not imported', async () => {
  const legacy = {
    id: 'legacy-backup', schemaVersion: 1, createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-02T00:00:00.000Z',
    details: { name: 'Old Timer', ruleset: '2014' },
    choices: { species: 'race|elf|phb', classes: [{ class: 'class|wizard|phb', level: 3 }], abilityScores: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }, skills: [], feats: [], spells: [] },
    equipment: [], progression: { history: [] }
  };
  const good = model.newCharacter({ name: 'Fine', ruleset: '2024' });
  const noName = { ...model.newCharacter({ name: 'x', ruleset: '2024' }), details: { name: '', ruleset: '2024' } };
  const badScore = model.newCharacter({ name: 'Strong', ruleset: '2024' });
  badScore.choices.abilityScores.str = 99;
  const future = { ...model.newCharacter({ name: 'Future', ruleset: '2024' }), schemaVersion: model.CHARACTER_SCHEMA_VERSION + 1 };
  const text = JSON.stringify({ format: 'tome-sheet-backup', formatVersion: 1, exportedAt: 'x', characters: [legacy, good, noName, badScore, future, 'junk', good] });
  const plan = (await service.previewImport(text) as any).plan;
  assert.deepEqual(plan.items.map((i: any) => i.character.details.name), ['Old Timer', 'Fine']);
  assert.equal(plan.items[0].character.schemaVersion, model.CHARACTER_SCHEMA_VERSION);
  assert.deepEqual(plan.items[0].character.choices.species, { name: 'Elf', ref: 'race|elf|phb' });
  assert.deepEqual(plan.invalid.map((i: any) => i.position), [3, 4, 5, 6, 7]);
  assert.equal(plan.invalid[0].name, '');
  assert.match(plan.invalid[3].errors[0], /object/);
  assert.match(plan.invalid[4].errors[0], /twice/);
  assert.ok(plan.invalid[2].errors.join(' ').includes('newer version'));
  const result = await service.importCharacters(plan, 'copy');
  assert.equal(result.imported, 2);
  assert.equal((await service.getById('legacy-backup'))!.schemaVersion, model.CHARACTER_SCHEMA_VERSION);
});

await test('an empty backup imports nothing and changes nothing', async () => {
  const before = (await service.listAll()).length;
  const plan = (await service.previewImport(JSON.stringify({ format: 'tome-sheet-backup', formatVersion: 1, characters: [] })) as any).plan;
  assert.deepEqual(await service.importCharacters(plan, 'copy'), { imported: 0, skipped: 0 });
  assert.equal((await service.listAll()).length, before);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
