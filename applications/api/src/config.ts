import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

export type DatabaseConfig = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

export type ApiConfig = {
  host: string;
  port: number;
  https:
    | {
        key: Buffer;
        cert: Buffer;
        ca?: Buffer;
      }
    | undefined;
};

export type MqttConfig = {
  url: string;
  clientId: string;
  username?: string;
  password?: string;
  ca?: Buffer;
};

const readNumber = (value: string | undefined, fallback: number): number => {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid numeric environment value: ${value}`);
  }

  return parsed;
};

const readBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  throw new Error(`Invalid boolean environment value: ${value}`);
};

const findProjectRoot = (): string => {
  let current = process.cwd();

  while (dirname(current) !== current) {
    const packageJson = resolve(current, "package.json");
    if (existsSync(packageJson)) {
      try {
        const parsed = JSON.parse(readFileSync(packageJson, "utf8")) as { name?: string };
        if (parsed.name === "fleet-monitoring-system") {
          return current;
        }
      } catch {
        return current;
      }
    }

    current = dirname(current);
  }

  return process.cwd();
};

const resolveLocalPath = (path: string): string =>
  isAbsolute(path) ? path : resolve(findProjectRoot(), path);

const readRequiredFile = (path: string | undefined, label: string): Buffer => {
  if (path === undefined || path.trim() === "") {
    throw new Error(`${label} is required when TLS is enabled`);
  }

  return readFileSync(resolveLocalPath(path));
};

const readOptionalFile = (path: string | undefined): Buffer | undefined =>
  path === undefined || path.trim() === "" ? undefined : readFileSync(resolveLocalPath(path));

const readApiHttpsConfig = (): ApiConfig["https"] => {
  if (!readBoolean(process.env.SMTF_API_TLS_ENABLED, false)) {
    return undefined;
  }

  const ca = readOptionalFile(process.env.SMTF_API_TLS_CA_PATH);
  return {
    key: readRequiredFile(process.env.SMTF_API_TLS_KEY_PATH, "SMTF_API_TLS_KEY_PATH"),
    cert: readRequiredFile(process.env.SMTF_API_TLS_CERT_PATH, "SMTF_API_TLS_CERT_PATH"),
    ...(ca === undefined ? {} : { ca })
  };
};

export const getDatabaseConfig = (): DatabaseConfig => ({
  host: process.env.SMTF_POSTGRES_HOST ?? "127.0.0.1",
  port: readNumber(process.env.SMTF_POSTGRES_PORT, 5432),
  database: process.env.SMTF_POSTGRES_DB ?? "smtf_dev",
  user: process.env.SMTF_POSTGRES_USER ?? "smtf_dev",
  password: process.env.SMTF_POSTGRES_PASSWORD ?? "smtf_dev_password"
});

export const getApiConfig = (): ApiConfig => ({
  host: process.env.SMTF_API_HOST ?? "127.0.0.1",
  port: readNumber(process.env.SMTF_API_PORT, readBoolean(process.env.SMTF_API_TLS_ENABLED, false) ? 3443 : 3000),
  https: readApiHttpsConfig()
});

const getSharedMqttOptions = (): Omit<MqttConfig, "clientId"> => {
  const username = process.env.SMTF_MQTT_USERNAME;
  const password = process.env.SMTF_MQTT_PASSWORD;
  const ca = readOptionalFile(process.env.SMTF_MQTT_CA_CERT_PATH);
  return {
    url:
      process.env.SMTF_MQTT_URL ??
      `${readBoolean(process.env.SMTF_MQTT_TLS_ENABLED, false) ? "mqtts" : "mqtt"}://${process.env.SMTF_MQTT_HOST ?? "127.0.0.1"}:${readNumber(
        process.env.SMTF_MQTT_PORT,
        readBoolean(process.env.SMTF_MQTT_TLS_ENABLED, false) ? 8883 : 1883
      )}`,
    ...(username === undefined ? {} : { username }),
    ...(password === undefined ? {} : { password }),
    ...(ca === undefined ? {} : { ca })
  };
};

export const getMqttConfig = (): MqttConfig => ({
  ...getSharedMqttOptions(),
  clientId: process.env.SMTF_API_MQTT_CLIENT_ID ?? `smtf-api-${process.pid}`
});

export const getTelemetryMqttConfig = (): MqttConfig => ({
  ...getSharedMqttOptions(),
  clientId: process.env.SMTF_API_TELEMETRY_MQTT_CLIENT_ID ?? `smtf-api-telemetry-${process.pid}`
});
