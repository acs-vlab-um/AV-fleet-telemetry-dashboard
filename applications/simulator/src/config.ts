import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

export type SimulatorConfig = {
  apiBaseUrl: string;
  mqttUrl: string;
  clientId: string;
  mqttUsername?: string;
  mqttPassword?: string;
  mqttCa?: Buffer;
  telemetryIntervalMs: number;
  demoSeed: string;
  demoMode: boolean;
  demoEpochMs: number;
};

const readNumber = (value: string | undefined, fallback: number): number => {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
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

const readOptionalFile = (path: string | undefined): Buffer | undefined =>
  path === undefined || path.trim() === "" ? undefined : readFileSync(resolveLocalPath(path));

export const getSimulatorConfig = (): SimulatorConfig => {
  const mqttUsername = process.env.SMTF_MQTT_USERNAME;
  const mqttPassword = process.env.SMTF_MQTT_PASSWORD;
  const mqttCa = readOptionalFile(process.env.SMTF_MQTT_CA_CERT_PATH);

  return {
    apiBaseUrl: process.env.SMTF_API_BASE_URL ?? "http://127.0.0.1:3000",
    mqttUrl:
      process.env.SMTF_MQTT_URL ??
      `${readBoolean(process.env.SMTF_MQTT_TLS_ENABLED, false) ? "mqtts" : "mqtt"}://${process.env.SMTF_MQTT_HOST ?? "127.0.0.1"}:${readNumber(
        process.env.SMTF_MQTT_PORT,
        readBoolean(process.env.SMTF_MQTT_TLS_ENABLED, false) ? 8883 : 1883
      )}`,
    clientId:
      process.env.SMTF_SIMULATOR_MQTT_CLIENT_ID ??
      `smtf-simulator-${process.pid}-${Date.now()}`,
    ...(mqttUsername === undefined ? {} : { mqttUsername }),
    ...(mqttPassword === undefined ? {} : { mqttPassword }),
    ...(mqttCa === undefined ? {} : { mqttCa }),
    telemetryIntervalMs: readNumber(process.env.SMTF_SIMULATOR_INTERVAL_MS, 1000),
    demoSeed: process.env.SMTF_SIMULATOR_DEMO_SEED ?? "smtf-demo",
    demoMode: readBoolean(process.env.SMTF_SIMULATOR_DEMO_MODE, true),
    demoEpochMs: Date.parse(process.env.SMTF_SIMULATOR_DEMO_EPOCH ?? "2026-01-01T00:00:00.000Z")
  };
};
