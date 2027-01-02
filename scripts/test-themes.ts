import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import Dexie from 'dexie';
import { activeCharacterId } from '../src/lib/app/navigation';
import { getBuiltinTheme, getBuiltinThemes } from '../src/lib/themes/builtin';
import { contrastRatio, pickOnAccent, themeEmbeddedFontFaces, themeToCssVars, themeToStyleString } from '../src/lib/themes/apply';
import {
  exportThemeJson,
  MAX_BG_IMAGE_BYTES,
  MAX_EMBEDDED_FONT_BYTES,
  parseThemeJson,
  themeFileName,
  validateTheme,
  type Theme
} from '../src/lib/themes/schema';
import {
  deleteCustomTheme,
  getCharacterLayoutId,
  getCharacterThemeOverride,
  getDeviceThemeId,
  importCustomThemeJson,
  listAllThemes,
  resolveEffectiveTheme,
  setCharacterLayoutId,
  setCharacterThemeOverride,
  setDeviceThemeId
} from '../src/lib/themes/store';

const results: string[] = [];
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push(`ok   ${name}`);
  } catch (e: any) {
    failed++;
    results.push(`FAIL ${name}\n     ${e?.stack ?? e}`);
  }
}

const makeCustom = (overrides: Partial<Theme> = {}): Theme => ({
  ...structuredClone(getBuiltinTheme('dark-fantasy')),
  id: 'my-homebrew-theme',
  name: 'My Homebrew Theme',
  author: 'owner',
  ...overrides
});

await test('all four built-in themes pass strict validation', () => {
  const all = getBuiltinThemes();
  assert.equal(all.length, 4);
  const ids = all.map((t) => t.id).sort();
  assert.deepEqual(ids, ['arcane', 'classic-parchment', 'dark-fantasy', 'minimalist']);
  for (const theme of all) {
    assert.deepEqual(validateTheme(theme), [], `theme ${theme.id} failed`);
  }
});

await test('rejects unsafe colors, external URLs, SVG images, and raw CSS', () => {
  const badColor = makeCustom();
  (badColor.tokens as any).paper = 'red; background:url(https://evil.test/x.png)';
  assert.ok(validateTheme(badColor).some((e) => /tokens\.paper.*hex/i.test(e)));

  const svgBg = makeCustom();
  svgBg.background.image = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
  assert.ok(validateTheme(svgBg).some((e) => /SVG/i.test(e)));

  const extBg = makeCustom();
  extBg.background.image = 'https://example.com/bg.png';
  assert.ok(validateTheme(extBg).some((e) => /external URLs/i.test(e)));

  const extFont = makeCustom();
  (extFont.fonts as any).display = 'https://fonts.googleapis.com/css2?family=Inter';
  assert.ok(validateTheme(extFont).some((e) => /fonts\.display/i.test(e)));

  const unknownFontKey = makeCustom();
  (unknownFontKey.fonts as any).body = 'builtin:comic-sans';
  assert.ok(validateTheme(unknownFontKey).some((e) => /fonts\.body/i.test(e)));
});

