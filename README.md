# Fleet Monitoring System

A complete educational fleet-telemetry application for collecting, analyzing, and visualizing simulated vehicle data.

## Technology

- Node.js 26 and npm workspaces
- Strict TypeScript
- Fastify, PostgreSQL, Drizzle ORM, and Zod
- MQTT/MQTTS with Eclipse Mosquitto
- REST, OpenAPI/Swagger, and Server-Sent Events
- SvelteKit SPA and Tailwind CSS
- Leaflet/OpenStreetMap and Chart.js
- Vitest, ESLint, and Docker Compose

## Quick start

Requirements: Node.js 26, npm 11, Docker with Compose, and a Unix-like shell or PowerShell.

```bash
nvm use
npm run setup:dev
npm run demo
```

Stop the demo with `Ctrl+C`, then run `npm run services:stop`.

| Service | URL |
|---|---|
| Dashboard | http://127.0.0.1:5173 |
| API health | http://127.0.0.1:3000/health |
| Swagger UI | http://127.0.0.1:3000/documentation |
| PostgreSQL | 127.0.0.1:5432 |
| MQTT | 127.0.0.1:1883 |

## Common commands

```bash
npm run setup:dev
npm run services:start
npm run services:stop
npm run dev
npm run demo
npm run smoke:test
npm run test:integration
npm run typecheck
npm run lint
npm run build
npm run verify
```

## Docker demo

```bash
docker compose -f compose.demo.yaml up --build
docker compose -f compose.demo.yaml down
```

## Secure local mode

Set a local MQTT username and password, then start the secure setup:

```bash
export SMTF_MQTT_SECURE_USERNAME=smtf_local_user
export SMTF_MQTT_SECURE_PASSWORD='choose-a-local-password'
npm run setup:secure
npm run demo:secure
```

- Dashboard: https://127.0.0.1:5443
- API and Swagger: https://127.0.0.1:3443/documentation
- MQTTS: 127.0.0.1:8883

Generated certificates are stored under `.runtime/secure/certs/`. Never commit certificates or real credentials.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Database](docs/DATABASE.md)
- [Telemetry](docs/TELEMETRY.md)
- [MQTT](docs/MQTT.md)
- [Demo guide](docs/DEMO_GUIDE.md)
- [Secure local setup](docs/SECURITY.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Development infrastructure](docs/DEVELOPMENT_INFRASTRUCTURE.md)
- [Windows demo troubleshooting](docs/WINDOWS_DEMO_TROUBLESHOOTING.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues should follow [SECURITY.md](SECURITY.md).
