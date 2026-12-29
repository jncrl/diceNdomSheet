import classicRaw from './classic.json';
import compactRaw from './compact.json';
import { assertValidLayoutPreset, type LayoutPreset } from './schema';

export * from './schema';

let cached: LayoutPreset[] | undefined;

export function getBuiltinLayouts(): LayoutPreset[] {
  if (!cached) {
    cached = [assertValidLayoutPreset(classicRaw), assertValidLayoutPreset(compactRaw)];
  }
  return cached;
}

export function getLayoutPreset(id: string | undefined): LayoutPreset {
  const all = getBuiltinLayouts();
  return all.find((p) => p.id === id) ?? all[0];
}
