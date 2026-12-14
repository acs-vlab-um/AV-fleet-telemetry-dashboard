import type pg from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createPool } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";
import { createAlertService } from "../alerts/service.js";
import { createVehicleService } from "../vehicles/service.js";
import { createTelemetryService } from "./service.js";

type Vehicle = {
  id: string;
};

type TelemetryRow = {
  interval_distance_km: number;
  energy_delta_kwh: number;
  instantaneous_efficiency_kwh_per_100_km: number | null;
  odometer_km: number;
  total_energy_consumed_kwh: number;
};

type AlertRow = {
  type: string;
  is_active: boolean;
  acknowledged_at: Date | null;
  resolved_at: Date | null;
};

const createVehicleInput = {
  code: "VEH-TEL",
  model: "AV-XT",
  name: "Vehicle telemetry",
  status: "offline" as const,
  autonomousMode: true,
  batteryCapacityKwh: 80,
  batteryLevel: 90,
  initialLatitude: 45.4642,
  initialLongitude: 9.19,
  initialAltitudeMeters: 120
};

const telemetryPayload = (vehicleId: string, overrides: Record<string, unknown> = {}) => ({
  messageId: `msg-${Math.random().toString(16).slice(2)}`,
  vehicleId,
  timestamp: "2026-01-01T00:00:00.000Z",
  latitude: 45.4642,
  longitude: 9.19,
  altitudeMeters: 120,
  speedKmh: 40,
  batteryLevel: 89,
  engineTemperature: 45,
  heading: 90,
  acceleration: 0,
  autonomousMode: true,
  distanceDeltaKm: 999,
  energyDeltaKwh: 0.05,
  instantaneousPowerKw: 10,
  ...overrides
});

const alertByType = async (pool: pg.Pool, type: string) => {
  const result = await pool.query<AlertRow>(
    "SELECT type, is_active, acknowledged_at, resolved_at FROM alerts WHERE type = $1 ORDER BY created_at DESC LIMIT 1",
    [type]
  );
  return result.rows[0];
};

const unresolvedAlertCount = async (pool: pg.Pool, type: string) => {
  const result = await pool.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM alerts WHERE type = $1 AND resolved_at IS NULL",
    [type]
  );
  return result.rows[0]?.total ?? 0;
};

