import assert from 'node:assert/strict';
import fs from 'node:fs';
import { derive } from '../src/lib/engine/derive';
import type { EngineCharacter, EngineContent } from '../src/lib/engine/types';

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

const fixturePath = new URL('./fixtures/golden-slice1.json', import.meta.url);
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as {
  content: EngineContent;
  cases: { name: string; character: EngineCharacter; expect: Record<string, any> }[];
};

const byId = (id: string) => fixture.cases.find((c) => c.character.id === id)!.character;

test('golden: Fighter 1 (2024) stats and AC breakdown parts', () => {
  const view = derive(byId('golden-fighter-1-2024'), fixture.content);
  assert.equal(view.prof.value, 2);
  assert.equal(view.saves.str.value, 5);
  assert.equal(view.saves.con.value, 4);
  assert.equal(view.initiative.value, 1);
  assert.equal(view.ac.value, 19);
  assert.equal(view.hp.max.value, 12);
  assert.equal(view.speed.walk.value, 30);
  assert.equal(view.skills.athletics.stat.value, 5);
  assert.equal(view.attacks.length, 1);
  assert.equal(view.attacks[0].toHit.value, 5); // STR +3 + prof +2
  assert.equal(view.attacks[0].damageBonus.value, 3); // STR +3
  // Check breakdown parts contain chain mail 16, shield 2, defense 1
  const deltas = view.ac.parts.map((p) => `${p.label}:${p.delta}`);
  assert.ok(deltas.some((d) => /chain mail/i.test(d) && d.endsWith(':16')), `expected Chain Mail 16 in ${deltas.join(', ')}`);
  assert.ok(deltas.some((d) => /shield/i.test(d) && d.endsWith(':2')), `expected Shield 2 in ${deltas.join(', ')}`);
  assert.ok(deltas.some((d) => /defense/i.test(d) && d.endsWith(':1')), `expected Defense 1 in ${deltas.join(', ')}`);
});

test('golden: Wizard 5 (2014) spellcasting, slots, and average HP', () => {
  const view = derive(byId('golden-wizard-5-2014'), fixture.content);
  assert.equal(view.prof.value, 3);
  assert.equal(view.hp.max.value, 32);
  assert.equal(view.spellcasting.casterLevel, 5);
  assert.deepEqual(view.spellcasting.slots, [4, 3, 2]);
  const wiz = view.spellcasting.byClass[0];
  assert.equal(wiz.dc.value, 14);
  assert.equal(wiz.attack.value, 6);
  assert.equal(wiz.cantrips.value, 4);
  assert.equal(wiz.prepared.value, 8);
});

test('golden: Wizard 3 / Cleric 2 (2014 multiclass) combined slots', () => {
  const view = derive(byId('golden-wiz3-clr2-2014'), fixture.content);
  assert.equal(view.prof.value, 3);
  assert.equal(view.spellcasting.casterLevel, 5);
  assert.deepEqual(view.spellcasting.slots, [4, 3, 2]);
  assert.equal(view.spellcasting.byClass.length, 2);
});

test('golden: Barbarian 3 (2014) Unarmored Defense and Rage', () => {
  const view = derive(byId('golden-barb-3-2014'), fixture.content);
  assert.equal(view.prof.value, 2);
  assert.equal(view.ac.value, 15);
  assert.equal(view.scales.rage_damage, 2);
  assert.equal(view.scales.rages, 3);
  const rage = view.resources.find((r) => r.id === 'rage');
  assert.ok(rage);
  assert.equal(rage!.max.value, 3);
  // While raging, greataxe damage bonus is STR (+3) + Rage (+2) = +5
  const axe = view.attacks[0];
  assert.equal(axe.damageBonus.value, 5);
});

test('golden: Rogue 5 (2024) Sneak Attack 3d6 scale value and expertise', () => {
  const view = derive(byId('golden-rogue-5-2024'), fixture.content);
  assert.equal(view.prof.value, 3);
  assert.equal(view.scales.sneak_attack, '3d6');
  assert.equal(view.skills.stealth.rank, 'expertise');
  assert.equal(view.skills.stealth.stat.value, 9); // DEX +3 + 2 * prof +6
});

test('manual override replaces any stat and marks it overridden', () => {
  const base = structuredClone(byId('golden-fighter-1-2024'));
  base.overrides = {
    ac: { value: 22, note: 'DM boon' },
    initiative: { value: 7 },
    'save.str': { value: 9 },
    'hp.max': { value: 20 }
  };
  const view = derive(base, fixture.content);
  assert.equal(view.ac.value, 22);
  assert.equal(view.ac.overridden, true);
  assert.equal(view.ac.overrideNote, 'DM boon');
  assert.equal(view.initiative.value, 7);
  assert.equal(view.initiative.overridden, true);
  assert.equal(view.saves.str.value, 9);
  assert.equal(view.saves.str.overridden, true);
  assert.equal(view.hp.max.value, 20);
  assert.equal(view.hp.max.overridden, true);
  assert.equal(view.stats.ac.value, 22);
  assert.equal(view.stats.ac.overridden, true);
});

test('bonus stacking shares a stack key (largest wins); archery applies to ranged', () => {
  const archer = structuredClone(byId('golden-fighter-1-2024'));
  archer.build.feats.push(
    { feat: { name: 'Archery', ref: 'feat|archery|xphb' }, from: 'class' },
    { feat: { name: 'Alert', ref: 'feat|alert|xphb' }, from: 'background' }
  );
  archer.build.equipment.push({
    item: 'baseitem|longbow|xphb',
    name: 'Longbow',
    quantity: 1,
    equipped: true
  });
  // Add a second Defense effect with same stack key via content clone
  const content: EngineContent = structuredClone(fixture.content);
  content.sources['feat|defense-dup'] = {
    id: 'feat|defense-dup',
    label: 'Defense Copy',
    kind: 'feat',
    effects: [{ t: 'bonus', stat: 'ac', value: 1, stack: 'fighting-style-defense', label: 'Defense Copy' }]
  };
  archer.build.feats.push({ feat: { name: 'Defense Copy', ref: 'feat|defense-dup' }, from: 'other' });

  const view = derive(archer, content);
  assert.equal(view.ac.value, 19); // duplicate stack key applies once
  assert.equal(view.initiative.value, 3); // DEX +1 + Alert (prof +2)
  const bow = view.attacks.find((a) => a.name === 'Longbow')!;
  assert.equal(bow.toHit.value, 5); // DEX +1 + prof +2 + Archery +2
});

test('bad expression in one effect records error on that stat instead of crashing', () => {
  const content: EngineContent = structuredClone(fixture.content);
  content.sources['feat|broken'] = {
    id: 'feat|broken',
    label: 'Broken',
    kind: 'feat',
    effects: [{ t: 'bonus', stat: 'initiative', value: 'missing.ref + 1', label: 'Broken' }]
  };
  const ch = structuredClone(byId('golden-fighter-1-2024'));
  ch.build.feats.push({ feat: { name: 'Broken', ref: 'feat|broken' }, from: 'other' });
  const view = derive(ch, content);
  assert.equal(view.ac.value, 19); // rest of sheet intact
  assert.ok(view.initiative.error, 'expected initiative error');
  assert.ok(view.errors.some((e) => /missing\.ref/i.test(e)));
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
