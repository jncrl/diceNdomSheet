import assert from 'node:assert/strict';
import {
  computeHitDicePools,
  computeLevelHpGain,
  computeMulticlassWarnings,
  computePendingChoices,
  longRest,
  shortRest
} from '../src/lib/engine/progression';
import { getRuleset } from '../src/lib/engine/rules5e';
import type { ClassDef, EngineCharacter, SheetView } from '../src/lib/engine/types';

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

const fighterDef: ClassDef = {
  ref: 'class|fighter|xphb',
  name: 'Fighter',
  ruleset: '2024',
  hd: 10,
  saves: ['str', 'con'],
  armorProficiencies: [],
  weaponProficiencies: [],
  toolProficiencies: [],
  multiclassRequirements: { or: [{ str: 13 }, { dex: 13 }] },
  featProgression: [4, 6, 8, 12, 14, 16, 19],
  subclassLevel: 3,
  subclassTitle: 'Martial Archetype',
  casterProgression: 'none',
  scaleTables: {},
  features: []
};

const paladinDef: ClassDef = {
  ref: 'class|paladin|phb',
  name: 'Paladin',
  ruleset: '2014',
  hd: 10,
  saves: ['wis', 'cha'],
  armorProficiencies: [],
  weaponProficiencies: [],
  toolProficiencies: [],
  multiclassRequirements: { all: { str: 13, cha: 13 } },
  featProgression: [4, 8, 12, 16, 19],
  subclassLevel: 3,
  casterProgression: '1/2',
  scaleTables: {},
  features: []
};

test('computeLevelHpGain returns max at level 1, average/rolled/manual after', () => {
  const r = getRuleset('2024');
  assert.deepEqual(computeLevelHpGain(r, 10, true, 'average'), { method: 'max', value: 10 });
  assert.deepEqual(computeLevelHpGain(r, 10, false, 'average'), { method: 'average', value: 6 });
  assert.deepEqual(computeLevelHpGain(r, 6, false, 'average'), { method: 'average', value: 4 });
  assert.deepEqual(computeLevelHpGain(r, 10, false, 'rolled', 9), { method: 'rolled', value: 9 });
  assert.deepEqual(computeLevelHpGain(r, 10, false, 'manual', 7), { method: 'manual', value: 7 });
});

test('computeHitDicePools groups classes by die size and tracks used/remaining', () => {
  const pools = computeHitDicePools(
    [
      { entry: { class: { name: 'Fighter', ref: fighterDef.ref }, level: 3 }, def: fighterDef },
      { entry: { class: { name: 'Paladin', ref: paladinDef.ref }, level: 2 }, def: paladinDef },
      { entry: { class: { name: 'Wizard', ref: 'class|wizard|phb' }, level: 2 }, def: { ...fighterDef, ref: 'class|wizard|phb', name: 'Wizard', hd: 6 } }
    ],
    { d10: 2, d6: 5 }
  );
  assert.deepEqual(pools, [
    { die: 'd10', faces: 10, total: 5, used: 2, remaining: 3 },
    { die: 'd6', faces: 6, total: 2, used: 2, remaining: 0 }
  ]);
});

test('computeMulticlassWarnings emits non-blocking warnings for unmet all/or requirements', () => {
  // Single class: no multiclass warnings even with low scores.
  const single = computeMulticlassWarnings(
    [{ entry: { class: { name: 'Paladin', ref: paladinDef.ref }, level: 1 }, def: paladinDef }],
    { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }
  );
  assert.deepEqual(single, []);

  // Multiclass with unmet Paladin CHA 13 and Fighter STR/DEX 13.
  const multi = computeMulticlassWarnings(
    [
      { entry: { class: { name: 'Fighter', ref: fighterDef.ref }, level: 2 }, def: fighterDef },
      { entry: { class: { name: 'Paladin', ref: paladinDef.ref }, level: 1 }, def: paladinDef }
    ],
    { str: 12, dex: 10, con: 14, int: 10, wis: 10, cha: 12 }
  );
  assert.equal(multi.length, 2);
  assert.match(multi[0], /Fighter.*STR 13 or DEX 13/i);
  assert.match(multi[1], /Paladin.*STR 13.*CHA 13/i);

  // Meeting STR 13 & CHA 13 satisfies both!
  const met = computeMulticlassWarnings(
    [
      { entry: { class: { name: 'Fighter', ref: fighterDef.ref }, level: 2 }, def: fighterDef },
      { entry: { class: { name: 'Paladin', ref: paladinDef.ref }, level: 1 }, def: paladinDef }
    ],
    { str: 13, dex: 10, con: 14, int: 10, wis: 10, cha: 13 }
  );
  assert.deepEqual(met, []);
});

