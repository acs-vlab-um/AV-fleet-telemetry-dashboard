import { describe, expect, it } from "vitest";

import {
  calculateEfficiencyKwhPer100Km,
  haversineDistanceKm
} from "./calculations.js";
import { parseVehicleTopic } from "./topics.js";

describe("telemetry calculations", () => {
  it("calculates Haversine distance", () => {
    const distance = haversineDistanceKm(
      { latitude: 45.4642, longitude: 9.19 },
      { latitude: 45.4652, longitude: 9.191 }
    );

    expect(distance).toBeGreaterThan(0.13);
    expect(distance).toBeLessThan(0.14);
  });

  it("calculates kWh per 100 km efficiency", () => {
    expect(calculateEfficiencyKwhPer100Km(2, 10)).toBe(20);
  });

  it("avoids division by zero for stopped vehicles", () => {
    expect(calculateEfficiencyKwhPer100Km(0.01, 0)).toBeNull();
  });

  it("validates MQTT topics", () => {
    expect(parseVehicleTopic("vehicles/VEH-001/telemetry")).toEqual({
      kind: "telemetry",
      code: "VEH-001"
    });
    expect(parseVehicleTopic("vehicles/VEH-001/status")).toEqual({
      kind: "status",
      code: "VEH-001"
    });
    expect(parseVehicleTopic("bad/VEH-001/telemetry")).toBeNull();
  });
});
