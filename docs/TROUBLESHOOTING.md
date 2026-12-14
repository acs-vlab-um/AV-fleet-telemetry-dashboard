# Troubleshooting

## Docker services do not start

```bash
docker compose down
npm run services:start
npm run services:logs
```

Check Docker Desktop or the Docker daemon and make sure required ports are not occupied.

## API cannot connect to PostgreSQL

Confirm the database is running with `npm run services:status`, then run `npm run setup:dev`.

## Dashboard cannot reach the API

Verify `http://127.0.0.1:3000/health` and the `PUBLIC_API_BASE_URL` environment value.

## MQTT data is missing

Confirm the Mosquitto service is running and inspect API/simulator logs. For secure mode, verify credentials and certificate paths.

## Clean local state

Stop services and remove only local generated directories when a fresh setup is needed:

```bash
npm run services:stop
```