await test('enforces embedded font count and size limits plus background image size cap', () => {
  const tinyWoff2 = 'data:font/woff2;base64,AA==';
  const twoFonts = makeCustom({
    fonts: {
      display: { family: 'Custom Display', dataUrl: tinyWoff2 },
      body: { family: 'Custom Body', dataUrl: tinyWoff2 },
      mono: 'builtin:mono'
    }
  });
  assert.deepEqual(validateTheme(twoFonts), []);
  assert.equal(themeEmbeddedFontFaces(twoFonts).length, 2);

  const threeFonts = makeCustom({
    fonts: {
      display: { family: 'A', dataUrl: tinyWoff2 },
      body: { family: 'B', dataUrl: tinyWoff2 },
      mono: { family: 'C', dataUrl: tinyWoff2 }
    }
  });
  assert.ok(validateTheme(threeFonts).some((e) => /at most 2 embedded fonts/i.test(e)));

  const hugeFontB64 = 'A'.repeat(Math.ceil(((MAX_EMBEDDED_FONT_BYTES + 10) * 4) / 3));
  const hugeFont = makeCustom({
    fonts: {
      display: { family: 'Huge', dataUrl: `data:font/woff2;base64,${hugeFontB64}` },
      body: 'builtin:humanist',
      mono: 'builtin:mono'
    }
  });
  assert.ok(validateTheme(hugeFont).some((e) => /exceeds 300 KB/i.test(e)));

  const hugeImgB64 = 'A'.repeat(Math.ceil(((MAX_BG_IMAGE_BYTES + 10) * 4) / 3));
  const hugeImg = makeCustom();
  hugeImg.background.image = `data:image/png;base64,${hugeImgB64}`;
  assert.ok(validateTheme(hugeImg).some((e) => /exceeds 1024 KB/i.test(e)));
});

await test('all four built-in themes pass WCAG AA contrast across text, muted, accent, and on-accent', () => {
  for (const t of getBuiltinThemes()) {
    const { paper, ink, accent, muted } = t.tokens;
    const bg = t.background.color;
    const onAccent = pickOnAccent(accent);
    assert.ok(contrastRatio(ink, paper) >= 4.5, `${t.id}: ink/paper contrast too low`);
    assert.ok(contrastRatio(ink, bg) >= 4.5, `${t.id}: ink/bg contrast too low`);
    assert.ok(contrastRatio(muted, paper) >= 4.5, `${t.id}: muted/paper contrast too low`);
    assert.ok(contrastRatio(muted, bg) >= 4.5, `${t.id}: muted/bg contrast too low`);
    assert.ok(contrastRatio(accent, paper) >= 4.5, `${t.id}: accent/paper contrast too low`);
    assert.ok(contrastRatio(accent, bg) >= 4.5, `${t.id}: accent/bg contrast too low`);
    assert.ok(contrastRatio(onAccent, accent) >= 4.5, `${t.id}: onAccent/accent contrast too low`);
  }
});

