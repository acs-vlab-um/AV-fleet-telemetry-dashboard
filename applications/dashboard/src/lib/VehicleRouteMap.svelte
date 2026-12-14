<script lang="ts">
  import { onMount } from "svelte";
  import type {
    DivIcon,
    LatLngBoundsExpression,
    Map as LeafletMap,
    Marker,
    Polyline,
    TileLayer
  } from "leaflet";

  import type { RoutePoint, Vehicle } from "$lib/api";

  export let vehicle: Vehicle;
  export let points: RoutePoint[] = [];
  export let playbackIndex = 0;

  let mapElement: HTMLDivElement;
  let map: LeafletMap | null = null;
  let tileLayer: TileLayer | null = null;
  let routeLine: Polyline | null = null;
  let startMarker: Marker | null = null;
  let endMarker: Marker | null = null;
  let playbackMarker: Marker | null = null;
  let leaflet: typeof import("leaflet") | null = null;
  let renderedRouteKey = "";
  let routeKey = "";

  const endpointIcon = (label: string, color: string): DivIcon | null => {
    if (leaflet === null) {
      return null;
    }

    return leaflet.divIcon({
      className: "",
      html: `<span class="route-endpoint-marker" style="background:${color};color:#ffffff;font-size:10px;font-weight:700">${label}</span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10]
    });
  };

  const playbackIcon = (): DivIcon | null => {
    if (leaflet === null) {
      return null;
    }

    return leaflet.divIcon({
      className: "",
      html: '<span class="route-playback-marker" aria-hidden="true"></span>',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
      popupAnchor: [0, -10]
    });
  };

  const renderRoute = () => {
    if (map === null || leaflet === null) {
      return;
    }

    routeLine?.remove();
    startMarker?.remove();
    endMarker?.remove();
    playbackMarker?.remove();
    routeLine = null;
    startMarker = null;
    endMarker = null;
    playbackMarker = null;

    if (points.length === 0) {
      map.setView([vehicle.initialLatitude, vehicle.initialLongitude], 13);
      return;
    }

    const coordinates = points.map((point) => [point.latitude, point.longitude] as [number, number]);
    routeLine = leaflet.polyline(coordinates, { color: "#2563eb", weight: 4, opacity: 0.82 }).addTo(map);

    const first = points[0];
    const last = points[points.length - 1];
    const startIcon = endpointIcon("S", "#059669");
    const endIcon = endpointIcon("F", "#dc2626");
    const currentIcon = playbackIcon();

    if (startIcon !== null) {
      startMarker = leaflet
        .marker([first.latitude, first.longitude], { icon: startIcon })
        .bindPopup("Route starting position")
        .addTo(map);
    }

    if (endIcon !== null) {
      endMarker = leaflet
        .marker([last.latitude, last.longitude], { icon: endIcon })
        .bindPopup("Route final position")
        .addTo(map);
    }

    if (currentIcon !== null) {
      const current = points[Math.min(playbackIndex, points.length - 1)] ?? first;
      playbackMarker = leaflet
        .marker([current.latitude, current.longitude], { icon: currentIcon })
        .bindPopup("Route playback")
        .addTo(map);
    }

    const bounds: LatLngBoundsExpression = coordinates;
    map.fitBounds(bounds, { padding: [26, 26], maxZoom: 15 });
  };

  const updatePlaybackMarker = () => {
    if (playbackMarker === null || points.length === 0) {
      return;
    }

    const current = points[Math.min(playbackIndex, points.length - 1)];
    playbackMarker.setLatLng([current.latitude, current.longitude]);
  };

  $: routeKey = points.map((point) => `${point.timestamp}:${point.latitude}:${point.longitude}`).join("|");

  $: if (map !== null && leaflet !== null && routeKey !== renderedRouteKey) {
    renderedRouteKey = routeKey;
    renderRoute();
  }

  $: {
    playbackIndex;
    updatePlaybackMarker();
  }

  onMount(() => {
    void import("leaflet").then((loadedLeaflet) => {
      leaflet = loadedLeaflet;
      map = loadedLeaflet.map(mapElement, { zoomControl: true }).setView(
        [vehicle.initialLatitude, vehicle.initialLongitude],
        13
      );
      tileLayer = loadedLeaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19
        })
        .addTo(map);
      renderRoute();
    });

    return () => {
      routeLine?.remove();
      startMarker?.remove();
      endMarker?.remove();
      playbackMarker?.remove();
      tileLayer?.remove();
      map?.remove();
      routeLine = null;
      startMarker = null;
      endMarker = null;
      playbackMarker = null;
      tileLayer = null;
      map = null;
      leaflet = null;
      renderedRouteKey = "";
    };
  });
</script>

<div class="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
  <div bind:this={mapElement} class="h-[430px] w-full bg-slate-100"></div>
</div>
