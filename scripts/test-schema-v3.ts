import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CHARACTER_V3_SCHEMA_VERSION,
  migrateCharacterToV3,
  migrateV2ToV3,
  newCharacter,
  validateCharacterV3
} from '../src/lib/characters/model';
import { parseBackup } from '../src/lib/characters/backup';
import { derive } from '../src/lib/engine/derive';
import type { EngineContent } from '../src/lib/engine/types';

const results: string[] = [];
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    results.push(`ok   ${name}`);
  } catch (e: any) {
    failed++;
    results.push(`FAIL ${name}\n     ${e?.stack ?? e}`);
  }
}

const goldenFixture = JSON.parse(
  fs.readFileSync(new URL('./fixtures/golden-slice1.json', import.meta.url), 'utf8')
) as { content: EngineContent };

test('migrates a v2 character to v3 with build, state, and overrides defaults', () => {
  const v2 = newCharacter({ name: 'Alden', ruleset: '2024', id: 'c-v2', now: new Date('2026-01-01T00:00:00.000Z') });
  v2.choices.species = { name: 'Human', ref: 'species|human|xphb' };
  v2.choices.background = { name: 'Soldier', ref: 'background|soldier|xphb' };
  v2.choices.classes = [{ class: { name: 'Fighter', ref: 'class|fighter|xphb' }, level: 1 }];
  v2.choices.abilityScores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 };
  v2.choices.abilityBonuses = { background: { str: 2, con: 1 } };
  v2.choices.skills = ['athletics'];
  v2.choices.feats = [{ name: 'Defense', ref: 'feat|defense|xphb' }];
  v2.choices.spells = [];
  v2.equipment = [{ item: 'baseitem|chain mail|xphb', name: 'Chain Mail', quantity: 1 }];

  const v3 = migrateV2ToV3(v2);
  assert.equal(v3.schemaVersion, CHARACTER_V3_SCHEMA_VERSION);
  assert.equal(v3.schemaVersion, 3);
  assert.equal(v3.details.name, 'Alden');
  assert.deepEqual(v3.build.species, v2.choices.species);
  assert.deepEqual(v3.build.background, v2.choices.background);
  assert.deepEqual(v3.build.baseScores, v2.choices.abilityScores);
  assert.deepEqual(v3.build.asiChoices, [{ source: 'background', bonuses: { str: 2, con: 1 } }]);
  assert.deepEqual(v3.build.skills, [{ key: 'athletics', rank: 'proficient' }]);
  assert.deepEqual(v3.build.feats, [{ feat: { name: 'Defense', ref: 'feat|defense|xphb' }, from: 'other' }]);
  assert.equal(v3.build.equipment.length, 1);
  assert.equal(v3.build.equipment[0].name, 'Chain Mail');
  assert.equal(v3.build.classes[0].level, 1);
  assert.deepEqual(v3.build.classes[0].picks, {});
  assert.deepEqual(v3.build.classes[0].hpGain, []);
  assert.deepEqual(v3.state.hp, { current: 0, temp: 0 });
  assert.deepEqual(v3.state.toggles, {});
  assert.deepEqual(v3.state.conditions, []);
  assert.deepEqual(v3.overrides, {});
  assert.deepEqual(validateCharacterV3(v3), []);
});

test('chains v1 -> v2 -> v3 migration cleanly', () => {
  const v1 = {
    id: 'c-v1',
    schemaVersion: 1,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    details: { name: 'Old Hero', ruleset: '2014' },
    choices: {
      species: 'race|human|phb',
      classes: [{ class: 'class|wizard|phb', level: 5 }],
      abilityScores: { str: 8, dex: 12, con: 14, int: 16, wis: 10, cha: 10 },
      skills: ['arcana'],
      feats: [],
      spells: []
    },
    equipment: [],
    progression: { history: [] }
  };
  const migrated = migrateCharacterToV3(v1);
  assert.deepEqual(validateCharacterV3(migrated), []);
  const view = derive(migrated as any, goldenFixture.content);
  assert.equal(view.prof.value, 3);
  assert.equal(view.hp.max.value, 32);
  assert.equal(view.spellcasting.byClass[0].dc.value, 14);
});

test('migrates characters read from an old v2 backup JSON', () => {
  const c = newCharacter({ name: 'Backup Hero', ruleset: '2014', id: 'b-1' });
  c.choices.classes = [{ class: { name: 'Wizard', ref: 'class|wizard|phb' }, level: 5 }];
  c.choices.abilityScores = { str: 8, dex: 12, con: 14, int: 16, wis: 10, cha: 10 };
  const backupText = JSON.stringify({
    format: 'tome-sheet-backup',
    formatVersion: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    characters: [c]
  });
  const parsed = parseBackup(backupText);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const v3 = migrateCharacterToV3(parsed.characters[0]);
    assert.deepEqual(validateCharacterV3(v3), []);
  }
});

test('validateCharacterV3 rejects malformed records', () => {
  assert.ok(validateCharacterV3(null).length > 0);
  assert.ok(validateCharacterV3({ id: '', schemaVersion: 3 }).length > 0);
  assert.ok(validateCharacterV3({ id: 'x', schemaVersion: 4 }).length > 0);
});

test('migrateV2ToV3 preserves play state and overrides when present on a v2 character', () => {
  const v2 = newCharacter({ name: 'Played Hero', ruleset: '2024', id: 'p-1' });
  v2.state = {
    hp: { current: 8, temp: 3 },
    hitDiceUsed: { d10: 1 },
    slotsUsed: { 1: 2 },
    pactSlotsUsed: 0,
    resourcesUsed: { rage: 1 },
    toggles: { raging: true },
    conditions: ['Prone'],
    deathSaves: { successes: 1, failures: 0 },
    exhaustion: 1,
    inspiration: true,
    currency: { cp: 0, sp: 5, ep: 0, gp: 20, pp: 0 }
  };
  v2.overrides = { ac: { value: 21, note: 'Cover' } };
  const v3 = migrateV2ToV3(v2);
  assert.deepEqual(v3.state.hp, { current: 8, temp: 3 });
  assert.equal(v3.state.toggles.raging, true);
  assert.equal(v3.state.inspiration, true);
  assert.deepEqual(v3.overrides, { ac: { value: 21, note: 'Cover' } });
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
