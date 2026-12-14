import { z } from "zod";

const finiteNumber = z.number().finite();
const timestampSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Invalid timestamp"
});

export const telemetryPayloadSchema = z.object({
  messageId: z.string().trim().min(1).max(160),
  vehicleId: z.uuid(),
  timestamp: timestampSchema,
  latitude: finiteNumber.min(-90).max(90),
  longitude: finiteNumber.min(-180).max(180),
  altitudeMeters: finiteNumber,
  speedKmh: finiteNumber.min(0).max(250),
  batteryLevel: finiteNumber.min(0).max(100),
  engineTemperature: finiteNumber,
  heading: finiteNumber.min(0).max(360),
  acceleration: finiteNumber,
  autonomousMode: z.boolean(),
  distanceDeltaKm: finiteNumber.min(0),
  energyDeltaKwh: finiteNumber.min(0),
  instantaneousPowerKw: finiteNumber
});

export const vehicleStatusPayloadSchema = z.object({
  vehicleId: z.uuid().optional(),
  code: z.string().trim().min(1).max(32).optional(),
  state: z.enum(["ONLINE", "OFFLINE", "SIMULATING", "STOPPED"]),
  timestamp: timestampSchema
});

export type TelemetryPayloadInput = z.infer<typeof telemetryPayloadSchema>;
export type VehicleStatusPayloadInput = z.infer<typeof vehicleStatusPayloadSchema>;
