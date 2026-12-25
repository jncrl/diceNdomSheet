import slice1Pack2014 from '../../../content/effects/2014/slice1.json';
import slice1Pack2024 from '../../../content/effects/2024/slice1.json';
import type { EffectPack, EffectSource, RulesetId, SourceKind } from '../../engine/types';
import { assertValidEffectPack } from '../validate';

const RAW_BUILTIN_PACKS: unknown[] = [slice1Pack2014, slice1Pack2024];

let cachedPacks: EffectPack[] | undefined;

export function loadBuiltinPacks(): EffectPack[] {
  if (!cachedPacks) {
    cachedPacks = RAW_BUILTIN_PACKS.map((raw) => assertValidEffectPack(raw));
  }
  return cachedPacks;
}

function inferKind(ref: string): SourceKind {
  const prefix = ref.split('|')[0]?.toLowerCase();
  switch (prefix) {
    case 'race':
    case 'species':
      return 'species';
    case 'subrace':
    case 'subspecies':
      return 'subspecies';
    case 'background':
      return 'background';
    case 'class':
    case 'classfeature':
      return 'class';
    case 'subclass':
    case 'subclassfeature':
      return 'subclass';
    case 'feat':
      return 'feat';
    case 'item':
    case 'baseitem':
      return 'item';
    case 'condition':
      return 'condition';
    default:
      return 'class';
  }
}

function labelFromRef(ref: string): string {
  const raw = ref.split('|')[1] ?? ref;
  return raw.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Flattens validated packs for a ruleset into lowercase-keyed EffectSource records. */
export function packsToSources(packs: EffectPack[], ruleset: RulesetId): Record<string, EffectSource> {
  const sources: Record<string, EffectSource> = {};
  for (const pack of packs) {
    if (pack.ruleset !== ruleset) continue;
    for (const [ref, entry] of Object.entries(pack.entries)) {
      const key = ref.toLowerCase();
      sources[key] = {
        id: key,
        label: labelFromRef(ref),
        kind: inferKind(ref),
        effects: entry.effects
      };
    }
  }
  return sources;
}
