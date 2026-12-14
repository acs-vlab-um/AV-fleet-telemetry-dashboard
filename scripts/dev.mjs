import { spawnManaged, stopOnSignal, waitForHttp } from "./run-utils.mjs";

const env = {
  ...process.env,
  SMTF_API_PORT: process.env.SMTF_API_PORT ?? "3000",
  SMTF_API_MQTT_CLIENT_ID: process.env.SMTF_API_MQTT_CLIENT_ID ?? "smtf-api-dev-command",
  SMTF_API_TELEMETRY_MQTT_CLIENT_ID:
    process.env.SMTF_API_TELEMETRY_MQTT_CLIENT_ID ?? "smtf-api-dev-telemetry",
  SMTF_API_BASE_URL: process.env.SMTF_API_BASE_URL ?? "http://127.0.0.1:3000",
  PUBLIC_API_BASE_URL: process.env.PUBLIC_API_BASE_URL ?? "http://127.0.0.1:3000",
  SMTF_SIMULATOR_INTERVAL_MS: process.env.SMTF_SIMULATOR_INTERVAL_MS ?? "1000",
  SMTF_SIMULATOR_MQTT_CLIENT_ID:
    process.env.SMTF_SIMULATOR_MQTT_CLIENT_ID ?? "smtf-simulator-dev"
};

const children = [
  spawnManaged("api", "npm", ["--workspace", "@smtf/api", "run", "start"], { env }),
  spawnManaged("dashboard", "npm", ["--workspace", "@smtf/dashboard", "run", "dev"], { env })
];

await waitForHttp(`${env.SMTF_API_BASE_URL}/health`);
children.push(spawnManaged("simulator", "npm", ["--workspace", "@smtf/simulator", "run", "start"], { env }));

console.log("Development started: API http://127.0.0.1:3000, dashboard http://127.0.0.1:5173.");
console.log("Press Ctrl+C to stop the API, dashboard, and simulator.");

stopOnSignal(children);
