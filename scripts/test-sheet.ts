import assert from 'node:assert/strict';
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
  type PlayState
} from '../src/lib/sheet/actions';
import {
  areasToCss,
  getBuiltinLayouts,
  getLayoutPreset,
  tierColumnCount,
  validateLayoutPreset
} from '../src/lib/sheet/layouts';
import type { SheetView } from '../src/lib/engine/types';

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

const baseState = (): PlayState => ({
  hp: { current: 20, temp: 5 },
  hitDiceUsed: { d10: 0 },
  slotsUsed: { 1: 1 },
  pactSlotsUsed: 1,
  resourcesUsed: { second_wind: 1, rage: 2 },
  toggles: {},
  conditions: [],
  deathSaves: { successes: 0, failures: 0 },
  exhaustion: 1,
  inspiration: false,
  currency: { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 }
});

test('all built-in layout presets pass schema validation', () => {
  const layouts = getBuiltinLayouts();
  assert.ok(layouts.length >= 2);
  for (const preset of layouts) {
    assert.deepEqual(validateLayoutPreset(preset), [], `layout ${preset.id} invalid`);
  }
  const classic = getLayoutPreset('classic');
  assert.equal(tierColumnCount(classic.tiers.wide), 3);
  assert.equal(tierColumnCount(classic.tiers.medium), 2);
  assert.equal(tierColumnCount(classic.tiers.narrow), 1);
  assert.equal(classic.tiers.narrow.sticky, 'combat');
  assert.match(areasToCss(classic.tiers.wide), /"id id id"/);
});

test('layout validator rejects missing panels, ragged rows, and unknown panel ids', () => {
  assert.ok(validateLayoutPreset(null).length > 0);
  const bad = {
    schema: 1,
    id: 'bad',
    name: 'Bad',
    tiers: {
      wide: { min: 960, areas: ['id bogus', 'combat'] },
      medium: { min: 640, areas: ['id'] },
      narrow: { min: 0, areas: ['id'] }
    }
  };
  const errs = validateLayoutPreset(bad);
  assert.ok(errs.some((e) => /unknown panel "bogus"/i.test(e)));
  assert.ok(errs.some((e) => /columns/i.test(e)));
  assert.ok(errs.some((e) => /missing panel/i.test(e)));
});

test('damage absorbs temp HP before current HP; healing caps at max', () => {
  const s = baseState();
  const hit1 = adjustHp(s, -3, 30);
  assert.deepEqual(hit1.hp, { current: 20, temp: 2 });
  const hit2 = adjustHp(s, -9, 30);
  assert.deepEqual(hit2.hp, { current: 16, temp: 0 });
  const overkill = adjustHp(s, -99, 30);
  assert.deepEqual(overkill.hp, { current: 0, temp: 0 });
  const healed = adjustHp({ ...s, hp: { current: 25, temp: 0 } }, 10, 30);
  assert.deepEqual(healed.hp, { current: 30, temp: 0 });
  assert.equal(setTempHp(s, -4).hp.temp, 0);
});

test('slots, resources, toggles, conditions, death saves, exhaustion, inspiration, and currency clamp cleanly', () => {
  let s = baseState();
  s = setSlotUsed(s, 1, 9, 4);
  assert.equal(s.slotsUsed[1], 4);
  s = setPactSlotsUsed(s, -2, 2);
  assert.equal(s.pactSlotsUsed, 0);
  s = setResourceUsed(s, 'rage', 5, 3);
  assert.equal(s.resourcesUsed.rage, 3);
  s = setToggle(s, 'raging', true);
  assert.equal(s.toggles.raging, true);
  s = toggleCondition(s, 'Prone');
  assert.deepEqual(s.conditions, ['Prone']);
  s = toggleCondition(s, 'prone');
  assert.deepEqual(s.conditions, []);
  s = setDeathSave(s, 'failures', 5);
  assert.equal(s.deathSaves.failures, 3);
  s = setExhaustion(s, 8);
  assert.equal(s.exhaustion, 6);
  s = toggleInspiration(s);
  assert.equal(s.inspiration, true);
  s = setCurrency(s, 'gp', -3);
  assert.equal(s.currency.gp, 0);
});

test('applyShortRest and applyLongRest delegate to progression engine cleanly', () => {
  const view = {
    ruleset: '2024',
    hp: { max: { value: 30, parts: [] }, current: 20, temp: 5 },
    hitDice: [{ die: 'd10', faces: 10, total: 3, used: 0, remaining: 3 }],
    resources: [
      { id: 'second_wind', label: 'Second Wind', max: { value: 1, parts: [] }, used: 1, recover: 'short', source: 'x' },
      { id: 'rage', label: 'Rage', max: { value: 3, parts: [] }, used: 2, recover: 'long', source: 'x' }
    ]
  } as SheetView;

  const afterShort = applyShortRest(baseState(), view, [{ die: 'd10', count: 1, healed: 7 }]);
  assert.equal(afterShort.resourcesUsed.second_wind, 0);
  assert.equal(afterShort.resourcesUsed.rage, 2);
  assert.equal(afterShort.pactSlotsUsed, 0);
  assert.equal(afterShort.hp.current, 27);
  assert.equal(afterShort.hitDiceUsed.d10, 1);

  const afterLong = applyLongRest(afterShort, view);
  assert.deepEqual(afterLong.hp, { current: 30, temp: 0 });
  assert.deepEqual(afterLong.slotsUsed, {});
  assert.equal(afterLong.resourcesUsed.rage, 0);
  assert.equal(afterLong.hitDiceUsed.d10, 0);
  assert.equal(afterLong.exhaustion, 0);
});

test('setStatOverride and clearStatOverride update overrides immutably', () => {
  const o1 = setStatOverride({}, 'ac', 21, ' Shield of Faith ');
  assert.deepEqual(o1, { ac: { value: 21, note: 'Shield of Faith' } });
  const o2 = setStatOverride(o1, 'initiative', 6, '  ');
  assert.deepEqual(o2.initiative, { value: 6 });
  const o3 = clearStatOverride(o2, 'ac');
  assert.equal('ac' in o3, false);
  assert.equal('ac' in o2, true);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
