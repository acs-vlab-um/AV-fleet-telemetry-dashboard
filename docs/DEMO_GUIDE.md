# Demo Guide

## Local development demo

```bash
npm run setup:dev
npm run demo
```

Open:

- Dashboard: http://127.0.0.1:5173
- API: http://127.0.0.1:3000
- Swagger: http://127.0.0.1:3000/documentation

Stop the demo with `Ctrl+C`, then stop infrastructure with `npm run services:stop`.

## Docker demo

```bash
docker compose -f compose.demo.yaml up --build
docker compose -f compose.demo.yaml down
```

The Docker demo publishes the dashboard, API, Swagger, PostgreSQL, and Mosquitto on the development ports.
