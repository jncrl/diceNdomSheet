import assert from 'node:assert/strict';
import {
  importBackground,
  importBaseItem,
  importClass,
  importClassScaleTables,
  importSpecies,
  translatePreparedFormula
} from '../src/lib/content/importers';
import { MULTICLASS_SLOT_TABLE } from '../src/lib/engine/rules5e';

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

test('translates 5etools preparedSpells formulas to engine expressions', () => {
  assert.equal(translatePreparedFormula('<$level$> + <$int_mod$>'), 'max(1, level + mod.int)');
  assert.equal(translatePreparedFormula('<$level$> / 2 + <$wis_mod$>'), 'max(1, half(level) + mod.wis)');
  assert.equal(translatePreparedFormula('<$level$> / 2 + <$cha_mod$>'), 'max(1, half(level) + mod.cha)');
  assert.equal(translatePreparedFormula('max(1, <$level$> + <$int_mod$>)'), 'max(1, level + mod.int)');
});

test('imports class table groups into normalized scale values', () => {
  const groups = [
    {
      colLabels: ['Rages', 'Rage Damage'],
      rows: [
        [2, { type: 'bonus', value: 2 }],
        [2, { type: 'bonus', value: 2 }],
        [3, { type: 'bonus', value: 2 }]
      ]
    },
    {
      colLabels: ['Sneak Attack'],
      rows: [
        [{ type: 'dice', toRoll: [{ number: 1, faces: 6 }] }],
        [{ type: 'dice', toRoll: [{ number: 1, faces: 6 }] }],
        [{ type: 'dice', toRoll: [{ number: 2, faces: 6 }] }],
        [{ type: 'dice', toRoll: [{ number: 2, faces: 6 }] }],
        [{ type: 'dice', toRoll: [{ number: 3, faces: 6 }] }]
      ]
    }
  ];
  const tables = importClassScaleTables(groups);
  assert.equal(tables.rages[1], 2);
  assert.equal(tables.rages[3], 3);
  assert.equal(tables.rage_damage[1], 2);
  assert.equal(tables.rage_damage[3], 2);
  assert.equal(tables.sneak_attack[1], '1d6');
  assert.equal(tables.sneak_attack[5], '3d6');
});

test('imports Wizard class core, cantrips, prepared formula, and slot table invariant', () => {
  const wiz = importClass({
    id: 'class|wizard|phb',
    name: 'Wizard',
    edition: '2014',
    json: {
      name: 'Wizard',
      source: 'PHB',
      hd: { number: 1, faces: 6 },
      proficiency: ['int', 'wis'],
      startingProficiencies: {
        weapons: ['daggers', 'darts', 'slings', 'quarterstaffs', 'light crossbows']
      },
      casterProgression: 'full',
      spellcastingAbility: 'int',
      cantripProgression: [3, 3, 3, 4, 4],
      preparedSpells: '<$level$> + <$int_mod$>',
      classTableGroups: [
        {
          title: 'Spell Slots per Spell Level',
          colLabels: ['1st', '2nd', '3rd'],
          rowsSpellProgression: [
            [2, 0, 0],
            [3, 0, 0],
            [4, 2, 0],
            [4, 3, 0],
            [4, 3, 2]
          ]
        }
      ],
      classFeatures: ['Spellcasting|Wizard|PHB|1', { classFeature: 'Arcane Recovery|Wizard|PHB|1' }]
    }
  });
  assert.equal(wiz.hd, 6);
  assert.deepEqual(wiz.saves, ['int', 'wis']);
  assert.equal(wiz.casterProgression, 'full');
  assert.equal(wiz.spellcastingAbility, 'int');
  assert.equal(wiz.preparedFormula, 'max(1, level + mod.int)');
  assert.deepEqual(wiz.cantripsKnown, [3, 3, 3, 4, 4]);
  assert.deepEqual(wiz.rowsSpellProgression![4], [4, 3, 2]);
  // Invariant from ENGINE-DESIGN.md section 11: full-caster rows match multiclass slot table.
  wiz.rowsSpellProgression!.forEach((row, i) => {
    assert.deepEqual(row, [...MULTICLASS_SLOT_TABLE[i]]);
  });
  assert.equal(wiz.features.length, 2);
  assert.equal(wiz.features[0].ref, 'classFeature|spellcasting|phb|wizard|phb|1');
  assert.equal(wiz.features[0].level, 1);
});

test('imports species grants (speed, darkvision, resist, languages)', () => {
  const sp = importSpecies({
    id: 'race|elf|xphb',
    name: 'Elf',
    json: {
      name: 'Elf',
      speed: { walk: 30, climb: 0 },
      darkvision: 60,
      resist: ['poison'],
      languageProficiencies: [{ common: true, elvish: true }]
    }
  });
  assert.equal(sp.kind, 'species');
  assert.ok(sp.effects.some((e) => e.t === 'grant' && e.kind === 'speed' && e.key === 'walk' && e.value === 30));
  assert.ok(sp.effects.some((e) => e.t === 'grant' && e.kind === 'sense' && e.key === 'darkvision' && e.value === 60));
  assert.ok(sp.effects.some((e) => e.t === 'grant' && e.kind === 'resist' && e.key === 'poison'));
  assert.ok(sp.effects.some((e) => e.t === 'prof' && e.kind === 'language' && e.key === 'elvish'));
});

