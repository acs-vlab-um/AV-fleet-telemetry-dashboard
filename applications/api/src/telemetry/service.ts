import { randomUUID } from "node:crypto";

import type pg from "pg";

import {
  activateAlert,
  addVehicleEvent,
  resolveAlertByType,
  type AlertDto
} from "../alerts/service.js";
import type { LiveEventBus } from "../live/event-bus.js";
import {
  calculateEfficiencyKwhPer100Km,
  haversineDistanceKm
} from "./calculations.js";
import {
  telemetryPayloadSchema,
  vehicleStatusPayloadSchema,
  type TelemetryPayloadInput
} from "./schemas.js";
import { parseVehicleTopic } from "./topics.js";

export type TelemetryProcessingOutcome =
  | "accepted"
  | "duplicate"
  | "invalid_topic"
  | "invalid_payload"
  | "unknown_vehicle"
  | "inactive_vehicle"
  | "out_of_order"
  | "impossible_jump"
  | "status_updated";

export type TelemetryProcessingResult = {
  outcome: TelemetryProcessingOutcome;
  message?: string;
};

type VehicleSnapshot = {
  id: string;
  code: string;
  status: string;
  is_active: boolean;
  odometer_km: number;
  total_energy_consumed_kwh: number;
};

type PreviousTelemetry = {
  timestamp: Date;
  latitude: number;
  longitude: number;
  altitude_meters: number;
};

const maxPlausibleSpeedKmh = 250;
const highSpeedThresholdKmh = 120;
const highSpeedResolvedBelowKmh = 115;
const lowBatteryThresholdPercent = 20;
const lowBatteryResolvedAbovePercent = 25;
const highTemperatureThresholdCelsius = 90;
const highTemperatureResolvedBelowCelsius = 85;
const altitudeChangeThresholdMetersPerMinute = 200;

const parseJson = (payload: Buffer | string): unknown => {
  const text = Buffer.isBuffer(payload) ? payload.toString("utf8") : payload;
  return JSON.parse(text) as unknown;
};

const publishAlertEvents = (liveEventBus: LiveEventBus | undefined, eventType: string, alerts: AlertDto[]): void => {
  for (const alert of alerts) {
    liveEventBus?.publish(eventType, alert);
  }
};

