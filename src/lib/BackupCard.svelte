<script lang="ts">
  import { downloadText, readFileText } from './app/files';
  import { backupFileName, type DuplicatePolicy, type ImportPlan } from './characters/backup';
  import { exportBackup, importCharacters, previewImport, roster } from './characters/store.svelte';
  import Button from './ui/Button.svelte';
  import Card from './ui/Card.svelte';
  import Segmented from './ui/Segmented.svelte';

  // Export every character to a JSON file, and import one back: pick the file, review what it
  // contains (new, already saved, unreadable), choose what to do with duplicates, then import.
  let fileInput = $state<HTMLInputElement>();
  let plan = $state<ImportPlan | null>(null);
  let policy = $state<DuplicatePolicy>('copy');
  let notice = $state('');
  let problem = $state('');
  let busy = $state(false);

  const policies = [
    { value: 'copy', label: 'Keep both' },
    { value: 'replace', label: 'Replace mine' },
    { value: 'skip', label: 'Skip' }
  ] as const;

  const duplicates = $derived(plan?.items.filter((i) => i.status === 'duplicate') ?? []);
  const fresh = $derived(plan?.items.filter((i) => i.status === 'new') ?? []);
  const importable = $derived(fresh.length + (policy === 'skip' ? 0 : duplicates.length));
  const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

  async function exportAll() {
    notice = problem = '';
    const result = await exportBackup();
    if (!result) return;
    if (!result.count) return void (problem = 'There are no characters to export yet.');
    downloadText(backupFileName(), result.text);
    notice = `Saved ${result.count} character${result.count === 1 ? '' : 's'} to ${backupFileName()}.`;
  }

  async function chosen(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // lets the same file be picked again
    notice = problem = '';
    plan = null;
    if (!file) return;
    const preview = await previewImport(await readFileText(file));
    if (!preview.ok) problem = preview.error;
    else plan = preview.plan;
  }

  async function runImport() {
    if (!plan || busy) return;
    busy = true;
    const result = await importCharacters($state.snapshot(plan), policy);
    busy = false;
    if (!result) return;
    notice = `Imported ${result.imported} character${result.imported === 1 ? '' : 's'}${result.skipped ? `, skipped ${result.skipped}` : ''}.`;
    plan = null;
  }
</script>

<Card title="Backup and restore">
  <p class="muted">Export saves your characters to a file you can keep. Import reads one back; nothing is changed until you confirm.</p>
  <div class="actions">
    <Button onclick={exportAll} disabled={!roster.items.length}>Export all ({roster.items.length})</Button>
    <Button onclick={() => fileInput?.click()}>Import from file</Button>
  </div>
  <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={chosen} />

  {#if notice}<p class="ok" role="status">{notice}</p>{/if}
  {#if problem}<p class="error" role="alert">{problem}</p>{/if}

  {#if plan}
    <div class="plan">
      <p>
        <strong>{plan.items.length + plan.invalid.length}</strong> in the file{plan.exportedAt ? `, exported ${date(plan.exportedAt)}` : ''}:
        {fresh.length} new, {duplicates.length} already saved, {plan.invalid.length} unreadable.
      </p>

      {#if duplicates.length}
        <ul>
          {#each duplicates as item}
            <li>
              <strong>{item.character.details.name}</strong>
              <small>
                matches "{item.existing?.name}". The file's copy is {item.fileIsNewer ? 'newer' : 'older or the same'} (file {date(item.character.updatedAt)}, yours {date(item.existing?.updatedAt ?? '')}).
              </small>
            </li>
          {/each}
        </ul>
        <p class="muted">For characters that are already saved:</p>
        <Segmented label="Duplicates" options={policies} bind:value={policy} />
      {/if}

      {#if plan.invalid.length}
        <p class="muted">These will not be imported:</p>
        <ul>
          {#each plan.invalid as item}
            <li><strong>#{item.position}{item.name ? ` ${item.name}` : ''}</strong> <small>{item.errors[0]}{item.errors.length > 1 ? ` (and ${item.errors.length - 1} more)` : ''}</small></li>
          {/each}
        </ul>
      {/if}

      <div class="actions">
        <Button variant="primary" disabled={!importable || busy} onclick={runImport}>Import {importable} character{importable === 1 ? '' : 's'}</Button>
        <Button variant="ghost" onclick={() => (plan = null)}>Cancel</Button>
      </div>
    </div>
  {/if}
</Card>

<style>
  .muted { color: var(--color-text-muted); margin: 0 0 var(--space-3); }
  p { margin: 0 0 var(--space-3); }
  .actions { display: flex; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-3); }
  .ok { color: var(--color-accent); }
  .error { color: var(--color-danger); }
  .plan { border-top: 1px solid var(--color-border); padding-top: var(--space-3); }
  ul { list-style: none; margin: 0 0 var(--space-3); padding: 0; display: grid; gap: var(--space-2); }
  li { display: grid; }
  small { color: var(--color-text-muted); font-size: var(--font-size-sm); }
</style>
