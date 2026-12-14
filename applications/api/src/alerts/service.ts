import { randomUUID } from "node:crypto";

import type pg from "pg";

import { HttpError } from "../errors.js";
import type { LiveEventBus } from "../live/event-bus.js";

export const alertTypes = [
  "HIGH_SPEED",
  "LOW_BATTERY",
  "HIGH_TEMPERATURE",
  "VEHICLE_OFFLINE",
  "ALTITUDE_CHANGE_ANOMALY",
  "IMPOSSIBLE_POSITION_JUMP",
  "INVALID_TELEMETRY",
  "MQTT_DISCONNECTED"
] as const;

export const alertSeverities = ["info", "warning", "critical"] as const;
export const alertStatuses = ["ACTIVE", "ACKNOWLEDGED", "RESOLVED"] as const;

export type AlertType = (typeof alertTypes)[number];
export type AlertSeverity = (typeof alertSeverities)[number];
export type AlertStatus = (typeof alertStatuses)[number];

export type AlertDto = {
  id: string;
  vehicleId: string | null;
  type: AlertType | string;
  severity: AlertSeverity | string;
  status: AlertStatus;
  message: string;
  isActive: boolean;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
};

type AlertRow = {
  id: string;
  vehicle_id: string | null;
  type: string;
  severity: string;
  message: string;
  is_active: boolean;
  created_at: Date | string;
  acknowledged_at: Date | string | null;
  resolved_at: Date | string | null;
};

type AlertInput = {
  vehicleId: string | null;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  metadata?: Record<string, unknown>;
};

type ResolveInput = {
  vehicleId: string | null;
  type: AlertType;
  message: string;
  metadata?: Record<string, unknown>;
};

const toIso = (value: Date | string | null): string | null => {
  if (value === null) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
};

export const alertStatusFromRow = (row: Pick<AlertRow, "acknowledged_at" | "resolved_at">): AlertStatus => {
  if (row.resolved_at !== null) {
    return "RESOLVED";
  }

  if (row.acknowledged_at !== null) {
    return "ACKNOWLEDGED";
  }

  return "ACTIVE";
};

export const toAlertDto = (row: AlertRow): AlertDto => ({
  id: row.id,
  vehicleId: row.vehicle_id,
  type: row.type,
  severity: row.severity,
  status: alertStatusFromRow(row),
  message: row.message,
  isActive: row.is_active,
  createdAt: toIso(row.created_at) ?? new Date().toISOString(),
  acknowledgedAt: toIso(row.acknowledged_at),
  resolvedAt: toIso(row.resolved_at)
});

export const addVehicleEvent = async (
  client: pg.PoolClient,
  vehicleId: string | null,
  eventType: string,
  message: string,
  metadata?: Record<string, unknown>
): Promise<void> => {
  await client.query(
    `
      INSERT INTO vehicle_events (id, vehicle_id, event_type, message, metadata, created_at)
      VALUES ($1, $2, $3, $4, $5, now())
    `,
    [
      randomUUID(),
      vehicleId,
      eventType,
      message,
      metadata === undefined ? null : JSON.stringify(metadata)
    ]
  );
};

const publishAlert = (liveEventBus: LiveEventBus | undefined, eventType: string, alert: AlertDto): void => {
  liveEventBus?.publish(eventType, alert);
};

export const activateAlert = async (
  client: pg.PoolClient,
  input: AlertInput
): Promise<AlertDto | null> => {
  const existing = await client.query<AlertRow>(
    `
      SELECT *
      FROM alerts
      WHERE type = $1
        AND resolved_at IS NULL
        AND (
          ($2::uuid IS NULL AND vehicle_id IS NULL)
          OR vehicle_id = $2::uuid
        )
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
    `,
    [input.type, input.vehicleId]
  );

  if (existing.rows[0] !== undefined) {
    return null;
  }

  const inserted = await client.query<AlertRow>(
    `
      INSERT INTO alerts (id, vehicle_id, type, severity, message, is_active, created_at)
      VALUES ($1, $2, $3, $4, $5, true, now())
      RETURNING *
    `,
    [randomUUID(), input.vehicleId, input.type, input.severity, input.message]
  );
  const row = inserted.rows[0];
  if (row === undefined) {
    return null;
  }

  await addVehicleEvent(client, input.vehicleId, "alert.created", "Alert created", {
    alertId: row.id,
    type: input.type,
    severity: input.severity,
    ...input.metadata
  });

  return toAlertDto(row);
};

