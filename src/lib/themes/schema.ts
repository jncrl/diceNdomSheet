// Pure theme schema, safety validator, and JSON import/export helpers.
// Imports nothing from engine, Svelte, or Dexie.

export const THEME_SCHEMA_VERSION = 1;
export const MAX_EMBEDDED_FONT_BYTES = 300 * 1024;
export const MAX_EMBEDDED_FONTS = 2;
export const MAX_BG_IMAGE_BYTES = 1024 * 1024;

export const BUILTIN_FONTS = {
  'builtin:serif-display': '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
  'builtin:serif': 'Georgia, "Times New Roman", Times, serif',
  'builtin:humanist': '"Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Roboto, sans-serif',
  'builtin:sans': 'system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif',
  'builtin:mono': 'ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace'
} as const;

export type BuiltinFontKey = keyof typeof BUILTIN_FONTS;

export interface EmbeddedFont {
  family: string;
  dataUrl: string; // data:font/woff2;base64,...
}

export type ThemeFont = BuiltinFontKey | EmbeddedFont;

export interface ThemeTokens {
  paper: string;
  ink: string;
  accent: string;
  line: string;
  muted: string;
}

export interface ThemeShape {
  radius: number; // 0..32 px
  border: number; // 0..6 px
  density: 'compact' | 'comfortable';
}

export interface ThemeBackground {
  color: string;
  image: string | null;
  opacity: number; // 0..1
}

export interface ThemePanel {
  frame: 'plain' | 'ornate' | 'ruled' | 'sharp';
  title: 'upper' | 'small-caps-rule' | 'plain';
}

