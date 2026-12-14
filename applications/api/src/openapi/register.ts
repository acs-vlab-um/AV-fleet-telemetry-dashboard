import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { FastifyInstance } from "fastify";

export const registerOpenApi = async (app: FastifyInstance): Promise<void> => {
  await app.register(swagger, {
    openapi: {
      info: {
        title: "SMTF API",
        description: "Fleet Telematics Monitoring System API",
        version: "0.1.0"
      },
      tags: [
        { name: "health", description: "Backend status" },
        { name: "vehicles", description: "Vehicles and telemetry history" },
        { name: "dashboard", description: "Dashboard aggregate metrics" },
        { name: "alerts", description: "Alerts" },
        { name: "events", description: "REST events and live stream" }
      ]
    }
  });

  await app.register(swaggerUi, {
    routePrefix: "/documentation",
    uiConfig: {
      docExpansion: "list",
      deepLinking: true
    }
  });
};