export const resolveAlertByType = async (
  client: pg.PoolClient,
  input: ResolveInput
): Promise<AlertDto | null> => {
  const resolved = await client.query<AlertRow>(
    `
      UPDATE alerts
      SET is_active = false, resolved_at = coalesce(resolved_at, now())
      WHERE type = $1
        AND resolved_at IS NULL
        AND (
          ($2::uuid IS NULL AND vehicle_id IS NULL)
          OR vehicle_id = $2::uuid
        )
      RETURNING *
    `,
    [input.type, input.vehicleId]
  );

  const row = resolved.rows[0];
  if (row === undefined) {
    return null;
  }

  await addVehicleEvent(client, input.vehicleId, "alert.auto_resolved", input.message, {
    alertId: row.id,
    type: input.type,
    ...input.metadata
  });

  return toAlertDto(row);
};

export const createAlertService = (pool: pg.Pool, liveEventBus?: LiveEventBus) => {
  const withTransaction = async <T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };

  const acknowledge = async (alertId: string): Promise<AlertDto> => {
    const alert = await withTransaction(async (client) => {
      const result = await client.query<AlertRow>(
        `
          UPDATE alerts
          SET acknowledged_at = coalesce(acknowledged_at, now())
          WHERE id = $1
          RETURNING *
        `,
        [alertId]
      );
      const row = result.rows[0];
      if (row === undefined) {
        throw new HttpError(404, "ALERT_NOT_FOUND", "Alert not found");
      }

      await addVehicleEvent(client, row.vehicle_id, "alert.acknowledged", "Alert acknowledged", {
        alertId
      });
      return toAlertDto(row);
    });

    publishAlert(liveEventBus, "alert.acknowledged", alert);
    return alert;
  };

  const resolve = async (alertId: string): Promise<AlertDto> => {
    const alert = await withTransaction(async (client) => {
      const result = await client.query<AlertRow>(
        `
          UPDATE alerts
          SET is_active = false, resolved_at = coalesce(resolved_at, now())
          WHERE id = $1
          RETURNING *
        `,
        [alertId]
      );
      const row = result.rows[0];
      if (row === undefined) {
        throw new HttpError(404, "ALERT_NOT_FOUND", "Alert not found");
      }

      await addVehicleEvent(client, row.vehicle_id, "alert.resolved", "Alert resolved manually", {
        alertId
      });
      return toAlertDto(row);
    });

    publishAlert(liveEventBus, "alert.resolved", alert);
    return alert;
  };

  const recordMqttDisconnected = async (message = "MQTT connection unavailable"): Promise<void> => {
    const alert = await withTransaction((client) =>
      activateAlert(client, {
        vehicleId: null,
        type: "MQTT_DISCONNECTED",
        severity: "critical",
        message,
        metadata: { source: "api" }
      })
    );
    if (alert !== null) {
      publishAlert(liveEventBus, "alert.created", alert);
    }
  };

  const resolveMqttDisconnected = async (message = "MQTT connection restored"): Promise<void> => {
    const alert = await withTransaction((client) =>
      resolveAlertByType(client, {
        vehicleId: null,
        type: "MQTT_DISCONNECTED",
        message,
        metadata: { source: "api" }
      })
    );
    if (alert !== null) {
      publishAlert(liveEventBus, "alert.auto_resolved", alert);
    }
  };

  return {
    acknowledge,
    resolve,
    recordMqttDisconnected,
    resolveMqttDisconnected
  };
};

export type AlertService = ReturnType<typeof createAlertService>;