export interface Theme {
  schema: 1;
  id: string;
  name: string;
  author: string;
  mode: 'light' | 'dark';
  tokens: ThemeTokens;
  fonts: {
    display: ThemeFont;
    body: ThemeFont;
    mono: ThemeFont;
  };
  shape: ThemeShape;
  background: ThemeBackground;
  panel: ThemePanel;
  layout: string;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const FONT_FAMILY_RE = /^[a-zA-Z0-9 _-]{1,48}$/;
const WOFF2_DATA_URL_RE = /^data:font\/woff2;base64,([A-Za-z0-9+/=]+)$/;
const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
const TOKEN_KEYS: readonly (keyof ThemeTokens)[] = ['paper', 'ink', 'accent', 'line', 'muted'];
const FONT_SLOTS = ['display', 'body', 'mono'] as const;
const PANEL_FRAMES = new Set(['plain', 'ornate', 'ruled', 'sharp']);
const PANEL_TITLES = new Set(['upper', 'small-caps-rule', 'plain']);

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function base64DecodedBytes(b64: string): number {
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

function validateFont(font: unknown, slot: string, errors: string[]): boolean {
  if (typeof font === 'string') {
    if (Object.prototype.hasOwnProperty.call(BUILTIN_FONTS, font)) return false;
    errors.push(`fonts.${slot}: must be a built-in font key or embedded woff2 font object (got "${font}")`);
    return false;
  }
  if (!isObject(font)) {
    errors.push(`fonts.${slot}: must be a built-in font key or embedded font object`);
    return false;
  }
  if (typeof font.family !== 'string' || !FONT_FAMILY_RE.test(font.family)) {
    errors.push(`fonts.${slot}.family: must be 1-48 alphanumeric, space, dash, or underscore characters`);
  }
  if (typeof font.dataUrl !== 'string') {
    errors.push(`fonts.${slot}.dataUrl: must be a base64 woff2 data URL`);
  } else {
    const m = WOFF2_DATA_URL_RE.exec(font.dataUrl);
    if (!m) {
      errors.push(`fonts.${slot}.dataUrl: must be a data:font/woff2;base64,... URL (external URLs and other formats disallowed)`);
    } else if (base64DecodedBytes(m[1]) > MAX_EMBEDDED_FONT_BYTES) {
      errors.push(`fonts.${slot}.dataUrl: exceeds ${Math.round(MAX_EMBEDDED_FONT_BYTES / 1024)} KB limit`);
    }
  }
  return true;
}

/** Validates a theme JSON object strictly. Returns human-readable errors (empty = safe & valid). */
export function validateTheme(raw: unknown): string[] {
  if (!isObject(raw)) return ['Theme must be a JSON object'];
  const errors: string[] = [];

  if (raw.schema !== THEME_SCHEMA_VERSION) {
    errors.push(`Unsupported theme schema: ${String(raw.schema)} (expected ${THEME_SCHEMA_VERSION})`);
  }
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) {
    errors.push('id must be a non-empty slug (letters, digits, dashes, underscores; max 64 chars)');
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    errors.push('name must be a non-empty string');
  }
  if (typeof raw.author !== 'string' || !raw.author.trim()) {
    errors.push('author must be a non-empty string');
  }
  if (raw.mode !== 'light' && raw.mode !== 'dark') {
    errors.push('mode must be "light" or "dark"');
  }

  if (!isObject(raw.tokens)) {
    errors.push('tokens must be an object');
  } else {
    for (const key of TOKEN_KEYS) {
      if (!isValidHexColor(raw.tokens[key])) {
        errors.push(`tokens.${key} must be a strict hex color (e.g. #14110f)`);
      }
    }
  }

  if (!isObject(raw.fonts)) {
    errors.push('fonts must be an object');
  } else {
    let embeddedCount = 0;
    for (const slot of FONT_SLOTS) {
      if (validateFont(raw.fonts[slot], slot, errors)) embeddedCount++;
    }
    if (embeddedCount > MAX_EMBEDDED_FONTS) {
      errors.push(`At most ${MAX_EMBEDDED_FONTS} embedded fonts are allowed per theme (got ${embeddedCount})`);
    }
  }

  if (!isObject(raw.shape)) {
    errors.push('shape must be an object');
  } else {
    if (typeof raw.shape.radius !== 'number' || !Number.isFinite(raw.shape.radius) || raw.shape.radius < 0 || raw.shape.radius > 32) {
      errors.push('shape.radius must be a number from 0 to 32');
    }
    if (typeof raw.shape.border !== 'number' || !Number.isFinite(raw.shape.border) || raw.shape.border < 0 || raw.shape.border > 6) {
      errors.push('shape.border must be a number from 0 to 6');
    }
    if (raw.shape.density !== 'compact' && raw.shape.density !== 'comfortable') {
      errors.push('shape.density must be "compact" or "comfortable"');
    }
  }

  if (!isObject(raw.background)) {
    errors.push('background must be an object');
  } else {
    if (!isValidHexColor(raw.background.color)) {
      errors.push('background.color must be a strict hex color');
    }
    if (raw.background.image !== null) {
      if (typeof raw.background.image !== 'string') {
        errors.push('background.image must be null or a PNG/JPEG/WebP data URL');
      } else if (/^data:image\/svg/i.test(raw.background.image)) {
        errors.push('background.image: SVG images are disallowed in themes');
      } else {
        const m = SAFE_IMAGE_DATA_URL_RE.exec(raw.background.image);
        if (!m) {
          errors.push('background.image must be a base64 PNG, JPEG, or WebP data URL (external URLs disallowed)');
        } else if (base64DecodedBytes(m[2]) > MAX_BG_IMAGE_BYTES) {
          errors.push(`background.image exceeds ${Math.round(MAX_BG_IMAGE_BYTES / 1024)} KB limit`);
        }
      }
    }
    if (typeof raw.background.opacity !== 'number' || !Number.isFinite(raw.background.opacity) || raw.background.opacity < 0 || raw.background.opacity > 1) {
      errors.push('background.opacity must be a number from 0 to 1');
    }
  }

  if (!isObject(raw.panel)) {
    errors.push('panel must be an object');
  } else {
    if (typeof raw.panel.frame !== 'string' || !PANEL_FRAMES.has(raw.panel.frame)) {
      errors.push('panel.frame must be "plain", "ornate", "ruled", or "sharp"');
    }
    if (typeof raw.panel.title !== 'string' || !PANEL_TITLES.has(raw.panel.title)) {
      errors.push('panel.title must be "upper", "small-caps-rule", or "plain"');
    }
  }

  if (typeof raw.layout !== 'string' || !ID_RE.test(raw.layout)) {
    errors.push('layout must be a non-empty layout preset id');
  }

  return errors;
}

export function assertValidTheme(raw: unknown): Theme {
  const errors = validateTheme(raw);
  if (errors.length) throw new Error(`Invalid theme:\n${errors.join('\n')}`);
  return raw as Theme;
}

export function parseThemeJson(text: string): { ok: true; theme: Theme } | { ok: false; errors: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Theme file is not valid JSON.'] };
  }
  const errors = validateTheme(parsed);
  if (errors.length) return { ok: false, errors };
  return { ok: true, theme: parsed as Theme };
}

export function exportThemeJson(theme: Theme): string {
  return JSON.stringify(theme, null, 2);
}

export function themeFileName(theme: Pick<Theme, 'id'>): string {
  return `${theme.id.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}.tome-theme.json`;
}
