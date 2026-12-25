import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateEffectPack } from '../src/lib/content/validate';
import { loadBuiltinPacks, packsToSources } from '../src/lib/content/packs/registry';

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

test('all built-in Slice 1 effect packs parse and validate cleanly', () => {
  const packs = loadBuiltinPacks();
  assert.ok(packs.length >= 2, 'expected 2014 and 2024 packs');
  for (const pack of packs) {
    const errors = validateEffectPack(pack);
    assert.deepEqual(errors, [], `pack ${pack.pack} (${pack.ruleset}) failed validation: ${errors.join('; ')}`);
  }
});

test('packsToSources produces lowercase-keyed EffectSource entries', () => {
  const packs = loadBuiltinPacks();
  const sources2024 = packsToSources(packs, '2024');
  assert.ok(sources2024['feat|defense|xphb']);
  assert.ok(sources2024['feat|alert|xphb']);
  assert.ok(sources2024['feat|archery|xphb']);
  assert.ok(sources2024['classfeature|rage|xphb|barbarian|xphb|1']);
  const sources2014 = packsToSources(packs, '2014');
  assert.ok(sources2014['classfeature|unarmored defense|phb|barbarian|phb|1']);
  assert.ok(sources2014['classfeature|rage|phb|barbarian|phb|1']);
});

test('rejects an effect with an unknown stat key with a clear message', () => {
  const errors = validateEffectPack({
    schema: 1,
    ruleset: '2024',
    pack: 'bad-stat',
    entries: {
      'feat|test|xphb': {
        coverage: 'full',
        effects: [{ t: 'bonus', stat: 'nonsense.stat', value: 1 }]
      }
    }
  });
  assert.ok(errors.length > 0);
  assert.match(errors[0], /unknown stat.*nonsense\.stat/i);
});

test('rejects an effect with a bad expression or unknown identifier', () => {
  const badSyntax = validateEffectPack({
    schema: 1,
    ruleset: '2024',
    pack: 'bad-syntax',
    entries: {
      'feat|test|xphb': {
        coverage: 'full',
        effects: [{ t: 'bonus', stat: 'ac', value: '1 + * 2' }]
      }
    }
  });
  assert.ok(badSyntax.length > 0);
  assert.match(badSyntax[0], /invalid expression/i);

  const badRef = validateEffectPack({
    schema: 1,
    ruleset: '2024',
    pack: 'bad-ref',
    entries: {
      'feat|test|xphb': {
        coverage: 'full',
        effects: [{ t: 'bonus', stat: 'initiative', value: 'bogus.value + 1' }]
      }
    }
  });
  assert.ok(badRef.length > 0);
  assert.match(badRef[0], /unknown identifier.*bogus\.value/i);
});

test('rejects malformed pack envelope safely without crashing', () => {
  assert.ok(validateEffectPack(null).length > 0);
  assert.ok(validateEffectPack({ schema: 2, ruleset: '2024', pack: 'x', entries: {} }).length > 0);
  assert.ok(validateEffectPack({ schema: 1, ruleset: '2020', pack: 'x', entries: {} }).length > 0);
  // Confirm JSON files on disk have valid JSON and schema 1
  for (const rel of ['../src/content/effects/2014/slice1.json', '../src/content/effects/2024/slice1.json']) {
    const raw = JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), 'utf8'));
    assert.deepEqual(validateEffectPack(raw), []);
  }
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
