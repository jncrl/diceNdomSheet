import { BUILTIN_FONTS, type Theme, type ThemeFont } from './schema';

// Pure CSS custom property mapping for themes. Applies only --sheet-* tokens;
// app chrome keeps its own global tokens untouched.

function resolveFontStack(font: ThemeFont): string {
  if (typeof font === 'string') return BUILTIN_FONTS[font];
  return `"${font.family}", ${BUILTIN_FONTS['builtin:humanist']}`;
}

export function themeToCssVars(theme: Theme): Record<string, string> {
  const pad = theme.shape.density === 'compact' ? '8px' : '12px';
  const gap = theme.shape.density === 'compact' ? '8px' : '12px';
  const vars: Record<string, string> = {
    '--sheet-paper': theme.tokens.paper,
    '--sheet-surface': theme.tokens.paper,
    '--sheet-ink': theme.tokens.ink,
    '--sheet-accent': theme.tokens.accent,
    '--sheet-line': theme.tokens.line,
    '--sheet-muted': theme.tokens.muted,
    '--sheet-font-display': resolveFontStack(theme.fonts.display),
    '--sheet-font-body': resolveFontStack(theme.fonts.body),
    '--sheet-font-mono': resolveFontStack(theme.fonts.mono),
    '--sheet-radius': `${theme.shape.radius}px`,
    '--sheet-border': `${theme.shape.border}px`,
    '--sheet-pad': pad,
    '--sheet-gap': gap,
    '--sheet-bg-color': theme.background.color,
    '--sheet-bg-opacity': String(theme.background.opacity)
  };
  if (theme.background.image) {
    vars['--sheet-bg-image'] = `url("${theme.background.image}")`;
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

/** Applies --sheet-* CSS variables directly to a DOM root element. */
export function applyThemeToElement(el: HTMLElement, theme: Theme): void {
  const vars = themeToCssVars(theme);
  for (const [key, val] of Object.entries(vars)) {
    el.style.setProperty(key, val);
  }
  if (!theme.background.image) {
    el.style.removeProperty('--sheet-bg-image');
  }
  el.dataset.themeMode = theme.mode;
  el.dataset.themeFrame = theme.panel.frame;
  el.dataset.themeTitle = theme.panel.title;
  el.dataset.themeDensity = theme.shape.density;
}
