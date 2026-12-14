<script lang="ts">
  import { page } from "$app/state";
  import { onDestroy, onMount } from "svelte";

  import {
    buildVehicleTelemetryExportUrl,
    formatDateTime,
    formatNumber,
    getVehicle,
    getVehicleErrorMetrics,
    getVehicleMetrics,
    getVehicleRoute,
    type ErrorMetricBucket,
    type LiveTelemetryPayload,
    type RoutePoint,
    type VehicleMetricBucket,
    type Vehicle
  } from "$lib/api";
  import { onLiveEvent } from "$lib/live";
  import MetricChart from "$lib/MetricChart.svelte";
  import MetricsRangeControls from "$lib/MetricsRangeControls.svelte";
  import { groupCountsByLabel, resolveMetricsRange, safeMetricValue, type RangeSelection } from "$lib/metrics";
  import { datetimeLocalToIso, routeDistanceKm } from "$lib/route-utils";
  import VehicleRouteMap from "$lib/VehicleRouteMap.svelte";

  let loading = true;
  let routeLoading = false;
  let metricsLoading = true;
  let errorMessage: string | null = null;
  let routeErrorMessage: string | null = null;
  let metricsErrorMessage: string | null = null;
  let vehicle: Vehicle | null = null;
  let routePoints: RoutePoint[] = [];
  let vehicleMetrics: VehicleMetricBucket[] = [];
  let vehicleErrorMetrics: ErrorMetricBucket[] = [];
  let fromValue = "";
  let toValue = "";
  let limitValue = 300;
  let samplingValue = 1;
  let rangeSelection: RangeSelection = { preset: "custom", fromValue: "", toValue: "" };
  let metricsIntervalLabel = "All available history";
  let playbackIndex = 0;
  let isPlaying = false;
  let playbackTimer: ReturnType<typeof setInterval> | null = null;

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

  const isLiveTelemetryPayload = (payload: unknown): payload is LiveTelemetryPayload =>
    typeof payload === "object" &&
    payload !== null &&
    "vehicleId" in payload &&
    "latitude" in payload &&
    "longitude" in payload &&
    "altitudeMeters" in payload;

  const stopPlayback = () => {
    if (playbackTimer !== null) {
      clearInterval(playbackTimer);
      playbackTimer = null;
    }
    isPlaying = false;
  };

  const startPlayback = () => {
    if (routePoints.length === 0) {
      return;
    }

    if (playbackIndex >= routePoints.length - 1) {
      playbackIndex = 0;
    }

    if (playbackTimer !== null) {
      return;
    }

    isPlaying = true;
    playbackTimer = setInterval(() => {
      if (playbackIndex >= routePoints.length - 1) {
        stopPlayback();
        return;
      }
      playbackIndex += 1;
    }, 550);
  };

  const restartPlayback = () => {
    stopPlayback();
    playbackIndex = 0;
    startPlayback();
  };

  const loadRoute = async () => {
    const vehicleId = page.params.vehicleId;
    if (vehicleId === undefined) {
      routeErrorMessage = "Vehicle identifier is missing from the route.";
      return;
    }

    routeLoading = true;
    routeErrorMessage = null;
    stopPlayback();
    playbackIndex = 0;

    try {
      const response = await getVehicleRoute(vehicleId, {
        from: datetimeLocalToIso(fromValue),
        to: datetimeLocalToIso(toValue),
        limit: limitValue,
        sampling: samplingValue,
        order: "asc"
      });
      routePoints = response.data;
    } catch (error) {
      routeErrorMessage =
        error instanceof Error ? error.message : "Error while loading the route";
      routePoints = [];
    } finally {
      routeLoading = false;
    }
  };

  const loadVehicle = async () => {
    errorMessage = null;
    const vehicleId = page.params.vehicleId;
    if (vehicleId === undefined) {
      errorMessage = "Vehicle identifier is missing from the route.";
      loading = false;
      return;
    }

    try {
      vehicle = await getVehicle(vehicleId);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Error while loading";
    } finally {
      loading = false;
    }
  };

  const loadVehicleCharts = async () => {
    const vehicleId = page.params.vehicleId;
    if (vehicleId === undefined) {
      metricsErrorMessage = "Vehicle identifier is missing from the route.";
      return;
    }

    metricsLoading = true;
    metricsErrorMessage = null;
    const range = resolveMetricsRange(rangeSelection);
    metricsIntervalLabel = range.label;

    try {
      const [metricsResult, errorsResult] = await Promise.all([
        getVehicleMetrics(vehicleId, range),
        getVehicleErrorMetrics(vehicleId, range)
      ]);
      vehicleMetrics = metricsResult.data;
      vehicleErrorMetrics = errorsResult.data;
    } catch (error) {
      metricsErrorMessage =
        error instanceof Error ? error.message : "Error while loading charts";
      vehicleMetrics = [];
      vehicleErrorMetrics = [];
    } finally {
      metricsLoading = false;
    }
  };

  const refreshVehicleFromTelemetry = (payload: LiveTelemetryPayload) => {
    if (vehicle === null || payload.vehicleId !== vehicle.id) {
      return;
    }

    vehicle = {
      ...vehicle,
      status: "online",
      batteryLevel: payload.batteryLevel,
      odometerKm: payload.odometerKm,
      totalEnergyConsumedKwh: payload.totalEnergyConsumedKwh,
      lastSeenAt: payload.timestamp,
      updatedAt: payload.timestamp
    };
  };

  $: firstPoint = routePoints[0] ?? null;
  $: lastPoint = routePoints[routePoints.length - 1] ?? null;
  $: currentPlaybackPoint = routePoints[Math.min(playbackIndex, Math.max(routePoints.length - 1, 0))] ?? null;
  $: distanceInPeriod = routeDistanceKm(routePoints);
  $: telemetryExportUrl =
    page.params.vehicleId === undefined
      ? "#"
      : buildVehicleTelemetryExportUrl(page.params.vehicleId, {
          from: datetimeLocalToIso(fromValue),
          to: datetimeLocalToIso(toValue),
          limit: limitValue,
          order: "asc"
        });
  $: intervalLabel =
    firstPoint === null || lastPoint === null
      ? "n.d."
      : `${formatDateTime(firstPoint.timestamp)} - ${formatDateTime(lastPoint.timestamp)}`;
  $: metricLabels = vehicleMetrics.map((bucket) => formatDateTime(bucket.bucketStart));
  $: errorsByType = groupCountsByLabel(vehicleErrorMetrics, "type");
  $: errorsBySeverity = groupCountsByLabel(vehicleErrorMetrics, "severity");
  $: errorTypeLabels = Array.from(errorsByType.keys());
  $: errorSeverityLabels = Array.from(errorsBySeverity.keys());
  $: metricSummary = [
    { label: "Bucket metriche", value: String(vehicleMetrics.length) },
    { label: "Aggregated samples", value: String(vehicleMetrics.reduce((total, bucket) => total + bucket.samples, 0)) },
    { label: "Errors nel periodo", value: String(vehicleErrorMetrics.reduce((total, bucket) => total + bucket.count, 0)) }
  ];

  onMount(() => {
    void loadVehicle();
    void loadRoute();
    void loadVehicleCharts();
    const unsubscribe = onLiveEvent((event) => {
      if (event.type === "telemetry.accepted" && isLiveTelemetryPayload(event.payload)) {
        refreshVehicleFromTelemetry(event.payload);
      }
      if (
        typeof event.payload === "object" &&
        event.payload !== null &&
        "vehicleId" in event.payload &&
        event.payload.vehicleId === page.params.vehicleId
      ) {
        void loadVehicle();
      }
    });

    return () => {
      unsubscribe();
      stopPlayback();
    };
  });

  onDestroy(() => {
    stopPlayback();
  });
