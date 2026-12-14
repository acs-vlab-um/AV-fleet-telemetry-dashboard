# API

The REST API runs on `http://127.0.0.1:3000` in development and exposes interactive documentation at `/documentation`.

## Main resources

- `/health`: service health
- `/api/vehicles`: create, list, update, deactivate, reactivate, and control vehicles
- `/api/telemetry`: vehicle telemetry and route history
- `/api/analytics`: dashboard and fleet metrics
- `/api/alerts`: alert listing and acknowledgement/resolution
- `/api/events`: REST event history
- `/api/live/events`: Server-Sent Events stream

The exact schemas and responses are available from the Swagger UI. JSON error responses include a machine-readable `code`, HTTP status, and message.
