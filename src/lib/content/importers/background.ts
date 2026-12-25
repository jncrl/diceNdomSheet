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

export function importBackground(entity: EntityLike): EffectSource {
  const j = entity.json;
  const effects: Effect[] = [];

  for (const skill of extractFixedBooleanKeys(j.skillProficiencies)) {
    effects.push({ t: 'prof', kind: 'skill', key: skill });
  }
  for (const tool of extractFixedBooleanKeys(j.toolProficiencies)) {
    effects.push({ t: 'prof', kind: 'tool', key: tool });
  }
  for (const lang of extractFixedBooleanKeys(j.languageProficiencies)) {
    effects.push({ t: 'prof', kind: 'language', key: lang });
  }
  if (Array.isArray(j.feats)) {
    const refs: string[] = [];
    for (const obj of j.feats) {
      if (!obj || typeof obj !== 'object') continue;
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (v === true) refs.push(`feat|${k.toLowerCase()}`);
      }
    }
    if (refs.length > 0) {
      effects.push({
        t: 'choice',
        id: `${entity.id}.origin-feat`,
        label: 'Origin Feat',
        kind: 'feat',
        count: 1,
        from: refs
      });
    }
  }

  return {
    id: entity.id,
    label: j.name ?? entity.name,
    kind: 'background',
    effects
  };
}
