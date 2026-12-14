import { createPool } from "./client.js";
import { createVehicleService } from "../vehicles/service.js";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const seedVehicles = [
  {
    code: "VEH-001",
    model: "AV-X1",
    name: "Demo Vehicle 1",
    status: "offline" as const,
    autonomousMode: true,
    batteryCapacityKwh: 82,
    initialBatteryLevel: 96,
    initialOdometerKm: 0,
    batteryLevel: 96,
    initialLatitude: 45.4642,
    initialLongitude: 9.19,
    initialAltitudeMeters: 122
  },
  {
    code: "VEH-002",
    model: "AV-X2",
    name: "Demo Vehicle 2",
    status: "offline" as const,
    autonomousMode: false,
    batteryCapacityKwh: 75,
    initialBatteryLevel: 88,
    initialOdometerKm: 0,
    batteryLevel: 88,
    initialLatitude: 41.9028,
    initialLongitude: 12.4964,
    initialAltitudeMeters: 21
  },
  {
    code: "VEH-003",
    model: "AV-X3",
    name: "Demo Vehicle 3",
    status: "offline" as const,
    autonomousMode: true,
    batteryCapacityKwh: 90,
    initialBatteryLevel: 91,
    initialOdometerKm: 0,
    batteryLevel: 91,
    initialLatitude: 44.4949,
    initialLongitude: 11.3426,
    initialAltitudeMeters: 54
  }
];

export const seedDatabase = async (): Promise<void> => {
  const pool = createPool();
  const service = createVehicleService(pool);

  try {
    for (const vehicle of seedVehicles) {
      const existing = await service.findByCode(vehicle.code);
      if (existing === null) {
        await service.create(vehicle);
      }
    }
  } finally {
    await pool.end();
  }
};

//if (import.meta.url === `file://${process.argv[1]}`) {
//  await seedDatabase();
//}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await seedDatabase();
}