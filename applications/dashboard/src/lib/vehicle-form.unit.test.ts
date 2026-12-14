import { describe, expect, it } from "vitest";

import { emptyVehicleFormValues, validateVehicleForm } from "./vehicle-form.js";

describe("vehicle form validation", () => {
  it("builds a create payload with numeric fields", () => {
    const result = validateVehicleForm(
      {
        ...emptyVehicleFormValues(),
        code: "VEH-004",
        model: "AV-X4",
        name: "Test vehicle",
        batteryCapacityKwh: "84,5",
        initialBatteryLevel: "92",
        initialOdometerKm: "12.4",
        initialLatitude: "45.1",
        initialLongitude: "9.2",
        initialAltitudeMeters: "130",
        autonomousMode: true,
        simulationEnabled: true
      },
      "create"
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload).toMatchObject({
        code: "VEH-004",
        batteryCapacityKwh: 84.5,
        initialBatteryLevel: 92,
        initialOdometerKm: 12.4,
        simulationEnabled: true
      });
    }
  });

  it("rejects invalid code and coordinates with English messages", () => {
    const result = validateVehicleForm(
      {
        ...emptyVehicleFormValues(),
        code: "veh 004",
        model: "AV-X4",
        name: "Test vehicle",
        initialLatitude: "91",
        initialLongitude: "181"
      },
      "create"
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.code).toContain("uppercase");
      expect(result.errors.initialLatitude).toContain("Latitude");
      expect(result.errors.initialLongitude).toContain("Longitude");
    }
  });
});
