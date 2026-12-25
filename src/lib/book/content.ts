import { db } from '../db';
import {
  importBackground,
  importBaseItem,
  importClass,
  importSpecies
} from '../content/importers';
import { loadBuiltinPacks, packsToSources } from '../content/packs/registry';
import type { EngineContent, RulesetId } from '../engine/types';
import type { Entity } from '../pipeline';

/** Pure builder turning synced book entities + validated effect packs into EngineContent. */
export function buildEngineContent(entities: Entity[], ruleset: RulesetId): EngineContent {
  const sources = packsToSources(loadBuiltinPacks(), ruleset);
  const classes: EngineContent['classes'] = {};
  const items: EngineContent['items'] = {};

  for (const e of entities) {
    const key = e.id.toLowerCase();
    if (e.type === 'class') {
      classes[key] = importClass(e);
    } else if (e.type === 'race') {
      sources[key] ??= importSpecies(e);
    } else if (e.type === 'background') {
      sources[key] ??= importBackground(e);
    } else if (e.type === 'baseitem') {
      const def = importBaseItem(e);
      if (def) items[key] = def;
    }
  }

  return { sources, classes, items };
}

/** Loads EngineContent from IndexedDB. Components call this instead of touching Dexie directly. */
export async function loadEngineContent(ruleset: RulesetId): Promise<EngineContent> {
  const relevant = await db.entities
    .where('type')
    .anyOf(['class', 'race', 'background', 'baseitem'])
    .toArray();
  return buildEngineContent(relevant, ruleset);
}
