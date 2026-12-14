import { randomUUID } from "node:crypto";

import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import { z, ZodError } from "zod";

import { createAlertService, toAlertDto as mapAlertDto } from "../alerts/service.js";
import { HttpError } from "../errors.js";
import type { LiveEventBus } from "../live/event-bus.js";
import { toVehicleDto } from "../vehicles/mapper.js";
import { listVehiclesQuerySchema } from "../vehicles/schemas.js";
import { createVehicleService } from "../vehicles/service.js";

type AnalyticsRoutesOptions = {
  pool: pg.Pool;
  liveEventBus: LiveEventBus;
};

const maxTelemetryLimit = 500;
const maxRouteLimit = 1000;
const maxEventLimit = 200;
const maxAlertLimit = 200;
const defaultLimit = 100;
const allowedSseOrigins = [
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
  "https://127.0.0.1:5443",
  "https://localhost:5443",
  "https://127.0.0.1:4174",
  "https://localhost:4174"
];

const uuidParamsSchema = z.object({
  vehicleId: z.uuid()
});

const alertParamsSchema = z.object({
  alertId: z.uuid()
});

const orderSchema = z.enum(["asc", "desc"]).default("desc");

const historyQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(maxTelemetryLimit).default(defaultLimit),
  offset: z.coerce.number().int().min(0).default(0),
  order: orderSchema
});

const routeQuerySchema = historyQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(maxRouteLimit).default(500),
  sampling: z.coerce.number().int().min(1).max(100).default(1)
});

const eventQuerySchema = z.object({
  vehicleId: z.uuid().optional(),
  type: z.string().trim().min(1).max(120).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(maxEventLimit).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  order: orderSchema
});

const alertQuerySchema = z.object({
  vehicleId: z.uuid().optional(),
  type: z.string().trim().min(1).max(80).optional(),
  severity: z.string().trim().min(1).max(80).optional(),
  status: z.enum(["ACTIVE", "ACKNOWLEDGED", "RESOLVED"]).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  active: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(maxAlertLimit).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  order: orderSchema
});

const metricsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  bucketSeconds: z.coerce.number().int().min(60).max(86_400).default(300)
});

const errorEventTypes = [
  "telemetry.invalid_payload",
  "telemetry.duplicate",
  "telemetry.impossible_jump",
  "telemetry.out_of_order",
  "telemetry.inactive_vehicle",
  "telemetry.unknown_vehicle",
  "vehicle_status.invalid_payload"
];

const parseOrThrow = <T>(parse: () => T): T => {
  try {
    return parse();
  } catch (error) {
    if (error instanceof ZodError) {
      throw new HttpError(400, "VALIDATION_ERROR", error.issues[0]?.message ?? "Invalid input");
    }

    throw error;
  }
};

const toIso = (value: Date | string | null): string | null => {
  if (value === null) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
};

const csvEscape = (value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }

  const text = value instanceof Date ? value.toISOString() : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const toCsv = (headers: string[], rows: unknown[][]): string =>
  `${[headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n")}\n`;

const sendCsv = (reply: FastifyReply, filename: string, csv: string) =>
  reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${filename}"`)
    .send(csv);

const addTimeFilters = (
  filters: string[],
  values: unknown[],
  from: string | undefined,
  to: string | undefined,
  column = "timestamp"
): void => {
  if (from !== undefined) {
    values.push(new Date(from));
    filters.push(`${column} >= $${values.length}`);
  }

  if (to !== undefined) {
    values.push(new Date(to));
    filters.push(`${column} <= $${values.length}`);
  }
};

const vehicleExists = async (pool: pg.Pool, vehicleId: string): Promise<void> => {
  const result = await pool.query("SELECT 1 FROM vehicles WHERE id = $1", [vehicleId]);
  if (result.rowCount === 0) {
    throw new HttpError(404, "VEHICLE_NOT_FOUND", "Vehicle not found");
  }
};

const bucketExpression = (column: string, parameterIndex: number): string =>
  `to_timestamp(floor(extract(epoch from ${column}) / $${parameterIndex}) * $${parameterIndex})`;

const severityForEventType = (eventType: string): "info" | "warning" | "critical" => {
  if (eventType.includes("impossible") || eventType.includes("unknown")) {
    return "critical";
  }

  if (eventType.includes("invalid") || eventType.includes("out_of_order") || eventType.includes("inactive")) {
    return "warning";
  }

  return "info";
};

