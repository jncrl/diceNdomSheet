import type { Effect, EffectSource } from '../../engine/types';
import type { EntityLike } from './class';

function extractFixedBooleanKeys(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const obj of list) {
    if (!obj || typeof obj !== 'object') continue;
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v === true && k !== 'choose' && k !== 'anyStandard' && k !== 'any') {
        out.push(k.toLowerCase());
      }
    }
  }
  return out;
}

export function importSpecies(entity: EntityLike): EffectSource {
  const j = entity.json;
  const effects: Effect[] = [];

  if (typeof j.speed === 'number') {
    effects.push({ t: 'grant', kind: 'speed', key: 'walk', value: j.speed });
  } else if (j.speed && typeof j.speed === 'object') {
    for (const [kind, val] of Object.entries(j.speed as Record<string, unknown>)) {
      if (typeof val === 'number' && val > 0) {
        effects.push({ t: 'grant', kind: 'speed', key: kind.toLowerCase(), value: val });
      }
    }
  }

  if (typeof j.darkvision === 'number' && j.darkvision > 0) {
    effects.push({ t: 'grant', kind: 'sense', key: 'darkvision', value: j.darkvision });
  }

  if (Array.isArray(j.resist)) {
    for (const r of j.resist) {
      if (typeof r === 'string') effects.push({ t: 'grant', kind: 'resist', key: r.toLowerCase() });
    }
  }

  for (const lang of extractFixedBooleanKeys(j.languageProficiencies)) {
    effects.push({ t: 'prof', kind: 'language', key: lang });
  }

  return {
    id: entity.id,
    label: j.name ?? entity.name,
    kind: 'species',
    effects
  };
}
