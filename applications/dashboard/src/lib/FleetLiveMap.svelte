<script lang="ts">
  import { onMount } from "svelte";
  import type { DivIcon, LatLngBoundsExpression, Map as LeafletMap, Marker, TileLayer } from "leaflet";

  import { formatDateTime, formatNumber, type LiveTelemetryPayload, type Vehicle } from "$lib/api";

  export let vehicles: Vehicle[] = [];
  export let liveTelemetryByVehicle: Record<string, LiveTelemetryPayload> = {};

  let mapElement: HTMLDivElement;
  let map: LeafletMap | null = null;
  let tileLayer: TileLayer | null = null;
  let leaflet: typeof import("leaflet") | null = null;
  let hasFittedBounds = false;
  const markers = new Map<string, Marker>();

  type VehicleMapPoint = {
    latitude: number;
    longitude: number;
    altitudeMeters: number;
    speedKmh: number | null;
    batteryLevel: number;
    timestamp: string | null;
    isLive: boolean;
  };

  const statusColors: Record<string, string> = {
    online: "#059669",
    warning: "#d97706",
    critical: "#dc2626",
    inactive: "#64748b",
    offline: "#334155"
  };

  const escapeHtml = (value: string) =>
    value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

  const getPoint = (vehicle: Vehicle): VehicleMapPoint => {
    const live = liveTelemetryByVehicle[vehicle.id];
    if (live !== undefined) {
      return {
        latitude: live.latitude,
        longitude: live.longitude,
        altitudeMeters: live.altitudeMeters,
        speedKmh: live.speedKmh,
        batteryLevel: live.batteryLevel,
        timestamp: live.timestamp,
        isLive: true
      };
    }

    return {
      latitude: vehicle.initialLatitude,
      longitude: vehicle.initialLongitude,
      altitudeMeters: vehicle.initialAltitudeMeters,
      speedKmh: null,
      batteryLevel: vehicle.batteryLevel,
      timestamp: vehicle.lastSeenAt,
      isLive: false
    };
  };

  const statusColor = (vehicle: Vehicle) => statusColors[vehicle.status] ?? statusColors.offline;

  const markerIcon = (vehicle: Vehicle): DivIcon | null => {
    if (leaflet === null) {
      return null;
    }

    return leaflet.divIcon({
      className: "",
      html: `<span class="fleet-marker" style="background:${statusColor(vehicle)}" aria-hidden="true"></span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      popupAnchor: [0, -12]
    });
  };

  const popupHtml = (vehicle: Vehicle, point: VehicleMapPoint) => `
    <div class="space-y-1 text-sm">
      <p class="font-semibold text-slate-950">${escapeHtml(vehicle.code)} - ${escapeHtml(vehicle.name)}</p>
      <p>Status: <strong>${escapeHtml(vehicle.status)}</strong></p>
      <p>Latitude: <strong>${formatNumber(point.latitude, 5)}</strong></p>
      <p>Longitude: <strong>${formatNumber(point.longitude, 5)}</strong></p>
      <p>Altitude: <strong>${formatNumber(point.altitudeMeters, 1)} m</strong></p>
      <p>Speed: <strong>${point.speedKmh === null ? "n/a" : `${formatNumber(point.speedKmh, 1)} km/h`}</strong></p>
      <p>Battery: <strong>${formatNumber(point.batteryLevel, 0)}%</strong></p>
      <p>Last update: <strong>${point.timestamp === null ? "initial position" : formatDateTime(point.timestamp)}</strong></p>
      <p><a class="font-semibold text-sky-700" href="/vehicles/${vehicle.id}">Open details</a></p>
    </div>
  `;

  const upsertMarkers = () => {
    if (map === null || leaflet === null) {
      return;
    }

    const visibleIds = new Set<string>();
    const bounds: LatLngBoundsExpression = [];

    for (const vehicle of vehicles) {
      const point = getPoint(vehicle);
      if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
        continue;
      }

      visibleIds.add(vehicle.id);
      bounds.push([point.latitude, point.longitude]);

      const icon = markerIcon(vehicle);
      if (icon === null) {
        continue;
      }

      const existing = markers.get(vehicle.id);
      if (existing === undefined) {
        const marker = leaflet.marker([point.latitude, point.longitude], { icon }).addTo(map);
        marker.bindPopup(popupHtml(vehicle, point));
        markers.set(vehicle.id, marker);
      } else {
        existing.setLatLng([point.latitude, point.longitude]);
        existing.setIcon(icon);
        existing.setPopupContent(popupHtml(vehicle, point));
      }
    }

    for (const [vehicleId, marker] of markers) {
      if (!visibleIds.has(vehicleId)) {
        marker.remove();
        markers.delete(vehicleId);
      }
    }

    if (!hasFittedBounds && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
      hasFittedBounds = true;
    }
  };

  $: upsertMarkers();

  onMount(() => {
    void import("leaflet").then((loadedLeaflet) => {
      leaflet = loadedLeaflet;
      map = loadedLeaflet.map(mapElement, { zoomControl: true }).setView([45.4642, 9.19], 11);
      tileLayer = loadedLeaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19
        })
        .addTo(map);
      upsertMarkers();
    });

    return () => {
      markers.clear();
      tileLayer?.remove();
      map?.remove();
      tileLayer = null;
      map = null;
      leaflet = null;
      hasFittedBounds = false;
    };
  });
</script>

<div class="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
  <div class="border-b border-slate-200 px-5 py-4">
    <h2 class="text-base font-semibold text-slate-950">Live fleet map</h2>
    <p class="mt-1 text-sm text-slate-500">Markers update from telemetry SSE events.</p>
  </div>
  <div bind:this={mapElement} class="h-[420px] w-full bg-slate-100"></div>
</div>
