import mqtt, { type MqttClient } from "mqtt";

import type { MqttConfig } from "../config.js";
import type { AlertService } from "../alerts/service.js";
import type { TelemetryService } from "../telemetry/service.js";

export type TelemetryMqttConsumer = {
  close(): Promise<void>;
};

export const createNoopTelemetryMqttConsumer = (): TelemetryMqttConsumer => ({
  async close() {
    return undefined;
  }
});

const redactUrl = (value: string): string => {
  try {
    const url = new URL(value);
    if (url.username !== "" || url.password !== "") {
      url.username = "***";
      url.password = "***";
    }

    return url.toString();
  } catch {
    return "[invalid-url]";
  }
};

export const createMqttTelemetryConsumer = async (
  config: MqttConfig,
  service: TelemetryService,
  alertService?: Pick<AlertService, "recordMqttDisconnected" | "resolveMqttDisconnected">
): Promise<TelemetryMqttConsumer> => {
  let isClosing = false;
  let hasReportedDisconnection = false;
  const client = await new Promise<MqttClient>((resolve, reject) => {
    const mqttClient = mqtt.connect(config.url, {
      clientId: config.clientId,
      clean: true,
      reconnectPeriod: 2000,
      ...(config.username === undefined ? {} : { username: config.username }),
      ...(config.password === undefined ? {} : { password: config.password }),
      ...(config.ca === undefined ? {} : { ca: config.ca })
    });

    const onConnect = () => {
      mqttClient.off("error", onError);
      resolve(mqttClient);
    };

    const onError = (error: Error) => {
      mqttClient.off("connect", onConnect);
      mqttClient.end(true);
      reject(error);
    };

    mqttClient.once("connect", onConnect);
    mqttClient.once("error", onError);
  });

  client.on("message", (topic, payload) => {
    void service.processMqttMessage(topic, payload).catch((error: unknown) => {
      console.error("Telemetry MQTT processing failed", error);
    });
  });

  client.on("offline", () => {
    if (isClosing || hasReportedDisconnection) {
      return;
    }

    hasReportedDisconnection = true;
    void alertService
      ?.recordMqttDisconnected("Telemetry MQTT consumer disconnected")
      .catch((error: unknown) => {
        console.error("MQTT disconnection alert failed", error);
      });
  });

  client.on("connect", () => {
    if (!hasReportedDisconnection) {
      return;
    }

    hasReportedDisconnection = false;
    void alertService
      ?.resolveMqttDisconnected("Telemetry MQTT consumer reconnected")
      .catch((error: unknown) => {
        console.error("MQTT reconnection alert failed", error);
      });
  });

  await new Promise<void>((resolve, reject) => {
    client.subscribe(["vehicles/+/telemetry", "vehicles/+/status"], { qos: 1 }, (error) => {
      if (error != null) {
        reject(error);
        return;
      }

      resolve();
    });
  });

  console.log(`SMTF API telemetry consumer connected to ${redactUrl(config.url)}`);

  return {
    async close() {
      isClosing = true;
      await new Promise<void>((resolve) => {
        client.end(false, {}, () => resolve());
      });
    }
  };
};
