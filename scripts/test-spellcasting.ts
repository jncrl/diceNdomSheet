import assert from 'node:assert/strict';
import { getRuleset, MULTICLASS_SLOT_TABLE } from '../src/lib/engine/rules5e';
import { computeSpellcasting } from '../src/lib/engine/spellcasting';
import type { ClassDef, EngineSpellEntry } from '../src/lib/engine/types';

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

const fullCaster = (ref: string, name: string, ability: 'int' | 'wis' | 'cha', ruleset: '2014' | '2024' = '2014'): ClassDef => ({
  ref,
  name,
  ruleset,
  hd: 6,
  saves: [],
  armorProficiencies: [],
  weaponProficiencies: [],
  toolProficiencies: [],
  casterProgression: 'full',
  spellcastingAbility: ability,
  cantripsKnown: Array.from({ length: 20 }, (_, i) => (i < 3 ? 3 : i < 9 ? 4 : 5)),
  preparedFormula: `max(1, level + mod.${ability})`,
  rowsSpellProgression: MULTICLASS_SLOT_TABLE.map((row) => [...row]),
  scaleTables: {},
  features: []
});

const halfCaster = (ref: string, name: string, ruleset: '2014' | '2024'): ClassDef => ({
  ref,
  name,
  ruleset,
  hd: 10,
  saves: [],
  armorProficiencies: [],
  weaponProficiencies: [],
  toolProficiencies: [],
  casterProgression: '1/2',
  spellcastingAbility: 'cha',
  scaleTables: {},
  features: []
});

const warlockDef: ClassDef = {
  ref: 'class|warlock|phb',
  name: 'Warlock',
  ruleset: '2014',
  hd: 8,
  saves: [],
  armorProficiencies: [],
  weaponProficiencies: [],
  toolProficiencies: [],
  casterProgression: 'pact',
  spellcastingAbility: 'cha',
  cantripsKnown: [2, 2, 2, 3, 3],
  spellsKnown: [2, 3, 4, 5, 6],
  pactProgression: [
    { slots: 1, level: 1 },
    { slots: 2, level: 1 },
    { slots: 2, level: 2 },
    { slots: 2, level: 2 },
    { slots: 2, level: 3 }
  ],
  scaleTables: {},
  features: []
};

test('invariant: full caster single-class rows equal multiclass slot table at levels 1..20', () => {
  const wiz = fullCaster('class|wizard|phb', 'Wizard', 'int', '2014');
  for (let level = 1; level <= 20; level++) {
    const view = computeSpellcasting({
      ruleset: getRuleset('2014'),
      spellClasses: [{ entry: { class: { name: 'Wizard', ref: wiz.ref }, level }, def: wiz }],
      prof: 2 + Math.floor((level - 1) / 4),
      abilityMod: () => 3,
      lookup: () => 3,
      spells: [],
      alwaysPreparedByClass: new Map(),
      slotsUsed: {},
      pactSlotsUsed: 0,
      applyModifiers: (_k, parts, value) => ({ value, parts })
    });
    assert.deepEqual(view.slots, [...MULTICLASS_SLOT_TABLE[level - 1]]);
    assert.equal(view.casterLevel, level);
  }
});

test('2014 rounds half-caster multiclass level down; 2024 rounds half-caster up', () => {
  const wiz = fullCaster('class|wizard|phb', 'Wizard', 'int', '2014');
  const pal14 = halfCaster('class|paladin|phb', 'Paladin', '2014');
  const pal24 = halfCaster('class|paladin|xphb', 'Paladin', '2024');

  const v14 = computeSpellcasting({
    ruleset: getRuleset('2014'),
    spellClasses: [
      { entry: { class: { name: 'Wizard', ref: wiz.ref }, level: 2 }, def: wiz },
      { entry: { class: { name: 'Paladin', ref: pal14.ref }, level: 3 }, def: pal14 }
    ],
    prof: 3,
    abilityMod: () => 3,
    lookup: () => 3,
    spells: [],
    alwaysPreparedByClass: new Map(),
    slotsUsed: {},
    pactSlotsUsed: 0,
    applyModifiers: (_k, parts, value) => ({ value, parts })
  });
  assert.equal(v14.casterLevel, 3); // 2 + floor(3/2)=1
  assert.deepEqual(v14.slots, [4, 2]);

  const v24 = computeSpellcasting({
    ruleset: getRuleset('2024'),
    spellClasses: [
      { entry: { class: { name: 'Wizard', ref: wiz.ref }, level: 2 }, def: wiz },
      { entry: { class: { name: 'Paladin', ref: pal24.ref }, level: 3 }, def: pal24 }
    ],
    prof: 3,
    abilityMod: () => 3,
    lookup: () => 3,
    spells: [],
    alwaysPreparedByClass: new Map(),
    slotsUsed: {},
    pactSlotsUsed: 0,
    applyModifiers: (_k, parts, value) => ({ value, parts })
  });
  assert.equal(v24.casterLevel, 4); // 2 + ceil(3/2)=2
  assert.deepEqual(v24.slots, [4, 3]);
});

