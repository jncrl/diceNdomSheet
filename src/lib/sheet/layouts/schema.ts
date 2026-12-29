// Pure schema and validator for data-driven sheet layout presets (no Svelte, no DOM).

export const PANEL_IDS = [
  'id',
  'combat',
  'abil',
  'saves',
  'skills',
  'attacks',
  'spells',
  'feat',
  'equip',
  'prof',
  'notes'
] as const;

export type PanelId = (typeof PANEL_IDS)[number];

export type TierName = 'wide' | 'medium' | 'narrow';

export interface LayoutTier {
  min: number; // minimum container width in px
  areas: string[]; // CSS grid-template-areas rows
  sticky?: PanelId;
}

export interface LayoutPreset {
  schema: 1;
  id: string;
  name: string;
  tiers: Record<TierName, LayoutTier>;
}

const PANEL_SET = new Set<string>(PANEL_IDS);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validates a layout preset JSON object and returns human-readable errors. */
export function validateLayoutPreset(raw: unknown): string[] {
  if (!isObject(raw)) return ['Layout preset must be an object'];
  const errors: string[] = [];

  if (raw.schema !== 1) errors.push(`Unsupported layout schema: ${String(raw.schema)} (expected 1)`);
  if (typeof raw.id !== 'string' || !raw.id.trim()) errors.push('id must be a non-empty string');
  if (typeof raw.name !== 'string' || !raw.name.trim()) errors.push('name must be a non-empty string');
  if (!isObject(raw.tiers)) {
    errors.push('tiers must be an object');
    return errors;
  }

  for (const tierName of ['wide', 'medium', 'narrow'] as const) {
    const tier = raw.tiers[tierName];
    if (!isObject(tier)) {
      errors.push(`tiers.${tierName} is required`);
      continue;
    }
    if (typeof tier.min !== 'number' || !Number.isFinite(tier.min) || tier.min < 0) {
      errors.push(`tiers.${tierName}.min must be a non-negative number`);
    }
    if (!Array.isArray(tier.areas) || tier.areas.length === 0) {
      errors.push(`tiers.${tierName}.areas must be a non-empty array of strings`);
      continue;
    }

    let cols = -1;
    const seen = new Set<string>();
    for (let r = 0; r < tier.areas.length; r++) {
      const row = tier.areas[r];
      if (typeof row !== 'string' || !row.trim()) {
        errors.push(`tiers.${tierName}.areas[${r}] must be a non-empty string`);
        continue;
      }
      const tokens = row.trim().split(/\s+/);
      if (cols === -1) cols = tokens.length;
      else if (tokens.length !== cols) {
        errors.push(`tiers.${tierName}.areas[${r}] has ${tokens.length} columns, expected ${cols}`);
      }
      for (const tok of tokens) {
        if (!PANEL_SET.has(tok)) {
          errors.push(`tiers.${tierName}.areas[${r}] references unknown panel "${tok}"`);
        } else {
          seen.add(tok);
        }
      }
    }

    for (const pid of PANEL_IDS) {
      if (!seen.has(pid)) {
        errors.push(`tiers.${tierName} is missing panel "${pid}"`);
      }
    }
    if (tier.sticky !== undefined && (typeof tier.sticky !== 'string' || !PANEL_SET.has(tier.sticky))) {
      errors.push(`tiers.${tierName}.sticky references unknown panel "${String(tier.sticky)}"`);
    }
  }

  return errors;
}

export function assertValidLayoutPreset(raw: unknown): LayoutPreset {
  const errors = validateLayoutPreset(raw);
  if (errors.length) throw new Error(`Invalid layout preset:\n${errors.join('\n')}`);
  return raw as LayoutPreset;
}

/** Formats CSS grid-template-areas value for a tier. */
export function areasToCss(tier: LayoutTier): string {
  return tier.areas.map((row) => `"${row}"`).join(' ');
}

/** Returns column count for a tier based on its first row. */
export function tierColumnCount(tier: LayoutTier): number {
  return tier.areas[0]?.trim().split(/\s+/).length ?? 1;
}
