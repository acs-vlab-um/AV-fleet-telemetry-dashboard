# Windows Demo Troubleshooting

Run setup commands from PowerShell or the Windows Command Prompt.

## Node.js

Use Node.js 26 and npm 11. If `nvm use` is unavailable, activate the matching Node.js installation manually.

## Docker

Start Docker Desktop and wait until it reports that the engine is running. Then execute `npm run services:start`.

## Ports

If a port is occupied, stop the conflicting process or stop the project services:

```powershell
npm run services:stop
docker compose ps
```

## Line endings

Keep LF line endings in shell scripts and generated configuration where possible. Git can normalize text files if `core.autocrlf` is configured.