describe("integration: MQTT telemetry ingestion with PostgreSQL", () => {
  let pool: pg.Pool;
  let vehicle: Vehicle;

  beforeAll(async () => {
    await runMigrations();
  });

  beforeEach(async () => {
    pool = createPool();
    await pool.query(
      "TRUNCATE TABLE telemetry, alerts, vehicle_events, vehicles RESTART IDENTITY CASCADE"
    );
    vehicle = await createVehicleService(pool).create(createVehicleInput);
  });

  afterEach(async () => {
    await pool.query(
      "TRUNCATE TABLE telemetry, alerts, vehicle_events, vehicles RESTART IDENTITY CASCADE"
    );
    await pool.end();
  });

  it("increments odometer from backend Haversine distance and keeps it non-decreasing", async () => {
    const service = createTelemetryService(pool);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(telemetryPayload(vehicle.id, { messageId: "odo-1" }))
    );
    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "odo-2",
          timestamp: "2026-01-01T00:01:00.000Z",
          latitude: 45.4647,
          longitude: 9.1905
        })
      )
    );

    const rows = await pool.query<TelemetryRow>(
      "SELECT interval_distance_km, odometer_km FROM telemetry ORDER BY timestamp"
    );
    expect(rows.rows[0]?.interval_distance_km).toBe(0);
    expect(rows.rows[1]?.interval_distance_km).toBeGreaterThan(0);
    expect(rows.rows[1]?.odometer_km).toBeGreaterThan(rows.rows[0]?.odometer_km ?? -1);

    const vehicleRow = await pool.query<{ odometer_km: number }>(
      "SELECT odometer_km FROM vehicles WHERE id = $1",
      [vehicle.id]
    );
    expect(vehicleRow.rows[0]?.odometer_km).toBe(rows.rows[1]?.odometer_km);
  });

  it("rejects impossible geographic jumps", async () => {
    const service = createTelemetryService(pool);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(telemetryPayload(vehicle.id, { messageId: "jump-1" }))
    );
    const result = await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "jump-2",
          timestamp: "2026-01-01T00:01:00.000Z",
          latitude: 46.5,
          longitude: 10.5
        })
      )
    );

    expect(result.outcome).toBe("impossible_jump");
    const count = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM telemetry"
    );
    expect(count.rows[0]?.total).toBe(1);
  });

  it("deduplicates QoS 1 messages and records an event", async () => {
    const service = createTelemetryService(pool);
    const payload = telemetryPayload(vehicle.id, { messageId: "dup-1" });

    await service.processMqttMessage("vehicles/VEH-TEL/telemetry", JSON.stringify(payload));
    const duplicate = await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(payload)
    );

    expect(duplicate.outcome).toBe("duplicate");
    const telemetryCount = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM telemetry"
    );
    const duplicateEvents = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM vehicle_events WHERE event_type = 'telemetry.duplicate'"
    );
    expect(telemetryCount.rows[0]?.total).toBe(1);
    expect(duplicateEvents.rows[0]?.total).toBe(1);
  });

  it("updates energy and efficiency while avoiding division by zero for the first row", async () => {
    const service = createTelemetryService(pool);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(telemetryPayload(vehicle.id, { messageId: "eff-1", energyDeltaKwh: 0.1 }))
    );
    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "eff-2",
          timestamp: "2026-01-01T00:01:00.000Z",
          latitude: 45.4647,
          longitude: 9.1905,
          energyDeltaKwh: 0.2
        })
      )
    );

    const rows = await pool.query<TelemetryRow>(
      `
        SELECT energy_delta_kwh, instantaneous_efficiency_kwh_per_100_km, total_energy_consumed_kwh
        FROM telemetry
        ORDER BY timestamp
      `
    );
    expect(rows.rows[0]?.instantaneous_efficiency_kwh_per_100_km).toBeNull();
    expect(rows.rows[1]?.instantaneous_efficiency_kwh_per_100_km).toBeGreaterThan(0);
    expect(rows.rows[1]?.total_energy_consumed_kwh).toBeCloseTo(0.3);
  });

  it("rejects invalid payload and invalid topic", async () => {
    const service = createTelemetryService(pool);

    const invalidPayload = await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify({ nope: true })
    );
    const invalidTopic = await service.processMqttMessage(
      "vehicles/VEH-TEL/unknown",
      JSON.stringify(telemetryPayload(vehicle.id))
    );

    expect(invalidPayload.outcome).toBe("invalid_payload");
    expect(invalidTopic.outcome).toBe("invalid_topic");

    const telemetryCount = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM telemetry"
    );
    expect(telemetryCount.rows[0]?.total).toBe(0);
  });

  it("updates online and offline status from MQTT status topics", async () => {
    const service = createTelemetryService(pool);

    const online = await service.processMqttMessage(
      "vehicles/VEH-TEL/status",
      JSON.stringify({
        vehicleId: vehicle.id,
        code: "VEH-TEL",
        state: "SIMULATING",
        timestamp: "2026-01-01T00:00:00.000Z"
      })
    );
    const offline = await service.processMqttMessage(
      "vehicles/VEH-TEL/status",
      JSON.stringify({
        vehicleId: vehicle.id,
        code: "VEH-TEL",
        state: "OFFLINE",
        timestamp: "2026-01-01T00:01:00.000Z"
      })
    );

    expect(online.outcome).toBe("status_updated");
    expect(offline.outcome).toBe("status_updated");

    const vehicleRow = await pool.query<{ status: string; last_seen_at: Date | null }>(
      "SELECT status, last_seen_at FROM vehicles WHERE id = $1",
      [vehicle.id]
    );
    expect(vehicleRow.rows[0]?.status).toBe("offline");
    expect(vehicleRow.rows[0]?.last_seen_at).toBeInstanceOf(Date);
  });

  it("generates, deduplicates and auto-resolves controlled alert rules", async () => {
    const service = createTelemetryService(pool);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(telemetryPayload(vehicle.id, { messageId: "alert-speed-1", speedKmh: 130 }))
    );
    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-speed-2",
          timestamp: "2026-01-01T00:01:00.000Z",
          latitude: 45.46421,
          longitude: 9.19001,
          speedKmh: 130
        })
      )
    );
    expect(await unresolvedAlertCount(pool, "HIGH_SPEED")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-speed-3",
          timestamp: "2026-01-01T00:02:00.000Z",
          latitude: 45.46422,
          longitude: 9.19002,
          speedKmh: 50
        })
      )
    );
    expect((await alertByType(pool, "HIGH_SPEED"))?.resolved_at).toBeInstanceOf(Date);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-battery-1",
          timestamp: "2026-01-01T00:03:00.000Z",
          latitude: 45.46423,
          longitude: 9.19003,
          batteryLevel: 15
        })
      )
    );
    expect(await unresolvedAlertCount(pool, "LOW_BATTERY")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-battery-2",
          timestamp: "2026-01-01T00:04:00.000Z",
          latitude: 45.46424,
          longitude: 9.19004,
          batteryLevel: 30
        })
      )
    );
    expect((await alertByType(pool, "LOW_BATTERY"))?.resolved_at).toBeInstanceOf(Date);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-temp-1",
          timestamp: "2026-01-01T00:05:00.000Z",
          latitude: 45.46425,
          longitude: 9.19005,
          engineTemperature: 95
        })
      )
    );
    expect(await unresolvedAlertCount(pool, "HIGH_TEMPERATURE")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-temp-2",
          timestamp: "2026-01-01T00:06:00.000Z",
          latitude: 45.46426,
          longitude: 9.19006,
          engineTemperature: 70
        })
      )
    );
    expect((await alertByType(pool, "HIGH_TEMPERATURE"))?.resolved_at).toBeInstanceOf(Date);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-altitude-1",
          timestamp: "2026-01-01T00:07:00.000Z",
          latitude: 45.46427,
          longitude: 9.19007,
          altitudeMeters: 520
        })
      )
    );
    expect(await unresolvedAlertCount(pool, "ALTITUDE_CHANGE_ANOMALY")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "alert-altitude-2",
          timestamp: "2026-01-01T00:08:00.000Z",
          latitude: 45.46428,
          longitude: 9.19008,
          altitudeMeters: 521
        })
      )
    );
    expect((await alertByType(pool, "ALTITUDE_CHANGE_ANOMALY"))?.resolved_at).toBeInstanceOf(Date);
  });

  it("records invalid, impossible jump, offline and MQTT disconnection alerts without continuous duplication", async () => {
    const service = createTelemetryService(pool);

    await service.processMqttMessage("vehicles/VEH-TEL/telemetry", JSON.stringify({ nope: true }));
    await service.processMqttMessage("vehicles/VEH-TEL/telemetry", JSON.stringify({ nope: true }));
    expect(await unresolvedAlertCount(pool, "INVALID_TELEMETRY")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(telemetryPayload(vehicle.id, { messageId: "jump-alert-1" }))
    );
    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "jump-alert-2",
          timestamp: "2026-01-01T00:01:00.000Z",
          latitude: 46.5,
          longitude: 10.5
        })
      )
    );
    await service.processMqttMessage(
      "vehicles/VEH-TEL/telemetry",
      JSON.stringify(
        telemetryPayload(vehicle.id, {
          messageId: "jump-alert-3",
          timestamp: "2026-01-01T00:02:00.000Z",
          latitude: 46.6,
          longitude: 10.6
        })
      )
    );
    expect(await unresolvedAlertCount(pool, "IMPOSSIBLE_POSITION_JUMP")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/status",
      JSON.stringify({
        vehicleId: vehicle.id,
        code: "VEH-TEL",
        state: "OFFLINE",
        timestamp: "2026-01-01T00:03:00.000Z"
      })
    );
    await service.processMqttMessage(
      "vehicles/VEH-TEL/status",
      JSON.stringify({
        vehicleId: vehicle.id,
        code: "VEH-TEL",
        state: "OFFLINE",
        timestamp: "2026-01-01T00:04:00.000Z"
      })
    );
    expect(await unresolvedAlertCount(pool, "VEHICLE_OFFLINE")).toBe(1);

    await service.processMqttMessage(
      "vehicles/VEH-TEL/status",
      JSON.stringify({
        vehicleId: vehicle.id,
        code: "VEH-TEL",
        state: "SIMULATING",
        timestamp: "2026-01-01T00:05:00.000Z"
      })
    );
    expect((await alertByType(pool, "VEHICLE_OFFLINE"))?.resolved_at).toBeInstanceOf(Date);

    const alertService = createAlertService(pool);
    await alertService.recordMqttDisconnected("Test MQTT disconnected");
    await alertService.recordMqttDisconnected("Test MQTT disconnected again");
    expect(await unresolvedAlertCount(pool, "MQTT_DISCONNECTED")).toBe(1);
    await alertService.resolveMqttDisconnected("Test MQTT reconnected");
    expect((await alertByType(pool, "MQTT_DISCONNECTED"))?.resolved_at).toBeInstanceOf(Date);

    const events = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM vehicle_events WHERE event_type IN ('alert.created', 'alert.auto_resolved')"
    );
    expect(events.rows[0]?.total).toBeGreaterThanOrEqual(6);
  });
});
