import { env } from "$env/dynamic/public";

export const apiBaseUrl = (env.PUBLIC_API_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

export type ApiConnectionState = "checking" | "connected" | "disconnected";

export type PaginatedResponse<T> = {
  data: T[];
  pagination: {
    limit: number;
    offset: number;
    total?: number;
  };
};

export type Vehicle = {
  id: string;
  code: string;
  model: string;
  name: string;
  status: string;
  isActive: boolean;
  simulationEnabled: boolean;
  autonomousMode: boolean;
  batteryCapacityKwh: number;
  initialBatteryLevel: number;
  batteryLevel: number;
  initialOdometerKm: number;
  odometerKm: number;
  totalEnergyConsumedKwh: number;
  initialLatitude: number;
  initialLongitude: number;
  initialAltitudeMeters: number;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string | null;
};

export type VehicleSortBy =
  | "code"
  | "model"
  | "name"
  | "status"
  | "batteryLevel"
  | "odometerKm"
  | "createdAt"
  | "updatedAt"
  | "lastSeenAt";

export type VehicleListOptions = {
  limit?: number;
  offset?: number;
  search?: string;
  isActive?: boolean;
  sortBy?: VehicleSortBy;
  order?: "asc" | "desc";
};

export type CreateVehiclePayload = {
  code: string;
  model: string;
  name: string;
  batteryCapacityKwh: number;
  initialBatteryLevel: number;
  initialOdometerKm: number;
  initialLatitude: number;
  initialLongitude: number;
  initialAltitudeMeters: number;
  autonomousMode: boolean;
  simulationEnabled: boolean;
};

export type UpdateVehiclePayload = Omit<CreateVehiclePayload, "code">;

export type DashboardSummary = {
  vehicles: {
    total: number;
    active: number;
    online: number;
    offline: number;
    warning: number;
    critical: number;
    inactive: number;
  };
  telemetry: {
    totalOdometerKm: number;
    totalEnergyConsumedKwh: number;
    averageBatteryLevel: number | null;
    averageSpeedKmh: number | null;
    averageEfficiencyKwhPer100Km: number | null;
  };
  alerts: {
    active: number;
  };
};

export type FleetAlert = {
  id: string;
  vehicleId: string | null;
  type: string;
  severity: string;
  status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
  message: string;
  isActive: boolean;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
};

export type AlertListOptions = {
  limit?: number;
  offset?: number;
  vehicleId?: string;
  type?: string;
  severity?: string;
  status?: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | "";
  from?: string;
  to?: string;
  active?: boolean;
  order?: "asc" | "desc";
};

export type FleetEvent = {
  id: string;
  vehicleId: string | null;
  type: string;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type EventLogOptions = {
  limit?: number;
  offset?: number;
  vehicleId?: string;
  type?: string;
  from?: string;
  to?: string;
  order?: "asc" | "desc";
};

export type LiveEvent = {
  id: string;
  type: string;
  timestamp: string;
  payload: unknown;
};

export type LiveTelemetryPayload = {
  vehicleId: string;
  code: string;
  messageId: string;
  timestamp: string;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  speedKmh: number;
  batteryLevel: number;
  odometerKm: number;
  totalEnergyConsumedKwh: number;
  intervalDistanceKm: number;
  instantaneousEfficiencyKwhPer100Km: number | null;
};

export type RoutePoint = {
  timestamp: string;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  speedKmh: number;
};

export type VehicleRouteOptions = {
  from?: string;
  to?: string;
  limit?: number;
  sampling?: number;
  order?: "asc" | "desc";
};

export type VehicleRouteResponse = {
  data: RoutePoint[];
  pagination: {
    limit: number;
    offset: number;
    sampling: number;
  };
};

export type MetricsRangePreset = "1h" | "6h" | "24h" | "7d" | "30d" | "custom";

export type MetricsQueryOptions = {
  from?: string;
  to?: string;
  bucketSeconds?: number;
};

export type VehicleMetricBucket = {
  bucketStart: string;
  samples: number;
  instantSpeedKmh: number | null;
  averageSpeedKmh: number | null;
  rollingAverageSpeedKmh: number | null;
  averageBatteryLevel: number | null;
  averagePowerKw: number | null;
  averageEfficiencyKwhPer100Km: number | null;
  distanceKm: number | null;
  odometerKm: number | null;
  energyKwh: number | null;
  averageAltitudeMeters: number | null;
  averageEngineTemperature: number | null;
};

export type FleetMetricBucket = {
  bucketStart: string;
  samples: number;
  vehicles: number;
  averageSpeedKmh: number | null;
  averageBatteryLevel: number | null;
  averageEfficiencyKwhPer100Km: number | null;
  distanceKm: number | null;
};

export type ErrorMetricBucket = {
  bucketStart: string;
  type: string;
  severity: string;
  count: number;
};

export type AlertMetricBucket = {
  bucketStart: string;
  severity: string;
  count: number;
};

export type MetricsResponse<T> = {
  bucketSeconds: number;
  data: T[];
};

type ApiErrorBody = {
  error?: string;
  message?: string;
};

export class DashboardApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "DashboardApiError";
    this.status = status;
    this.code = code;
  }
}

