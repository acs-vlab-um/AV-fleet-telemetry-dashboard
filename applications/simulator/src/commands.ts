import type { SimulatorCommand, SimulatorCommandType, VehicleDto } from "./types.js";

const commandTypes = new Set<SimulatorCommandType>([
  "VEHICLE_CREATED",
  "VEHICLE_UPDATED",
  "VEHICLE_DEACTIVATED",
  "VEHICLE_REACTIVATED",
  "SIMULATION_STARTED",
  "SIMULATION_STOPPED"
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isVehicle = (value: unknown): value is VehicleDto =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.code === "string" &&
  typeof value.model === "string" &&
  typeof value.name === "string" &&
  typeof value.status === "string" &&
  typeof value.isActive === "boolean" &&
  typeof value.simulationEnabled === "boolean" &&
  typeof value.autonomousMode === "boolean" &&
  typeof value.batteryCapacityKwh === "number" &&
  typeof value.batteryLevel === "number" &&
  typeof value.odometerKm === "number" &&
  typeof value.totalEnergyConsumedKwh === "number" &&
  typeof value.initialLatitude === "number" &&
  typeof value.initialLongitude === "number" &&
  typeof value.initialAltitudeMeters === "number" &&
  typeof value.createdAt === "string" &&
  typeof value.updatedAt === "string";

export const parseSimulatorCommand = (payload: Buffer): SimulatorCommand | null => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(payload.toString("utf8"));
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  if (
    typeof parsed.messageId !== "string" ||
    typeof parsed.type !== "string" ||
    !commandTypes.has(parsed.type as SimulatorCommandType) ||
    typeof parsed.timestamp !== "string" ||
    !isVehicle(parsed.vehicle)
  ) {
    return null;
  }

  return parsed as SimulatorCommand;
};
