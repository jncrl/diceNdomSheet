import type { Edition } from '../edition';
import type { EntityMeta } from '../search';
import { byName, pickableOptions } from './options';

// Species rules over the book-data catalog. Pure functions: no database, no Svelte.
//
// 2014 books list a species (`race`) plus optional variants (`subrace`) as separate entries.
// A subrace id ends with its parent species: `subrace|drow|phb|elf|phb` belongs to `race|elf|phb`.
// 2024 species have no subrace entries; their lineages live inside the species text.

/** Species for a ruleset, core books first, then alphabetical. */
export const speciesOptions = (list: EntityMeta[], ruleset: Edition): EntityMeta[] => pickableOptions(list, 'race', ruleset);

/**
 * Id of the species a variant belongs to, or null if the id is not a variant id. A variant is either
 * a 2014 subrace entry (`subrace|drow|phb|elf|phb`) or a lineage built into the species entry
 * (`race|elf|xphb::Elf; Drow Lineage`, see lineageRef).
 */
export function baseSpeciesId(subspeciesId: string): string | null {
  const lineageAt = subspeciesId.indexOf('::');
  if (lineageAt > 0) {
    const base = subspeciesId.slice(0, lineageAt);
    return base.startsWith('race|') ? base : null;
  }
  const [type, , , race, raceSource] = subspeciesId.split('|');
  return type === 'subrace' && race && raceSource ? `race|${race}|${raceSource}` : null;
}

export const isLineageRef = (ref: string) => ref.includes('::');

export const isSubspeciesOf = (subspeciesId: string, speciesId: string) => baseSpeciesId(subspeciesId) === speciesId;

export const subspeciesOptions = (list: EntityMeta[], speciesId: string): EntityMeta[] =>
  list.filter((m) => m.type === 'subrace' && isSubspeciesOf(m.id, speciesId)).sort(byName);

// ---- Lineages ------------------------------------------------------------------------------
//
// 2024 species (and a few 2014 ones) carry their lineages, ancestries or legacies inside the species
// entry as `_versions`: each replaces one trait and may change darkvision, resistances and so on.
// A version is either a plain entry (`name: "Elf; Drow Lineage"`) or an abstract template with
// implementations (Dragonborn: `"Dragonborn ({{color}})"` once per colour).

export interface Lineage {
  key: string; // the version's full name, unique within the species
  label: string; // what to show, e.g. `Drow Lineage`
  trait?: unknown; // the book entry this lineage swaps in, when the book gives one
}

type Json = Record<string, any>;

/** The ref stored on a character for a lineage of a species. */
export const lineageRef = (speciesId: string, key: string) => `${speciesId}::${key}`;

const lastPart = (s: string) => s.split(';').pop()!.trim();

const fill = <T,>(value: T, vars: Record<string, unknown>): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars[k] ?? '')));

/** The trait a version swaps in: the replacement entry of a `replaceArr` change to `entries`. */
function replacementTrait(mod: unknown): unknown {
  const changes = (mod as Json | undefined)?.entries;
  for (const change of Array.isArray(changes) ? changes : changes ? [changes] : []) {
    if (change?.mode !== 'replaceArr') continue;
    const items = Array.isArray(change.items) ? change.items : [change.items];
    const entry = items.find((x: unknown) => typeof x === 'object' && x !== null && 'entries' in (x as object));
    if (entry) return entry;
  }
  return undefined;
}

export function lineageOptions(json: Json): Lineage[] {
  const out: Lineage[] = [];
  for (const v of Array.isArray(json._versions) ? json._versions : []) {
    if (typeof v?.name === 'string') {
      out.push({ key: v.name, label: lastPart(v.name), trait: replacementTrait(v._mod) });
    } else if (v?._abstract && Array.isArray(v._implementations)) {
      for (const impl of v._implementations) {
        const vars = (impl?._variables ?? {}) as Record<string, unknown>;
        const name = String(fill(v._abstract.name ?? '', vars));
        if (!name) continue;
        const inner = name.match(/\(([^)]*)\)\s*$/)?.[1];
        out.push({ key: name, label: inner ? lastPart(inner) : name, trait: replacementTrait(fill(v._abstract._mod, vars)) });
      }
    }
  }
  return out;
}
