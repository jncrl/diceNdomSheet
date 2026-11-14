<script lang="ts">
  let {
    label,
    options,
    value,
    onchange
  }: {
    label: string;
    options: readonly { value: string; label: string }[];
    value: string;
    onchange: (value: string) => void;
  } = $props();
</script>

<label>
  <span>{label}</span>
  <select {value} onchange={(e) => onchange(e.currentTarget.value)}>
    {#each options as option (option.value)}
      <option value={option.value} selected={option.value === value}>{option.label}</option>
    {/each}
  </select>
</label>

<style>
  label { display: grid; gap: var(--space-1); }

  span { color: var(--color-text-muted); font-size: var(--font-size-sm); }

  select {
    min-height: var(--control-height);
    padding: 0 var(--space-3);
    background: var(--color-background);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font: inherit;
  }
</style>
