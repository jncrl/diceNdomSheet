import type { Ability, CasterProgression, ClassDef, ClassFeatureDef, RulesetId, ScaleTable, ScaleValue } from '../../engine/types';

export interface EntityLike {
  id: string;
  name: string;
  edition?: RulesetId;
  json: Record<string, any>;
}

const VALID_ABILITIES = new Set<string>(['str', 'dex', 'con', 'int', 'wis', 'cha']);

function normalizeColName(label: string): string {
  return label
    .replace(/\{@[^}]+\}/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function parseCellValue(cell: unknown): ScaleValue | undefined {
  if (typeof cell === 'number' && Number.isFinite(cell)) return cell;
  if (typeof cell === 'string') {
    const trimmed = cell.trim();
    if (/^[+-]?\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
    return trimmed || undefined;
  }
  if (cell && typeof cell === 'object') {
    const obj = cell as Record<string, any>;
    if (obj.type === 'bonus' && typeof obj.value === 'number') return obj.value;
    if (obj.type === 'dice' && Array.isArray(obj.toRoll) && obj.toRoll.length > 0) {
      return obj.toRoll
        .map((d: any) => `${d.number ?? 1}d${d.faces ?? 6}`)
        .join(' + ');
    }
    if (obj.type === 'cell' && obj.exact !== undefined) return parseCellValue(obj.exact);
  }
  return undefined;
}

/** Converts 5etools classTableGroups rows into named scale tables keyed by level (1..20). */
export function importClassScaleTables(groups: unknown): ScaleTable {
  const tables: ScaleTable = {};
  if (!Array.isArray(groups)) return tables;

  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const g = group as Record<string, any>;
    if (!Array.isArray(g.colLabels) || !Array.isArray(g.rows)) continue;
    // Skip spell slot tables (handled via rowsSpellProgression).
    if (g.rowsSpellProgression && !g.rows.length) continue;

    g.colLabels.forEach((rawLabel: unknown, colIdx: number) => {
      if (typeof rawLabel !== 'string') return;
      const colKey = normalizeColName(rawLabel);
      if (!colKey) return;
      const table: Record<number, ScaleValue> = {};
      g.rows.forEach((row: unknown, rowIdx: number) => {
        if (!Array.isArray(row)) return;
        const val = parseCellValue(row[colIdx]);
        if (val !== undefined) table[rowIdx + 1] = val;
      });
      if (Object.keys(table).length > 0) tables[colKey] = table;
    });
  }
  return tables;
}

/** Translates 5etools preparedSpells strings like "<$level$> + <$int_mod$>" into engine expressions. */
export function translatePreparedFormula(raw: string): string {
  let expr = raw
    .replace(/<\$level\$>/gi, 'level')
    .replace(/<\$(str|dex|con|int|wis|cha)_mod\$>/gi, (_m, ab) => `mod.${ab.toLowerCase()}`)
    .trim();
  // Convert "level / 2" to "half(level)" so rounding is explicit and clean.
  expr = expr.replace(/\blevel\s*\/\s*2\b/gi, 'half(level)');
  if (!/\bmax\s*\(/.test(expr)) expr = `max(1, ${expr})`;
  return expr;
}

function parseProfList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === 'string') {
      // Strip 5etools tags like {@item dagger|phb|daggers} -> dagger
      const cleaned = item.replace(/\{@item ([^|}]+)[^}]*\}/gi, '$1').trim().toLowerCase();
      if (cleaned) out.push(cleaned);
    } else if (item && typeof item === 'object' && typeof (item as any).proficiency === 'string') {
      out.push((item as any).proficiency.trim().toLowerCase());
    }
  }
  return out;
}

function parseFeatureRef(entry: unknown, defaultClass: string, defaultSource: string): ClassFeatureDef | undefined {
  const raw = typeof entry === 'string' ? entry : (entry as any)?.classFeature;
  if (typeof raw !== 'string') return undefined;
  const parts = raw.split('|');
  const name = parts[0]?.trim();
  const className = (parts[1] ?? defaultClass).trim();
  const classSource = (parts[2] ?? defaultSource).trim();
  const level = Number.parseInt(parts[3] ?? '1', 10);
  const featureSource = (parts[4] ?? classSource).trim();
  if (!name || !Number.isInteger(level)) return undefined;
  const ref = `classFeature|${name}|${featureSource}|${className}|${classSource}|${level}`.toLowerCase().replace(/^classfeature\|/, 'classFeature|');
  return { ref, name, level };
}

function parseCasterProgression(raw: unknown): CasterProgression {
  if (raw === 'full' || raw === '1/2' || raw === 'artificer' || raw === '1/3' || raw === 'pact') return raw;
  return 'none';
}

function extractSlotRows(groups: unknown): number[][] | undefined {
  if (!Array.isArray(groups)) return undefined;
  for (const g of groups) {
    if (g && typeof g === 'object' && Array.isArray((g as any).rowsSpellProgression)) {
      const rows = (g as any).rowsSpellProgression as number[][];
      // Trim trailing zeros per row to match MULTICLASS_SLOT_TABLE.
      return rows.map((row) => {
        const copy = [...row];
        while (copy.length > 0 && copy[copy.length - 1] === 0) copy.pop();
        return copy;
      });
    }
  }
  return undefined;
}