export const createTelemetryService = (pool: pg.Pool, liveEventBus?: LiveEventBus) => {
  const recordInvalidPayloadForCode = async (
    code: string,
    reason: string
  ): Promise<void> => {
    const client = await pool.connect();
    try {
      const vehicle = await client.query<Pick<VehicleSnapshot, "id">>(
        "SELECT id FROM vehicles WHERE code = $1",
        [code]
      );

      const vehicleId = vehicle.rows[0]?.id;
      if (vehicleId !== undefined) {
        await addVehicleEvent(client, vehicleId, "telemetry.invalid_payload", "Telemetry payload rejected", {
          reason
        });
        const alert = await activateAlert(client, {
          vehicleId,
          type: "INVALID_TELEMETRY",
          severity: "warning",
          message: "Invalid telemetry received",
          metadata: { reason }
        });
        if (alert !== null) {
          liveEventBus?.publish("alert.created", alert);
        }
      }
    } finally {
      client.release();
    }
  };

  const processTelemetry = async (
    code: string,
    payload: TelemetryPayloadInput
  ): Promise<TelemetryProcessingResult> => {
    const client = await pool.connect();
    const createdAlerts: AlertDto[] = [];
    const resolvedAlerts: AlertDto[] = [];

    try {
      await client.query("BEGIN");

      const duplicate = await client.query<{ vehicle_id: string }>(
        "SELECT vehicle_id FROM telemetry WHERE message_id = $1",
        [payload.messageId]
      );

      const duplicateVehicleId = duplicate.rows[0]?.vehicle_id;
      if (duplicateVehicleId !== undefined) {
        await addVehicleEvent(
          client,
          duplicateVehicleId,
          "telemetry.duplicate",
          "Duplicate telemetry message ignored",
          { messageId: payload.messageId }
        );
        await client.query("COMMIT");
        liveEventBus?.publish("telemetry.duplicate", {
          vehicleId: duplicateVehicleId,
          messageId: payload.messageId
        });
        return { outcome: "duplicate" };
      }

      const vehicleResult = await client.query<VehicleSnapshot>(
        `
          SELECT id, code, status, is_active, odometer_km, total_energy_consumed_kwh
          FROM vehicles
          WHERE id = $1
          FOR UPDATE
        `,
        [payload.vehicleId]
      );

      const vehicle = vehicleResult.rows[0];
      if (vehicle === undefined || vehicle.code !== code) {
        const eventVehicle = await client.query<Pick<VehicleSnapshot, "id">>(
          "SELECT id FROM vehicles WHERE code = $1",
          [code]
        );
        const eventVehicleId = eventVehicle.rows[0]?.id;
        if (eventVehicleId !== undefined) {
          await addVehicleEvent(
            client,
            eventVehicleId,
            "telemetry.unknown_vehicle",
            "Telemetry vehicle id does not match topic code",
            { messageId: payload.messageId, vehicleId: payload.vehicleId }
          );
        }
        await client.query("COMMIT");
        return { outcome: "unknown_vehicle" };
      }

      if (!vehicle.is_active) {
        await addVehicleEvent(
          client,
          vehicle.id,
          "telemetry.inactive_vehicle",
          "Telemetry ignored for inactive vehicle",
          { messageId: payload.messageId }
        );
        await client.query("COMMIT");
        return { outcome: "inactive_vehicle" };
      }

      const previousResult = await client.query<PreviousTelemetry>(
        `
          SELECT timestamp, latitude, longitude, altitude_meters
          FROM telemetry
          WHERE vehicle_id = $1
          ORDER BY timestamp DESC, created_at DESC
          LIMIT 1
        `,
        [vehicle.id]
      );

      const timestamp = new Date(payload.timestamp);
      const previous = previousResult.rows[0];
      let intervalDistanceKm = 0;
      let averageSpeedKmh: number | null = null;
      let altitudeChangeMetersPerMinute: number | null = null;

      if (previous !== undefined) {
        const elapsedMs = timestamp.getTime() - previous.timestamp.getTime();
        if (elapsedMs <= 0) {
          await addVehicleEvent(
            client,
            vehicle.id,
            "telemetry.out_of_order",
            "Out-of-order telemetry message ignored",
            { messageId: payload.messageId, timestamp: payload.timestamp }
          );
          await client.query("COMMIT");
          return { outcome: "out_of_order" };
        }

        intervalDistanceKm = haversineDistanceKm(
          { latitude: previous.latitude, longitude: previous.longitude },
          { latitude: payload.latitude, longitude: payload.longitude }
        );
        averageSpeedKmh = intervalDistanceKm / (elapsedMs / 3_600_000);
        altitudeChangeMetersPerMinute =
          Math.abs(payload.altitudeMeters - previous.altitude_meters) / (elapsedMs / 60_000);

        if (averageSpeedKmh > maxPlausibleSpeedKmh) {
          await addVehicleEvent(
            client,
            vehicle.id,
            "telemetry.impossible_jump",
            "Telemetry ignored because the geographic jump is impossible",
            {
              messageId: payload.messageId,
              intervalDistanceKm,
              averageSpeedKmh,
              maxPlausibleSpeedKmh
            }
          );
          const alert = await activateAlert(client, {
            vehicleId: vehicle.id,
            type: "IMPOSSIBLE_POSITION_JUMP",
            severity: "critical",
            message: "Impossible geographic jump detected",
            metadata: {
              messageId: payload.messageId,
              intervalDistanceKm,
              averageSpeedKmh,
              maxPlausibleSpeedKmh
            }
          });
          if (alert !== null) {
            createdAlerts.push(alert);
          }
          await client.query("COMMIT");
          publishAlertEvents(liveEventBus, "alert.created", createdAlerts);
          return { outcome: "impossible_jump" };
        }
      }

      const newOdometerKm = vehicle.odometer_km + intervalDistanceKm;
      const newTotalEnergyConsumedKwh =
        vehicle.total_energy_consumed_kwh + payload.energyDeltaKwh;
      const instantaneousEfficiencyKwhPer100Km = calculateEfficiencyKwhPer100Km(
        payload.energyDeltaKwh,
        intervalDistanceKm
      );
      const averageEfficiencyKwhPer100Km =
        newOdometerKm > 0
          ? (newTotalEnergyConsumedKwh / newOdometerKm) * 100
          : null;

      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO telemetry (
            id,
            message_id,
            vehicle_id,
            timestamp,
            latitude,
            longitude,
            altitude_meters,
            speed_kmh,
            battery_level,
            engine_temperature,
            heading,
            acceleration,
            autonomous_mode,
            distance_delta_km,
            energy_delta_kwh,
            instantaneous_power_kw,
            odometer_km,
            total_energy_consumed_kwh,
            instantaneous_efficiency_kwh_per_100_km,
            average_efficiency_kwh_per_100_km,
            average_speed_kmh,
            interval_distance_km,
            created_at
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, now()
          )
          ON CONFLICT (message_id) DO NOTHING
          RETURNING id
        `,
        [
          randomUUID(),
          payload.messageId,
          vehicle.id,
          timestamp,
          payload.latitude,
          payload.longitude,
          payload.altitudeMeters,
          payload.speedKmh,
          payload.batteryLevel,
          payload.engineTemperature,
          payload.heading,
          payload.acceleration,
          payload.autonomousMode,
          payload.distanceDeltaKm,
          payload.energyDeltaKwh,
          payload.instantaneousPowerKw,
          newOdometerKm,
          newTotalEnergyConsumedKwh,
          instantaneousEfficiencyKwhPer100Km,
          averageEfficiencyKwhPer100Km,
          averageSpeedKmh,
          intervalDistanceKm
        ]
      );

      if (inserted.rowCount === 0) {
          await addVehicleEvent(
          client,
          vehicle.id,
          "telemetry.duplicate",
          "Duplicate telemetry message ignored",
          { messageId: payload.messageId }
        );
        await client.query("COMMIT");
        return { outcome: "duplicate" };
      }

      await client.query(
        `
          UPDATE vehicles
          SET
            odometer_km = $1,
            total_energy_consumed_kwh = $2,
            battery_level = $3,
            status = 'online',
            last_seen_at = $4,
            updated_at = now()
          WHERE id = $5
        `,
        [
          newOdometerKm,
          newTotalEnergyConsumedKwh,
          payload.batteryLevel,
          timestamp,
          vehicle.id
        ]
      );

      if (payload.speedKmh >= highSpeedThresholdKmh) {
        const alert = await activateAlert(client, {
          vehicleId: vehicle.id,
          type: "HIGH_SPEED",
          severity: "warning",
          message: "Vehicle speed exceeds threshold",
          metadata: { speedKmh: payload.speedKmh, thresholdKmh: highSpeedThresholdKmh }
        });
        if (alert !== null) {
          createdAlerts.push(alert);
        }
      } else if (payload.speedKmh <= highSpeedResolvedBelowKmh) {
        const alert = await resolveAlertByType(client, {
          vehicleId: vehicle.id,
          type: "HIGH_SPEED",
          message: "Speed returned within threshold",
          metadata: { speedKmh: payload.speedKmh, thresholdKmh: highSpeedResolvedBelowKmh }
        });
        if (alert !== null) {
          resolvedAlerts.push(alert);
        }
      }

      if (payload.batteryLevel <= lowBatteryThresholdPercent) {
        const alert = await activateAlert(client, {
          vehicleId: vehicle.id,
          type: "LOW_BATTERY",
          severity: payload.batteryLevel <= 10 ? "critical" : "warning",
          message: "Vehicle battery is below threshold",
          metadata: { batteryLevel: payload.batteryLevel, thresholdPercent: lowBatteryThresholdPercent }
        });
        if (alert !== null) {
          createdAlerts.push(alert);
        }
      } else if (payload.batteryLevel >= lowBatteryResolvedAbovePercent) {
        const alert = await resolveAlertByType(client, {
          vehicleId: vehicle.id,
          type: "LOW_BATTERY",
          message: "Battery returned within threshold",
          metadata: { batteryLevel: payload.batteryLevel, thresholdPercent: lowBatteryResolvedAbovePercent }
        });
        if (alert !== null) {
          resolvedAlerts.push(alert);
        }
      }

      if (payload.engineTemperature >= highTemperatureThresholdCelsius) {
        const alert = await activateAlert(client, {
          vehicleId: vehicle.id,
          type: "HIGH_TEMPERATURE",
          severity: "critical",
          message: "Engine temperature exceeds threshold",
          metadata: {
            engineTemperature: payload.engineTemperature,
            thresholdCelsius: highTemperatureThresholdCelsius
          }
        });
        if (alert !== null) {
          createdAlerts.push(alert);
        }
      } else if (payload.engineTemperature <= highTemperatureResolvedBelowCelsius) {
        const alert = await resolveAlertByType(client, {
          vehicleId: vehicle.id,
          type: "HIGH_TEMPERATURE",
          message: "Engine temperature returned within threshold",
          metadata: {
            engineTemperature: payload.engineTemperature,
            thresholdCelsius: highTemperatureResolvedBelowCelsius
          }
        });
        if (alert !== null) {
          resolvedAlerts.push(alert);
        }
      }

      if (
        altitudeChangeMetersPerMinute !== null &&
        altitudeChangeMetersPerMinute >= altitudeChangeThresholdMetersPerMinute
      ) {
        const alert = await activateAlert(client, {
          vehicleId: vehicle.id,
          type: "ALTITUDE_CHANGE_ANOMALY",
          severity: "warning",
          message: "Anomalous altitude variation detected",
          metadata: {
            altitudeChangeMetersPerMinute,
            thresholdMetersPerMinute: altitudeChangeThresholdMetersPerMinute
          }
        });
        if (alert !== null) {
          createdAlerts.push(alert);
        }
      } else if (altitudeChangeMetersPerMinute !== null) {
        const alert = await resolveAlertByType(client, {
          vehicleId: vehicle.id,
          type: "ALTITUDE_CHANGE_ANOMALY",
          message: "Altitude variation returned within threshold",
          metadata: {
            altitudeChangeMetersPerMinute,
            thresholdMetersPerMinute: altitudeChangeThresholdMetersPerMinute
          }
        });
        if (alert !== null) {
          resolvedAlerts.push(alert);
        }
      }

      const offlineResolved = await resolveAlertByType(client, {
        vehicleId: vehicle.id,
        type: "VEHICLE_OFFLINE",
        message: "Vehicle returned online",
        metadata: { source: "telemetry" }
      });
      if (offlineResolved !== null) {
        resolvedAlerts.push(offlineResolved);
      }

      await client.query("COMMIT");
      publishAlertEvents(liveEventBus, "alert.created", createdAlerts);
      publishAlertEvents(liveEventBus, "alert.auto_resolved", resolvedAlerts);
      liveEventBus?.publish("telemetry.accepted", {
        vehicleId: vehicle.id,
        code: vehicle.code,
        messageId: payload.messageId,
        timestamp: payload.timestamp,
        latitude: payload.latitude,
        longitude: payload.longitude,
        altitudeMeters: payload.altitudeMeters,
        speedKmh: payload.speedKmh,
        batteryLevel: payload.batteryLevel,
        odometerKm: newOdometerKm,
        totalEnergyConsumedKwh: newTotalEnergyConsumedKwh,
        intervalDistanceKm,
        instantaneousEfficiencyKwhPer100Km
      });
      return { outcome: "accepted" };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };

  const processStatus = async (
    code: string,
    payload: unknown
  ): Promise<TelemetryProcessingResult> => {
    const parsed = vehicleStatusPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      await recordInvalidPayloadForCode(code, parsed.error.issues[0]?.message ?? "Invalid status");
      return { outcome: "invalid_payload" };
    }

    const client = await pool.connect();
    const createdAlerts: AlertDto[] = [];
    const resolvedAlerts: AlertDto[] = [];
    try {
      await client.query("BEGIN");

      const vehicleResult = await client.query<VehicleSnapshot>(
        `
          SELECT id, code, status, is_active, odometer_km, total_energy_consumed_kwh
          FROM vehicles
          WHERE code = $1
          FOR UPDATE
        `,
        [code]
      );

      const vehicle = vehicleResult.rows[0];
      if (vehicle === undefined) {
        await client.query("COMMIT");
        return { outcome: "unknown_vehicle" };
      }

      if (
        (parsed.data.code !== undefined && parsed.data.code !== code) ||
        (parsed.data.vehicleId !== undefined && parsed.data.vehicleId !== vehicle.id)
      ) {
        await addVehicleEvent(
          client,
          vehicle.id,
          "vehicle_status.invalid_payload",
          "Vehicle status payload does not match topic",
          { payload: parsed.data }
        );
        const alert = await activateAlert(client, {
          vehicleId: vehicle.id,
          type: "INVALID_TELEMETRY",
          severity: "warning",
          message: "Invalid vehicle status payload",
          metadata: { payload: parsed.data }
        });
        if (alert !== null) {
          createdAlerts.push(alert);
        }
        await client.query("COMMIT");
        publishAlertEvents(liveEventBus, "alert.created", createdAlerts);
        return { outcome: "invalid_payload" };
      }

      const mappedStatus =
        parsed.data.state === "ONLINE" || parsed.data.state === "SIMULATING"
          ? "online"
          : "offline";
      const nextStatus = vehicle.is_active ? mappedStatus : "inactive";
      const timestamp = new Date(parsed.data.timestamp);

      await client.query(
        `
          UPDATE vehicles
          SET status = $1, last_seen_at = $2, updated_at = now()
          WHERE id = $3
        `,
        [nextStatus, timestamp, vehicle.id]
      );

      if (vehicle.status !== nextStatus) {
        await addVehicleEvent(client, vehicle.id, "vehicle_status.updated", "Vehicle status updated", {
          from: vehicle.status,
          to: nextStatus,
          mqttState: parsed.data.state
        });
      }

      if (nextStatus === "offline") {
        const alert = await activateAlert(client, {
          vehicleId: vehicle.id,
          type: "VEHICLE_OFFLINE",
          severity: "warning",
          message: "Vehicle offline",
          metadata: { mqttState: parsed.data.state }
        });
        if (alert !== null) {
          createdAlerts.push(alert);
        }
      } else if (nextStatus === "online") {
        const alert = await resolveAlertByType(client, {
          vehicleId: vehicle.id,
          type: "VEHICLE_OFFLINE",
          message: "Vehicle returned online",
          metadata: { mqttState: parsed.data.state }
        });
        if (alert !== null) {
          resolvedAlerts.push(alert);
        }
      }

      await client.query("COMMIT");
      publishAlertEvents(liveEventBus, "alert.created", createdAlerts);
      publishAlertEvents(liveEventBus, "alert.auto_resolved", resolvedAlerts);
      liveEventBus?.publish("vehicle.status", {
        vehicleId: vehicle.id,
        code,
        status: nextStatus,
        mqttState: parsed.data.state,
        timestamp: parsed.data.timestamp
      });
      return { outcome: "status_updated" };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };

  const processMqttMessage = async (
    topic: string,
    payload: Buffer | string
  ): Promise<TelemetryProcessingResult> => {
    const parsedTopic = parseVehicleTopic(topic);
    if (parsedTopic === null) {
      return {
        outcome: "invalid_topic",
        message: "MQTT topic does not match vehicles/{code}/telemetry or vehicles/{code}/status"
      };
    }

    let parsedPayload: unknown;
    try {
      parsedPayload = parseJson(payload);
    } catch {
      await recordInvalidPayloadForCode(parsedTopic.code, "Invalid JSON");
      return { outcome: "invalid_payload" };
    }

    if (parsedTopic.kind === "status") {
      return processStatus(parsedTopic.code, parsedPayload);
    }

    const telemetryPayload = telemetryPayloadSchema.safeParse(parsedPayload);
    if (!telemetryPayload.success) {
      await recordInvalidPayloadForCode(
        parsedTopic.code,
        telemetryPayload.error.issues[0]?.message ?? "Invalid telemetry"
      );
      return { outcome: "invalid_payload" };
    }

    return processTelemetry(parsedTopic.code, telemetryPayload.data);
  };

  return {
    processMqttMessage
  };
};

export type TelemetryService = ReturnType<typeof createTelemetryService>;
