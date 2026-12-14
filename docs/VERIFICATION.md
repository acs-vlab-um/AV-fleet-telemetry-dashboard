# Verification

Run the repository checks before a release or pull request:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run smoke:test
npm run test:integration
npm run verify
```

Verify the development demo, Docker demo, and secure demo independently. Check that the dashboard, Swagger UI, database, MQTT broker, and SSE stream remain responsive.