function extractMulticlassRequirements(raw: unknown): ClassDef['multiclassRequirements'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, any>;
  const pickScores = (src: Record<string, any>): Partial<Record<Ability, number>> => {
    const out: Partial<Record<Ability, number>> = {};
    for (const [k, v] of Object.entries(src)) {
      if (VALID_ABILITIES.has(k) && typeof v === 'number') out[k as Ability] = v;
    }
    return out;
  };

  if (Array.isArray(obj.or)) {
    const groups = obj.or
      .filter((g: any) => g && typeof g === 'object')
      .map((g: any) => pickScores(g))
      .filter((g: Partial<Record<Ability, number>>) => Object.keys(g).length > 0);
    return groups.length > 0 ? { or: groups } : undefined;
  }

  const all = pickScores(obj);
  return Object.keys(all).length > 0 ? { all } : undefined;
}

function extractFeatProgression(j: Record<string, any>, features: ClassFeatureDef[]): number[] | undefined {
  const levels = new Set<number>();
  if (Array.isArray(j.featProgression)) {
    for (const entry of j.featProgression) {
      if (!entry || typeof entry !== 'object' || typeof entry.progression !== 'object') continue;
      for (const [lvStr, count] of Object.entries(entry.progression as Record<string, unknown>)) {
        const lv = Number.parseInt(lvStr, 10);
        if (Number.isInteger(lv) && typeof count === 'number' && count > 0) levels.add(lv);
      }
    }
  }
  if (levels.size === 0) {
    for (const f of features) {
      if (/^ability score improvement$/i.test(f.name)) levels.add(f.level);
    }
  }
  return levels.size > 0 ? [...levels].sort((a, b) => a - b) : undefined;
}

function extractSubclassLevel(j: Record<string, any>): number | undefined {
  if (!Array.isArray(j.classFeatures)) return undefined;
  for (const f of j.classFeatures) {
    if (f && typeof f === 'object' && f.gainSubclassFeature === true && typeof f.classFeature === 'string') {
      const lv = Number.parseInt(f.classFeature.split('|')[3] ?? '', 10);
      if (Number.isInteger(lv) && lv > 0) return lv;
    }
  }
  return undefined;
}

function extractPactProgression(scaleTables: ScaleTable): ClassDef['pactProgression'] {
  const slotsTable = scaleTables.spell_slots;
  const levelTable = scaleTables.slot_level;
  if (!slotsTable || !levelTable) return undefined;
  const out: { slots: number; level: number }[] = [];
  for (let lv = 1; lv <= 20; lv++) {
    const s = slotsTable[lv];
    const l = levelTable[lv];
    const slots = typeof s === 'number' ? s : Number.parseInt(String(s ?? ''), 10);
    const slotLv = typeof l === 'number' ? l : Number.parseInt(String(l ?? ''), 10);
    if (Number.isInteger(slots) && Number.isInteger(slotLv)) {
      out.push({ slots, level: slotLv });
    }
  }
  return out.length > 0 ? out : undefined;
}

export function importClass(entity: EntityLike): ClassDef {
  const j = entity.json;
  const ruleset: RulesetId = entity.edition ?? (j.edition === 'one' ? '2024' : '2014');
  const hd = typeof j.hd?.faces === 'number' ? j.hd.faces : 8;
  const saves: Ability[] = Array.isArray(j.proficiency)
    ? j.proficiency.filter((a: unknown): a is Ability => typeof a === 'string' && VALID_ABILITIES.has(a))
    : [];

  const sp = j.startingProficiencies ?? {};
  const mc = j.multiclassing?.proficienciesGained ?? {};

  const casterProgression = parseCasterProgression(j.casterProgression);
  const spellcastingAbility =
    typeof j.spellcastingAbility === 'string' && VALID_ABILITIES.has(j.spellcastingAbility)
      ? (j.spellcastingAbility as Ability)
      : undefined;

  const features: ClassFeatureDef[] = [];
  if (Array.isArray(j.classFeatures)) {
    for (const f of j.classFeatures) {
      const parsed = parseFeatureRef(f, j.name ?? entity.name, j.source ?? '');
      if (parsed) features.push(parsed);
    }
  }

  const scaleTables = importClassScaleTables(j.classTableGroups);
  const subclassLevel = extractSubclassLevel(j);
  const featProgression = extractFeatProgression(j, features);
  const multiclassRequirements = extractMulticlassRequirements(j.multiclassing?.requirements);
  const pactProgression = casterProgression === 'pact' ? extractPactProgression(scaleTables) : undefined;

  return {
    ref: entity.id,
    name: j.name ?? entity.name,
    ruleset,
    hd,
    saves,
    armorProficiencies: parseProfList(sp.armor),
    weaponProficiencies: parseProfList(sp.weapons),
    toolProficiencies: parseProfList(sp.tools),
    multiclassArmorProficiencies: mc.armor ? parseProfList(mc.armor) : undefined,
    multiclassWeaponProficiencies: mc.weapons ? parseProfList(mc.weapons) : undefined,
    ...(multiclassRequirements ? { multiclassRequirements } : {}),
    ...(featProgression ? { featProgression } : {}),
    ...(subclassLevel !== undefined ? { subclassLevel } : {}),
    ...(typeof j.subclassTitle === 'string' ? { subclassTitle: j.subclassTitle } : {}),
    casterProgression,
    spellcastingAbility,
    cantripsKnown: Array.isArray(j.cantripProgression) ? [...j.cantripProgression] : undefined,
    spellsKnown: Array.isArray(j.spellsKnownProgression) ? [...j.spellsKnownProgression] : undefined,
    preparedCount: Array.isArray(j.preparedSpellsProgression) ? [...j.preparedSpellsProgression] : undefined,
    preparedFormula:
      typeof j.preparedSpells === 'string' ? translatePreparedFormula(j.preparedSpells) : undefined,
    rowsSpellProgression: extractSlotRows(j.classTableGroups),
    ...(pactProgression ? { pactProgression } : {}),
    scaleTables,
    features
  };
}
