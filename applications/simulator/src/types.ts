export type VehicleStatus = "offline" | "online" | "warning" | "critical" | "inactive";

export type VehicleDto = {
  id: string;
  code: string;
  model: string;
  name: string;
  status: VehicleStatus;
  isActive: boolean;
  simulationEnabled: boolean;
  autonomousMode: boolean;
  batteryCapacityKwh: number;
  batteryLevel: number;
  odometerKm: number;
  totalEnergyConsumedKwh: number;
  initialLatitude: number;
  initialLongitude: number;
  initialAltitudeMeters: number;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string | null;
};

export type TelemetryPayload = {
  messageId: string;
  vehicleId: string;
  timestamp: string;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  speedKmh: number;
  batteryLevel: number;
  engineTemperature: number;
  heading: number;
  acceleration: number;
  autonomousMode: boolean;
  distanceDeltaKm: number;
  energyDeltaKwh: number;
  instantaneousPowerKw: number;
};

export type SimulatorCommandType =
  | "VEHICLE_CREATED"
  | "VEHICLE_UPDATED"
  | "VEHICLE_DEACTIVATED"
  | "VEHICLE_REACTIVATED"
  | "SIMULATION_STARTED"
  | "SIMULATION_STOPPED";

export type SimulatorCommand = {
  messageId: string;
  type: SimulatorCommandType;
  timestamp: string;
  vehicle: VehicleDto;
};
