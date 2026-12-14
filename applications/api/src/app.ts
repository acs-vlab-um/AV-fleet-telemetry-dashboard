import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import type pg from "pg";
import { ZodError } from "zod";

import { HttpError, isHttpError } from "./errors.js";
import {
  createNoopSimulatorCommandPublisher,
  type SimulatorCommandPublisher
} from "./mqtt/commands.js";
import {
  createNoopTelemetryMqttConsumer,
  type TelemetryMqttConsumer
} from "./mqtt/telemetry.js";
import { analyticsRoutes } from "./analytics/routes.js";
import { createLiveEventBus, type LiveEventBus } from "./live/event-bus.js";
import { registerOpenApi } from "./openapi/register.js";
import { createVehicleService } from "./vehicles/service.js";
import { vehicleRoutes } from "./vehicles/routes.js";

export type CreateAppOptions = {
  pool: pg.Pool;
  commandPublisher?: SimulatorCommandPublisher;
  telemetryConsumer?: TelemetryMqttConsumer;
  liveEventBus?: LiveEventBus;
  https?:
    | {
        key: Buffer;
        cert: Buffer;
        ca?: Buffer;
      }
    | undefined;
};

const allowedOrigins = [
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
  "https://127.0.0.1:5443",
  "https://localhost:5443",
  "https://127.0.0.1:4174",
  "https://localhost:4174"
];

export const createApp = async ({
  pool,
  commandPublisher = createNoopSimulatorCommandPublisher(),
  telemetryConsumer = createNoopTelemetryMqttConsumer(),
  liveEventBus = createLiveEventBus(),
  https
}: CreateAppOptions) => {
  const app = (Fastify({
    logger: false,
    ...(https === undefined ? {} : { https }),
    ajv: {
      customOptions: {
        strict: false
      }
    }
  } as unknown as Parameters<typeof Fastify>[0]) as unknown) as FastifyInstance;

  const vehicleService = createVehicleService(pool, commandPublisher);

  await app.register(cors, {
    origin: allowedOrigins,
    methods: ["GET", "POST", "PATCH", "OPTIONS"]
  });

  app.setErrorHandler((error, _request, reply) => {
    if (isHttpError(error)) {
      return reply.status(error.statusCode).send({
        error: error.code,
        message: error.message
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: "VALIDATION_ERROR",
        message: error.issues[0]?.message ?? "Invalid input"
      });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      return reply.status(error.statusCode).send({
        error: "BAD_REQUEST",
        message: error instanceof Error ? error.message : "Bad request"
      });
    }

    console.error("Unexpected API error", error);
    return reply.status(500).send({
      error: "INTERNAL_SERVER_ERROR",
      message: "Internal server error"
    });
  });

  await registerOpenApi(app);

  app.get(
    "/health",
    {
      schema: {
        tags: ["health"],
        summary: "Backend and database status",
        response: {
          200: {
            type: "object",
            properties: {
              status: { type: "string", example: "ok" },
              database: { type: "string", example: "ok" }
            },
            required: ["status", "database"]
          }
        }
      }
    },
    async () => {
    await pool.query("select 1");
    return {
      status: "ok",
      database: "ok"
    };
    }
  );

  await app.register(vehicleRoutes, {
    service: vehicleService
  });
  await app.register(analyticsRoutes, {
    pool,
    liveEventBus
  });

  app.addHook("onClose", async () => {
    await telemetryConsumer.close();
    await commandPublisher.close();
    await pool.end();
  });

  return app;
};

export { HttpError };
