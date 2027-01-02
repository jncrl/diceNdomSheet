import { BUILTIN_FONTS, type Theme, type ThemeFont } from './schema';

// Pure CSS custom property mapping for whole-app themes.
// Sets both --sheet-* (backward-compatible sheet tokens) and app-wide --color-* / --font-*
// semantic tokens so navigation, Browse, Characters, Compare, Settings, dialogs, and sheet all restyle.

function resolveFontStack(font: ThemeFont): string {
  if (typeof font === 'string') return BUILTIN_FONTS[font];
  return `"${font.family}", ${BUILTIN_FONTS['builtin:humanist']}`;
}

function parseHexRgb(hex: string): [number, number, number] {
  let clean = hex.replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    clean = clean
      .slice(0, 3)
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16)
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two hex colors (1..21). */
export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Picks high-contrast foreground text color for solid accent buttons/badges. */
export function pickOnAccent(accentHex: string): '#ffffff' | '#0b1417' {
  return contrastRatio('#ffffff', accentHex) >= contrastRatio('#0b1417', accentHex)
    ? '#ffffff'
    : '#0b1417';
}

export function themeToCssVars(theme: Theme): Record<string, string> {
  const pad = theme.shape.density === 'compact' ? '8px' : '12px';
  const gap = theme.shape.density === 'compact' ? '8px' : '12px';
  const displayFont = resolveFontStack(theme.fonts.display);
  const bodyFont = resolveFontStack(theme.fonts.body);
  const monoFont = resolveFontStack(theme.fonts.mono);
  const onAccent = pickOnAccent(theme.tokens.accent);
  const danger = theme.mode === 'dark' ? '#e07a6a' : '#b3412f';

  const vars: Record<string, string> = {
    // Sheet tokens (preserved for full backward compatibility)
    '--sheet-paper': theme.tokens.paper,
    '--sheet-surface': theme.tokens.paper,
    '--sheet-ink': theme.tokens.ink,
    '--sheet-accent': theme.tokens.accent,
    '--sheet-line': theme.tokens.line,
    '--sheet-muted': theme.tokens.muted,
    '--sheet-font-display': displayFont,
    '--sheet-font-body': bodyFont,
    '--sheet-font-mono': monoFont,
    '--sheet-radius': `${theme.shape.radius}px`,
    '--sheet-border': `${theme.shape.border}px`,
    '--sheet-pad': pad,
    '--sheet-gap': gap,
    '--sheet-bg-color': theme.background.color,
    '--sheet-bg-opacity': String(theme.background.opacity),

    // App-wide semantic tokens (tokens.css)
    '--color-background': theme.background.color,
    '--color-surface': theme.tokens.paper,
    '--color-border': theme.tokens.line,
    '--color-text': theme.tokens.ink,
    '--color-text-muted': theme.tokens.muted,
    '--color-accent': theme.tokens.accent,
    '--color-accent-strong': theme.tokens.accent,
    '--color-danger': danger,
    '--color-on-accent': onAccent,
    '--font-display': displayFont,
    '--font-body': bodyFont,
    '--font-mono': monoFont
  };

  if (theme.background.image) {
    vars['--sheet-bg-image'] = `url("${theme.background.image}")`;
    vars['--app-bg-image'] = `url("${theme.background.image}")`;
  }
  return vars;
}

export function themeToStyleString(theme: Theme): string {
  return Object.entries(themeToCssVars(theme))
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
}

/** Collects any embedded @font-face rules required by a validated theme. */
export function themeEmbeddedFontFaces(theme: Theme): string[] {
  const seen = new Set<string>();
  const rules: string[] = [];
  for (const font of [theme.fonts.display, theme.fonts.body, theme.fonts.mono]) {
    if (typeof font === 'object' && !seen.has(font.family)) {
      seen.add(font.family);
      rules.push(`@font-face { font-family: "${font.family}"; src: url("${font.dataUrl}") format("woff2"); font-display: swap; }`);
    }
  }
  return rules;
}

/** Applies --sheet-* and app-wide --color-* / --font-* variables to a root element. */
export function applyThemeToElement(el: HTMLElement, theme: Theme): void {
  const vars = themeToCssVars(theme);
  for (const [key, val] of Object.entries(vars)) {
    el.style.setProperty(key, val);
  }
  if (!theme.background.image) {
    el.style.removeProperty('--sheet-bg-image');
    el.style.removeProperty('--app-bg-image');
  }
  el.style.colorScheme = theme.mode;
  el.dataset.themeId = theme.id;
  el.dataset.themeMode = theme.mode;
  el.dataset.themeFrame = theme.panel.frame;
  el.dataset.themeTitle = theme.panel.title;
  el.dataset.themeDensity = theme.shape.density;
}

/** Applies a theme to the document root (entire app), status bar meta color, and embedded fonts. */
export function applyThemeToDocument(theme: Theme): void {
  if (typeof document === 'undefined') return;
  applyThemeToElement(document.documentElement, theme);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.background.color);

  const existing = document.head.querySelector('style[data-tome-theme-fonts]');
  const rules = themeEmbeddedFontFaces(theme);
  if (rules.length === 0) {
    existing?.remove();
    return;
  }
  const styleEl = existing ?? document.createElement('style');
  styleEl.setAttribute('data-tome-theme-fonts', theme.id);
  styleEl.textContent = rules.join('\n');
  if (!existing) document.head.appendChild(styleEl);
}