await test('themeToCssVars emits both --sheet-* and app-wide --color-*/--font-* tokens and export/import round-trips', () => {
  const dark = getBuiltinTheme('dark-fantasy');
  const vars = themeToCssVars(dark);
  assert.ok(
    Object.keys(vars).every((k) => k.startsWith('--sheet-') || k.startsWith('--color-') || k.startsWith('--font-') || k.startsWith('--app-')),
    'unexpected CSS variable namespace emitted'
  );
  assert.equal(vars['--sheet-paper'], '#1c1714');
  assert.equal(vars['--sheet-ink'], '#e8dfcf');
  assert.equal(vars['--sheet-accent'], '#df654c');
  assert.equal(vars['--color-background'], '#14110f');
  assert.equal(vars['--color-surface'], '#1c1714');
  assert.equal(vars['--color-text'], '#e8dfcf');
  assert.equal(vars['--color-accent'], '#df654c');
  assert.equal(vars['--color-on-accent'], '#0b1417');
  assert.match(themeToStyleString(dark), /--sheet-paper: #1c1714/);
  assert.match(themeToStyleString(dark), /--color-background: #14110f/);

  const json = exportThemeJson(dark);
  const parsed = parseThemeJson(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.theme, dark);
  assert.equal(themeFileName(dark), 'dark-fantasy.tome-theme.json');
  assert.equal(parseThemeJson('{not json').ok, false);
});

await test('Dexie v2 -> v3 upgrade keeps meta, entities, and characters untouched', async () => {
  const old = new Dexie('tome-sheet-v2-upgrade-test');
  old.version(2).stores({
    meta: 'key',
    entities: 'id, type, source, edition, name, level',
    characters: 'id, updatedAt'
  });
  await old.open();
  await old.table('meta').put({ key: 'version', value: '2.0' });
  await old.table('characters').put({ id: 'hero-1', updatedAt: '2026-01-01T00:00:00.000Z' });
  old.close();

  const upgraded = new Dexie('tome-sheet-v2-upgrade-test');
  upgraded.version(3).stores({
    meta: 'key',
    entities: 'id, type, source, edition, name, level',
    characters: 'id, updatedAt',
    themes: 'id, name'
  });
  await upgraded.open();
  assert.equal((await upgraded.table('meta').get('version'))?.value, '2.0');
  assert.equal((await upgraded.table('characters').get('hero-1'))?.id, 'hero-1');
  await upgraded.table('themes').put(makeCustom());
  assert.equal(await upgraded.table('themes').count(), 1);
  upgraded.close();
  await Dexie.delete('tome-sheet-v2-upgrade-test');
});

await test('theme store supports import, builtin-id protection, device default, char overrides, layout, and delete', async () => {
  const clash = await importCustomThemeJson(exportThemeJson(getBuiltinTheme('arcane')));
  assert.equal(clash.ok, false);

  const custom = makeCustom();
  const saved = await importCustomThemeJson(exportThemeJson(custom));
  assert.equal(saved.ok, true);
  assert.ok((await listAllThemes()).some((t) => t.id === 'my-homebrew-theme'));

  await setDeviceThemeId('my-homebrew-theme');
  assert.equal(await getDeviceThemeId(), 'my-homebrew-theme');

  await setCharacterThemeOverride('c-1', 'arcane');
  assert.equal(await getCharacterThemeOverride('c-1'), 'arcane');
  const eff1 = await resolveEffectiveTheme('c-1');
  assert.equal(eff1.theme.id, 'arcane');

  await setCharacterThemeOverride('c-1', undefined);
  const eff2 = await resolveEffectiveTheme('c-1');
  assert.equal(eff2.theme.id, 'my-homebrew-theme');

  await setCharacterLayoutId('c-1', 'play-first');
  assert.equal(await getCharacterLayoutId('c-1'), 'play-first');

  await deleteCustomTheme('my-homebrew-theme');
  assert.equal(await getDeviceThemeId(), 'classic-parchment');
  assert.ok(!(await listAllThemes()).some((t) => t.id === 'my-homebrew-theme'));
});

await test('route-based override lifecycle applies character theme while open and reverts elsewhere', async () => {
  await setDeviceThemeId('minimalist');
  await setCharacterThemeOverride('hero-42', 'arcane');

  assert.equal(activeCharacterId('browse', 'spell|fireball|xphb'), undefined);
  assert.equal(activeCharacterId('settings', ''), undefined);
  assert.equal(activeCharacterId('characters', ''), undefined);
  assert.equal(activeCharacterId('characters', 'hero-42'), 'hero-42');
  assert.equal(activeCharacterId('characters', 'hero-42/species'), 'hero-42');
  assert.equal(activeCharacterId('characters', 'hero-42/guide/class'), 'hero-42');

  const onBrowse = await resolveEffectiveTheme(activeCharacterId('browse', 'spell|fireball|xphb'));
  assert.equal(onBrowse.theme.id, 'minimalist');

  const onHero = await resolveEffectiveTheme(activeCharacterId('characters', 'hero-42'));
  assert.equal(onHero.theme.id, 'arcane');

  const onHeroSub = await resolveEffectiveTheme(activeCharacterId('characters', 'hero-42/species'));
  assert.equal(onHeroSub.theme.id, 'arcane');

  const backToRoster = await resolveEffectiveTheme(activeCharacterId('characters', ''));
  assert.equal(backToRoster.theme.id, 'minimalist');

  await setCharacterThemeOverride('hero-42', undefined);
  await setDeviceThemeId('classic-parchment');
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : `\nall ${results.length} tests passed`);
process.exit(failed ? 1 : 0);
