import { applyThemeToDocument } from './apply';
import { DEFAULT_THEME_ID, getBuiltinTheme, getBuiltinThemes } from './builtin';
import type { Theme } from './schema';
import {
  resolveEffectiveTheme,
  setCharacterThemeOverride,
  setDeviceThemeId
} from './store';

// App-wide reactive theme state and override lifecycle controller.
// Applies the effective theme (open character override -> device default -> built-in default)
// to document.documentElement so navigation, Browse, Characters, Compare, Settings, dialogs, and sheet all restyle.

export const themeState = $state({
  theme: getBuiltinTheme(DEFAULT_THEME_ID) as Theme,
  all: getBuiltinThemes() as Theme[],
  deviceId: DEFAULT_THEME_ID as string,
  overrideId: undefined as string | undefined,
  activeCharId: undefined as string | undefined
});

let latestReq = 0;

/** Loads and applies the effective theme for the given active character (or device default if undefined). */
export async function syncAppTheme(charId?: string): Promise<Theme> {
  const reqId = ++latestReq;
  themeState.activeCharId = charId;
  const res = await resolveEffectiveTheme(charId);
  if (reqId !== latestReq) return themeState.theme;
  themeState.all = res.all;
  themeState.deviceId = res.deviceId;
  themeState.overrideId = res.overrideId;
  themeState.theme = res.theme;
  applyThemeToDocument(res.theme);
  return res.theme;
}

/** Updates the device default theme and immediately applies it app-wide (unless an open character overrides it). */
export async function changeDeviceTheme(id: string): Promise<void> {
  await setDeviceThemeId(id);
  await syncAppTheme(themeState.activeCharId);
}

/** Updates a character's whole-app theme override and immediately re-applies if that character is currently open. */
export async function changeCharacterThemeOverride(charId: string, themeId: string | undefined): Promise<void> {
  await setCharacterThemeOverride(charId, themeId);
  if (themeState.activeCharId === charId) {
    await syncAppTheme(charId);
  }
}

/** Reloads custom/built-in themes and re-applies the active theme (after import/delete). */
export async function refreshAppThemes(): Promise<void> {
  await syncAppTheme(themeState.activeCharId);
}
