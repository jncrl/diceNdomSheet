import type { DuplicatePolicy, ImportPlan } from './backup';
import type { AbilityScores, BonusSource, Character, Choice, ClassLevel, NewCharacterInput, ScoreBonus } from './model';
import * as service from './service';

// Reactive view of the saved characters for the UI. Operations go through the
// service; this module only keeps the list in sync and holds the last error.

export const roster = $state({
  items: [] as Character[],
  ready: false,
  error: null as string | null
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function loadRoster() {
  try {
    roster.items = await service.listAll();
    roster.error = null;
  } catch (e) {
    roster.error = `Could not load characters: ${message(e)}`;
  } finally {
    roster.ready = true;
  }
}

export async function addCharacter(input: NewCharacterInput): Promise<Character | null> {
  try {
    const created = await service.createCharacter(input);
    await loadRoster();
    return created;
  } catch (e) {
    roster.error = `Could not create character: ${message(e)}`;
    return null;
  }
}

export async function loadCharacter(id: string): Promise<Character | undefined> {
  try {
    return await service.getById(id);
  } catch (e) {
    roster.error = `Could not load character: ${message(e)}`;
    return undefined;
  }
}

export async function setSpecies(id: string, species?: Choice, subspecies?: Choice): Promise<Character | null> {
  try {
    const updated = await service.chooseSpecies(id, species, subspecies);
    await loadRoster();
    return updated;
  } catch (e) {
    roster.error = `Could not save species: ${message(e)}`;
    return null;
  }
}

export async function deleteCharacter(id: string) {
  try {
    await service.removeCharacter(id);
    await loadRoster();
  } catch (e) {
    roster.error = `Could not delete character: ${message(e)}`;
  }
}

export async function setBackground(id: string, background?: Choice): Promise<Character | null> {
  try {
    const updated = await service.chooseBackground(id, background);
    await loadRoster();
    return updated;
  } catch (e) {
    roster.error = `Could not save background: ${message(e)}`;
    return null;
  }
}

export async function setClasses(id: string, classes: ClassLevel[]): Promise<Character | null> {
  try {
    const updated = await service.setClasses(id, classes);
    await loadRoster();
    return updated;
  } catch (e) {
    roster.error = `Could not save class: ${message(e)}`;
    return null;
  }
}

export async function setAbilityScores(id: string, scores: AbilityScores): Promise<Character | null> {
  try {
    const updated = await service.setAbilityScores(id, scores);
    await loadRoster();
    return updated;
  } catch (e) {
    roster.error = `Could not save ability scores: ${message(e)}`;
    return null;
  }
}

export async function setAbilityBonus(id: string, source: BonusSource, bonus?: ScoreBonus): Promise<Character | null> {
  try {
    const updated = await service.setAbilityBonus(id, source, bonus);
    await loadRoster();
    return updated;
  } catch (e) {
    roster.error = `Could not save ability bonus: ${message(e)}`;
    return null;
  }
}

export async function exportBackup(ids?: string[]) {
  try {
    return await service.exportBackup(ids);
  } catch (e) {
    roster.error = `Could not export: ${message(e)}`;
    return null;
  }
}

export async function previewImport(text: string) {
  try {
    return await service.previewImport(text);
  } catch (e) {
    return { ok: false as const, error: `Could not read the file: ${message(e)}` };
  }
}

export async function importCharacters(plan: ImportPlan, policy: DuplicatePolicy) {
  try {
    const result = await service.importCharacters(plan, policy);
    await loadRoster();
    return result;
  } catch (e) {
    roster.error = `Could not import: ${message(e)}`;
    return null;
  }
}

// Sheet edits can arrive faster than a save completes. Running them one after another keeps the
// last edit as the last write.
let queue: Promise<unknown> = Promise.resolve();

export function saveSections(id: string, patch: service.CharacterPatch): Promise<Character | null> {
  const run = async () => {
    try {
      const updated = await service.updateCharacter(id, patch);
      roster.error = null;
      return updated;
    } catch (e) {
      roster.error = `Could not save changes: ${message(e)}`;
      return null;
    }
  };
  const result = queue.then(run);
  queue = result;
  return result;
}
