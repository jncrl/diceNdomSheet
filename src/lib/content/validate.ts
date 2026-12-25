import { validateExpr } from '../engine/expr';
import { ABILITIES, isValidStatKey, type EffectPack } from '../engine/types';

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const ABILITY_SET = new Set<string>(ABILITIES);
const COVERAGES = new Set(['full', 'partial', 'prose']);
const PROF_KINDS = new Set(['skill', 'save', 'tool', 'weapon', 'armor', 'language']);
const GRANT_KINDS = new Set(['speed', 'sense', 'resist', 'immune', 'vuln', 'adv', 'dis']);
const RECOVER_KINDS = new Set(['short', 'long', 'dawn', 'manual']);
const ACTION_KINDS = new Set(['action', 'bonus', 'reaction', 'free']);
const CHOICE_KINDS = new Set(['feat', 'skill', 'tool', 'language', 'spell', 'feature', 'asi']);
const EFFECT_TYPES = new Set([
  'bonus',
  'set',
  'acFormula',
  'prof',
  'grant',
  'attack',
  'resource',
  'action',
  'spells',
  'choice',
  'note'
]);

/** Validates whether an expression reference matches a known engine variable namespace. */
export function isKnownExprRef(ref: string): boolean {
  if (ref === 'prof' || ref === 'level') return true;
  if (ref.startsWith('ability.') && ABILITY_SET.has(ref.slice(8))) return true;
  if (ref.startsWith('mod.') && ABILITY_SET.has(ref.slice(4))) return true;
  if (/^class\.[a-z0-9_]+\.level$/.test(ref)) return true;
  if (/^scale\.[a-z0-9_]+(\.[a-z0-9_]+)?$/.test(ref)) return true;
  if (/^res\.[a-z0-9_]+\.max$/.test(ref)) return true;
  return false;
}

function checkExpr(value: unknown, where: string, errors: string[]): void {
  if (typeof value !== 'string' && typeof value !== 'number') {
    errors.push(`${where}: expression must be a string or number`);
    return;
  }
  const res = validateExpr(value, isKnownExprRef);
  if (!res.ok) {
    errors.push(`${where}: invalid expression — ${res.error}`);
  }
}

function checkCond(cond: unknown, where: string, errors: string[]): void {
  if (!isObject(cond)) {
    errors.push(`${where}: condition must be an object`);
    return;
  }
  if ('all' in cond) {
    if (!Array.isArray(cond.all)) errors.push(`${where}.all must be an array`);
    else cond.all.forEach((c, i) => checkCond(c, `${where}.all[${i}]`, errors));
  } else if ('any' in cond) {
    if (!Array.isArray(cond.any)) errors.push(`${where}.any must be an array`);
    else cond.any.forEach((c, i) => checkCond(c, `${where}.any[${i}]`, errors));
  } else if ('not' in cond) {
    checkCond(cond.not, `${where}.not`, errors);
  } else if ('armor' in cond) {
    if (!['none', 'light', 'medium', 'heavy', 'any'].includes(String(cond.armor))) {
      errors.push(`${where}.armor must be none, light, medium, heavy, or any`);
    }
  } else if ('shield' in cond) {
    if (typeof cond.shield !== 'boolean') errors.push(`${where}.shield must be a boolean`);
  } else if ('class' in cond) {
    if (typeof cond.class !== 'string' || !cond.class) errors.push(`${where}.class must be a non-empty string`);
  } else if ('toggle' in cond) {
    if (typeof cond.toggle !== 'string' || !cond.toggle) errors.push(`${where}.toggle must be a non-empty string`);
  } else if ('weapon' in cond) {
    if (!isObject(cond.weapon)) errors.push(`${where}.weapon must be an object`);
  } else {
    errors.push(`${where}: unrecognized condition shape`);
  }
}