test('computePendingChoices surfaces missing subclass and ASI/feat choices', () => {
  const pending = computePendingChoices(
    [{ entry: { class: { name: 'Fighter', ref: fighterDef.ref }, level: 6, picks: {} }, def: fighterDef }],
    [{ feat: { name: 'Alert' }, from: 'asi', level: 4 }],
    []
  );
  assert.ok(pending.some((p) => p.kind === 'subclass' && p.level === 3));
  assert.ok(!pending.some((p) => p.kind === 'asi' && p.level === 4), 'level 4 ASI already picked');
  assert.ok(pending.some((p) => p.kind === 'asi' && p.level === 6), 'level 6 ASI still pending');
});

test('shortRest resets short-rest resources, pact slots, and spends hit dice', () => {
  const state: EngineCharacter['state'] = {
    hp: { current: 10, temp: 3 },
    hitDiceUsed: { d10: 0 },
    slotsUsed: { 1: 2 },
    pactSlotsUsed: 2,
    toggles: {},
    conditions: [],
    resourcesUsed: { second_wind: 1, rage: 2, custom_manual: 1 },
    deathSaves: { successes: 1, failures: 0 },
    exhaustion: 1
  };
  const view = {
    ruleset: '2014',
    hp: { max: { value: 30, parts: [] }, current: 10, temp: 3 },
    hitDice: [{ die: 'd10', faces: 10, total: 3, used: 0, remaining: 3 }],
    resources: [
      { id: 'second_wind', label: 'Second Wind', max: { value: 1, parts: [] }, used: 1, recover: 'short', source: 'x' },
      { id: 'rage', label: 'Rage', max: { value: 3, parts: [] }, used: 2, recover: 'long', source: 'x' },
      { id: 'custom_manual', label: 'Manual', max: { value: 1, parts: [] }, used: 1, recover: 'manual', source: 'x' }
    ]
  } as SheetView;

  const after = shortRest(state, view, [{ die: 'd10', count: 2, healed: 15 }]);
  assert.equal(after.resourcesUsed.second_wind, 0);
  assert.equal(after.resourcesUsed.rage, 2); // long-rest resource kept
  assert.equal(after.resourcesUsed.custom_manual, 1);
  assert.equal(after.pactSlotsUsed, 0);
  assert.deepEqual(after.slotsUsed, { 1: 2 }); // standard slots kept
  assert.equal(after.hitDiceUsed?.d10, 2);
  assert.equal(after.hp.current, 25);
  assert.equal(after.hp.temp, 3);
});

test('longRest restores HP, slots, resources, exhaustion, and hit dice per ruleset', () => {
  const baseState: EngineCharacter['state'] = {
    hp: { current: 5, temp: 4 },
    hitDiceUsed: { d10: 5 },
    slotsUsed: { 1: 4, 2: 2 },
    pactSlotsUsed: 2,
    toggles: {},
    conditions: [],
    resourcesUsed: { second_wind: 1, rage: 3, dawn_item: 1, custom_manual: 1 },
    deathSaves: { successes: 2, failures: 1 },
    exhaustion: 2
  };
  const baseView = {
    ruleset: '2014',
    hp: { max: { value: 42, parts: [] }, current: 5, temp: 4 },
    hitDice: [{ die: 'd10', faces: 10, total: 5, used: 5, remaining: 0 }],
    resources: [
      { id: 'second_wind', label: 'Second Wind', max: { value: 1, parts: [] }, used: 1, recover: 'short', source: 'x' },
      { id: 'rage', label: 'Rage', max: { value: 3, parts: [] }, used: 3, recover: 'long', source: 'x' },
      { id: 'dawn_item', label: 'Wand', max: { value: 1, parts: [] }, used: 1, recover: 'dawn', source: 'x' },
      { id: 'custom_manual', label: 'Manual', max: { value: 1, parts: [] }, used: 1, recover: 'manual', source: 'x' }
    ]
  } as SheetView;

  const after14 = longRest(baseState, baseView);
  assert.equal(after14.hp.current, 42);
  assert.equal(after14.hp.temp, 0);
  assert.deepEqual(after14.deathSaves, { successes: 0, failures: 0 });
  assert.deepEqual(after14.slotsUsed, {});
  assert.equal(after14.pactSlotsUsed, 0);
  assert.equal(after14.resourcesUsed.second_wind, 0);
  assert.equal(after14.resourcesUsed.rage, 0);
  assert.equal(after14.resourcesUsed.dawn_item, 0);
  assert.equal(after14.resourcesUsed.custom_manual, 1); // manual stays
  assert.equal(after14.exhaustion, 1);
  // 2014: recover floor(5/2) = 2 dice -> 5 - 2 = 3 still used
  assert.equal(after14.hitDiceUsed?.d10, 3);

  const after24 = longRest(baseState, { ...baseView, ruleset: '2024' });
  // 2024: recover all 5 spent dice -> 0 used
  assert.equal(after24.hitDiceUsed?.d10, 0);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