test('Warlock Pact Magic stays separate from standard spell slots', () => {
  const sorc = fullCaster('class|sorcerer|phb', 'Sorcerer', 'cha', '2014');
  const view = computeSpellcasting({
    ruleset: getRuleset('2014'),
    spellClasses: [
      { entry: { class: { name: 'Sorcerer', ref: sorc.ref }, level: 3 }, def: sorc },
      { entry: { class: { name: 'Warlock', ref: warlockDef.ref }, level: 2 }, def: warlockDef }
    ],
    prof: 3,
    abilityMod: () => 3,
    lookup: () => 3,
    spells: [],
    alwaysPreparedByClass: new Map(),
    slotsUsed: { 1: 1 },
    pactSlotsUsed: 1,
    applyModifiers: (_k, parts, value) => ({ value, parts })
  });
  assert.equal(view.casterLevel, 3); // Warlock does not add to casterLevel
  assert.deepEqual(view.slots, [4, 2]);
  assert.deepEqual(view.slotLevels, [
    { level: 1, max: 4, used: 1, remaining: 3 },
    { level: 2, max: 2, used: 0, remaining: 2 }
  ]);
  assert.deepEqual(view.pactSlots, { slots: 2, level: 1, used: 1, remaining: 1 });
});

test('tracks prepared, known, cantrip counts, and always-prepared spells per class', () => {
  const wiz = fullCaster('class|wizard|phb', 'Wizard', 'int', '2014');
  const spells: EngineSpellEntry[] = [
    { ref: { name: 'Fire Bolt' }, classId: wiz.ref, from: 'class', isCantrip: true },
    { ref: { name: 'Mage Hand' }, classId: wiz.ref, from: 'class', isCantrip: true },
    { ref: { name: 'Shield' }, classId: wiz.ref, from: 'class', prepared: true },
    { ref: { name: 'Magic Missile' }, classId: wiz.ref, from: 'class', prepared: true },
    { ref: { name: 'Sleep' }, classId: wiz.ref, from: 'class', prepared: false }
  ];
  const always = new Map<string, string[]>([[wiz.ref, ['spell|detect magic|phb']]]);
  const view = computeSpellcasting({
    ruleset: getRuleset('2014'),
    spellClasses: [{ entry: { class: { name: 'Wizard', ref: wiz.ref }, level: 2 }, def: wiz }],
    prof: 2,
    abilityMod: () => 3,
    lookup: () => 3,
    spells,
    alwaysPreparedByClass: always,
    slotsUsed: { 1: 2 },
    pactSlotsUsed: 0,
    applyModifiers: (_k, parts, value) => ({ value, parts })
  });
  const w = view.byClass[0];
  assert.equal(w.preparedMode, 'prepared');
  assert.equal(w.prepared.value, 5); // 2 + INT 3
  assert.equal(w.cantripsSelected, 2);
  assert.equal(w.spellsPreparedOrKnown, 2); // Sleep is unprepared
  assert.deepEqual(w.alwaysPrepared, ['spell|detect magic|phb']);
  assert.deepEqual(view.slotLevels, [{ level: 1, max: 3, used: 2, remaining: 1 }]);
});

test('warlock reports known mode using spellsKnown table', () => {
  const view = computeSpellcasting({
    ruleset: getRuleset('2014'),
    spellClasses: [{ entry: { class: { name: 'Warlock', ref: warlockDef.ref }, level: 3 }, def: warlockDef }],
    prof: 2,
    abilityMod: () => 3,
    lookup: () => 3,
    spells: [
      { ref: { name: 'Hex' }, classId: warlockDef.ref, from: 'class', prepared: true },
      { ref: { name: 'Misty Step' }, classId: warlockDef.ref, from: 'class' }
    ],
    alwaysPreparedByClass: new Map(),
    slotsUsed: {},
    pactSlotsUsed: 0,
    applyModifiers: (_k, parts, value) => ({ value, parts })
  });
  const wl = view.byClass[0];
  assert.equal(wl.preparedMode, 'known');
  assert.equal(wl.prepared.value, 4);
  assert.equal(wl.spellsPreparedOrKnown, 2);
  assert.deepEqual(view.pactSlots, { slots: 2, level: 2, used: 0, remaining: 2 });
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
