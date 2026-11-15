import { migrateCharacter, validateCharacter, type Character } from './model';

// Backup and restore of characters as JSON. Pure functions: no Svelte, no database, no file access.
//
// The backup has its own format version, separate from the database version in db.ts and from
// each character's schemaVersion. Characters inside a backup are upgraded with migrateCharacter on
// import, so backups made by older versions of the app stay readable.

export const BACKUP_FORMAT = 'tome-sheet-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  exportedAt: string; // ISO timestamp
  characters: Character[];
}

export const createBackup = (characters: Character[], now = new Date()): Backup => ({
  format: BACKUP_FORMAT,
  formatVersion: BACKUP_FORMAT_VERSION,
  exportedAt: now.toISOString(),
  characters
});

export const backupToText = (backup: Backup) => JSON.stringify(backup, null, 2);

const day = (now: Date) => now.toISOString().slice(0, 10);
export const backupFileName = (now = new Date()) => `tome-sheet-backup-${day(now)}.json`;
export const characterFileName = (c: Pick<Character, 'details'>, now = new Date()) =>
  `${c.details.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'character'}-${day(now)}.tome-sheet.json`;

export type ParsedBackup = { ok: true; exportedAt: string; characters: unknown[] } | { ok: false; error: string };

/** Reads backup text. Only the envelope is checked here; each character is checked by planImport. */
export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false, error: 'This file is not a Tome Sheet backup.' };
  const b = data as Record<string, unknown>;
  if (b.format !== BACKUP_FORMAT) return { ok: false, error: 'This file is not a Tome Sheet backup.' };
  if (!Number.isInteger(b.formatVersion) || (b.formatVersion as number) < 1) return { ok: false, error: 'The backup has no valid format version.' };
  if ((b.formatVersion as number) > BACKUP_FORMAT_VERSION) return { ok: false, error: 'This backup was made by a newer version of the app. Update the app and try again.' };
  if (!Array.isArray(b.characters)) return { ok: false, error: 'The backup has no list of characters.' };
  return { ok: true, exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '', characters: b.characters };
}

// ---- Import plan ---------------------------------------------------------------------------

export interface ImportItem {
  character: Character;
  status: 'new' | 'duplicate'; // duplicate: a character with this id is already saved
  existing?: { name: string; updatedAt: string };
  fileIsNewer?: boolean; // for duplicates: the backup's copy was edited more recently
}

export interface InvalidItem {
  position: number; // 1-based place in the file
  name?: string;
  errors: string[];
}

export interface ImportPlan {
  exportedAt: string;
  items: ImportItem[];
  invalid: InvalidItem[];
}

export type DuplicatePolicy = 'copy' | 'replace' | 'skip';

type Saved = Pick<Character, 'id' | 'updatedAt'> & { details: Pick<Character['details'], 'name'> };

const nameOf = (raw: unknown) => {
  const name = (raw as { details?: { name?: unknown } } | null)?.details?.name;
  return typeof name === 'string' ? name : undefined;
};

/** Upgrades, validates and sorts each character in a backup into new, duplicate or unusable. */
export function planImport(rawCharacters: unknown[], saved: Saved[], exportedAt = ''): ImportPlan {
  const byId = new Map(saved.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const items: ImportItem[] = [];
  const invalid: InvalidItem[] = [];

  rawCharacters.forEach((raw, i) => {
    const migrated = migrateCharacter(raw);
    const errors = validateCharacter(migrated);
    const character = migrated as Character;
    if (errors.length) return void invalid.push({ position: i + 1, name: nameOf(raw), errors });
    if (seen.has(character.id)) return void invalid.push({ position: i + 1, name: nameOf(raw), errors: ['The same character id appears twice in this file.'] });
    seen.add(character.id);

    const existing = byId.get(character.id);
    if (!existing) items.push({ character, status: 'new' });
    else
      items.push({
        character,
        status: 'duplicate',
        existing: { name: existing.details.name, updatedAt: existing.updatedAt },
        fileIsNewer: Date.parse(character.updatedAt) > Date.parse(existing.updatedAt)
      });
  });
  return { exportedAt, items, invalid };
}

/**
 * What to write for a plan. New characters are always imported. For duplicates: `copy` keeps both
 * (the imported one gets a new id and "(imported)" on its name), `replace` overwrites the saved
 * character with the backup's, `skip` leaves the saved one alone.
 */
export function applyPlan(plan: ImportPlan, policy: DuplicatePolicy, newId: () => string, now = new Date()): { write: Character[]; skipped: number } {
  const write: Character[] = [];
  let skipped = 0;
  for (const item of plan.items) {
    if (item.status === 'new') write.push(item.character);
    else if (policy === 'replace') write.push(item.character);
    else if (policy === 'skip') skipped++;
    else write.push({ ...item.character, id: newId(), details: { ...item.character.details, name: `${item.character.details.name} (imported)` }, updatedAt: now.toISOString() });
  }
  return { write, skipped };
}
