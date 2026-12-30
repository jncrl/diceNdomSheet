import { db, getMeta, setMeta } from '../db';
import { DEFAULT_THEME_ID, getBuiltinThemes, isBuiltinThemeId } from './builtin';
import { parseThemeJson, validateTheme, type Theme } from './schema';

const DEVICE_THEME_KEY = 'theme:device';
const charThemeKey = (charId: string) => `theme:char:${charId}`;
const charLayoutKey = (charId: string) => `layout:char:${charId}`;

/** All available themes: built-ins first, then custom themes stored in IndexedDB. */
export async function listAllThemes(): Promise<Theme[]> {
  const custom = await db.themes.toArray();
  const builtins = getBuiltinThemes();
  const builtinIds = new Set(builtins.map((t) => t.id));
  const filtered = custom.filter((t) => !builtinIds.has(t.id)).sort((a, b) => a.name.localeCompare(b.name));
  return [...builtins, ...filtered];
}

export async function listCustomThemes(): Promise<Theme[]> {
  const custom = await db.themes.toArray();
  return custom.filter((t) => !isBuiltinThemeId(t.id)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveCustomTheme(raw: unknown): Promise<{ ok: true; theme: Theme } | { ok: false; errors: string[] }> {
  const errors = validateTheme(raw);
  if (errors.length) return { ok: false, errors };
  const theme = raw as Theme;
  if (isBuiltinThemeId(theme.id)) {
    return { ok: false, errors: [`Theme id "${theme.id}" conflicts with a built-in theme. Rename its id before importing.`] };
  }
  await db.themes.put(theme);
  return { ok: true, theme };
}

export async function importCustomThemeJson(text: string): Promise<{ ok: true; theme: Theme } | { ok: false; errors: string[] }> {
  const parsed = parseThemeJson(text);
  if (!parsed.ok) return parsed;
  return saveCustomTheme(parsed.theme);
}

export async function deleteCustomTheme(id: string): Promise<void> {
  if (isBuiltinThemeId(id)) return;
  await db.themes.delete(id);
  const device = await getMeta<string>(DEVICE_THEME_KEY);
  if (device === id) await setMeta(DEVICE_THEME_KEY, DEFAULT_THEME_ID);
}

export async function getDeviceThemeId(): Promise<string> {
  return (await getMeta<string>(DEVICE_THEME_KEY)) ?? DEFAULT_THEME_ID;
}

export async function setDeviceThemeId(id: string): Promise<void> {
  await setMeta(DEVICE_THEME_KEY, id);
}

export async function getCharacterThemeOverride(charId: string): Promise<string | undefined> {
  return getMeta<string>(charThemeKey(charId));
}

export async function setCharacterThemeOverride(charId: string, themeId: string | undefined): Promise<void> {
  if (!themeId) await db.meta.delete(charThemeKey(charId));
  else await setMeta(charThemeKey(charId), themeId);
}

/** Resolves effective theme: per-character override -> device default -> built-in default. */
export async function resolveEffectiveTheme(charId?: string): Promise<{ theme: Theme; overrideId?: string; deviceId: string; all: Theme[] }> {
  const all = await listAllThemes();
  const deviceId = await getDeviceThemeId();
  const overrideId = charId ? await getCharacterThemeOverride(charId) : undefined;
  const pick = (id: string | undefined) => (id ? all.find((t) => t.id === id) : undefined);
  const theme = pick(overrideId) ?? pick(deviceId) ?? all[0];
  return { theme, overrideId, deviceId, all };
}

export async function getCharacterLayoutId(charId: string): Promise<string | undefined> {
  return getMeta<string>(charLayoutKey(charId));
}

export async function setCharacterLayoutId(charId: string, layoutId: string): Promise<void> {
  await setMeta(charLayoutKey(charId), layoutId);
}
