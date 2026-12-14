<script lang="ts">
  import { onMount } from "svelte";

  import {
    formatDateTime,
    formatNumber,
    getAlerts,
    getDashboardSummary,
    getEventLog,
    getFleetAlertMetrics,
    getFleetErrorMetrics,
    getFleetMetrics,
    getVehicles,
    type AlertMetricBucket,
    type DashboardSummary,
    type ErrorMetricBucket,
    type FleetAlert,
    type FleetEvent,
    type FleetMetricBucket,
    type LiveTelemetryPayload,
    type Vehicle
  } from "$lib/api";
  import FleetLiveMap from "$lib/FleetLiveMap.svelte";
  import { onLiveEvent } from "$lib/live";
  import MetricChart from "$lib/MetricChart.svelte";
  import MetricsRangeControls from "$lib/MetricsRangeControls.svelte";
  import { groupCountsByLabel, resolveMetricsRange, safeMetricValue, type RangeSelection } from "$lib/metrics";

  let loading = true;
  let metricsLoading = true;
  let errorMessage: string | null = null;
  let metricsErrorMessage: string | null = null;
  let summary: DashboardSummary | null = null;
  let vehicles: Vehicle[] = [];
  let alerts: FleetAlert[] = [];
  let recentErrors: FleetEvent[] = [];
  let liveTelemetryByVehicle: Record<string, LiveTelemetryPayload> = {};
  let fleetMetrics: FleetMetricBucket[] = [];
  let fleetErrorMetrics: ErrorMetricBucket[] = [];
  let fleetAlertMetrics: AlertMetricBucket[] = [];
  let rangeSelection: RangeSelection = { preset: "custom", fromValue: "", toValue: "" };
  let metricsIntervalLabel = "All available history";

  const isErrorEvent = (event: FleetEvent) =>
    event.type.includes("invalid") ||
    event.type.includes("duplicate") ||
    event.type.includes("impossible") ||
    event.type.includes("out_of_order") ||
    event.type.includes("inactive") ||
    event.type.includes("unknown");

  const loadDashboard = async () => {
    errorMessage = null;
    try {
      const [summaryResult, vehicleResult, alertResult, eventResult] = await Promise.all([
        getDashboardSummary(),
        getVehicles(8),
        getAlerts(5),
        getEventLog(50)
      ]);

      summary = summaryResult;
      vehicles = vehicleResult.data;
      alerts = alertResult.data;
      recentErrors = eventResult.data.filter(isErrorEvent).slice(0, 5);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Error while loading";
    } finally {
      loading = false;
    }
  };

  const statusClass = (status: string) => {
    if (status === "online") {
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    }
    if (status === "warning") {
      return "bg-amber-50 text-amber-700 ring-amber-200";
    }
    if (status === "critical") {
      return "bg-red-50 text-red-700 ring-red-200";
    }
    if (status === "inactive") {
      return "bg-slate-100 text-slate-600 ring-slate-200";
    }
    return "bg-slate-50 text-slate-700 ring-slate-200";
  };

  const loadFleetCharts = async () => {
    metricsLoading = true;
    metricsErrorMessage = null;
    const range = resolveMetricsRange(rangeSelection);
    metricsIntervalLabel = range.label;

    try {
      const [fleetResult, errorResult, alertResult] = await Promise.all([
        getFleetMetrics(range),
        getFleetErrorMetrics(range),
        getFleetAlertMetrics(range)
      ]);
      fleetMetrics = fleetResult.data;
      fleetErrorMetrics = errorResult.data;
      fleetAlertMetrics = alertResult.data;
    } catch (error) {
      metricsErrorMessage =
        error instanceof Error ? error.message : "Error while loading charts"
      fleetMetrics = [];
      fleetErrorMetrics = [];
      fleetAlertMetrics = [];
    } finally {
      metricsLoading = false;
    }
  };

  const isLiveTelemetryPayload = (payload: unknown): payload is LiveTelemetryPayload =>
    typeof payload === "object" &&
    payload !== null &&
    "vehicleId" in payload &&
    "latitude" in payload &&
    "longitude" in payload &&
    "altitudeMeters" in payload &&
    "speedKmh" in payload &&
    "batteryLevel" in payload;

  $: cards =
    summary === null
      ? []
      : [
          { label: "Total vehicles", value: String(summary.vehicles.total), detail: `${summary.vehicles.active} active` },
          { label: "Online", value: String(summary.vehicles.online), detail: `${summary.vehicles.offline} offline` },
          { label: "Active alerts", value: String(summary.alerts.active), detail: "from alerts API" },
          {
            label: "Total kilometers",
            value: formatNumber(summary.telemetry.totalOdometerKm, 1),
            detail: "aggregated odometer"
          },
          {
            label: "Average battery",
            value: `${formatNumber(summary.telemetry.averageBatteryLevel, 1)}%`,
            detail: "latest available state"
          },
          {
            label: "Average consumption",
            value: formatNumber(summary.telemetry.averageEfficiencyKwhPer100Km, 1),
            detail: "kWh/100 km"
          }
        ];

  $: metricLabels = fleetMetrics.map((bucket) => formatDateTime(bucket.bucketStart));
  $: fleetErrorLabels = Array.from(new Set(fleetErrorMetrics.map((bucket) => bucket.bucketStart))).sort();
  $: fleetAlertLabels = Array.from(new Set(fleetAlertMetrics.map((bucket) => bucket.bucketStart))).sort();
  $: fleetErrorsByBucket = fleetErrorLabels.map((bucketStart) =>
    fleetErrorMetrics
      .filter((bucket) => bucket.bucketStart === bucketStart)
      .reduce((total, bucket) => total + bucket.count, 0)
  );
  $: fleetAlertsByBucket = fleetAlertLabels.map((bucketStart) =>
    fleetAlertMetrics
      .filter((bucket) => bucket.bucketStart === bucketStart)
      .reduce((total, bucket) => total + bucket.count, 0)
  );
  $: errorTypeTotals = groupCountsByLabel(fleetErrorMetrics, "type");
  $: alertSeverityTotals = groupCountsByLabel(fleetAlertMetrics, "severity");
  $: metricsSummary = [
    { label: "Fleet buckets", value: String(fleetMetrics.length) },
    { label: "Errors nel periodo", value: String(Array.from(errorTypeTotals.values()).reduce((total, value) => total + value, 0)) },
    { label: "Alerts nel periodo", value: String(Array.from(alertSeverityTotals.values()).reduce((total, value) => total + value, 0)) }
  ];

  onMount(() => {
    void loadDashboard();
    void loadFleetCharts();
    const unsubscribe = onLiveEvent((event) => {
      if (event.type === "telemetry.accepted" && isLiveTelemetryPayload(event.payload)) {
        liveTelemetryByVehicle = {
          ...liveTelemetryByVehicle,
          [event.payload.vehicleId]: event.payload
        };
      }
      void loadDashboard();
    });

    return unsubscribe;
  });
