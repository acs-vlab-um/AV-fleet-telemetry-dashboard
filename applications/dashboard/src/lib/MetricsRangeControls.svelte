<script lang="ts">
  import type { MetricsRangePreset } from "$lib/api";
  import { rangePresetOptions, type RangeSelection } from "$lib/metrics";

  export let selection: RangeSelection;
  export let disabled = false;
  export let controlId = "metrics-range";

  const updatePreset = (event: Event) => {
    const target = event.currentTarget as HTMLSelectElement;
    selection = { ...selection, preset: target.value as MetricsRangePreset };
  };

  const updateFrom = (event: Event) => {
    const target = event.currentTarget as HTMLInputElement;
    selection = { ...selection, fromValue: target.value };
  };

  const updateTo = (event: Event) => {
    const target = event.currentTarget as HTMLInputElement;
    selection = { ...selection, toValue: target.value };
  };
</script>

<div class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
  <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <label class="text-sm font-medium text-slate-700" for={`${controlId}-preset`}>
      Range
      <select
        id={`${controlId}-preset`}
        class="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2"
        value={selection.preset}
        {disabled}
        on:change={updatePreset}
      >
        {#each rangePresetOptions as option}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    </label>

    <label class="text-sm font-medium text-slate-700" for={`${controlId}-from`}>
      From
      <input
        id={`${controlId}-from`}
        class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 disabled:bg-slate-100"
        type="datetime-local"
        value={selection.fromValue}
        disabled={disabled || selection.preset !== "custom"}
        on:input={updateFrom}
      />
    </label>

    <label class="text-sm font-medium text-slate-700" for={`${controlId}-to`}>
      To
      <input
        id={`${controlId}-to`}
        class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 disabled:bg-slate-100"
        type="datetime-local"
        value={selection.toValue}
        disabled={disabled || selection.preset !== "custom"}
        on:input={updateTo}
      />
    </label>

    <slot />
  </div>
</div>
