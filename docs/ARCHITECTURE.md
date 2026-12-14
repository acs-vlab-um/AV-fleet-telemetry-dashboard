# Architecture

The system is an npm-workspaces monorepo with three applications and one shared package:

- `applications/api`: Fastify REST API, PostgreSQL access, MQTT ingestion, OpenAPI, SSE, and alert rules.
- `applications/dashboard`: SvelteKit SPA for fleet overview, vehicles, alerts, events, charts, and maps.
- `applications/simulator`: MQTT vehicle simulator.
- `packages/shared`: shared contracts and types.
- `infrastructure`: Docker Compose support and Mosquitto configuration.

## Data flow

1. The simulator loads active vehicles from the REST API.
2. It publishes telemetry and status messages to MQTT.
3. The API validates and stores accepted telemetry in PostgreSQL.
4. The API evaluates alert rules and emits live events.
5. The dashboard consumes REST, OpenAPI data, and Server-Sent Events.

## Runtime boundaries

PostgreSQL is the durable source of truth. MQTT is used for telemetry and commands. Fastify exposes HTTP REST endpoints and SSE. Docker Compose provides local infrastructure.
