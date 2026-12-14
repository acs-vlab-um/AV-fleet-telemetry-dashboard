# Contributing

Thank you for helping improve the Fleet Monitoring System.

## Development setup

1. Install Node.js 26 and Docker with Docker Compose.
2. Run `npm run setup:dev`.
3. Start the project with `npm run demo`.

## Before submitting

Run the smallest relevant checks and, when practical, the full verification command:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run verify
```

Keep changes focused, add or update tests for behavior changes, and document public API or configuration changes.

## Pull requests

- Explain the problem and the proposed solution.
- Include commands used to test the change.
- Do not commit `.env` files, generated certificates, database data, build output, or `node_modules`.
