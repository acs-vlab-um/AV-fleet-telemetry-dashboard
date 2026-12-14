import { run, requireEnv } from "./run-utils.mjs";

const username = requireEnv("SMTF_MQTT_SECURE_USERNAME", "SMTF_MQTT_USERNAME");
const password = requireEnv("SMTF_MQTT_SECURE_PASSWORD", "SMTF_MQTT_PASSWORD");

const env = {
  ...process.env,
  SMTF_MQTT_SECURE_USERNAME: username,
  SMTF_MQTT_SECURE_PASSWORD: password
};

run("npm", ["run", "services:start"]);
run("npm", ["run", "db:migrate"]);
run("npm", ["run", "db:seed"]);
run("npm", ["run", "services:secure:stop"]);
run("npm", ["run", "certs:generate"], { env });
run("npm", ["run", "services:secure:start"]);

console.log("Setup secure completato.");
console.log("CA locale: .runtime/secure/certs/ca.crt");