const errorResponseSchema = {
  type: "object",
  properties: {
    error: { type: "string", example: "VALIDATION_ERROR" },
    message: { type: "string", example: "Invalid input" }
  },
  required: ["error", "message"]
};

export const analyticsRoutes: FastifyPluginAsync<AnalyticsRoutesOptions> = async (
  fastify,
  options
) => {
  fastify.get(
    "/api/dashboard/summary",
    {
      schema: {
        tags: ["dashboard"],
        summary: "Aggregated fleet summary",
        response: {
          200: {
            type: "object",
            properties: {
              vehicles: { type: "object", additionalProperties: true },
              telemetry: { type: "object", additionalProperties: true },
              alerts: { type: "object", additionalProperties: true }
            },
            example: {
              vehicles: { total: 3, active: 3, online: 1, offline: 2 },
              telemetry: { totalOdometerKm: 12.3, averageBatteryLevel: 88.4 },
              alerts: { active: 0 }
            }
          },
          500: errorResponseSchema
        }
      }
    },
    async () => {
      const vehicles = await options.pool.query<{
        total: number;
        active: number;
        online: number;
        offline: number;
        warning: number;
        critical: number;
        inactive: number;
        total_odometer_km: number | null;
        total_energy_consumed_kwh: number | null;
        average_battery_level: number | null;
      }>(
        `
          SELECT
            count(*)::int AS total,
            count(*) FILTER (WHERE is_active)::int AS active,
            count(*) FILTER (WHERE status = 'online')::int AS online,
            count(*) FILTER (WHERE status = 'offline')::int AS offline,
            count(*) FILTER (WHERE status = 'warning')::int AS warning,
            count(*) FILTER (WHERE status = 'critical')::int AS critical,
            count(*) FILTER (WHERE status = 'inactive')::int AS inactive,
            sum(odometer_km) AS total_odometer_km,
            sum(total_energy_consumed_kwh) AS total_energy_consumed_kwh,
            avg(battery_level) AS average_battery_level
          FROM vehicles
        `
      );
      const alerts = await options.pool.query<{ active: number }>(
        "SELECT count(*)::int AS active FROM alerts WHERE is_active"
      );
      const latestTelemetry = await options.pool.query<{
        average_speed_kmh: number | null;
        average_efficiency_kwh_per_100_km: number | null;
      }>(
        `
          SELECT
            avg(speed_kmh) AS average_speed_kmh,
            avg(average_efficiency_kwh_per_100_km) AS average_efficiency_kwh_per_100_km
          FROM (
            SELECT DISTINCT ON (vehicle_id)
              vehicle_id,
              speed_kmh,
              average_efficiency_kwh_per_100_km
            FROM telemetry
            ORDER BY vehicle_id, timestamp DESC
          ) latest
        `
      );

      const vehicleRow = vehicles.rows[0];
      const latestRow = latestTelemetry.rows[0];

      return {
        vehicles: {
          total: vehicleRow?.total ?? 0,
          active: vehicleRow?.active ?? 0,
          online: vehicleRow?.online ?? 0,
          offline: vehicleRow?.offline ?? 0,
          warning: vehicleRow?.warning ?? 0,
          critical: vehicleRow?.critical ?? 0,
          inactive: vehicleRow?.inactive ?? 0
        },
        telemetry: {
          totalOdometerKm: vehicleRow?.total_odometer_km ?? 0,
          totalEnergyConsumedKwh: vehicleRow?.total_energy_consumed_kwh ?? 0,
          averageBatteryLevel: vehicleRow?.average_battery_level ?? null,
          averageSpeedKmh: latestRow?.average_speed_kmh ?? null,
          averageEfficiencyKwhPer100Km:
            latestRow?.average_efficiency_kwh_per_100_km ?? null
        },
        alerts: {
          active: alerts.rows[0]?.active ?? 0
        }
      };
    }
  );

  fastify.get(
    "/api/export/vehicles",
    {
      schema: {
        tags: ["exports"],
        summary: "Export the current vehicle selection as CSV",
        response: { 200: { type: "string" }, 400: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const query = parseOrThrow(() => listVehiclesQuerySchema.parse(request.query));
      const result = await createVehicleService(options.pool).list(query);
      const rows = result.data.map(toVehicleDto);

      return sendCsv(
        reply,
        "vehicles.csv",
        toCsv(
          [
            "code",
            "model",
            "name",
            "status",
            "isActive",
            "simulationEnabled",
            "batteryLevel",
            "odometerKm",
            "lastSeenAt"
          ],
          rows.map((vehicle) => [
            vehicle.code,
            vehicle.model,
            vehicle.name,
            vehicle.status,
            vehicle.isActive,
            vehicle.simulationEnabled,
            vehicle.batteryLevel,
            vehicle.odometerKm,
            vehicle.lastSeenAt
          ])
        )
      );
    }
  );

  fastify.get(
    "/api/export/events",
    {
      schema: {
        tags: ["exports"],
        summary: "Export the current event selection as CSV",
        response: { 200: { type: "string" }, 400: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const query = parseOrThrow(() => eventQuerySchema.parse(request.query));
      const result = await listEvents(options.pool, query);

      return sendCsv(
        reply,
        "registro-events.csv",
        toCsv(
          ["createdAt", "vehicleId", "type", "message", "metadata"],
          result.data.map((event) => [
            event.createdAt,
            event.vehicleId,
            event.type,
            event.message,
            event.metadata === null ? "" : JSON.stringify(event.metadata)
          ])
        )
      );
    }
  );

  fastify.get(
    "/api/export/alerts",
    {
      schema: {
        tags: ["exports"],
        summary: "Export the current alert selection as CSV",
        response: { 200: { type: "string" }, 400: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const query = parseOrThrow(() => alertQuerySchema.parse(request.query));
      const result = await listAlerts(options.pool, query);

      return sendCsv(
        reply,
        "alerts.csv",
        toCsv(
          [
            "createdAt",
            "vehicleId",
            "type",
            "severity",
            "status",
            "isActive",
            "message",
            "acknowledgedAt",
            "resolvedAt"
          ],
          result.data.map((alert) => [
            alert.createdAt,
            alert.vehicleId,
            alert.type,
            alert.severity,
            alert.status,
            alert.isActive,
            alert.message,
            alert.acknowledgedAt,
            alert.resolvedAt
          ])
        )
      );
    }
  );

  fastify.get(
    "/api/vehicles/:vehicleId/telemetry",
    {
      schema: {
        tags: ["vehicles"],
        summary: "Limited telemetry history for a vehicle",
        params: {
          type: "object",
          properties: { vehicleId: { type: "string", format: "uuid" } },
          required: ["vehicleId"]
        },
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            limit: { type: "integer", minimum: 1, maximum: maxTelemetryLimit, default: 100 },
            offset: { type: "integer", minimum: 0, default: 0 },
            order: { type: "string", enum: ["asc", "desc"], default: "desc" }
          }
        },
        response: {
          200: {
            type: "object",
            properties: {
              data: { type: "array", items: { type: "object", additionalProperties: true } },
              pagination: { type: "object", additionalProperties: true }
            }
          },
          400: errorResponseSchema,
          404: errorResponseSchema
        }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => uuidParamsSchema.parse(request.params));
      const query = parseOrThrow(() => historyQuerySchema.parse(request.query));
      await vehicleExists(options.pool, params.vehicleId);

      const values: unknown[] = [params.vehicleId];
      const filters = ["vehicle_id = $1"];
      addTimeFilters(filters, values, query.from, query.to);
      values.push(query.limit, query.offset);
      const limitIndex = values.length - 1;
      const offsetIndex = values.length;

      const rows = await options.pool.query(
        `
          SELECT *
          FROM telemetry
          WHERE ${filters.join(" AND ")}
          ORDER BY timestamp ${query.order === "asc" ? "ASC" : "DESC"}
          LIMIT $${limitIndex} OFFSET $${offsetIndex}
        `,
        values
      );
      const total = await options.pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM telemetry WHERE ${filters.join(" AND ")}`,
        values.slice(0, values.length - 2)
      );

      return {
        data: rows.rows.map((row) => ({
          id: row.id,
          messageId: row.message_id,
          vehicleId: row.vehicle_id,
          timestamp: toIso(row.timestamp),
          latitude: row.latitude,
          longitude: row.longitude,
          altitudeMeters: row.altitude_meters,
          speedKmh: row.speed_kmh,
          batteryLevel: row.battery_level,
          engineTemperature: row.engine_temperature,
          heading: row.heading,
          acceleration: row.acceleration,
          autonomousMode: row.autonomous_mode,
          distanceDeltaKm: row.distance_delta_km,
          intervalDistanceKm: row.interval_distance_km,
          energyDeltaKwh: row.energy_delta_kwh,
          instantaneousPowerKw: row.instantaneous_power_kw,
          odometerKm: row.odometer_km,
          totalEnergyConsumedKwh: row.total_energy_consumed_kwh,
          instantaneousEfficiencyKwhPer100Km:
            row.instantaneous_efficiency_kwh_per_100_km,
          averageEfficiencyKwhPer100Km: row.average_efficiency_kwh_per_100_km,
          averageSpeedKmh: row.average_speed_kmh
        })),
        pagination: {
          limit: query.limit,
          offset: query.offset,
          total: total.rows[0]?.total ?? 0
        }
      };
    }
  );

  fastify.get(
    "/api/vehicles/:vehicleId/telemetry/export",
    {
      schema: {
        tags: ["exports"],
        summary: "Export selected telemetry history as CSV",
        response: { 200: { type: "string" }, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const params = parseOrThrow(() => uuidParamsSchema.parse(request.params));
      const query = parseOrThrow(() => historyQuerySchema.parse(request.query));
      await vehicleExists(options.pool, params.vehicleId);

      const values: unknown[] = [params.vehicleId];
      const filters = ["vehicle_id = $1"];
      addTimeFilters(filters, values, query.from, query.to);
      values.push(query.limit, query.offset);
      const limitIndex = values.length - 1;
      const offsetIndex = values.length;

      const rows = await options.pool.query(
        `
          SELECT
            timestamp,
            latitude,
            longitude,
            altitude_meters,
            speed_kmh,
            battery_level,
            engine_temperature,
            odometer_km,
            total_energy_consumed_kwh,
            instantaneous_power_kw,
            instantaneous_efficiency_kwh_per_100_km,
            average_efficiency_kwh_per_100_km,
            average_speed_kmh
          FROM telemetry
          WHERE ${filters.join(" AND ")}
          ORDER BY timestamp ${query.order === "asc" ? "ASC" : "DESC"}
          LIMIT $${limitIndex} OFFSET $${offsetIndex}
        `,
        values
      );

      return sendCsv(
        reply,
        `telemetry-${params.vehicleId}.csv`,
        toCsv(
          [
            "timestamp",
            "latitude",
            "longitude",
            "altitudeMeters",
            "speedKmh",
            "batteryLevel",
            "engineTemperature",
            "odometerKm",
            "totalEnergyConsumedKwh",
            "instantaneousPowerKw",
            "instantaneousEfficiencyKwhPer100Km",
            "averageEfficiencyKwhPer100Km",
            "averageSpeedKmh"
          ],
          rows.rows.map((row) => [
            toIso(row.timestamp),
            row.latitude,
            row.longitude,
            row.altitude_meters,
            row.speed_kmh,
            row.battery_level,
            row.engine_temperature,
            row.odometer_km,
            row.total_energy_consumed_kwh,
            row.instantaneous_power_kw,
            row.instantaneous_efficiency_kwh_per_100_km,
            row.average_efficiency_kwh_per_100_km,
            row.average_speed_kmh
          ])
        )
      );
    }
  );

  fastify.get(
    "/api/vehicles/:vehicleId/route",
    {
      schema: {
        tags: ["vehicles"],
        summary: "Limited historical route for a vehicle",
        params: {
          type: "object",
          properties: { vehicleId: { type: "string", format: "uuid" } },
          required: ["vehicleId"]
        },
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            limit: { type: "integer", minimum: 1, maximum: maxRouteLimit, default: 500 },
            sampling: { type: "integer", minimum: 1, maximum: 100, default: 1 },
            offset: { type: "integer", minimum: 0, default: 0 },
            order: { type: "string", enum: ["asc", "desc"], default: "desc" }
          }
        },
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => uuidParamsSchema.parse(request.params));
      const query = parseOrThrow(() => routeQuerySchema.parse(request.query));
      await vehicleExists(options.pool, params.vehicleId);

      const values: unknown[] = [params.vehicleId];
      const filters = ["vehicle_id = $1"];
      addTimeFilters(filters, values, query.from, query.to);
      values.push(query.sampling, query.limit, query.offset);
      const samplingIndex = values.length - 2;
      const limitIndex = values.length - 1;
      const offsetIndex = values.length;
      const rows = await options.pool.query(
        `
          SELECT timestamp, latitude, longitude, altitude_meters, speed_kmh
          FROM (
            SELECT
              timestamp,
              latitude,
              longitude,
              altitude_meters,
              speed_kmh,
              row_number() OVER (ORDER BY timestamp ${query.order === "asc" ? "ASC" : "DESC"}) AS sample_index
            FROM telemetry
            WHERE ${filters.join(" AND ")}
          ) sampled_route
          WHERE $${samplingIndex} = 1 OR ((sample_index - 1) % $${samplingIndex}) = 0
          ORDER BY timestamp ${query.order === "asc" ? "ASC" : "DESC"}
          LIMIT $${limitIndex} OFFSET $${offsetIndex}
        `,
        values
      );

      return {
        data: rows.rows.map((row) => ({
          timestamp: toIso(row.timestamp),
          latitude: row.latitude,
          longitude: row.longitude,
          altitudeMeters: row.altitude_meters,
          speedKmh: row.speed_kmh
        })),
        pagination: { limit: query.limit, offset: query.offset, sampling: query.sampling }
      };
    }
  );

  fastify.get(
    "/api/vehicles/:vehicleId/metrics",
    {
      schema: {
        tags: ["vehicles"],
        summary: "Aggregate metrics by time bucket",
        params: {
          type: "object",
          properties: { vehicleId: { type: "string", format: "uuid" } },
          required: ["vehicleId"]
        },
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            bucketSeconds: { type: "integer", minimum: 60, maximum: 86400, default: 300 }
          }
        },
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => uuidParamsSchema.parse(request.params));
      const query = parseOrThrow(() => metricsQuerySchema.parse(request.query));
      await vehicleExists(options.pool, params.vehicleId);

      const values: unknown[] = [params.vehicleId, query.bucketSeconds];
      const filters = ["vehicle_id = $1"];
      addTimeFilters(filters, values, query.from, query.to);
      const rows = await options.pool.query(
        `
          SELECT
            ${bucketExpression("timestamp", 2)} AS bucket_start,
            count(*)::int AS samples,
            avg(speed_kmh) AS instant_speed_kmh,
            avg(speed_kmh) AS average_speed_kmh,
            avg(average_speed_kmh) AS rolling_average_speed_kmh,
            avg(battery_level) AS average_battery_level,
            avg(instantaneous_power_kw) AS average_power_kw,
            avg(instantaneous_efficiency_kwh_per_100_km) AS average_efficiency_kwh_per_100_km,
            max(odometer_km) - min(odometer_km) AS distance_km,
            max(odometer_km) AS odometer_km,
            sum(energy_delta_kwh) AS energy_kwh,
            avg(altitude_meters) AS average_altitude_meters,
            avg(engine_temperature) AS average_engine_temperature
          FROM telemetry
          WHERE ${filters.join(" AND ")}
          GROUP BY bucket_start
          ORDER BY bucket_start ASC
        `,
        values
      );

      return {
        bucketSeconds: query.bucketSeconds,
        data: rows.rows.map((row) => ({
          bucketStart: toIso(row.bucket_start),
          samples: row.samples,
          instantSpeedKmh: row.instant_speed_kmh,
          averageSpeedKmh: row.average_speed_kmh,
          rollingAverageSpeedKmh: row.rolling_average_speed_kmh,
          averageBatteryLevel: row.average_battery_level,
          averagePowerKw: row.average_power_kw,
          averageEfficiencyKwhPer100Km: row.average_efficiency_kwh_per_100_km,
          distanceKm: row.distance_km,
          odometerKm: row.odometer_km,
          energyKwh: row.energy_kwh,
          averageAltitudeMeters: row.average_altitude_meters,
          averageEngineTemperature: row.average_engine_temperature
        }))
      };
    }
  );

  fastify.get(
    "/api/vehicles/:vehicleId/error-metrics",
    {
      schema: {
        tags: ["vehicles"],
        summary: "Aggregated errors by type and severity for a vehicle",
        params: {
          type: "object",
          properties: { vehicleId: { type: "string", format: "uuid" } },
          required: ["vehicleId"]
        },
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            bucketSeconds: { type: "integer", minimum: 60, maximum: 86400, default: 300 }
          }
        },
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => uuidParamsSchema.parse(request.params));
      const query = parseOrThrow(() => metricsQuerySchema.parse(request.query));
      await vehicleExists(options.pool, params.vehicleId);

      const values: unknown[] = [params.vehicleId, query.bucketSeconds, errorEventTypes];
      const filters = ["vehicle_id = $1", "event_type = ANY($3)"];
      addTimeFilters(filters, values, query.from, query.to, "created_at");

      const rows = await options.pool.query<{
        bucket_start: Date | string | null;
        event_type: string;
        count: number;
      }>(
        `
          SELECT
            ${bucketExpression("created_at", 2)} AS bucket_start,
            event_type,
            count(*)::int AS count
          FROM vehicle_events
          WHERE ${filters.join(" AND ")}
          GROUP BY bucket_start, event_type
          ORDER BY bucket_start ASC, event_type ASC
        `,
        values
      );

      return {
        bucketSeconds: query.bucketSeconds,
        data: rows.rows.map((row) => ({
          bucketStart: toIso(row.bucket_start),
          type: row.event_type,
          severity: severityForEventType(row.event_type),
          count: row.count
        }))
      };
    }
  );

  fastify.get(
    "/api/fleet/metrics",
    {
      schema: {
        tags: ["dashboard"],
        summary: "Aggregated fleet metrics by time bucket",
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            bucketSeconds: { type: "integer", minimum: 60, maximum: 86400, default: 300 }
          }
        },
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
      }
    },
    async (request) => {
      const query = parseOrThrow(() => metricsQuerySchema.parse(request.query));
      const values: unknown[] = [query.bucketSeconds];
      const filters: string[] = [];
      addTimeFilters(filters, values, query.from, query.to);
      const where = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

      const rows = await options.pool.query(
        `
          SELECT
            ${bucketExpression("timestamp", 1)} AS bucket_start,
            count(*)::int AS samples,
            count(DISTINCT vehicle_id)::int AS vehicles,
            avg(speed_kmh) AS average_speed_kmh,
            avg(battery_level) AS average_battery_level,
            avg(instantaneous_efficiency_kwh_per_100_km) AS average_efficiency_kwh_per_100_km,
            sum(interval_distance_km) AS distance_km
          FROM telemetry
          ${where}
          GROUP BY bucket_start
          ORDER BY bucket_start ASC
        `,
        values
      );

      return {
        bucketSeconds: query.bucketSeconds,
        data: rows.rows.map((row) => ({
          bucketStart: toIso(row.bucket_start),
          samples: row.samples,
          vehicles: row.vehicles,
          averageSpeedKmh: row.average_speed_kmh,
          averageBatteryLevel: row.average_battery_level,
          averageEfficiencyKwhPer100Km: row.average_efficiency_kwh_per_100_km,
          distanceKm: row.distance_km
        }))
      };
    }
  );

  fastify.get(
    "/api/fleet/error-metrics",
    {
      schema: {
        tags: ["dashboard"],
        summary: "Aggregated fleet errors by time bucket",
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            bucketSeconds: { type: "integer", minimum: 60, maximum: 86400, default: 300 }
          }
        },
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
      }
    },
    async (request) => {
      const query = parseOrThrow(() => metricsQuerySchema.parse(request.query));
      const values: unknown[] = [query.bucketSeconds, errorEventTypes];
      const filters = ["event_type = ANY($2)"];
      addTimeFilters(filters, values, query.from, query.to, "created_at");

      const rows = await options.pool.query<{
        bucket_start: Date | string | null;
        event_type: string;
        count: number;
      }>(
        `
          SELECT
            ${bucketExpression("created_at", 1)} AS bucket_start,
            event_type,
            count(*)::int AS count
          FROM vehicle_events
          WHERE ${filters.join(" AND ")}
          GROUP BY bucket_start, event_type
          ORDER BY bucket_start ASC, event_type ASC
        `,
        values
      );

      return {
        bucketSeconds: query.bucketSeconds,
        data: rows.rows.map((row) => ({
          bucketStart: toIso(row.bucket_start),
          type: row.event_type,
          severity: severityForEventType(row.event_type),
          count: row.count
        }))
      };
    }
  );

  fastify.get(
    "/api/fleet/alert-metrics",
    {
      schema: {
        tags: ["dashboard"],
        summary: "Aggregated fleet alerts by time bucket",
        querystring: {
          type: "object",
          properties: {
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
            bucketSeconds: { type: "integer", minimum: 60, maximum: 86400, default: 300 }
          }
        },
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
      }
    },
    async (request) => {
      const query = parseOrThrow(() => metricsQuerySchema.parse(request.query));
      const values: unknown[] = [query.bucketSeconds];
      const filters: string[] = [];
      addTimeFilters(filters, values, query.from, query.to, "created_at");
      const where = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

      const rows = await options.pool.query<{
        bucket_start: Date | string | null;
        severity: string;
        count: number;
      }>(
        `
          SELECT
            ${bucketExpression("created_at", 1)} AS bucket_start,
            severity,
            count(*)::int AS count
          FROM alerts
          ${where}
          GROUP BY bucket_start, severity
          ORDER BY bucket_start ASC, severity ASC
        `,
        values
      );

      return {
        bucketSeconds: query.bucketSeconds,
        data: rows.rows.map((row) => ({
          bucketStart: toIso(row.bucket_start),
          severity: row.severity,
          count: row.count
        }))
      };
    }
  );

  fastify.get(
    "/api/vehicles/:vehicleId/events",
    {
      schema: {
        tags: ["events"],
        summary: "Limited event history for a vehicle",
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => uuidParamsSchema.parse(request.params));
      const query = parseOrThrow(() => eventQuerySchema.parse(request.query));
      await vehicleExists(options.pool, params.vehicleId);
      return listEvents(options.pool, { ...query, vehicleId: params.vehicleId });
    }
  );

  const eventLogHandler = async (request: FastifyRequest) => {
    const query = parseOrThrow(() => eventQuerySchema.parse(request.query));
    return listEvents(options.pool, query);
  };

  fastify.get(
    "/api/event-log",
    {
      schema: {
        tags: ["events"],
        summary: "Global REST event history",
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
      }
    },
    eventLogHandler
  );

  fastify.get(
    "/api/events",
    {
      schema: {
        tags: ["events"],
        summary: "REST alias for global event history",
        description: "The SSE stream uses /api/live-events to avoid route conflicts.",
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
      }
    },
    eventLogHandler
  );

  fastify.get(
    "/api/alerts",
    {
      schema: {
        tags: ["alerts"],
        summary: "List alerts with filters and pagination",
        response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
      }
    },
    async (request) => {
      const query = parseOrThrow(() => alertQuerySchema.parse(request.query));
      return listAlerts(options.pool, query);
    }
  );

  fastify.patch(
    "/api/alerts/:alertId/acknowledge",
    {
      schema: {
        tags: ["alerts"],
        summary: "Acknowledge an alert",
        params: {
          type: "object",
          properties: { alertId: { type: "string", format: "uuid" } },
          required: ["alertId"]
        },
        response: { 200: { type: "object", additionalProperties: true }, 404: errorResponseSchema }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => alertParamsSchema.parse(request.params));
      return createAlertService(options.pool, options.liveEventBus).acknowledge(params.alertId);
    }
  );

  fastify.patch(
    "/api/alerts/:alertId/resolve",
    {
      schema: {
        tags: ["alerts"],
        summary: "Resolve an alert",
        params: {
          type: "object",
          properties: { alertId: { type: "string", format: "uuid" } },
          required: ["alertId"]
        },
        response: { 200: { type: "object", additionalProperties: true }, 404: errorResponseSchema }
      }
    },
    async (request) => {
      const params = parseOrThrow(() => alertParamsSchema.parse(request.params));
      return createAlertService(options.pool, options.liveEventBus).resolve(params.alertId);
    }
  );

  fastify.get(
    "/api/live-events",
    {
      schema: {
        tags: ["events"],
        summary: "SSE stream for live events",
        response: {
          200: {
            description: "text/event-stream with periodic heartbeat",
            type: "string",
            example: "event: heartbeat\\ndata: {\"timestamp\":\"2026-01-01T00:00:00.000Z\"}\\n\\n"
          }
        }
      }
    },
    async (request, reply) => {
      const requestOrigin = request.headers.origin;
      const allowedOrigin =
        requestOrigin !== undefined && allowedSseOrigins.includes(requestOrigin)
          ? requestOrigin
          : undefined;

      reply.raw.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
        ...(allowedOrigin === undefined ? {} : { "access-control-allow-origin": allowedOrigin })
      });

      const writeEvent = (event: string, data: unknown, id?: string) => {
        if (id !== undefined) {
          reply.raw.write(`id: ${id}\n`);
        }
        reply.raw.write(`event: ${event}\n`);
        reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
      };

      writeEvent("connected", { timestamp: new Date().toISOString() }, randomUUID());

      const unsubscribe = options.liveEventBus.subscribe((event) => {
        writeEvent(event.type, event, event.id);
      });
      const heartbeat = setInterval(() => {
        writeEvent("heartbeat", { timestamp: new Date().toISOString() }, randomUUID());
      }, 15_000);

      request.raw.on("close", () => {
        clearInterval(heartbeat);
        unsubscribe();
      });

      return reply;
    }
  );
};

const listEvents = async (
  pool: pg.Pool,
  query: z.infer<typeof eventQuerySchema>
) => {
  const values: unknown[] = [];
  const filters: string[] = [];
  if (query.vehicleId !== undefined) {
    values.push(query.vehicleId);
    filters.push(`vehicle_id = $${values.length}`);
  }
  if (query.type !== undefined) {
    values.push(query.type);
    filters.push(`event_type = $${values.length}`);
  }
  addTimeFilters(filters, values, query.from, query.to, "created_at");
  const where = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";
  values.push(query.limit, query.offset);
  const limitIndex = values.length - 1;
  const offsetIndex = values.length;
  const rows = await pool.query(
    `
      SELECT id, vehicle_id, event_type, message, metadata, created_at
      FROM vehicle_events
      ${where}
      ORDER BY created_at ${query.order === "asc" ? "ASC" : "DESC"}
      LIMIT $${limitIndex} OFFSET $${offsetIndex}
    `,
    values
  );
  const total = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM vehicle_events ${where}`,
    values.slice(0, values.length - 2)
  );

  return {
    data: rows.rows.map((row) => ({
      id: row.id,
      vehicleId: row.vehicle_id,
      type: row.event_type,
      message: row.message,
      metadata: row.metadata === null ? null : JSON.parse(row.metadata),
      createdAt: toIso(row.created_at)
    })),
    pagination: { limit: query.limit, offset: query.offset, total: total.rows[0]?.total ?? 0 }
  };
};

const listAlerts = async (
  pool: pg.Pool,
  query: z.infer<typeof alertQuerySchema>
) => {
  const values: unknown[] = [];
  const filters: string[] = [];

  if (query.vehicleId !== undefined) {
    values.push(query.vehicleId);
    filters.push(`vehicle_id = $${values.length}`);
  }
  if (query.type !== undefined) {
    values.push(query.type);
    filters.push(`type = $${values.length}`);
  }
  if (query.severity !== undefined) {
    values.push(query.severity);
    filters.push(`severity = $${values.length}`);
  }
  if (query.active !== undefined) {
    values.push(query.active);
    filters.push(`is_active = $${values.length}`);
  }
  if (query.status === "ACTIVE") {
    filters.push("resolved_at IS NULL AND acknowledged_at IS NULL");
  } else if (query.status === "ACKNOWLEDGED") {
    filters.push("resolved_at IS NULL AND acknowledged_at IS NOT NULL");
  } else if (query.status === "RESOLVED") {
    filters.push("resolved_at IS NOT NULL");
  }
  addTimeFilters(filters, values, query.from, query.to, "created_at");

  const where = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";
  values.push(query.limit, query.offset);
  const limitIndex = values.length - 1;
  const offsetIndex = values.length;
  const rows = await pool.query(
    `
      SELECT *
      FROM alerts
      ${where}
      ORDER BY created_at ${query.order === "asc" ? "ASC" : "DESC"}
      LIMIT $${limitIndex} OFFSET $${offsetIndex}
    `,
    values
  );
  const total = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM alerts ${where}`,
    values.slice(0, values.length - 2)
  );

  return {
    data: rows.rows.map(mapAlertDto),
    pagination: { limit: query.limit, offset: query.offset, total: total.rows[0]?.total ?? 0 }
  };
};
