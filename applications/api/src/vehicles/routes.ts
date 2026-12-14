import type { FastifyPluginAsync } from "fastify";
import { ZodError } from "zod";

import { HttpError } from "../errors.js";
import { toVehicleDto } from "./mapper.js";
import {
  createVehicleSchema,
  listVehiclesQuerySchema,
  updateVehicleSchema,
  vehicleIdParamsSchema
} from "./schemas.js";
import type { VehicleService } from "./service.js";

type VehicleRoutesOptions = {
  service: VehicleService;
};

const parseOrThrow = <T>(parse: () => T): T => {
  try {
    return parse();
  } catch (error) {
    if (error instanceof ZodError) {
      throw new HttpError(400, "VALIDATION_ERROR", error.issues[0]?.message ?? "Invalid input");
    }

    throw error;
  }
};

const vehicleResponseSchema = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    code: { type: "string", example: "VEH-001" },
    model: { type: "string", example: "AV-X1" },
    name: { type: "string", example: "Demo Vehicle 1" },
    status: { type: "string", example: "online" },
    isActive: { type: "boolean" },
    simulationEnabled: { type: "boolean" },
    autonomousMode: { type: "boolean" },
    batteryCapacityKwh: { type: "number" },
    initialBatteryLevel: { type: "number" },
    batteryLevel: { type: "number" },
    initialOdometerKm: { type: "number" },
    odometerKm: { type: "number" },
    totalEnergyConsumedKwh: { type: "number" },
    initialLatitude: { type: "number" },
    initialLongitude: { type: "number" },
    initialAltitudeMeters: { type: "number" },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
    lastSeenAt: { type: ["string", "null"], format: "date-time" }
  }
};

const vehicleParamsSchema = {
  type: "object",
  properties: {
    vehicleId: { type: "string", format: "uuid" }
  },
  required: ["vehicleId"]
};

const errorResponseSchema = {
  type: "object",
  properties: {
    error: { type: "string", example: "VEHICLE_NOT_FOUND" },
    message: { type: "string", example: "Vehicle not found" }
  },
  required: ["error", "message"]
};

const createVehicleBodySchema = {
  type: "object",
  properties: {
    code: { type: "string", example: "VEH-004" },
    model: { type: "string", example: "AV-X4" },
    name: { type: "string", example: "Demo Vehicle 4" },
    status: { type: "string", example: "offline" },
    autonomousMode: { type: "boolean", example: true },
    simulationEnabled: { type: "boolean", example: false },
    batteryCapacityKwh: { type: "number", minimum: 0, example: 84 },
    initialBatteryLevel: { type: "number", minimum: 0, maximum: 100, example: 93 },
    initialOdometerKm: { type: "number", minimum: 0, example: 0 },
    initialLatitude: { type: "number", minimum: -90, maximum: 90, example: 45.0703 },
    initialLongitude: { type: "number", minimum: -180, maximum: 180, example: 7.6869 },
    initialAltitudeMeters: { type: "number", example: 239 }
  },
  required: ["code", "model", "name", "batteryCapacityKwh", "initialLatitude", "initialLongitude"]
};