const parseErrorBody = async (response: Response): Promise<ApiErrorBody> => {
  try {
    return (await response.json()) as ApiErrorBody;
  } catch {
    return {};
  }
};

export const requestApi = async <T>(path: string, init?: RequestInit): Promise<T> => {
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers: {
        accept: "application/json",
        ...init?.headers
      }
    });
  } catch (error) {
    throw new DashboardApiError(
      0,
      "BACKEND_UNREACHABLE",
      error instanceof Error ? error.message : "Backend unreachable"
    );
  }

  if (!response.ok) {
    const body = await parseErrorBody(response);
    throw new DashboardApiError(
      response.status,
      body.error ?? "API_ERROR",
      body.message ?? `Request failed with status ${response.status}`
    );
  }

  return (await response.json()) as T;
};

export const getHealth = () => requestApi<{ status: string; database: string }>("/health");

export const getDashboardSummary = () => requestApi<DashboardSummary>("/api/dashboard/summary");

const apiDownloadUrl = (path: string, params: URLSearchParams): string =>
  `${apiBaseUrl}${path}?${params.toString()}`;

const vehicleListParams = (options: VehicleListOptions = {}) => {
  const normalized: VehicleListOptions = {
    limit: 20,
    offset: 0,
    sortBy: "createdAt" as VehicleSortBy,
    order: "desc" as const,
    ...options
  };
  const params = new URLSearchParams({
    limit: String(normalized.limit ?? 20),
    offset: String(normalized.offset ?? 0),
    sortBy: normalized.sortBy ?? "createdAt",
    order: normalized.order ?? "desc"
  });

  if (normalized.search !== undefined && normalized.search.trim() !== "") {
    params.set("search", normalized.search.trim());
  }

  if (normalized.isActive !== undefined) {
    params.set("isActive", String(normalized.isActive));
  }

  return params;
};

export const getVehicles = (options: VehicleListOptions | number = {}, offset = 0) => {
  const normalized: VehicleListOptions =
    typeof options === "number"
      ? { limit: options, offset }
      : options;
  const params = vehicleListParams(normalized);

  return requestApi<PaginatedResponse<Vehicle>>(`/api/vehicles?${params.toString()}`);
};

export const buildVehiclesExportUrl = (options: VehicleListOptions = {}) =>
  apiDownloadUrl("/api/export/vehicles", vehicleListParams(options));

export const getVehicle = (vehicleId: string) => requestApi<Vehicle>(`/api/vehicles/${vehicleId}`);

