import { run, spawnManaged, stopOnSignal, requireEnv, rootPath, waitForHttp } from "./run-utils.mjs";

const secureUsername = requireEnv("SMTF_MQTT_SECURE_USERNAME", "SMTF_MQTT_USERNAME");
const securePassword = requireEnv("SMTF_MQTT_SECURE_PASSWORD", "SMTF_MQTT_PASSWORD");
const caPath = rootPath(".runtime/secure/certs/ca.crt");

const setupEnv = {
  ...process.env,
  SMTF_MQTT_SECURE_USERNAME: secureUsername,
  SMTF_MQTT_SECURE_PASSWORD: securePassword
};

run("npm", ["run", "setup:secure"], { env: setupEnv });

const env = {
  ...setupEnv,
  NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS ?? caPath,
  SMTF_API_HOST: "127.0.0.1",
  SMTF_API_PORT: "3443",
  SMTF_API_TLS_ENABLED: "true",
  SMTF_API_TLS_KEY_PATH: ".runtime/secure/certs/api.key",
  SMTF_API_TLS_CERT_PATH: ".runtime/secure/certs/api.crt",
  SMTF_API_TLS_CA_PATH: ".runtime/secure/certs/ca.crt",
  SMTF_DASHBOARD_TLS_ENABLED: "true",
  SMTF_DASHBOARD_TLS_KEY_PATH: ".runtime/secure/certs/dashboard.key",
  SMTF_DASHBOARD_TLS_CERT_PATH: ".runtime/secure/certs/dashboard.crt",
  SMTF_DASHBOARD_TLS_CA_PATH: ".runtime/secure/certs/ca.crt",
  PUBLIC_API_BASE_URL: "https://127.0.0.1:3443",
  SMTF_API_BASE_URL: "https://127.0.0.1:3443",
  SMTF_MQTT_TLS_ENABLED: "true",
  SMTF_MQTT_URL: "mqtts://127.0.0.1:8883",
  SMTF_MQTT_CA_CERT_PATH: ".runtime/secure/certs/ca.crt",
  SMTF_MQTT_USERNAME: secureUsername,
  SMTF_MQTT_PASSWORD: securePassword,
  SMTF_API_MQTT_CLIENT_ID: "smtf-api-secure-demo-command",
  SMTF_API_TELEMETRY_MQTT_CLIENT_ID: "smtf-api-secure-demo-telemetry",
  SMTF_SIMULATOR_MQTT_CLIENT_ID: "smtf-simulator-secure-demo",
  SMTF_SIMULATOR_INTERVAL_MS: "500",
  SMTF_SIMULATOR_DEMO_SEED: "professore-secure-demo"
};

const children = [
  spawnManaged("api-secure", "npm", ["--workspace", "@smtf/api", "run", "start:secure"], { env }),
  spawnManaged("dashboard-secure", "npm", ["--workspace", "@smtf/dashboard", "run", "dev:secure"], { env })
];

await waitForHttp(`${env.SMTF_API_BASE_URL}/health`, { caPath });
children.push(spawnManaged("simulator-secure", "npm", ["--workspace", "@smtf/simulator", "run", "start"], { env }));

console.log("Secure demo started.");
console.log("Open https://127.0.0.1:5443 and https://127.0.0.1:3443/documentation.");
console.log("Press Ctrl+C to stop the API, dashboard, and simulator.");

stopOnSignal(children);