</script>

<section class="space-y-5">
  <a class="text-sm font-semibold text-sky-700" href="/vehicles">Back to vehicles</a>

  {#if loading}
    <div class="rounded-md border border-slate-200 bg-white p-6 text-slate-600">Loading details...</div>
  {:else if errorMessage}
    <div class="rounded-md border border-red-200 bg-red-50 p-6 text-red-800">{errorMessage}</div>
  {:else if vehicle}
    <div class="rounded-md border border-slate-200 bg-white p-6 shadow-sm">
      <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p class="text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">{vehicle.code}</p>
          <h2 class="mt-1 text-2xl font-semibold text-slate-950">{vehicle.name}</h2>
          <p class="mt-1 text-slate-600">{vehicle.model}</p>
        </div>
        <span class={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${statusClass(vehicle.status)}`}>
          {vehicle.status}
        </span>
      </div>

      <dl class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="rounded-md border border-slate-200 p-4">
          <dt class="text-sm text-slate-500">Battery</dt>
          <dd class="mt-1 text-2xl font-semibold text-slate-950">{formatNumber(vehicle.batteryLevel, 0)}%</dd>
        </div>
        <div class="rounded-md border border-slate-200 p-4">
          <dt class="text-sm text-slate-500">Odometer</dt>
          <dd class="mt-1 text-2xl font-semibold text-slate-950">{formatNumber(vehicle.odometerKm, 1)} km</dd>
        </div>
        <div class="rounded-md border border-slate-200 p-4">
          <dt class="text-sm text-slate-500">Energia consumata</dt>
          <dd class="mt-1 text-2xl font-semibold text-slate-950">
            {formatNumber(vehicle.totalEnergyConsumedKwh, 1)} kWh
          </dd>
        </div>
        <div class="rounded-md border border-slate-200 p-4">
          <dt class="text-sm text-slate-500">Last seen</dt>
          <dd class="mt-1 text-base font-semibold text-slate-950">{formatDateTime(vehicle.lastSeenAt)}</dd>
        </div>
      </dl>
    </div>

    <section class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
      <div class="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <h2 class="text-base font-semibold text-slate-950">Historical route</h2>
          <p class="mt-1 text-sm text-slate-500">
            Route endpoint with interval, limit, and sampling to avoid unbounded downloads.
          </p>
        </div>

        <form class="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" on:submit|preventDefault={loadRoute}>
          <label class="text-sm font-medium text-slate-700">
            Da
            <input
              class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
              type="datetime-local"
              bind:value={fromValue}
            />
          </label>
          <label class="text-sm font-medium text-slate-700">
            A
            <input
              class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
              type="datetime-local"
              bind:value={toValue}
            />
          </label>
          <label class="text-sm font-medium text-slate-700">
            Limite
            <input
              class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
              min="1"
              max="1000"
              type="number"
              bind:value={limitValue}
            />
          </label>
          <label class="text-sm font-medium text-slate-700">
            Campionamento
            <input
              class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
              min="1"
              max="100"
              type="number"
              bind:value={samplingValue}
            />
          </label>
          <button
            class="rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            type="submit"
            disabled={routeLoading}
          >
            {routeLoading ? "Loading..." : "Refresh"}
          </button>
          <a
            class="rounded-md border border-slate-300 px-4 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
            href={telemetryExportUrl}
            download
          >
            Export telemetry
          </a>
        </form>
      </div>

      {#if routeErrorMessage}
        <div class="mt-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {routeErrorMessage}
        </div>
      {/if}
    </section>

    <div class="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(330px,0.7fr)]">
      <VehicleRouteMap {vehicle} points={routePoints} {playbackIndex} />

      <aside class="space-y-5">
        <section class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <h2 class="text-base font-semibold text-slate-950">Route summary</h2>
          <dl class="mt-4 space-y-3 text-sm">
            <div class="flex justify-between gap-4">
              <dt class="text-slate-500">Sampled points</dt>
              <dd class="font-semibold text-slate-950">{routePoints.length}</dd>
            </div>
            <div class="flex justify-between gap-4">
              <dt class="text-slate-500">Time interval</dt>
              <dd class="max-w-[13rem] text-right font-semibold text-slate-950">{intervalLabel}</dd>
            </div>
            <div class="flex justify-between gap-4">
              <dt class="text-slate-500">Distance in period</dt>
              <dd class="font-semibold text-slate-950">{formatNumber(distanceInPeriod, 2)} km</dd>
            </div>
          </dl>
        </section>

        <section class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <h2 class="text-base font-semibold text-slate-950">Positions</h2>
          <div class="mt-4 space-y-4 text-sm">
            <div>
              <p class="font-semibold text-slate-950">Starting position</p>
              <p class="mt-1 text-slate-600">
                {#if firstPoint}
                  {formatNumber(firstPoint.latitude, 5)}, {formatNumber(firstPoint.longitude, 5)}
                  - {formatNumber(firstPoint.altitudeMeters, 1)} m
                {:else}
                  n/a
                {/if}
              </p>
            </div>
            <div>
              <p class="font-semibold text-slate-950">Final position</p>
              <p class="mt-1 text-slate-600">
                {#if lastPoint}
                  {formatNumber(lastPoint.latitude, 5)}, {formatNumber(lastPoint.longitude, 5)}
                  - {formatNumber(lastPoint.altitudeMeters, 1)} m
                {:else}
                  n/a
                {/if}
              </p>
            </div>
          </div>
        </section>

        <section class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <h2 class="text-base font-semibold text-slate-950">Playback</h2>
          <p class="mt-2 text-sm text-slate-600">
            {#if currentPlaybackPoint}
              Point {playbackIndex + 1} of {routePoints.length}: {formatDateTime(currentPlaybackPoint.timestamp)}
            {:else}
              No route points available.
            {/if}
          </p>
          <div class="mt-4 grid grid-cols-3 gap-2">
            <button
              class="rounded-md bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              type="button"
              disabled={routePoints.length === 0 || isPlaying}
              on:click={startPlayback}
            >
              Start
            </button>
            <button
              class="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              type="button"
              disabled={!isPlaying}
              on:click={stopPlayback}
            >
              Pausa
            </button>
            <button
              class="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              type="button"
              disabled={routePoints.length === 0}
              on:click={restartPlayback}
            >
              Ricomincia
            </button>
          </div>
        </section>
      </aside>
    </div>

    <section class="space-y-4">
      <div>
        <h2 class="text-base font-semibold text-slate-950">Vehicle charts</h2>
        <p class="mt-1 text-sm text-slate-500">
          Aggregate metrics from the backend. Selected interval: {metricsIntervalLabel}.
        </p>
      </div>

      {#if vehicle.status === "offline"}
        <div class="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          The vehicle is offline: charts show the latest history available for the selected interval.
        </div>
      {/if}

      <MetricsRangeControls bind:selection={rangeSelection} disabled={metricsLoading}>
        <button
          class="self-end rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          type="button"
          disabled={metricsLoading}
          on:click={loadVehicleCharts}
        >
          {metricsLoading ? "Loading..." : "Refresh charts"}
        </button>
      </MetricsRangeControls>

      {#if metricsErrorMessage}
        <div class="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {metricsErrorMessage}
        </div>
      {/if}

      <div class="grid gap-3 sm:grid-cols-3">
        {#each metricSummary as item}
          <article class="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
            <p class="text-sm text-slate-500">{item.label}</p>
            <p class="mt-1 text-2xl font-semibold text-slate-950">{item.value}</p>
          </article>
        {/each}
      </div>

      <div class="grid gap-5 xl:grid-cols-2">
        <MetricChart
          title="Instantaneous speed"
          unit="km/h"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Instantaneous speed", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.instantSpeedKmh)) }]}
        />
        <MetricChart
          title="Average speed"
          unit="km/h"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Average speed", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.rollingAverageSpeedKmh ?? bucket.averageSpeedKmh)), color: "#059669" }]}
        />
        <MetricChart
          title="Battery"
          unit="%"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Battery", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.averageBatteryLevel)), color: "#059669" }]}
        />
        <MetricChart
          title="Efficienza"
          unit="kWh/100 km"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Efficienza", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.averageEfficiencyKwhPer100Km)), color: "#d97706" }]}
        />
        <MetricChart
          title="Energia"
          unit="kWh"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Energia", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.energyKwh)), color: "#7c3aed" }]}
          chartType="bar"
        />
        <MetricChart
          title="Potenza"
          unit="kW"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Potenza", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.averagePowerKw)), color: "#dc2626" }]}
        />
        <MetricChart
          title="Distance"
          unit="km"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Distance", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.distanceKm)), color: "#0891b2" }]}
          chartType="bar"
        />
        <MetricChart
          title="Odometer"
          unit="km"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Odometer", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.odometerKm)), color: "#2563eb" }]}
        />
        <MetricChart
          title="Altitude"
          unit="m"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Altitude", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.averageAltitudeMeters)), color: "#7c3aed" }]}
        />
        <MetricChart
          title="Temperature"
          unit="°C"
          intervalLabel={metricsIntervalLabel}
          labels={metricLabels}
          series={[{ label: "Temperature", values: vehicleMetrics.map((bucket) => safeMetricValue(bucket.averageEngineTemperature)), color: "#dc2626" }]}
        />
        <MetricChart
          title="Errors by type"
          unit="events"
          intervalLabel={metricsIntervalLabel}
          labels={errorTypeLabels}
          series={[{ label: "Errors", values: Array.from(errorsByType.values()), color: "#dc2626" }]}
          chartType="bar"
        />
        <MetricChart
          title="Errors by severity"
          unit="events"
          intervalLabel={metricsIntervalLabel}
          labels={errorSeverityLabels}
          series={[{ label: "Errors", values: Array.from(errorsBySeverity.values()), color: "#d97706" }]}
          chartType="bar"
        />
      </div>
    </section>
  {/if}
</section>