</script>

<section class="space-y-6">
  {#if loading}
    <div class="rounded-md border border-slate-200 bg-white p-6 text-slate-600">
      Loading the overview...
    </div>
  {:else if errorMessage}
    <div class="rounded-md border border-red-200 bg-red-50 p-6 text-red-800">
      <p class="font-semibold">Unable to load the overview</p>
      <p class="mt-1 text-sm">{errorMessage}</p>
    </div>
  {:else}
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {#each cards as card}
        <article class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <p class="text-sm font-medium text-slate-500">{card.label}</p>
          <p class="mt-2 text-3xl font-semibold text-slate-950">{card.value}</p>
          <p class="mt-1 text-sm text-slate-500">{card.detail}</p>
        </article>
      {/each}
    </div>

    <FleetLiveMap {vehicles} {liveTelemetryByVehicle} />

    <section class="space-y-4">
      <div class="flex flex-col gap-3">
        <div>
          <h2 class="text-base font-semibold text-slate-950">Fleet charts</h2>
          <p class="mt-1 text-sm text-slate-500">
            Aggregate metrics from the backend. Selected interval: {metricsIntervalLabel}.
          </p>
        </div>
        <MetricsRangeControls bind:selection={rangeSelection} disabled={metricsLoading}>
          <button
            class="self-end rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            type="button"
            disabled={metricsLoading}
            on:click={loadFleetCharts}
          >
            {metricsLoading ? "Loading..." : "Refresh charts"}
          </button>
        </MetricsRangeControls>
      </div>

      {#if metricsErrorMessage}
        <div class="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {metricsErrorMessage}
        </div>
      {/if}

      <div class="grid gap-3 sm:grid-cols-3">
        {#each metricsSummary as item}
          <article class="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
            <p class="text-sm text-slate-500">{item.label}</p>
            <p class="mt-1 text-2xl font-semibold text-slate-950">{item.value}</p>
          </article>
        {/each}
      </div>

      <div class="grid gap-5 xl:grid-cols-2">
        <MetricChart
          title="Average speed over time"
          unit="km/h"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Average speed", values: fleetMetrics.map((bucket) => safeMetricValue(bucket.averageSpeedKmh)) }]}
        />
        <MetricChart
          title="Average battery"
          unit="%"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Average battery", values: fleetMetrics.map((bucket) => safeMetricValue(bucket.averageBatteryLevel)), color: "#059669" }]}
        />
        <MetricChart
          title="Average efficiency"
          unit="kWh/100 km"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Average efficiency", values: fleetMetrics.map((bucket) => safeMetricValue(bucket.averageEfficiencyKwhPer100Km)), color: "#d97706" }]}
        />
        <MetricChart
          title="Distance percorsa"
          unit="km"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Distance", values: fleetMetrics.map((bucket) => safeMetricValue(bucket.distanceKm)), color: "#7c3aed" }]}
          chartType="bar"
        />
        <MetricChart
          title="Error count"
          unit="events"
          intervalLabel={metricsIntervalLabel}
          labels={fleetErrorLabels.map(formatDateTime)}
          series={[{ label: "Errors", values: fleetErrorsByBucket, color: "#dc2626" }]}
          chartType="bar"
        />
        <MetricChart
          title="Alerts over time"
          unit="alerts"
          intervalLabel={metricsIntervalLabel}
          labels={fleetAlertLabels.map(formatDateTime)}
          series={[{ label: "Alerts", values: fleetAlertsByBucket, color: "#d97706" }]}
          chartType="bar"
        />
      </div>
    </section>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,0.8fr)]">
      <section class="rounded-md border border-slate-200 bg-white shadow-sm">
        <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 class="text-base font-semibold text-slate-950">Vehicles</h2>
          <a class="text-sm font-semibold text-sky-700" href="/vehicles">Open list</a>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-5 py-3">Code</th>
                <th class="px-5 py-3">Name</th>
                <th class="px-5 py-3">Status</th>
                <th class="px-5 py-3 text-right">Battery</th>
                <th class="px-5 py-3 text-right">Km</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              {#each vehicles as vehicle}
                <tr class="hover:bg-slate-50">
                  <td class="px-5 py-3 font-semibold text-slate-950">
                    <a href={`/vehicles/${vehicle.id}`}>{vehicle.code}</a>
                  </td>
                  <td class="px-5 py-3 text-slate-700">{vehicle.name}</td>
                  <td class="px-5 py-3">
                    <span class={`rounded-full px-2 py-1 text-xs font-semibold ring-1 ${statusClass(vehicle.status)}`}>
                      {vehicle.status}
                    </span>
                  </td>
                  <td class="px-5 py-3 text-right text-slate-700">{formatNumber(vehicle.batteryLevel, 0)}%</td>
                  <td class="px-5 py-3 text-right text-slate-700">{formatNumber(vehicle.odometerKm, 1)}</td>
                </tr>
              {:else}
                <tr>
                  <td class="px-5 py-8 text-center text-slate-500" colspan="5">
                    No vehicles returned by the API.
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      <div class="space-y-6">
        <section class="rounded-md border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-200 px-5 py-4">
            <h2 class="text-base font-semibold text-slate-950">Alerts recenti</h2>
          </div>
          <div class="divide-y divide-slate-100">
            {#each alerts as alert}
              <article class="px-5 py-4">
                <div class="flex items-start justify-between gap-3">
                  <p class="font-medium text-slate-950">{alert.message}</p>
                  <span class="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                    {alert.severity}
                  </span>
                </div>
                <p class="mt-1 text-xs text-slate-500">{formatDateTime(alert.createdAt)}</p>
              </article>
            {:else}
              <p class="px-5 py-8 text-sm text-slate-500">No alerts returned by the API.</p>
            {/each}
          </div>
        </section>

        <section class="rounded-md border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-200 px-5 py-4">
            <h2 class="text-base font-semibold text-slate-950">Errors recenti</h2>
          </div>
          <div class="divide-y divide-slate-100">
            {#each recentErrors as event}
              <article class="px-5 py-4">
                <p class="font-medium text-slate-950">{event.type}</p>
                <p class="mt-1 text-sm text-slate-600">{event.message}</p>
                <p class="mt-1 text-xs text-slate-500">{formatDateTime(event.createdAt)}</p>
              </article>
            {:else}
              <p class="px-5 py-8 text-sm text-slate-500">No recent errors in the event log.</p>
            {/each}
          </div>
        </section>
      </div>
    </div>
  {/if}
</section>
