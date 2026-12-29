import { dropBonuses, newCharacter, normalizeCharacter, validateCharacter, type AbilityScores, type BonusSource, type Character, type Choice, type ClassLevel, type NewCharacterInput, type ScoreBonus } from './model';
import { applyPlan, backupToText, createBackup, parseBackup, planImport, type DuplicatePolicy, type ImportPlan } from './backup';
import * as repo from './repository';

// Application operations on characters. UI components call these, never the repository.

export class CharacterError extends Error {}

export type CharacterPatch = Partial<Pick<Character, 'details' | 'choices' | 'equipment' | 'state' | 'overrides' | 'progression'>>;

function assertValid(character: Character) {
  const errors = validateCharacter(character);
  if (errors.length) throw new CharacterError(errors.join('; '));
}

export async function createCharacter(input: NewCharacterInput): Promise<Character> {
  const character = newCharacter(input);
  assertValid(character);
  return repo.saveCharacter(character);
}

/** Replaces whole sections of a character, tidies it (see normalizeCharacter) and bumps `updatedAt`. */
export async function updateCharacter(id: string, patch: CharacterPatch, now = new Date()): Promise<Character> {
  return repo.transact(async () => {
    const current = await repo.getCharacter(id);
    if (!current) throw new CharacterError(`Character ${id} not found`);
    const next = normalizeCharacter({ ...current, ...patch, id: current.id, createdAt: current.createdAt, updatedAt: now.toISOString() });
    assertValid(next);
    return repo.saveCharacter(next);
  });
}

/** Sets the species (and optional 2014 subrace). Changing species clears any earlier subrace. */
export async function chooseSpecies(id: string, species?: Choice, subspecies?: Choice): Promise<Character> {
  return repo.transact(async () => {
    const current = await repo.getCharacter(id);
    if (!current) throw new CharacterError(`Character ${id} not found`);
    const { species: _species, subspecies: _subspecies, abilityBonuses, ...rest } = current.choices;
    const newSubspecies = species && subspecies ? subspecies : undefined;
    // Bonuses that came from a book pick no longer apply once that pick changes.
    const speciesChanged = current.choices.species?.ref !== species?.ref;
    const subspeciesChanged = speciesChanged || current.choices.subspecies?.ref !== newSubspecies?.ref;
    const bonuses = dropBonuses(abilityBonuses, [...(speciesChanged ? (['species'] as const) : []), ...(subspeciesChanged ? (['subspecies'] as const) : [])]);
    const choices = { ...rest, ...(species ? { species } : {}), ...(newSubspecies ? { subspecies: newSubspecies } : {}), ...(bonuses ? { abilityBonuses: bonuses } : {}) };
    return updateCharacter(id, { choices });
  });
}

/** Sets or clears the background. */
export async function chooseBackground(id: string, background?: Choice): Promise<Character> {
  return repo.transact(async () => {
    const current = await repo.getCharacter(id);
    if (!current) throw new CharacterError(`Character ${id} not found`);
    const { background: _background, abilityBonuses, ...rest } = current.choices;
    const bonuses = current.choices.background?.ref !== background?.ref ? dropBonuses(abilityBonuses, ['background']) : abilityBonuses;
    return updateCharacter(id, { choices: { ...rest, ...(background ? { background } : {}), ...(bonuses ? { abilityBonuses: bonuses } : {}) } });
  });
}

/** Replaces the class list (use applyClassChoice / applySubclassChoice to build it). */
export async function setClasses(id: string, classes: ClassLevel[]): Promise<Character> {
  return repo.transact(async () => {
    const current = await repo.getCharacter(id);
    if (!current) throw new CharacterError(`Character ${id} not found`);
    return updateCharacter(id, { choices: { ...current.choices, classes } });
  });
}

/** Replaces the six ability scores. */
export async function setAbilityScores(id: string, abilityScores: AbilityScores): Promise<Character> {
  return repo.transact(async () => {
    const current = await repo.getCharacter(id);
    if (!current) throw new CharacterError(`Character ${id} not found`);
    return updateCharacter(id, { choices: { ...current.choices, abilityScores } });
  });
}

/** Sets (or, with no bonus, clears) the ability bonus from one source. */
export async function setAbilityBonus(id: string, source: BonusSource, bonus?: ScoreBonus): Promise<Character> {
  return repo.transact(async () => {
    const current = await repo.getCharacter(id);
    if (!current) throw new CharacterError(`Character ${id} not found`);
    const bonuses = { ...current.choices.abilityBonuses };
    if (bonus) bonuses[source] = bonus;
    else delete bonuses[source];
    return updateCharacter(id, { choices: { ...current.choices, abilityBonuses: bonuses } });
  });
}

/** The backup file text for the given characters, or all of them. */
export async function exportBackup(ids?: string[]): Promise<{ text: string; count: number }> {
  const all = await repo.listCharacters();
  const chosen = ids ? all.filter((c) => ids.includes(c.id)) : all;
  return { text: backupToText(createBackup(chosen)), count: chosen.length };
}

/** Reads a backup file and works out what importing it would do, without saving anything. */
export async function previewImport(text: string): Promise<{ ok: true; plan: ImportPlan } | { ok: false; error: string }> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  return { ok: true, plan: planImport(parsed.characters, await repo.listCharacters(), parsed.exportedAt) };
}

/** Saves the characters of a plan. All are written together or none are. */
export async function importCharacters(plan: ImportPlan, policy: DuplicatePolicy): Promise<{ imported: number; skipped: number }> {
  const { write, skipped } = applyPlan(plan, policy, () => crypto.randomUUID());
  await repo.saveCharacters(write);
  return { imported: write.length, skipped };
}

export const removeCharacter = (id: string) => repo.deleteCharacter(id);
export const listAll = repo.listCharacters;
export const getById = repo.getCharacter;
