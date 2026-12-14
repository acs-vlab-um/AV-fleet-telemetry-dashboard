import { run, spawnManaged, stopOnSignal, waitForHttp } from "./run-utils.mjs";

run("npm", ["run", "services:start"]);
run("npm", ["run", "db:migrate"]);
run("npm", ["run", "db:seed"]);

const env = {
  ...process.env,
  SMTF_API_PORT: "3000",
  SMTF_API_BASE_URL: "http://127.0.0.1:3000",
  PUBLIC_API_BASE_URL: "http://127.0.0.1:3000",
  SMTF_API_MQTT_CLIENT_ID: "smtf-api-demo-command",
  SMTF_API_TELEMETRY_MQTT_CLIENT_ID: "smtf-api-demo-telemetry",
  SMTF_SIMULATOR_INTERVAL_MS: "500",
  SMTF_SIMULATOR_DEMO_SEED: "professore-demo",
  SMTF_SIMULATOR_MQTT_CLIENT_ID: "smtf-simulator-demo"
};

const children = [
  spawnManaged("api", "npm", ["--workspace", "@smtf/api", "run", "start"], { env }),
  spawnManaged("dashboard", "npm", ["--workspace", "@smtf/dashboard", "run", "dev"], { env })
];

await waitForHttp(`${env.SMTF_API_BASE_URL}/health`);
children.push(spawnManaged("simulator", "npm", ["--workspace", "@smtf/simulator", "run", "start"], { env }));

console.log("Development demo started.");
console.log("Open http://127.0.0.1:5173 and http://127.0.0.1:3000/documentation.");
console.log("Press Ctrl+C to stop the API, dashboard, and simulator.");

stopOnSignal(children);
