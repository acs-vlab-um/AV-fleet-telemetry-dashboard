# Database

PostgreSQL stores vehicles, telemetry samples, alerts, events, and simulation state. SQL migrations are in `applications/api/src/db/migrations`.

## Local setup

The development Compose configuration creates the local database and credentials shown in `.env.example`.

Useful commands:

```bash
npm run db:migrate
npm run db:seed
npm run services:logs
```

Do not use development credentials in production. Back up and migrate real databases according to your deployment environment.
