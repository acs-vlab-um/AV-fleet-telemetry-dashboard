import type { VehicleRow } from "../db/schema.js";

export type VehicleDto = {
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

export const toVehicleDto = (vehicle: VehicleRow): VehicleDto => ({
  id: vehicle.id,
  code: vehicle.code,
  model: vehicle.model,
  name: vehicle.name,
  status: vehicle.status,
  isActive: vehicle.isActive,
  simulationEnabled: vehicle.simulationEnabled,
  autonomousMode: vehicle.autonomousMode,
  batteryCapacityKwh: vehicle.batteryCapacityKwh,
  initialBatteryLevel: vehicle.initialBatteryLevel,
  batteryLevel: vehicle.batteryLevel,
  initialOdometerKm: vehicle.initialOdometerKm,
  odometerKm: vehicle.odometerKm,
  totalEnergyConsumedKwh: vehicle.totalEnergyConsumedKwh,
  initialLatitude: vehicle.initialLatitude,
  initialLongitude: vehicle.initialLongitude,
  initialAltitudeMeters: vehicle.initialAltitudeMeters,
  createdAt: vehicle.createdAt.toISOString(),
  updatedAt: vehicle.updatedAt.toISOString(),
  lastSeenAt: vehicle.lastSeenAt?.toISOString() ?? null
});
