import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(new URL("..", import.meta.url).pathname);
const runtimeDir = resolve(process.env.SMTF_SECURE_RUNTIME_DIR ?? join(root, ".runtime", "secure"));
const certsDir = join(runtimeDir, "certs");
const mosquittoDir = join(runtimeDir, "mosquitto");

const username = process.env.SMTF_MQTT_SECURE_USERNAME;
const password = process.env.SMTF_MQTT_SECURE_PASSWORD;

if (username === undefined || username.trim() === "" || password === undefined || password.trim() === "") {
  console.error(
    "Set SMTF_MQTT_SECURE_USERNAME and SMTF_MQTT_SECURE_PASSWORD before generating secure certificates."
  );
  process.exit(1);
}

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    ...options
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

const openssl = (args) => run("openssl", args);

const writeText = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value, { mode: 0o600 });
};

const serverConfig = (commonName) => `
[req]
distinguished_name = dn
req_extensions = v3_req
prompt = no

[dn]
CN = ${commonName}

[v3_req]
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
DNS.2 = ${commonName}
IP.1 = 127.0.0.1
`;

const createServerCertificate = (name, commonName) => {
  const key = join(certsDir, `${name}.key`);
  const csr = join(certsDir, `${name}.csr`);
  const cert = join(certsDir, `${name}.crt`);
  const conf = join(certsDir, `${name}.openssl.cnf`);

  writeText(conf, serverConfig(commonName));
  openssl(["genrsa", "-out", key, "4096"]);
  openssl(["req", "-new", "-key", key, "-out", csr, "-config", conf]);
  openssl([
    "x509",
    "-req",
    "-in",
    csr,
    "-CA",
    join(certsDir, "ca.crt"),
    "-CAkey",
    join(certsDir, "ca.key"),
    "-CAcreateserial",
    "-out",
    cert,
    "-days",
    "825",
    "-sha256",
    "-extensions",
    "v3_req",
    "-extfile",
    conf
  ]);
};

mkdirSync(certsDir, { recursive: true });
mkdirSync(mosquittoDir, { recursive: true });

openssl(["genrsa", "-out", join(certsDir, "ca.key"), "4096"]);
openssl([
  "req",
  "-x509",
  "-new",
  "-nodes",
  "-key",
  join(certsDir, "ca.key"),
  "-sha256",
  "-days",
  "825",
  "-out",
  join(certsDir, "ca.crt"),
  "-subj",
  "/CN=SMTF Local Development CA"
]);

createServerCertificate("api", "smtf-api.local");
createServerCertificate("dashboard", "smtf-dashboard.local");
createServerCertificate("mosquitto", "smtf-mosquitto.local");

run("docker", [
  "run",
  "--rm",
  "-v",
  `${mosquittoDir}:/work`,
  "eclipse-mosquitto:2.0.22",
  "mosquitto_passwd",
  "-b",
  "-c",
  "/work/passwords",
  username,
  password
]);

console.log(`Certificates and password file generated in ${runtimeDir}`);
console.log("Do not commit this directory. The local CA for import or command use is certs/ca.crt.");
