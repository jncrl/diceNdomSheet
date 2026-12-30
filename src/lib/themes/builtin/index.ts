import arcaneRaw from './arcane.json';
import classicParchmentRaw from './classic-parchment.json';
import darkFantasyRaw from './dark-fantasy.json';
import minimalistRaw from './minimalist.json';
import { assertValidTheme, type Theme } from '../schema';

export const DEFAULT_THEME_ID = 'classic-parchment';

let cachedThemes: Theme[] | undefined;

export function getBuiltinThemes(): Theme[] {
  if (!cachedThemes) {
    cachedThemes = [
      assertValidTheme(classicParchmentRaw),
      assertValidTheme(darkFantasyRaw),
      assertValidTheme(minimalistRaw),
      assertValidTheme(arcaneRaw)
    ];
  }
  return cachedThemes;
}

export function isBuiltinThemeId(id: string): boolean {
  return getBuiltinThemes().some((t) => t.id === id);
}

export function getBuiltinTheme(id: string | undefined): Theme {
  const all = getBuiltinThemes();
  return all.find((t) => t.id === id) ?? all[0];
}
