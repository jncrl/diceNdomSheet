<script lang="ts">
  import { downloadText } from './app/files';
  import { isBuiltinThemeId } from './themes/builtin';
  import { changeDeviceTheme, refreshAppThemes, themeState } from './themes/runtime.svelte';
  import { exportThemeJson, themeFileName } from './themes/schema';
  import { deleteCustomTheme, importCustomThemeJson } from './themes/store';
  import Button from './ui/Button.svelte';
  import Card from './ui/Card.svelte';

  let message = $state('');
  let errors = $state<string[]>([]);
  let fileInput = $state<HTMLInputElement | undefined>();

  $effect(() => {
    void refreshAppThemes();
  });

  const themes = $derived(themeState.all);
  const selectedId = $derived(themeState.deviceId);
  const selectedTheme = $derived(themes.find((t) => t.id === selectedId) ?? themes[0]);

  async function handleSelect(id: string) {
    errors = [];
    await changeDeviceTheme(id);
    message = `Default theme set to ${themes.find((t) => t.id === id)?.name ?? id}.`;
  }

  async function handleImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    message = '';
    errors = [];
    const text = await file.text();
    const res = await importCustomThemeJson(text);
    if (!res.ok) {
      errors = res.errors;
      return;
    }
    await refreshAppThemes();
    message = `Imported theme "${res.theme.name}".`;
  }

  function handleExport() {
    if (!selectedTheme) return;
    downloadText(themeFileName(selectedTheme), exportThemeJson(selectedTheme));
  }

  async function handleDelete() {
    if (!selectedTheme || isBuiltinThemeId(selectedTheme.id)) return;
    const name = selectedTheme.name;
    await deleteCustomTheme(selectedTheme.id);
    await refreshAppThemes();
    message = `Removed theme "${name}".`;
    errors = [];
  }
</script>

<Card title="Themes">
  <div class="stack">
    <label class="field">
      <span>Default theme on this device</span>
      <select value={selectedId} onchange={(e) => handleSelect((e.currentTarget as HTMLSelectElement).value)}>
        {#each themes as t}
          <option value={t.id}>{t.name} ({t.mode}){isBuiltinThemeId(t.id) ? '' : ' · custom'}</option>
        {/each}
      </select>
    </label>

    <p class="muted">
      Applies across the entire app (navigation, Browse, Characters, Compare, Settings, dialogs, and sheet). A character's own theme override applies while that character is open and reverts when you leave. Print always uses light paper and dark ink.
    </p>

    <div class="actions">
      <Button onclick={() => fileInput?.click()}>Import theme JSON</Button>
      <Button onclick={handleExport}>Export selected</Button>
      {#if selectedTheme && !isBuiltinThemeId(selectedTheme.id)}
        <Button onclick={handleDelete}>Delete custom</Button>
      {/if}
    </div>

    <input
      bind:this={fileInput}
      type="file"
      accept="application/json,.json"
      class="hidden-file"
      onchange={handleImport}
    />

    {#if message}
      <p class="status" role="status">{message}</p>
    {/if}
    {#if errors.length}
      <div class="err" role="alert">
        <strong>Theme file rejected:</strong>
        <ul>
          {#each errors as err}<li>{err}</li>{/each}
        </ul>
      </div>
    {/if}
  </div>
</Card>

<style>
  .stack { display: grid; gap: var(--space-3, 12px); }
  .field { display: grid; gap: 4px; font-size: var(--font-size-sm); }
  .field select {
    min-height: 44px;
    padding: 6px 10px;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
  }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .hidden-file { display: none; }
  .muted { margin: 0; font-size: var(--font-size-sm); color: var(--color-text-muted); }
  .status { margin: 0; font-size: var(--font-size-sm); }
  .err { font-size: var(--font-size-sm); color: var(--color-danger); }
  .err ul { margin: 4px 0 0; padding-left: 18px; }
</style>