test('imports background grants (skills, tools, languages, origin feat note)', () => {
  const bg = importBackground({
    id: 'background|acolyte|xphb',
    name: 'Acolyte',
    json: {
      name: 'Acolyte',
      skillProficiencies: [{ insight: true, religion: true }],
      toolProficiencies: [{ "calligrapher's supplies": true }],
      languageProficiencies: [{ common: true, celestial: true }],
      feats: [{ 'magic initiate|xphb': true }]
    }
  });
  assert.equal(bg.kind, 'background');
  assert.ok(bg.effects.some((e) => e.t === 'prof' && e.kind === 'skill' && e.key === 'insight'));
  assert.ok(bg.effects.some((e) => e.t === 'prof' && e.kind === 'skill' && e.key === 'religion'));
  assert.ok(bg.effects.some((e) => e.t === 'prof' && e.kind === 'tool' && e.key === "calligrapher's supplies"));
  assert.ok(bg.effects.some((e) => e.t === 'prof' && e.kind === 'language' && e.key === 'celestial'));
  assert.ok(bg.effects.some((e) => e.t === 'choice' && e.kind === 'feat' && e.from.includes('feat|magic initiate|xphb')));
});

test('imports baseitem weapons and armor', () => {
  const chainMail = importBaseItem({
    id: 'baseitem|chain mail|xphb',
    name: 'Chain Mail',
    json: { name: 'Chain Mail', type: 'HA', ac: 16, stealth: true, strength: '13' }
  });
  assert.deepEqual(chainMail, {
    kind: 'armor',
    ref: 'baseitem|chain mail|xphb',
    name: 'Chain Mail',
    armorType: 'heavy',
    baseAc: 16,
    stealthDisadvantage: true,
    minStr: 13
  });

  const shield = importBaseItem({
    id: 'baseitem|shield|xphb',
    name: 'Shield',
    json: { name: 'Shield', type: 'S', ac: 2 }
  });
  assert.equal(shield?.kind, 'armor');
  if (shield?.kind === 'armor') {
    assert.equal(shield.armorType, 'shield');
    assert.equal(shield.baseAc, 2);
  }

  const longsword = importBaseItem({
    id: 'baseitem|longsword|xphb',
    name: 'Longsword',
    json: {
      name: 'Longsword',
      type: 'M',
      weaponCategory: 'martial',
      dmg1: '1d8',
      dmg2: '1d10',
      dmgType: 'S',
      property: ['V'],
      mastery: ['Sap|XPHB']
    }
  });
  assert.equal(longsword?.kind, 'weapon');
  if (longsword?.kind === 'weapon') {
    assert.equal(longsword.category, 'martial');
    assert.equal(longsword.ranged, false);
    assert.equal(longsword.damage, '1d8');
    assert.equal(longsword.versatile, '1d10');
    assert.deepEqual(longsword.properties, ['v']);
  }

  const nonCombat = importBaseItem({
    id: 'baseitem|backpack|xphb',
    name: 'Backpack',
    json: { name: 'Backpack', type: 'G' }
  });
  assert.equal(nonCombat, undefined);
});

test('imports multiclass requirements, feat progression, subclass level, and pact progression', () => {
  const fighter = importClass({
    id: 'class|fighter|xphb',
    name: 'Fighter',
    edition: '2024',
    json: {
      name: 'Fighter',
      source: 'XPHB',
      hd: { number: 1, faces: 10 },
      proficiency: ['str', 'con'],
      subclassTitle: 'Fighter Subclass',
      multiclassing: { requirements: { or: [{ str: 13, dex: 13 }] } },
      featProgression: [{ name: 'Feat', category: ['G'], progression: { '4': 1, '6': 1, '8': 1 } }],
      classFeatures: [
        'Fighting Style|Fighter|XPHB|1',
        { classFeature: 'Fighter Subclass|Fighter|XPHB|3', gainSubclassFeature: true }
      ]
    }
  });
  assert.deepEqual(fighter.multiclassRequirements, { or: [{ str: 13, dex: 13 }] });
  assert.deepEqual(fighter.featProgression, [4, 6, 8]);
  assert.equal(fighter.subclassLevel, 3);
  assert.equal(fighter.subclassTitle, 'Fighter Subclass');

  const warlock = importClass({
    id: 'class|warlock|phb',
    name: 'Warlock',
    edition: '2014',
    json: {
      name: 'Warlock',
      source: 'PHB',
      hd: { number: 1, faces: 8 },
      proficiency: ['wis', 'cha'],
      casterProgression: 'pact',
      spellcastingAbility: 'cha',
      cantripProgression: [2, 2, 2],
      spellsKnownProgression: [2, 3, 4],
      multiclassing: { requirements: { cha: 13 } },
      classTableGroups: [
        {
          colLabels: ['Spell Slots', 'Slot Level'],
          rows: [
            [1, '1st'],
            [2, '1st'],
            [2, '2nd']
          ]
        }
      ],
      classFeatures: ['Ability Score Improvement|Warlock|PHB|4']
    }
  });
  assert.deepEqual(warlock.multiclassRequirements, { all: { cha: 13 } });
  assert.deepEqual(warlock.spellsKnown, [2, 3, 4]);
  assert.deepEqual(warlock.featProgression, [4]);
  assert.deepEqual(warlock.pactProgression, [
    { slots: 1, level: 1 },
    { slots: 2, level: 1 },
    { slots: 2, level: 2 }
  ]);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