export function validateEffect(effect: unknown, where: string): string[] {
  const errors: string[] = [];
  if (!isObject(effect)) return [`${where}: effect must be an object`];
  const t = effect.t;
  if (typeof t !== 'string' || !EFFECT_TYPES.has(t)) {
    return [`${where}: unknown effect type "${String(t)}"`];
  }
  if (effect.needs !== undefined) checkCond(effect.needs, `${where}.needs`, errors);

  switch (t) {
    case 'bonus':
      if (typeof effect.stat !== 'string' || !isValidStatKey(effect.stat)) {
        errors.push(`${where}: unknown stat "${String(effect.stat)}"`);
      }
      checkExpr(effect.value, `${where}.value`, errors);
      break;
    case 'set':
      if (typeof effect.stat !== 'string' || !isValidStatKey(effect.stat)) {
        errors.push(`${where}: unknown stat "${String(effect.stat)}"`);
      }
      if (effect.mode !== 'max' && effect.mode !== 'force') {
        errors.push(`${where}.mode must be "max" or "force"`);
      }
      checkExpr(effect.value, `${where}.value`, errors);
      break;
    case 'acFormula':
      if (typeof effect.label !== 'string' || !effect.label) errors.push(`${where}.label must be a non-empty string`);
      checkExpr(effect.base, `${where}.base`, errors);
      if (!Array.isArray(effect.adds) || !effect.adds.every((a) => typeof a === 'string' && ABILITY_SET.has(a))) {
        errors.push(`${where}.adds must be an array of abilities`);
      }
      break;
    case 'prof':
      if (typeof effect.kind !== 'string' || !PROF_KINDS.has(effect.kind)) errors.push(`${where}.kind is invalid`);
      if (typeof effect.key !== 'string' || !effect.key) errors.push(`${where}.key must be a non-empty string`);
      break;
    case 'grant':
      if (typeof effect.kind !== 'string' || !GRANT_KINDS.has(effect.kind)) errors.push(`${where}.kind is invalid`);
      if (typeof effect.key !== 'string' || !effect.key) errors.push(`${where}.key must be a non-empty string`);
      if (effect.value !== undefined) checkExpr(effect.value, `${where}.value`, errors);
      break;
    case 'attack':
      checkCond(effect.applies, `${where}.applies`, errors);
      if (effect.bonus !== undefined) checkExpr(effect.bonus, `${where}.bonus`, errors);
      if (effect.damage !== undefined) checkExpr(effect.damage, `${where}.damage`, errors);
      break;
    case 'resource':
      if (typeof effect.id !== 'string' || !effect.id) errors.push(`${where}.id must be a non-empty string`);
      if (typeof effect.label !== 'string' || !effect.label) errors.push(`${where}.label must be a non-empty string`);
      checkExpr(effect.max, `${where}.max`, errors);
      if (typeof effect.recover !== 'string' || !RECOVER_KINDS.has(effect.recover)) errors.push(`${where}.recover is invalid`);
      break;
    case 'action':
      if (typeof effect.name !== 'string' || !effect.name) errors.push(`${where}.name must be a non-empty string`);
      if (typeof effect.kind !== 'string' || !ACTION_KINDS.has(effect.kind)) errors.push(`${where}.kind is invalid`);
      break;
    case 'spells':
      if (!['known', 'always-prepared', 'innate'].includes(String(effect.mode))) errors.push(`${where}.mode is invalid`);
      if (!Array.isArray(effect.refs) || !effect.refs.every((r) => typeof r === 'string')) errors.push(`${where}.refs must be strings`);
      break;
    case 'choice':
      if (typeof effect.id !== 'string' || !effect.id) errors.push(`${where}.id must be a non-empty string`);
      if (typeof effect.label !== 'string' || !effect.label) errors.push(`${where}.label must be a non-empty string`);
      if (typeof effect.kind !== 'string' || !CHOICE_KINDS.has(effect.kind)) errors.push(`${where}.kind is invalid`);
      checkExpr(effect.count, `${where}.count`, errors);
      if (!Array.isArray(effect.from)) errors.push(`${where}.from must be an array`);
      break;
    case 'note':
      if (typeof effect.text !== 'string') errors.push(`${where}.text must be a string`);
      break;
  }

  return errors;
}

/** Validates an effect pack JSON object and returns human-readable errors (empty = valid). */
export function validateEffectPack(raw: unknown): string[] {
  if (!isObject(raw)) return ['Effect pack must be an object'];
  const errors: string[] = [];

  if (raw.schema !== 1) errors.push(`Unsupported pack schema version: ${String(raw.schema)} (expected 1)`);
  if (raw.ruleset !== '2014' && raw.ruleset !== '2024') errors.push(`Invalid ruleset: ${String(raw.ruleset)} (expected "2014" or "2024")`);
  if (typeof raw.pack !== 'string' || !raw.pack.trim()) errors.push('pack must be a non-empty string');
  if (!isObject(raw.entries)) {
    errors.push('entries must be an object');
    return errors;
  }

  for (const [entryId, entry] of Object.entries(raw.entries)) {
    const loc = `entries["${entryId}"]`;
    if (!isObject(entry)) {
      errors.push(`${loc}: entry must be an object`);
      continue;
    }
    if (typeof entry.coverage !== 'string' || !COVERAGES.has(entry.coverage)) {
      errors.push(`${loc}.coverage must be "full", "partial", or "prose"`);
    }
    if (!Array.isArray(entry.effects)) {
      errors.push(`${loc}.effects must be an array`);
      continue;
    }
    entry.effects.forEach((ef, i) => {
      errors.push(...validateEffect(ef, `${loc}.effects[${i}]`));
    });
  }

  return errors;
}

export function assertValidEffectPack(raw: unknown): EffectPack {
  const errors = validateEffectPack(raw);
  if (errors.length > 0) throw new Error(`Invalid effect pack:\n${errors.join('\n')}`);
  return raw as EffectPack;
}
