import { randomUUID } from "node:crypto";

import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { createPool } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";
import { createTelemetryService } from "../telemetry/service.js";
import { createVehicleService } from "../vehicles/service.js";

const parseJson = <T>(payload: string): T => JSON.parse(payload) as T;

const baseVehicle = {
  code: "VEH-API",
  model: "AV-X",
  name: "Vehicle API",
  status: "offline" as const,
  autonomousMode: true,
  batteryCapacityKwh: 80,
  batteryLevel: 90,
  initialLatitude: 45.4642,
  initialLongitude: 9.19,
  initialAltitudeMeters: 120
};

const telemetryPayload = (vehicleId: string, index: number) => ({
  messageId: `api-${index}`,
  vehicleId,
  timestamp: new Date(Date.parse("2026-01-01T00:00:00.000Z") + index * 60_000).toISOString(),
  latitude: 45.4642 + index * 0.0004,
  longitude: 9.19 + index * 0.0004,
  altitudeMeters: 120,
  speedKmh: 30 + index,
  batteryLevel: 90 - index,
  engineTemperature: 40 + index,
  heading: 90,
  acceleration: 0,
  autonomousMode: true,
  distanceDeltaKm: 0,
  energyDeltaKwh: 0.05,
  instantaneousPowerKw: 10
});

