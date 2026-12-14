import mqtt, { type MqttClient } from "mqtt";

import { loadActiveVehicles } from "./api.js";
import { parseSimulatorCommand } from "./commands.js";
import type { SimulatorConfig } from "./config.js";
import { createMovementState, nextTelemetry, type MovementState } from "./model.js";
import {
  simulatorCommandTopic,
  simulatorStatusTopic,
  vehicleStatusTopic,
  vehicleTelemetryTopic
} from "./topics.js";
import type { SimulatorCommand, TelemetryPayload, VehicleDto } from "./types.js";

type ManagedVehicle = {
  vehicle: VehicleDto;
  movement: MovementState;
  interval: NodeJS.Timeout | null;
};

const publishJson = async (
  client: MqttClient,
  topic: string,
  payload: unknown,
  retain: boolean
): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    client.publish(topic, JSON.stringify(payload), { qos: 1, retain }, (error) => {
      if (error != null) {
        reject(error);
        return;
      }

      resolve();
    });
  });
};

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

export class FleetSimulator {
  private readonly vehicles = new Map<string, ManagedVehicle>();
  private client: MqttClient | null = null;

  constructor(private readonly config: SimulatorConfig) {}

  async start(): Promise<void> {
    this.client = await this.connectMqtt();
    await publishJson(this.client, simulatorStatusTopic, this.statusPayload("ONLINE"), true);
    await this.subscribeToCommands();

    const vehicles = await loadActiveVehicles(this.config.apiBaseUrl);
    console.log(`Simulator: loaded ${vehicles.length} active vehicles from the backend`);

    for (const vehicle of vehicles) {
      await this.upsertVehicle(vehicle);
      if (vehicle.simulationEnabled) {
        await this.startVehicle(vehicle.id);
      }
    }
  }

  async stop(): Promise<void> {
    for (const managed of this.vehicles.values()) {
      await this.stopVehicle(managed.vehicle.id, "OFFLINE");
    }

    if (this.client !== null) {
      await publishJson(this.client, simulatorStatusTopic, this.statusPayload("OFFLINE"), true);
      await new Promise<void>((resolve) => {
        this.client?.end(false, {}, () => resolve());
      });
      this.client = null;
    }
  }

  async applyCommand(command: SimulatorCommand): Promise<void> {
    console.log(`Simulator: received command ${command.type} for ${command.vehicle.code}`);

    if (command.type === "VEHICLE_DEACTIVATED") {
      await this.stopVehicle(command.vehicle.id, "OFFLINE");
      this.vehicles.delete(command.vehicle.id);
      return;
    }

    if (command.vehicle.isActive) {
      await this.upsertVehicle(command.vehicle);
    }

    if (command.type === "SIMULATION_STARTED") {
      await this.startVehicle(command.vehicle.id);
      return;
    }

    if (command.type === "SIMULATION_STOPPED") {
      await this.stopVehicle(command.vehicle.id, "STOPPED");
      return;
    }

    if (command.vehicle.simulationEnabled) {
      await this.startVehicle(command.vehicle.id);
      return;
    }

    await this.stopVehicle(command.vehicle.id, "STOPPED");
  }

  private async connectMqtt(): Promise<MqttClient> {
    const client = await new Promise<MqttClient>((resolve, reject) => {
      const mqttClient = mqtt.connect(this.config.mqttUrl, {
        clientId: this.config.clientId,
        clean: true,
        reconnectPeriod: 2000,
        ...(this.config.mqttUsername === undefined ? {} : { username: this.config.mqttUsername }),
        ...(this.config.mqttPassword === undefined ? {} : { password: this.config.mqttPassword }),
        ...(this.config.mqttCa === undefined ? {} : { ca: this.config.mqttCa }),
        will: {
          topic: simulatorStatusTopic,
          payload: JSON.stringify(this.statusPayload("OFFLINE")),
          qos: 1,
          retain: true
        }
      });

      const onConnect = () => {
        mqttClient.off("error", onError);
        resolve(mqttClient);
      };

      const onError = (error: Error) => {
        mqttClient.off("connect", onConnect);
        reject(error);
      };

      mqttClient.once("connect", onConnect);
      mqttClient.once("error", onError);
    });

    client.on("message", (topic, payload) => {
      void this.handleMessage(topic, payload);
    });

    console.log(`Simulator MQTT connected to ${redactUrl(this.config.mqttUrl)}`);
    return client;
  }