export const vehicleRoutes: FastifyPluginAsync<VehicleRoutesOptions> = async (
  fastify,
  options
) => {
  fastify.post("/api/vehicles", {
    schema: {
      tags: ["vehicles"],
      summary: "Create a vehicle",
      body: createVehicleBodySchema,
      response: { 201: vehicleResponseSchema, 400: errorResponseSchema, 409: errorResponseSchema }
    }
  }, async (request, reply) => {
    const body = parseOrThrow(() => createVehicleSchema.parse(request.body));
    const vehicle = await options.service.create(body);
    return reply.code(201).send(toVehicleDto(vehicle));
  });

  fastify.get("/api/vehicles", {
    schema: {
      tags: ["vehicles"],
      summary: "List vehicles with pagination",
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
          isActive: { type: "string", enum: ["true", "false"] },
          search: { type: "string", example: "VEH" },
          sortBy: {
            type: "string",
            enum: [
              "code",
              "model",
              "name",
              "status",
              "batteryLevel",
              "odometerKm",
              "createdAt",
              "updatedAt",
              "lastSeenAt"
            ],
            default: "createdAt"
          },
          order: { type: "string", enum: ["asc", "desc"], default: "desc" }
        }
      },
      response: { 200: { type: "object", additionalProperties: true }, 400: errorResponseSchema }
    }
  }, async (request) => {
    const query = parseOrThrow(() => listVehiclesQuerySchema.parse(request.query));
    const result = await options.service.list(query);

    return {
      data: result.data.map(toVehicleDto),
      pagination: {
        limit: result.limit,
        offset: result.offset,
        total: result.total
      }
    };
  });

  fastify.get("/api/vehicles/:vehicleId", {
    schema: {
      tags: ["vehicles"],
      summary: "Vehicle details",
      params: vehicleParamsSchema,
      response: { 200: vehicleResponseSchema, 400: errorResponseSchema, 404: errorResponseSchema }
    }
  }, async (request) => {
    const params = parseOrThrow(() => vehicleIdParamsSchema.parse(request.params));
    const vehicle = await options.service.getById(params.vehicleId);
    return toVehicleDto(vehicle);
  });

  fastify.patch("/api/vehicles/:vehicleId", {
    schema: {
      tags: ["vehicles"],
      summary: "Update permitted vehicle fields",
      params: vehicleParamsSchema,
      body: {
        type: "object",
        properties: {
          model: { type: "string" },
          name: { type: "string" },
          status: { type: "string" },
          autonomousMode: { type: "boolean" },
          simulationEnabled: { type: "boolean" },
          batteryCapacityKwh: { type: "number" },
          initialBatteryLevel: { type: "number" },
          initialOdometerKm: { type: "number" },
          initialLatitude: { type: "number" },
          initialLongitude: { type: "number" },
          initialAltitudeMeters: { type: "number" }
        }
      },
      response: { 200: vehicleResponseSchema, 400: errorResponseSchema, 404: errorResponseSchema }
    }
  }, async (request) => {
    const params = parseOrThrow(() => vehicleIdParamsSchema.parse(request.params));
    const body = parseOrThrow(() => updateVehicleSchema.parse(request.body));
    const vehicle = await options.service.update(params.vehicleId, body);
    return toVehicleDto(vehicle);
  });

  fastify.post("/api/vehicles/:vehicleId/deactivate", {
    schema: { tags: ["vehicles"], summary: "Deactivate a vehicle", params: vehicleParamsSchema, response: { 200: vehicleResponseSchema, 404: errorResponseSchema } }
  }, async (request) => {
    const params = parseOrThrow(() => vehicleIdParamsSchema.parse(request.params));
    const vehicle = await options.service.deactivate(params.vehicleId);
    return toVehicleDto(vehicle);
  });

  fastify.post("/api/vehicles/:vehicleId/reactivate", {
    schema: { tags: ["vehicles"], summary: "Reactivate a vehicle", params: vehicleParamsSchema, response: { 200: vehicleResponseSchema, 404: errorResponseSchema } }
  }, async (request) => {
    const params = parseOrThrow(() => vehicleIdParamsSchema.parse(request.params));
    const vehicle = await options.service.reactivate(params.vehicleId);
    return toVehicleDto(vehicle);
  });

  fastify.post("/api/vehicles/:vehicleId/simulation/start", {
    schema: { tags: ["vehicles"], summary: "Start vehicle simulation", params: vehicleParamsSchema, response: { 200: vehicleResponseSchema, 404: errorResponseSchema, 409: errorResponseSchema } }
  }, async (request) => {
    const params = parseOrThrow(() => vehicleIdParamsSchema.parse(request.params));
    const vehicle = await options.service.startSimulation(params.vehicleId);
    return toVehicleDto(vehicle);
  });

  fastify.post("/api/vehicles/:vehicleId/simulation/stop", {
    schema: { tags: ["vehicles"], summary: "Stop vehicle simulation", params: vehicleParamsSchema, response: { 200: vehicleResponseSchema, 404: errorResponseSchema } }
  }, async (request) => {
    const params = parseOrThrow(() => vehicleIdParamsSchema.parse(request.params));
    const vehicle = await options.service.stopSimulation(params.vehicleId);
    return toVehicleDto(vehicle);
  });
};