describe("integration: historical API, alerts, metrics and OpenAPI", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let vehicleId: string;
  let alertId: string;

  beforeAll(async () => {
    await runMigrations();
  });

  beforeEach(async () => {
    pool = createPool();
    app = await createApp({ pool });
    await pool.query(
      "TRUNCATE TABLE telemetry, alerts, vehicle_events, vehicles RESTART IDENTITY CASCADE"
    );

    const vehicle = await createVehicleService(pool).create(baseVehicle);
    vehicleId = vehicle.id;
    const telemetryService = createTelemetryService(pool);
    for (const index of [0, 1, 2]) {
      await telemetryService.processMqttMessage(
        "vehicles/VEH-API/telemetry",
        JSON.stringify(telemetryPayload(vehicleId, index))
      );
    }

    alertId = randomUUID();
    await pool.query(
      `
        INSERT INTO alerts (id, vehicle_id, type, severity, message, is_active, created_at)
        VALUES ($1, $2, 'LOW_BATTERY', 'warning', 'Battery warning', true, now())
      `,
      [alertId, vehicleId]
    );
  });

  afterEach(async () => {
    await pool.query(
      "TRUNCATE TABLE telemetry, alerts, vehicle_events, vehicles RESTART IDENTITY CASCADE"
    );
    await app.close();
  });

  it("serves OpenAPI and Swagger UI", async () => {
    const json = await app.inject({ method: "GET", url: "/documentation/json" });
    const ui = await app.inject({ method: "GET", url: "/documentation" });

    expect(json.statusCode).toBe(200);
    expect(parseJson<{ openapi: string; paths: Record<string, unknown> }>(json.payload).paths).toHaveProperty(
      "/api/dashboard/summary"
    );
    expect(ui.statusCode).toBe(200);
  });

  it("returns dashboard summary", async () => {
    const response = await app.inject({ method: "GET", url: "/api/dashboard/summary" });
    const body = parseJson<{
      vehicles: { total: number; online: number };
      telemetry: { totalOdometerKm: number };
      alerts: { active: number };
    }>(response.payload);

    expect(response.statusCode).toBe(200);
    expect(body.vehicles.total).toBe(1);
    expect(body.vehicles.online).toBe(1);
    expect(body.telemetry.totalOdometerKm).toBeGreaterThan(0);
    expect(body.alerts.active).toBe(1);
  });

  it("limits and paginates telemetry history", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/telemetry?limit=2&offset=1&order=asc`
    });
    const body = parseJson<{ data: unknown[]; pagination: { limit: number; offset: number; total: number } }>(
      response.payload
    );

    expect(response.statusCode).toBe(200);
    expect(body.data).toHaveLength(2);
    expect(body.pagination).toEqual({ limit: 2, offset: 1, total: 3 });

    const tooLarge = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/telemetry?limit=9999`
    });
    expect(tooLarge.statusCode).toBe(400);
  });

  it("exports selected data as bounded CSV files", async () => {
    const vehicles = await app.inject({
      method: "GET",
      url: "/api/export/vehicles?search=VEH-API&limit=10&sortBy=code&order=asc"
    });
    const telemetry = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/telemetry/export?limit=2&order=asc`
    });
    const alerts = await app.inject({
      method: "GET",
      url: `/api/export/alerts?vehicleId=${vehicleId}&type=LOW_BATTERY&limit=10`
    });
    const events = await app.inject({
      method: "GET",
      url: `/api/export/events?vehicleId=${vehicleId}&limit=10`
    });
    const tooLarge = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/telemetry/export?limit=9999`
    });

    expect(vehicles.statusCode).toBe(200);
    expect(vehicles.headers["content-type"]).toContain("text/csv");
    expect(vehicles.headers["content-disposition"]).toContain("vehicles.csv");
    expect(vehicles.payload).toContain("code,model,name,status");
    expect(vehicles.payload).toContain("VEH-API");

    expect(telemetry.statusCode).toBe(200);
    expect(telemetry.payload.split("\n").filter(Boolean)).toHaveLength(3);
    expect(telemetry.payload).toContain("timestamp,latitude,longitude,altitudeMeters");
    expect(telemetry.payload).toContain("2026-01-01T00:00:00.000Z");

    expect(alerts.statusCode).toBe(200);
    expect(alerts.payload).toContain("LOW_BATTERY");
    expect(alerts.payload).toContain("warning");

    expect(events.statusCode).toBe(200);
    expect(events.payload).toContain("vehicle.created");
    expect(tooLarge.statusCode).toBe(400);
  });

  it("returns route points and bucketed metrics", async () => {
    const route = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/route?limit=3&order=asc`
    });
    const metrics = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/metrics?bucketSeconds=60`
    });

    expect(route.statusCode).toBe(200);
    expect(parseJson<{ data: unknown[] }>(route.payload).data).toHaveLength(3);
    expect(metrics.statusCode).toBe(200);
    expect(parseJson<{ data: unknown[] }>(metrics.payload).data.length).toBeGreaterThan(0);
  });

  it("returns chart metrics that match aggregate database calculations", async () => {
    const vehicleMetrics = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/metrics?bucketSeconds=300`
    });
    const fleetMetrics = await app.inject({
      method: "GET",
      url: "/api/fleet/metrics?bucketSeconds=300"
    });
    const vehicleErrors = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/error-metrics?bucketSeconds=60`
    });
    const fleetAlerts = await app.inject({
      method: "GET",
      url: "/api/fleet/alert-metrics?bucketSeconds=60"
    });
    const expected = await pool.query<{
      average_speed_kmh: number;
      average_battery_level: number;
      distance_km: number;
      energy_kwh: number;
    }>(
      `
        SELECT
          avg(speed_kmh) AS average_speed_kmh,
          avg(battery_level) AS average_battery_level,
          max(odometer_km) - min(odometer_km) AS distance_km,
          sum(energy_delta_kwh) AS energy_kwh
        FROM telemetry
        WHERE vehicle_id = $1
      `,
      [vehicleId]
    );

    const vehicleBody = parseJson<{
      data: Array<{
        averageSpeedKmh: number;
        averageBatteryLevel: number;
        distanceKm: number;
        energyKwh: number;
        averageAltitudeMeters: number;
        averageEngineTemperature: number;
      }>;
    }>(vehicleMetrics.payload);
    const fleetBody = parseJson<{ data: Array<{ averageSpeedKmh: number; distanceKm: number }> }>(
      fleetMetrics.payload
    );

    expect(vehicleMetrics.statusCode).toBe(200);
    expect(fleetMetrics.statusCode).toBe(200);
    expect(vehicleErrors.statusCode).toBe(200);
    expect(fleetAlerts.statusCode).toBe(200);
    expect(vehicleBody.data).toHaveLength(1);
    expect(fleetBody.data.length).toBeGreaterThan(0);
    expect(vehicleBody.data[0]).toEqual(
      expect.objectContaining({
        averageAltitudeMeters: expect.any(Number),
        averageEngineTemperature: expect.any(Number)
      })
    );

    const summedDistance = vehicleBody.data.reduce((total, bucket) => total + bucket.distanceKm, 0);
    const summedEnergy = vehicleBody.data.reduce((total, bucket) => total + bucket.energyKwh, 0);
    const meanSpeed =
      vehicleBody.data.reduce((total, bucket) => total + bucket.averageSpeedKmh, 0) / vehicleBody.data.length;
    const meanBattery =
      vehicleBody.data.reduce((total, bucket) => total + bucket.averageBatteryLevel, 0) / vehicleBody.data.length;

    expect(meanSpeed).toBeCloseTo(Number(expected.rows[0]?.average_speed_kmh), 6);
    expect(meanBattery).toBeCloseTo(Number(expected.rows[0]?.average_battery_level), 6);
    expect(summedDistance).toBeCloseTo(Number(expected.rows[0]?.distance_km), 6);
    expect(summedEnergy).toBeCloseTo(Number(expected.rows[0]?.energy_kwh), 6);
    expect(parseJson<{ data: unknown[] }>(fleetAlerts.payload).data).toHaveLength(1);
  });

  it("samples route points without returning the full route", async () => {
    const route = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/route?limit=3&order=asc&sampling=2`
    });
    const body = parseJson<{ data: unknown[]; pagination: { limit: number; offset: number; sampling: number } }>(
      route.payload
    );

    expect(route.statusCode).toBe(200);
    expect(body.data).toHaveLength(2);
    expect(body.pagination).toEqual({ limit: 3, offset: 0, sampling: 2 });
  });

  it("returns vehicle and global event logs", async () => {
    const vehicleEvents = await app.inject({
      method: "GET",
      url: `/api/vehicles/${vehicleId}/events?limit=5`
    });
    const eventLog = await app.inject({ method: "GET", url: "/api/event-log?limit=5" });
    const eventsAlias = await app.inject({ method: "GET", url: "/api/events?limit=5" });

    expect(vehicleEvents.statusCode).toBe(200);
    expect(eventLog.statusCode).toBe(200);
    expect(eventsAlias.statusCode).toBe(200);
    expect(parseJson<{ data: unknown[] }>(eventLog.payload).data.length).toBeGreaterThan(0);
  });

  it("lists, acknowledges and resolves alerts", async () => {
    const list = await app.inject({
      method: "GET",
      url: `/api/alerts?status=ACTIVE&type=LOW_BATTERY&severity=warning&vehicleId=${vehicleId}&limit=10`
    });
    const acknowledged = await app.inject({
      method: "PATCH",
      url: `/api/alerts/${alertId}/acknowledge`
    });
    const acknowledgedList = await app.inject({
      method: "GET",
      url: "/api/alerts?status=ACKNOWLEDGED&limit=10"
    });
    const resolved = await app.inject({
      method: "PATCH",
      url: `/api/alerts/${alertId}/resolve`
    });
    const resolvedList = await app.inject({
      method: "GET",
      url: "/api/alerts?status=RESOLVED&type=LOW_BATTERY&limit=10"
    });
    const events = await app.inject({
      method: "GET",
      url: `/api/event-log?type=alert.resolved&vehicleId=${vehicleId}&limit=10`
    });

    expect(list.statusCode).toBe(200);
    expect(parseJson<{ data: Array<{ status: string }> }>(list.payload).data).toEqual([
      expect.objectContaining({ status: "ACTIVE" })
    ]);
    expect(acknowledged.statusCode).toBe(200);
    expect(parseJson<{ acknowledgedAt: string | null; status: string }>(acknowledged.payload)).toEqual(
      expect.objectContaining({ acknowledgedAt: expect.any(String), status: "ACKNOWLEDGED" })
    );
    expect(parseJson<{ data: unknown[] }>(acknowledgedList.payload).data).toHaveLength(1);
    expect(resolved.statusCode).toBe(200);
    expect(parseJson<{ isActive: boolean; resolvedAt: string | null; status: string }>(resolved.payload)).toEqual(
      expect.objectContaining({ isActive: false, resolvedAt: expect.any(String), status: "RESOLVED" })
    );
    expect(parseJson<{ data: unknown[] }>(resolvedList.payload).data).toHaveLength(1);
    expect(parseJson<{ data: unknown[] }>(events.payload).data).toHaveLength(1);
  });
});
