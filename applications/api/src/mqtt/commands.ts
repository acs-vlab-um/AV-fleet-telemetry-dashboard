import mqtt, { type MqttClient } from "mqtt";

import type { MqttConfig } from "../config.js";
import type { VehicleDto } from "../vehicles/mapper.js";

export const simulatorCommandTopic = "fleet/simulator/commands";

export type SimulatorCommandType =
  | "VEHICLE_CREATED"
  | "VEHICLE_UPDATED"
  | "VEHICLE_DEACTIVATED"
  | "VEHICLE_REACTIVATED"
  | "SIMULATION_STARTED"
  | "SIMULATION_STOPPED";

export type SimulatorCommand = {
  messageId: string;
  type: SimulatorCommandType;
  timestamp: string;
  vehicle: VehicleDto;
};

export type SimulatorCommandPublisher = {
  publish(command: SimulatorCommand): Promise<void>;
  close(): Promise<void>;
};

export const createNoopSimulatorCommandPublisher = (): SimulatorCommandPublisher => ({
  async publish() {
    return undefined;
  },
  async close() {
    return undefined;
  }
});

export const createMqttSimulatorCommandPublisher = async (
  config: MqttConfig
): Promise<SimulatorCommandPublisher> => {
  const client = await new Promise<MqttClient>((resolve, reject) => {
    const mqttClient = mqtt.connect(config.url, {
      clientId: config.clientId,
      reconnectPeriod: 2000,
      clean: true,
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

  return {
    async publish(command) {
      await new Promise<void>((resolve, reject) => {
        client.publish(
          simulatorCommandTopic,
          JSON.stringify(command),
          { qos: 1, retain: false },
          (error) => {
            if (error != null) {
              reject(error);
              return;
            }

            resolve();
          }
        );
      });
    },
    async close() {
      await new Promise<void>((resolve) => {
        client.end(false, {}, () => resolve());
      });
    }
  };
};
