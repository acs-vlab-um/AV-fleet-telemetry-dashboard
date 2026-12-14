import { spawnManaged, stopOnSignal, requireEnv, rootPath, waitForHttp } from "./run-utils.mjs";

const username = requireEnv("SMTF_MQTT_USERNAME", "SMTF_MQTT_SECURE_USERNAME");
const password = requireEnv("SMTF_MQTT_PASSWORD", "SMTF_MQTT_SECURE_PASSWORD");
const caPath = rootPath(".runtime/secure/certs/ca.crt");

const env = {
  ...process.env,
  NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS ?? caPath,
  SMTF_API_HOST: process.env.SMTF_API_HOST ?? "127.0.0.1",
  SMTF_API_PORT: process.env.SMTF_API_PORT ?? "3443",
  SMTF_API_TLS_ENABLED: "true",
  SMTF_API_TLS_KEY_PATH: process.env.SMTF_API_TLS_KEY_PATH ?? ".runtime/secure/certs/api.key",
  SMTF_API_TLS_CERT_PATH: process.env.SMTF_API_TLS_CERT_PATH ?? ".runtime/secure/certs/api.crt",
  SMTF_API_TLS_CA_PATH: process.env.SMTF_API_TLS_CA_PATH ?? ".runtime/secure/certs/ca.crt",
  SMTF_DASHBOARD_TLS_ENABLED: "true",
  SMTF_DASHBOARD_TLS_KEY_PATH:
    process.env.SMTF_DASHBOARD_TLS_KEY_PATH ?? ".runtime/secure/certs/dashboard.key",
  SMTF_DASHBOARD_TLS_CERT_PATH:
    process.env.SMTF_DASHBOARD_TLS_CERT_PATH ?? ".runtime/secure/certs/dashboard.crt",
  SMTF_DASHBOARD_TLS_CA_PATH:
    process.env.SMTF_DASHBOARD_TLS_CA_PATH ?? ".runtime/secure/certs/ca.crt",
  PUBLIC_API_BASE_URL: process.env.PUBLIC_API_BASE_URL ?? "https://127.0.0.1:3443",
  SMTF_API_BASE_URL: process.env.SMTF_API_BASE_URL ?? "https://127.0.0.1:3443",
  SMTF_MQTT_TLS_ENABLED: "true",
  SMTF_MQTT_URL: process.env.SMTF_MQTT_URL ?? "mqtts://127.0.0.1:8883",
  SMTF_MQTT_CA_CERT_PATH: process.env.SMTF_MQTT_CA_CERT_PATH ?? ".runtime/secure/certs/ca.crt",
  SMTF_MQTT_USERNAME: username,
  SMTF_MQTT_PASSWORD: password,
  SMTF_API_MQTT_CLIENT_ID: process.env.SMTF_API_MQTT_CLIENT_ID ?? "smtf-api-secure-command",
  SMTF_API_TELEMETRY_MQTT_CLIENT_ID:
    process.env.SMTF_API_TELEMETRY_MQTT_CLIENT_ID ?? "smtf-api-secure-telemetry",
  SMTF_SIMULATOR_MQTT_CLIENT_ID:
    process.env.SMTF_SIMULATOR_MQTT_CLIENT_ID ?? "smtf-simulator-secure",
  SMTF_SIMULATOR_INTERVAL_MS: process.env.SMTF_SIMULATOR_INTERVAL_MS ?? "1000"
};

const children = [
  spawnManaged("api-secure", "npm", ["--workspace", "@smtf/api", "run", "start:secure"], { env }),
  spawnManaged("dashboard-secure", "npm", ["--workspace", "@smtf/dashboard", "run", "dev:secure"], { env })
];

await waitForHttp(`${env.SMTF_API_BASE_URL}/health`, { caPath });
children.push(spawnManaged("simulator-secure", "npm", ["--workspace", "@smtf/simulator", "run", "start"], { env }));

console.log("Secure development started: API https://127.0.0.1:3443, dashboard https://127.0.0.1:5443.");
console.log("Press Ctrl+C to stop the API, dashboard, and simulator.");

stopOnSignal(children);
