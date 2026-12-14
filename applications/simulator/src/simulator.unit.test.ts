import { describe, expect, it } from "vitest";

import { parseSimulatorCommand } from "./commands.js";
import { createMovementState, nextTelemetry } from "./model.js";
import { vehicleStatusTopic, vehicleTelemetryTopic } from "./topics.js";
import type { SimulatorCommand, VehicleDto } from "./types.js";

const vehicle: VehicleDto = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "VEH-TEST",
  model: "AV-X",
  name: "Test vehicle",
  status: "offline",
  isActive: true,
  simulationEnabled: false,
  autonomousMode: true,
  batteryCapacityKwh: 80,
  batteryLevel: 90,
  odometerKm: 0,
  totalEnergyConsumedKwh: 0,
  initialLatitude: 45.4642,
  initialLongitude: 9.19,
  initialAltitudeMeters: 122,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  lastSeenAt: null
};

const movementOptions = {
  demoSeed: "test-seed",
  demoMode: true,
  demoEpochMs: Date.parse("2026-01-01T00:00:00.000Z")
};

describe("simulator MQTT", () => {
  it("builds vehicle topics from the code", () => {
    expect(vehicleTelemetryTopic("VEH-001")).toBe("vehicles/VEH-001/telemetry");
    expect(vehicleStatusTopic("VEH-001")).toBe("vehicles/VEH-001/status");
  });

  it("generates a complete telemetry payload", () => {
    const state = createMovementState(vehicle, movementOptions);
    const payload = nextTelemetry(state, movementOptions, 1);

    expect(payload).toEqual(
      expect.objectContaining({
        vehicleId: vehicle.id,
        timestamp: "2026-01-01T00:00:01.000Z",
        autonomousMode: true
      })
    );
    expect(payload.messageId).toContain(vehicle.id);
    expect(Number.isFinite(payload.latitude)).toBe(true);
    expect(Number.isFinite(payload.longitude)).toBe(true);
    expect(payload.batteryLevel).toBeGreaterThanOrEqual(0);
    expect(payload.energyDeltaKwh).toBeGreaterThan(0);
    expect(payload.instantaneousPowerKw).toBeGreaterThan(0);
  });

  it("recognizes valid commands", () => {
    const command: SimulatorCommand = {
      messageId: "cmd-1",
      type: "VEHICLE_CREATED",
      timestamp: "2026-01-01T00:00:00.000Z",
      vehicle
    };

    expect(parseSimulatorCommand(Buffer.from(JSON.stringify(command)))).toEqual(command);
    expect(parseSimulatorCommand(Buffer.from("{"))).toBeNull();
  });

  it("moves the vehicle within valid coordinates", () => {
    const state = createMovementState(vehicle, movementOptions);
    const payload = nextTelemetry(state, movementOptions, 5);

    expect(payload.latitude).toBeGreaterThanOrEqual(-90);
    expect(payload.latitude).toBeLessThanOrEqual(90);
    expect(payload.longitude).toBeGreaterThanOrEqual(-180);
    expect(payload.longitude).toBeLessThanOrEqual(180);
    expect(payload.distanceDeltaKm).toBeGreaterThanOrEqual(0);
  });

  it("produces deterministic demo output for the same seed", () => {
    const first = nextTelemetry(createMovementState(vehicle, movementOptions), movementOptions, 1);
    const second = nextTelemetry(createMovementState(vehicle, movementOptions), movementOptions, 1);

    expect(second).toEqual(first);
  });

  it("resumes after lastSeenAt without duplicating messageId or demo timestamps", () => {
    const first = nextTelemetry(createMovementState(vehicle, movementOptions), movementOptions, 1);
    const resumedVehicle: VehicleDto = {
      ...vehicle,
      lastSeenAt: first.timestamp
    };
    const resumed = nextTelemetry(createMovementState(resumedVehicle, movementOptions), movementOptions, 1);

    expect(resumed.messageId).not.toBe(first.messageId);
    expect(Date.parse(resumed.timestamp)).toBeGreaterThan(Date.parse(first.timestamp));
  });
});
