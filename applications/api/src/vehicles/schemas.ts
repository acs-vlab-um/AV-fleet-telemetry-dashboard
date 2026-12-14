import { z } from "zod";

export const vehicleStatusSchema = z.enum([
  "offline",
  "online",
  "warning",
  "critical",
  "inactive"
]);

const codeSchema = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[A-Z0-9-]+$/);

const latitudeSchema = z.number().min(-90).max(90);
const longitudeSchema = z.number().min(-180).max(180);
const finiteNumberSchema = z.number().finite();
const nonNegativeNumberSchema = z.number().min(0);

const sortBySchema = z.enum([
  "code",
  "model",
  "name",
  "status",
  "batteryLevel",
  "odometerKm",
  "createdAt",
  "updatedAt",
  "lastSeenAt"
]);

export const createVehicleSchema = z.object({
  code: codeSchema,
  model: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  status: vehicleStatusSchema.default("offline"),
  autonomousMode: z.boolean().default(false),
  simulationEnabled: z.boolean().default(false),
  batteryCapacityKwh: z.number().positive(),
  initialBatteryLevel: z.number().min(0).max(100).default(100),
  initialOdometerKm: nonNegativeNumberSchema.default(0),
  batteryLevel: z.number().min(0).max(100).optional(),
  initialLatitude: latitudeSchema,
  initialLongitude: longitudeSchema,
  initialAltitudeMeters: finiteNumberSchema.default(0)
}).transform((value) => ({
  ...value,
  batteryLevel: value.batteryLevel ?? value.initialBatteryLevel
}));

export const updateVehicleSchema = z
  .object({
    model: z.string().trim().min(1).max(120).optional(),
    name: z.string().trim().min(1).max(160).optional(),
    status: vehicleStatusSchema.exclude(["inactive"]).optional(),
    autonomousMode: z.boolean().optional(),
    simulationEnabled: z.boolean().optional(),
    batteryCapacityKwh: z.number().positive().optional(),
    initialBatteryLevel: z.number().min(0).max(100).optional(),
    initialOdometerKm: nonNegativeNumberSchema.optional(),
    batteryLevel: z.number().min(0).max(100).optional(),
    initialLatitude: latitudeSchema.optional(),
    initialLongitude: longitudeSchema.optional(),
    initialAltitudeMeters: finiteNumberSchema.optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided"
  });

export const vehicleIdParamsSchema = z.object({
  vehicleId: z.uuid()
});

export const listVehiclesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  isActive: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  search: z.string().trim().min(1).max(120).optional(),
  sortBy: sortBySchema.default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc")
});

export type CreateVehicleInput = z.input<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type ListVehiclesQuery = z.infer<typeof listVehiclesQuerySchema>;