  private async subscribeToCommands(): Promise<void> {
    const client = this.requireClient();
    await new Promise<void>((resolve, reject) => {
      client.subscribe(simulatorCommandTopic, { qos: 1 }, (error) => {
        if (error != null) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    console.log(`Simulator: subscribed to ${simulatorCommandTopic}`);
  }

  private async handleMessage(topic: string, payload: Buffer): Promise<void> {
    if (topic !== simulatorCommandTopic) {
      return;
    }

    const command = parseSimulatorCommand(payload);
    if (command === null) {
      console.warn("Simulator: ignored invalid MQTT command payload");
      return;
    }

    await this.applyCommand(command);
  }

  private async upsertVehicle(vehicle: VehicleDto): Promise<void> {
    const existing = this.vehicles.get(vehicle.id);
    if (existing !== undefined) {
      existing.vehicle = vehicle;
      existing.movement.vehicle = vehicle;
      await this.publishVehicleStatus(vehicle, vehicle.simulationEnabled ? "SIMULATING" : "STOPPED");
      return;
    }

    this.vehicles.set(vehicle.id, {
      vehicle,
      movement: createMovementState(vehicle, this.config),
      interval: null
    });
    await this.publishVehicleStatus(vehicle, vehicle.simulationEnabled ? "SIMULATING" : "STOPPED");
  }

  private async startVehicle(vehicleId: string): Promise<void> {
    const managed = this.vehicles.get(vehicleId);
    if (managed === undefined || managed.interval !== null) {
      return;
    }

    await this.publishVehicleStatus(managed.vehicle, "SIMULATING");
    await this.publishTelemetry(managed);
    managed.interval = setInterval(() => {
      void this.publishTelemetry(managed);
    }, this.config.telemetryIntervalMs);
  }

  private async stopVehicle(
    vehicleId: string,
    state: "STOPPED" | "OFFLINE"
  ): Promise<void> {
    const managed = this.vehicles.get(vehicleId);
    if (managed === undefined) {
      return;
    }

    if (managed.interval !== null) {
      clearInterval(managed.interval);
      managed.interval = null;
    }

    await this.publishVehicleStatus(managed.vehicle, state);
  }

  private async publishTelemetry(managed: ManagedVehicle): Promise<void> {
    const telemetry = nextTelemetry(
      managed.movement,
      this.config,
      this.config.telemetryIntervalMs / 1000
    );

    await publishJson(
      this.requireClient(),
      vehicleTelemetryTopic(managed.vehicle.code),
      telemetry,
      false
    );
  }

  private async publishVehicleStatus(
    vehicle: VehicleDto,
    state: "SIMULATING" | "STOPPED" | "OFFLINE"
  ): Promise<void> {
    await publishJson(
      this.requireClient(),
      vehicleStatusTopic(vehicle.code),
      {
        vehicleId: vehicle.id,
        code: vehicle.code,
        state,
        timestamp: new Date().toISOString()
      },
      true
    );
  }

  private statusPayload(status: "ONLINE" | "OFFLINE"): { status: string; timestamp: string } {
    return {
      status,
      timestamp: new Date().toISOString()
    };
  }

  private requireClient(): MqttClient {
    if (this.client === null) {
      throw new Error("MQTT client is not connected");
    }

    return this.client;
  }
}

export type PublishedTelemetry = TelemetryPayload;
