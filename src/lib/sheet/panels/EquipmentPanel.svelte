<script lang="ts">
  import type { EquipmentItem } from '../../characters/model';
  import { CURRENCIES, type CurrencyKey, type PlayState } from '../actions';

  let {
    equipment,
    currency,
    onCurrencyChange
  }: {
    equipment: EquipmentItem[];
    currency?: PlayState['currency'];
    onCurrencyChange?: (coin: CurrencyKey, value: number) => void;
  } = $props();
</script>

<section class="sheet-panel">
  <h3>Equipment &amp; Currency</h3>
  {#if currency}
    <div class="currency-grid">
      {#each CURRENCIES as coin}
        <label class="coin-box">
          <span>{coin.toUpperCase()}</span>
          {#if onCurrencyChange}
            <input
              type="number"
              min="0"
              value={currency[coin]}
              onchange={(e) => onCurrencyChange(coin, Number((e.currentTarget as HTMLInputElement).value) || 0)}
            />
          {:else}
            <strong>{currency[coin]}</strong>
          {/if}
        </label>
      {/each}
    </div>
  {/if}
  {#if equipment.length}
    <ul class="sheet-list">
      {#each equipment as item}
        <li class="row-between">
          <span>{item.name}{#if item.notes} <small class="muted">({item.notes})</small>{/if}</span>
          <strong>×{item.quantity}</strong>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">No equipment yet.</p>
  {/if}
</section>

<style>
  h3 { margin: 0 0 6px; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 0.04em; }
  .currency-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 4px;
    margin-bottom: 8px;
  }
  .coin-box {
    display: grid;
    gap: 2px;
    text-align: center;
    font-size: 0.72rem;
    color: var(--sheet-muted, var(--color-text-muted, #666));
  }
  .coin-box input {
    min-height: 44px;
    width: 100%;
    padding: 4px;
    border: 1px solid var(--sheet-line, var(--color-border, #c8c2b4));
    border-radius: 4px;
    background: var(--sheet-paper, #fff);
    color: var(--sheet-ink, inherit);
    font: inherit;
    text-align: center;
  }
  .row-between { display: flex; justify-content: space-between; align-items: center; min-height: 36px; gap: 8px; font-size: 0.88rem; }
  .muted { margin: 0; font-size: 0.82rem; color: var(--sheet-muted, var(--color-text-muted, #666)); }
</style>