const vehicleHistoryParams = (options: VehicleRouteOptions = {}) => {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 300),
    order: options.order ?? "asc"
  });

  if (options.from !== undefined && options.from !== "") {
    params.set("from", options.from);
  }

  if (options.to !== undefined && options.to !== "") {
    params.set("to", options.to);
  }

  return params;
};

export const getVehicleRoute = (vehicleId: string, options: VehicleRouteOptions = {}) => {
  const params = vehicleHistoryParams(options);
  params.set("sampling", String(options.sampling ?? 1));

  return requestApi<VehicleRouteResponse>(`/api/vehicles/${vehicleId}/route?${params.toString()}`);
};

export const buildVehicleTelemetryExportUrl = (vehicleId: string, options: VehicleRouteOptions = {}) =>
  apiDownloadUrl(`/api/vehicles/${vehicleId}/telemetry/export`, vehicleHistoryParams(options));

const metricsParams = (options: MetricsQueryOptions = {}) => {
  const params = new URLSearchParams({
    bucketSeconds: String(options.bucketSeconds ?? 300)
  });

  if (options.from !== undefined && options.from !== "") {
    params.set("from", options.from);
  }

  if (options.to !== undefined && options.to !== "") {
    params.set("to", options.to);
  }

  return params.toString();
};

export const getVehicleMetrics = (vehicleId: string, options: MetricsQueryOptions = {}) =>
  requestApi<MetricsResponse<VehicleMetricBucket>>(
    `/api/vehicles/${vehicleId}/metrics?${metricsParams(options)}`
  );

export const getVehicleErrorMetrics = (vehicleId: string, options: MetricsQueryOptions = {}) =>
  requestApi<MetricsResponse<ErrorMetricBucket>>(
    `/api/vehicles/${vehicleId}/error-metrics?${metricsParams(options)}`
  );

export const getFleetMetrics = (options: MetricsQueryOptions = {}) =>
  requestApi<MetricsResponse<FleetMetricBucket>>(`/api/fleet/metrics?${metricsParams(options)}`);

export const getFleetErrorMetrics = (options: MetricsQueryOptions = {}) =>
  requestApi<MetricsResponse<ErrorMetricBucket>>(`/api/fleet/error-metrics?${metricsParams(options)}`);

export const getFleetAlertMetrics = (options: MetricsQueryOptions = {}) =>
  requestApi<MetricsResponse<AlertMetricBucket>>(`/api/fleet/alert-metrics?${metricsParams(options)}`);

export const createVehicle = (payload: CreateVehiclePayload) =>
  requestApi<Vehicle>("/api/vehicles", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });

export const updateVehicle = (vehicleId: string, payload: UpdateVehiclePayload) =>
  requestApi<Vehicle>(`/api/vehicles/${vehicleId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });

export const deactivateVehicle = (vehicleId: string) =>
  requestApi<Vehicle>(`/api/vehicles/${vehicleId}/deactivate`, { method: "POST" });

export const reactivateVehicle = (vehicleId: string) =>
  requestApi<Vehicle>(`/api/vehicles/${vehicleId}/reactivate`, { method: "POST" });

export const startVehicleSimulation = (vehicleId: string) =>
  requestApi<Vehicle>(`/api/vehicles/${vehicleId}/simulation/start`, { method: "POST" });

export const stopVehicleSimulation = (vehicleId: string) =>
  requestApi<Vehicle>(`/api/vehicles/${vehicleId}/simulation/stop`, { method: "POST" });

export const getAlerts = (options: AlertListOptions | number = {}, active?: boolean) => {
  const normalized: AlertListOptions =
    typeof options === "number"
      ? { limit: options, offset: 0, active }
      : { limit: 20, offset: 0, order: "desc", ...options };
  const params = new URLSearchParams({
    limit: String(normalized.limit ?? 20),
    offset: String(normalized.offset ?? 0),
    order: normalized.order ?? "desc"
  });

  if (normalized.active !== undefined) {
    params.set("active", String(normalized.active));
  }

  if (normalized.vehicleId !== undefined && normalized.vehicleId !== "") {
    params.set("vehicleId", normalized.vehicleId);
  }

  if (normalized.type !== undefined && normalized.type !== "") {
    params.set("type", normalized.type);
  }

  if (normalized.severity !== undefined && normalized.severity !== "") {
    params.set("severity", normalized.severity);
  }

  if (normalized.status !== undefined && normalized.status !== "") {
    params.set("status", normalized.status);
  }

  if (normalized.from !== undefined && normalized.from !== "") {
    params.set("from", normalized.from);
  }

  if (normalized.to !== undefined && normalized.to !== "") {
    params.set("to", normalized.to);
  }

  return requestApi<PaginatedResponse<FleetAlert>>(`/api/alerts?${params.toString()}`);
};

export const buildAlertsExportUrl = (options: AlertListOptions = {}) => {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 20),
    offset: String(options.offset ?? 0),
    order: options.order ?? "desc"
  });

  if (options.active !== undefined) {
    params.set("active", String(options.active));
  }

  if (options.vehicleId !== undefined && options.vehicleId !== "") {
    params.set("vehicleId", options.vehicleId);
  }

  if (options.type !== undefined && options.type !== "") {
    params.set("type", options.type);
  }

  if (options.severity !== undefined && options.severity !== "") {
    params.set("severity", options.severity);
  }

  if (options.status !== undefined && options.status !== "") {
    params.set("status", options.status);
  }

  if (options.from !== undefined && options.from !== "") {
    params.set("from", options.from);
  }

  if (options.to !== undefined && options.to !== "") {
    params.set("to", options.to);
  }

  return apiDownloadUrl("/api/export/alerts", params);
};

export const acknowledgeAlert = (alertId: string) =>
  requestApi<FleetAlert>(`/api/alerts/${alertId}/acknowledge`, { method: "PATCH" });

export const resolveAlert = (alertId: string) =>
  requestApi<FleetAlert>(`/api/alerts/${alertId}/resolve`, { method: "PATCH" });

export const getEventLog = (options: EventLogOptions | number = {}) => {
  const normalized: EventLogOptions =
    typeof options === "number"
      ? { limit: options, offset: 0, order: "desc" }
      : { limit: 20, offset: 0, order: "desc", ...options };
  const params = new URLSearchParams({
    limit: String(normalized.limit ?? 20),
    offset: String(normalized.offset ?? 0),
    order: normalized.order ?? "desc"
  });

  if (normalized.vehicleId !== undefined && normalized.vehicleId !== "") {
    params.set("vehicleId", normalized.vehicleId);
  }

  if (normalized.type !== undefined && normalized.type !== "") {
    params.set("type", normalized.type);
  }

  if (normalized.from !== undefined && normalized.from !== "") {
    params.set("from", normalized.from);
  }

  if (normalized.to !== undefined && normalized.to !== "") {
    params.set("to", normalized.to);
  }

  return requestApi<PaginatedResponse<FleetEvent>>(`/api/event-log?${params.toString()}`);
};

export const buildEventsExportUrl = (options: EventLogOptions = {}) => {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 20),
    offset: String(options.offset ?? 0),
    order: options.order ?? "desc"
  });

  if (options.vehicleId !== undefined && options.vehicleId !== "") {
    params.set("vehicleId", options.vehicleId);
  }

  if (options.type !== undefined && options.type !== "") {
    params.set("type", options.type);
  }

  if (options.from !== undefined && options.from !== "") {
    params.set("from", options.from);
  }

  if (options.to !== undefined && options.to !== "") {
    params.set("to", options.to);
  }

  return apiDownloadUrl("/api/export/events", params);
};

export const formatNumber = (value: number | null | undefined, fractionDigits = 1): string => {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "n/a";
  }

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits
  }).format(value);
};

export const formatDateTime = (value: string | null): string => {
  if (value === null) {
    return "never";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "short",
    timeStyle: "medium"
  }).format(new Date(value));
};
