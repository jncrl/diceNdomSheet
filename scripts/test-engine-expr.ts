import assert from 'node:assert/strict';
import {
  ExprError,
  collectRefs,
  evalExpr,
  evalExprSource,
  parseExpr,
  validateExpr
} from '../src/lib/engine/expr';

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

const ctx = (vars: Record<string, number | string>) => (ref: string) => vars[ref];

test('evaluates integer literals and basic arithmetic with precedence', () => {
  assert.equal(evalExprSource('42', ctx({})), 42);
  assert.equal(evalExprSource('1 + 2 * 3', ctx({})), 7);
  assert.equal(evalExprSource('(1 + 2) * 3', ctx({})), 9);
  assert.equal(evalExprSource('10 - 3 - 2', ctx({})), 5);
  assert.equal(evalExprSource('7 / 2', ctx({})), 3); // integer division
  assert.equal(evalExprSource('-5 + 8', ctx({})), 3);
  assert.equal(evalExprSource('--4', ctx({})), 4);
  assert.equal(evalExprSource('-(2 + 3)', ctx({})), -5);
});

test('handles strings and dice literals as text', () => {
  assert.equal(evalExprSource('"2d6"', ctx({})), '2d6');
  assert.equal(evalExprSource("'3d8'", ctx({})), '3d8');
  assert.equal(evalExprSource('2d6', ctx({})), '2d6');
  assert.equal(evalExprSource('scale.sneak_attack', ctx({ 'scale.sneak_attack': '3d6' })), '3d6');
});

test('resolves dotted references and collects them from the AST', () => {
  const ast = parseExpr('8 + prof + mod.int + class.wizard.level + scale.rage_damage + res.rage.max');
  assert.deepEqual(collectRefs(ast), [
    'prof',
    'mod.int',
    'class.wizard.level',
    'scale.rage_damage',
    'res.rage.max'
  ]);
  const val = evalExpr(
    ast,
    ctx({
      prof: 3,
      'mod.int': 3,
      'class.wizard.level': 5,
      'scale.rage_damage': 2,
      'res.rage.max': 3
    })
  );
  assert.equal(val, 24);
});

test('evaluates comparisons and ternary expressions', () => {
  assert.equal(evalExprSource('level >= 5 ? 3 : 2', ctx({ level: 5 })), 3);
  assert.equal(evalExprSource('level >= 5 ? 3 : 2', ctx({ level: 4 })), 2);
  assert.equal(evalExprSource('level < 5 ? 1 : level < 11 ? 2 : 3', ctx({ level: 12 })), 3);
  assert.equal(evalExprSource('a == b ? 1 : 0', ctx({ a: 2, b: 2 })), 1);
  assert.equal(evalExprSource('a != b ? 1 : 0', ctx({ a: 2, b: 3 })), 1);
  assert.equal(evalExprSource('a > 2 ? 10 : 20', ctx({ a: 2 })), 20);
  assert.equal(evalExprSource('a <= 2 ? 10 : 20', ctx({ a: 2 })), 10);
});

test('evaluates whitelisted functions', () => {
  assert.equal(evalExprSource('floor(5 / 2)', ctx({})), 2);
  assert.equal(evalExprSource('floor((13 - 10) / 2)', ctx({})), 1);
  assert.equal(evalExprSource('ceil(5 / 2)', ctx({})), 2); // 5/2 is integer div = 2
  assert.equal(evalExprSource('min(2, mod.dex)', ctx({ 'mod.dex': 4 })), 2);
  assert.equal(evalExprSource('min(2, mod.dex, 5)', ctx({ 'mod.dex': 1 })), 1);
  assert.equal(evalExprSource('max(1, level + mod.int)', ctx({ level: 1, 'mod.int': -2 })), 1);
  assert.equal(evalExprSource('half(5)', ctx({})), 2);
  assert.equal(evalExprSource('half(6)', ctx({})), 3);
  assert.equal(evalExprSource('third(7)', ctx({})), 2);
  assert.equal(evalExprSource('third(9)', ctx({})), 3);
});

test('rejects unknown functions, syntax errors, and bad arity with clear messages', () => {
  assert.throws(() => parseExpr('eval("1+1")'), (e) => e instanceof ExprError && /unknown function/i.test(e.message));
  assert.throws(() => parseExpr('1 + * 2'), (e) => e instanceof ExprError);
  assert.throws(() => parseExpr('(1 + 2'), (e) => e instanceof ExprError && /expected '\)'/i.test(e.message));
  assert.throws(() => parseExpr('floor()'), (e) => e instanceof ExprError && /expects 1 argument/i.test(e.message));
  assert.throws(() => parseExpr('floor(1, 2)'), (e) => e instanceof ExprError && /expects 1 argument/i.test(e.message));
  assert.throws(() => parseExpr('min()'), (e) => e instanceof ExprError && /at least 1 argument/i.test(e.message));
  assert.throws(() => parseExpr('level >= 5 ? 1'), (e) => e instanceof ExprError && /expected ':'/i.test(e.message));
  assert.throws(() => parseExpr(''), (e) => e instanceof ExprError);
  assert.throws(() => parseExpr('"unterminated'), (e) => e instanceof ExprError);
  assert.throws(() => parseExpr('1 + 2 junk'), (e) => e instanceof ExprError);
});

test('validates unknown identifiers at load time', () => {
  const known = new Set(['prof', 'level', 'mod.dex']);
  assert.deepEqual(validateExpr('prof + mod.dex', (r) => known.has(r)), { ok: true, ast: parseExpr('prof + mod.dex') });
  const bad = validateExpr('prof + bogus.stat', (r) => known.has(r));
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.error, /unknown identifier.*bogus\.stat/i);
});

test('runtime errors report division by zero and missing identifiers clearly', () => {
  assert.throws(() => evalExprSource('10 / 0', ctx({})), (e) => e instanceof ExprError && /division by zero/i.test(e.message));
  assert.throws(() => evalExprSource('missing.var + 1', ctx({})), (e) => e instanceof ExprError && /missing\.var/i.test(e.message));
  assert.throws(() => evalExprSource('"2d6" + 1', ctx({})), (e) => e instanceof ExprError && /number/i.test(e.message));
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
