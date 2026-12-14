<script lang="ts">
  import { onMount } from "svelte";

  import { buildEventsExportUrl, formatDateTime, getEventLog, getVehicles, type EventLogOptions, type FleetEvent, type Vehicle } from "$lib/api";
  import { onLiveEvent } from "$lib/live";
  import { datetimeLocalToIso } from "$lib/metrics";

  const pageSize = 50;

  let loading = true;
  let errorMessage: string | null = null;
  let events: FleetEvent[] = [];
  let vehicles: Vehicle[] = [];
  let total = 0;
  let offset = 0;
  let filters = {
    type: "",
    vehicleId: "",
    fromValue: "",
    toValue: ""
  };

  $: currentPage = Math.floor(offset / pageSize) + 1;
  $: totalPages = Math.max(1, Math.ceil(total / pageSize));
  $: exportUrl = buildEventsExportUrl(buildOptions());

  const vehicleLabel = (vehicleId: string | null) => {
    if (vehicleId === null) {
      return "Sistema";
    }

    const vehicle = vehicles.find((item) => item.id === vehicleId);
    return vehicle === undefined ? vehicleId : `${vehicle.code} - ${vehicle.name}`;
  };

  const buildOptions = (): EventLogOptions => ({
    limit: pageSize,
    offset,
    vehicleId: filters.vehicleId,
    type: filters.type,
    from: datetimeLocalToIso(filters.fromValue),
    to: datetimeLocalToIso(filters.toValue),
    order: "desc"
  });

  const loadEvents = async () => {
    errorMessage = null;
    try {
      const response = await getEventLog(buildOptions());
      events = response.data;
      total = response.pagination.total ?? response.data.length;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Error while loading";
    } finally {
      loading = false;
    }
  };

  const loadVehicles = async () => {
    try {
      vehicles = (await getVehicles({ limit: 100, offset: 0, sortBy: "code", order: "asc" })).data;
    } catch {
      vehicles = [];
    }
  };

  const applyFilters = () => {
    offset = 0;
    loading = true;
    void loadEvents();
  };

  const resetFilters = () => {
    filters = { type: "", vehicleId: "", fromValue: "", toValue: "" };
    offset = 0;
    loading = true;
    void loadEvents();
  };

  const goToPage = (direction: "previous" | "next") => {
    offset =
      direction === "previous"
        ? Math.max(0, offset - pageSize)
        : Math.min(Math.max(0, total - pageSize), offset + pageSize);
    loading = true;
    void loadEvents();
  };

  onMount(() => {
    void loadVehicles();
    void loadEvents();
    const unsubscribe = onLiveEvent(() => {
      void loadEvents();
    });

    return unsubscribe;
  });
</script>

<section class="space-y-5">
  <div>
    <p class="text-sm text-slate-500">Cronologia reale da `/api/event-log`</p>
    <h2 class="text-2xl font-semibold text-slate-950">Registro events</h2>
  </div>

  <section class="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
    <div class="grid gap-4 md:grid-cols-4">
      <label class="text-sm font-medium text-slate-700">
        Event type
        <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={filters.type} placeholder="alert.created" />
      </label>

      <label class="text-sm font-medium text-slate-700">
        Vehicle
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={filters.vehicleId}>
          <option value="">All</option>
          {#each vehicles as vehicle}
            <option value={vehicle.id}>{vehicle.code} - {vehicle.name}</option>
          {/each}
        </select>
      </label>

      <label class="text-sm font-medium text-slate-700">
        From
        <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" type="datetime-local" bind:value={filters.fromValue} />
      </label>

      <label class="text-sm font-medium text-slate-700">
        To
        <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" type="datetime-local" bind:value={filters.toValue} />
      </label>
    </div>
    <div class="mt-4 flex flex-wrap gap-2">
      <button class="rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800" type="button" on:click={applyFilters}>
        Apply filters
      </button>
      <button class="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" type="button" on:click={resetFilters}>
        Reset
      </button>
      <a class="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" href={exportUrl} download>
        Export selection
      </a>
    </div>
  </section>

  {#if loading}
    <div class="rounded-md border border-slate-200 bg-white p-6 text-slate-600">Loading event log...</div>
  {:else if errorMessage}
    <div class="rounded-md border border-red-200 bg-red-50 p-6 text-red-800">{errorMessage}</div>
  {:else}
    <section class="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div class="border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
        {total} events found - page {currentPage} of {totalPages}
      </div>
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-sm">
          <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th class="px-5 py-3">Date</th>
              <th class="px-5 py-3">Type</th>
              <th class="px-5 py-3">Message</th>
              <th class="px-5 py-3">Vehicle</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each events as event}
              <tr class="hover:bg-slate-50">
                <td class="whitespace-nowrap px-5 py-3 text-slate-700">{formatDateTime(event.createdAt)}</td>
                <td class="px-5 py-3 font-semibold text-slate-950">{event.type}</td>
                <td class="px-5 py-3 text-slate-700">{event.message}</td>
                <td class="px-5 py-3 text-slate-500">{vehicleLabel(event.vehicleId)}</td>
              </tr>
            {:else}
              <tr>
                <td class="px-5 py-8 text-center text-slate-500" colspan="4">
                  No events match the selected filters.
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="flex items-center justify-between border-t border-slate-200 px-5 py-3">
        <button class="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50" type="button" disabled={offset === 0} on:click={() => goToPage("previous")}>
          Previous
        </button>
        <span class="text-sm text-slate-500">{currentPage} / {totalPages}</span>
        <button class="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50" type="button" disabled={offset + pageSize >= total} on:click={() => goToPage("next")}>
          Next
        </button>
      </div>
    </section>
  {/if}
</section>
