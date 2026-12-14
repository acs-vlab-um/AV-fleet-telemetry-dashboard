<script lang="ts">
  import { onMount } from "svelte";

  import {
    acknowledgeAlert,
    buildAlertsExportUrl,
    formatDateTime,
    getAlerts,
    getVehicles,
    resolveAlert,
    type AlertListOptions,
    type FleetAlert,
    type Vehicle
  } from "$lib/api";
  import { onLiveEvent } from "$lib/live";
  import { datetimeLocalToIso } from "$lib/metrics";

  const alertTypes = [
    "HIGH_SPEED",
    "LOW_BATTERY",
    "HIGH_TEMPERATURE",
    "VEHICLE_OFFLINE",
    "ALTITUDE_CHANGE_ANOMALY",
    "IMPOSSIBLE_POSITION_JUMP",
    "INVALID_TELEMETRY",
    "MQTT_DISCONNECTED"
  ];

  const pageSize = 20;

  let loading = true;
  let actionLoading = false;
  let errorMessage: string | null = null;
  let successMessage: string | null = null;
  let alerts: FleetAlert[] = [];
  let vehicles: Vehicle[] = [];
  let total = 0;
  let offset = 0;
  let filters = {
    status: "" as AlertListOptions["status"],
    severity: "",
    type: "",
    vehicleId: "",
    fromValue: "",
    toValue: ""
  };

  $: currentPage = Math.floor(offset / pageSize) + 1;
  $: totalPages = Math.max(1, Math.ceil(total / pageSize));
  $: exportUrl = buildAlertsExportUrl(buildOptions());

  const statusLabel = (status: FleetAlert["status"]) => {
    if (status === "ACKNOWLEDGED") {
      return "Acknowledged";
    }
    if (status === "RESOLVED") {
      return "Resolved";
    }
    return "Active";
  };

  const severityLabel = (severity: string) => {
    if (severity === "critical") {
      return "Critical";
    }
    if (severity === "warning") {
      return "Warning";
    }
    return "Informational";
  };

  const vehicleLabel = (vehicleId: string | null) => {
    if (vehicleId === null) {
      return "Sistema";
    }

    const vehicle = vehicles.find((item) => item.id === vehicleId);
    return vehicle === undefined ? vehicleId : `${vehicle.code} - ${vehicle.name}`;
  };

  const buildOptions = (): AlertListOptions => ({
    limit: pageSize,
    offset,
    status: filters.status,
    severity: filters.severity,
    type: filters.type,
    vehicleId: filters.vehicleId,
    from: datetimeLocalToIso(filters.fromValue),
    to: datetimeLocalToIso(filters.toValue),
    order: "desc"
  });

  const loadAlerts = async () => {
    errorMessage = null;
    try {
      const response = await getAlerts(buildOptions());
      alerts = response.data;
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
    void loadAlerts();
  };

  const resetFilters = () => {
    filters = {
      status: "",
      severity: "",
      type: "",
      vehicleId: "",
      fromValue: "",
      toValue: ""
    };
    offset = 0;
    loading = true;
    void loadAlerts();
  };

  const goToPage = (direction: "previous" | "next") => {
    offset =
      direction === "previous"
        ? Math.max(0, offset - pageSize)
        : Math.min(Math.max(0, total - pageSize), offset + pageSize);
    loading = true;
    void loadAlerts();
  };

  const runAlertAction = async (alert: FleetAlert, action: "acknowledge" | "resolve") => {
    actionLoading = true;
    errorMessage = null;
    successMessage = null;
    try {
      if (action === "acknowledge") {
        await acknowledgeAlert(alert.id);
        successMessage = `Alert ${alert.type} acknowledged.`;
      } else {
        await resolveAlert(alert.id);
        successMessage = `Alert ${alert.type} resolved.`;
      }
      await loadAlerts();
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Operazione non riuscita";
    } finally {
      actionLoading = false;
    }
  };

  onMount(() => {
    void loadVehicles();
    void loadAlerts();
    const unsubscribe = onLiveEvent(() => {
      void loadAlerts();
    });

    return unsubscribe;
  });
</script>

<section class="space-y-5">
  <div>
    <p class="text-sm text-slate-500">Live alerts from `/api/alerts` with append-only event history</p>
    <h2 class="text-2xl font-semibold text-slate-950">Alerts</h2>
  </div>

  <section class="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
    <div class="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
      <label class="text-sm font-medium text-slate-700">
        Status
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={filters.status}>
          <option value="">All</option>
          <option value="ACTIVE">Active</option>
          <option value="ACKNOWLEDGED">Acknowledged</option>
          <option value="RESOLVED">Resolved</option>
        </select>
      </label>

      <label class="text-sm font-medium text-slate-700">
        Severity
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={filters.severity}>
          <option value="">Tutte</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Informational</option>
        </select>
      </label>

      <label class="text-sm font-medium text-slate-700">
        Type
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={filters.type}>
          <option value="">All</option>
          {#each alertTypes as type}
            <option value={type}>{type}</option>
          {/each}
        </select>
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

  {#if successMessage}
    <div class="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{successMessage}</div>
  {/if}

  {#if loading}
    <div class="rounded-md border border-slate-200 bg-white p-6 text-slate-600">Loading alerts...</div>
  {:else if errorMessage}
    <div class="rounded-md border border-red-200 bg-red-50 p-6 text-red-800">{errorMessage}</div>
  {:else}
    <section class="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div class="border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
        {total} alerts found - page {currentPage} of {totalPages}
      </div>
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-sm">
          <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th class="px-5 py-3">Date</th>
              <th class="px-5 py-3">Type</th>
              <th class="px-5 py-3">Severity</th>
              <th class="px-5 py-3">Status</th>
              <th class="px-5 py-3">Vehicle</th>
              <th class="px-5 py-3">Message</th>
              <th class="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each alerts as alert}
              <tr class="hover:bg-slate-50">
                <td class="whitespace-nowrap px-5 py-3 text-slate-700">{formatDateTime(alert.createdAt)}</td>
                <td class="px-5 py-3 font-semibold text-slate-950">{alert.type}</td>
                <td class="px-5 py-3">
                  <span class="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                    {severityLabel(alert.severity)}
                  </span>
                </td>
                <td class="px-5 py-3">
                  <span class="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                    {statusLabel(alert.status)}
                  </span>
                </td>
                <td class="px-5 py-3 text-slate-600">{vehicleLabel(alert.vehicleId)}</td>
                <td class="min-w-64 px-5 py-3 text-slate-700">
                  <p>{alert.message}</p>
                  <p class="mt-1 text-xs text-slate-500">
                    Acknowledged: {formatDateTime(alert.acknowledgedAt)} · Resolved: {formatDateTime(alert.resolvedAt)}
                  </p>
                </td>
                <td class="px-5 py-3">
                  <div class="flex justify-end gap-2">
                    <button
                      class="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={actionLoading || alert.status !== "ACTIVE"}
                      on:click={() => runAlertAction(alert, "acknowledge")}
                    >
                      Prendi in carico
                    </button>
                    <button
                      class="rounded-md bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={actionLoading || alert.status === "RESOLVED"}
                      on:click={() => runAlertAction(alert, "resolve")}
                    >
                      Risolvi
                    </button>
                  </div>
                </td>
              </tr>
            {:else}
              <tr>
                <td class="px-5 py-8 text-center text-slate-500" colspan="7">
                  No alerts match the selected filters.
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
