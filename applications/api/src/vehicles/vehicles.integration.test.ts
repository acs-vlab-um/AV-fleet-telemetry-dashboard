import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { createPool } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";

type VehicleResponse = {
  id: string;
  code: string;
  model: string;
  name: string;
  isActive: boolean;
  simulationEnabled: boolean;
  initialBatteryLevel: number;
  initialOdometerKm: number;
  initialLatitude: number;
  initialLongitude: number;
};

const baseVehicle = (code: string) => ({
  code,
  model: "AV-X1",
  name: `Vehicle ${code}`,
  autonomousMode: true,
  batteryCapacityKwh: 80,
  initialBatteryLevel: 90,
  initialOdometerKm: 12,
  batteryLevel: 90,
  initialLatitude: 45.4642,
  initialLongitude: 9.19,
  initialAltitudeMeters: 120
});

const parseJson = <T>(payload: string): T => JSON.parse(payload) as T;

describe("integration: vehicle CRUD API with PostgreSQL", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    await runMigrations();
  });

  beforeEach(async () => {
    pool = createPool();
    app = await createApp({ pool });
    await pool.query(
      "TRUNCATE TABLE telemetry, alerts, vehicle_events, vehicles RESTART IDENTITY CASCADE"
    );
  });

  afterEach(async () => {
    await pool.query(
      "TRUNCATE TABLE telemetry, alerts, vehicle_events, vehicles RESTART IDENTITY CASCADE"
    );
    await app.close();
  });

  it("returns health status", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(parseJson<{ status: string; database: string }>(response.payload)).toEqual({
      status: "ok",
      database: "ok"
    });
  });

  it("creates a vehicle", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-T01")
    });

    expect(response.statusCode).toBe(201);
    const vehicle = parseJson<VehicleResponse>(response.payload);
    expect(vehicle.code).toBe("VEH-T01");
    expect(vehicle.isActive).toBe(true);
    expect(vehicle.simulationEnabled).toBe(false);
    expect(vehicle.initialBatteryLevel).toBe(90);
    expect(vehicle.initialOdometerKm).toBe(12);
  });

  it("creates a vehicle with initial values and simulation enabled", async () => {
    const vehiclePayload: Partial<ReturnType<typeof baseVehicle>> = {
      ...baseVehicle("VEH-INIT")
    };
    delete vehiclePayload.batteryLevel;
    const response = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: {
        ...vehiclePayload,
        initialBatteryLevel: 83,
        initialOdometerKm: 42.5,
        simulationEnabled: true
      }
    });

    expect(response.statusCode).toBe(201);
    const vehicle = parseJson<VehicleResponse & { batteryLevel: number; odometerKm: number }>(
      response.payload
    );
    expect(vehicle.initialBatteryLevel).toBe(83);
    expect(vehicle.batteryLevel).toBe(83);
    expect(vehicle.initialOdometerKm).toBe(42.5);
    expect(vehicle.odometerKm).toBe(42.5);
    expect(vehicle.simulationEnabled).toBe(true);
  });

  it("rejects duplicate vehicle code", async () => {
    await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-DUP")
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-DUP")
    });

    expect(response.statusCode).toBe(409);
  });

  it("validates coordinates", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: {
        ...baseVehicle("VEH-BAD-COORD"),
        initialLatitude: 120
      }
    });

    expect(response.statusCode).toBe(400);
  });

  it("updates editable fields without allowing code changes", async () => {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-UPD")
    });
    const created = parseJson<VehicleResponse>(createResponse.payload);

    const response = await app.inject({
      method: "PATCH",
      url: `/api/vehicles/${created.id}`,
      payload: {
        name: "Vehicle updated",
        batteryLevel: 75
      }
    });

    expect(response.statusCode).toBe(200);
    const updated = parseJson<VehicleResponse & { batteryLevel: number }>(response.payload);
    expect(updated.code).toBe("VEH-UPD");
    expect(updated.name).toBe("Vehicle updated");
    expect(updated.batteryLevel).toBe(75);

    const codeResponse = await app.inject({
      method: "PATCH",
      url: `/api/vehicles/${created.id}`,
      payload: {
        code: "VEH-NEW"
      }
    });

    expect(codeResponse.statusCode).toBe(400);
  });

  it("deactivates without deleting historical rows", async () => {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-DEACT")
    });
    const created = parseJson<VehicleResponse>(createResponse.payload);

    const response = await app.inject({
      method: "POST",
      url: `/api/vehicles/${created.id}/deactivate`
    });

    expect(response.statusCode).toBe(200);
    const deactivated = parseJson<VehicleResponse & { status: string }>(response.payload);
    expect(deactivated.isActive).toBe(false);
    expect(deactivated.simulationEnabled).toBe(false);
    expect(deactivated.status).toBe("inactive");

    const events = await pool.query(
      "SELECT count(*)::int AS total FROM vehicle_events WHERE vehicle_id = $1",
      [created.id]
    );
    expect(events.rows[0]?.total).toBeGreaterThan(0);
  });

  it("reactivates a vehicle", async () => {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-REACT")
    });
    const created = parseJson<VehicleResponse>(createResponse.payload);

    await app.inject({
      method: "POST",
      url: `/api/vehicles/${created.id}/deactivate`
    });

    const response = await app.inject({
      method: "POST",
      url: `/api/vehicles/${created.id}/reactivate`
    });

    expect(response.statusCode).toBe(200);
    expect(parseJson<VehicleResponse>(response.payload).isActive).toBe(true);
  });

  it("starts and stops simulation for an active vehicle", async () => {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/vehicles",
      payload: baseVehicle("VEH-SIM")
    });
    const created = parseJson<VehicleResponse>(createResponse.payload);

    const startResponse = await app.inject({
      method: "POST",
      url: `/api/vehicles/${created.id}/simulation/start`
    });
    expect(startResponse.statusCode).toBe(200);
    expect(parseJson<VehicleResponse>(startResponse.payload).simulationEnabled).toBe(true);

    const stopResponse = await app.inject({
      method: "POST",
      url: `/api/vehicles/${created.id}/simulation/stop`
    });
    expect(stopResponse.statusCode).toBe(200);
    expect(parseJson<VehicleResponse>(stopResponse.payload).simulationEnabled).toBe(false);
  });

  it("filters, sorts and paginates vehicle list", async () => {
    for (const code of ["VEH-P01", "VEH-P02", "VEH-P03"]) {
      await app.inject({
        method: "POST",
        url: "/api/vehicles",
        payload: baseVehicle(code)
      });
    }

    const response = await app.inject({
      method: "GET",
      url: "/api/vehicles?limit=2&offset=0&search=VEH-P&sortBy=code&order=asc"
    });

    expect(response.statusCode).toBe(200);
    const body = parseJson<{
      data: VehicleResponse[];
      pagination: { limit: number; offset: number; total: number };
    }>(response.payload);
    expect(body.data).toHaveLength(2);
    expect(body.data.map((vehicle) => vehicle.code)).toEqual(["VEH-P01", "VEH-P02"]);
    expect(body.pagination).toEqual({
      limit: 2,
      offset: 0,
      total: 3
    });
  });
});
