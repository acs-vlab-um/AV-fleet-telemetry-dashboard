import {
  boolean,
  doublePrecision,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").primaryKey(),
    code: text("code").notNull(),
    model: text("model").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    isActive: boolean("is_active").notNull(),
    simulationEnabled: boolean("simulation_enabled").notNull(),
    autonomousMode: boolean("autonomous_mode").notNull(),
    batteryCapacityKwh: doublePrecision("battery_capacity_kwh").notNull(),
    initialBatteryLevel: doublePrecision("initial_battery_level").notNull(),
    batteryLevel: doublePrecision("battery_level").notNull(),
    initialOdometerKm: doublePrecision("initial_odometer_km").notNull(),
    odometerKm: doublePrecision("odometer_km").notNull(),
    totalEnergyConsumedKwh: doublePrecision("total_energy_consumed_kwh").notNull(),
    initialLatitude: doublePrecision("initial_latitude").notNull(),
    initialLongitude: doublePrecision("initial_longitude").notNull(),
    initialAltitudeMeters: doublePrecision("initial_altitude_meters").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
  },
  (table) => [
    uniqueIndex("vehicles_code_unique").on(table.code),
    index("vehicles_status_idx").on(table.status),
    index("vehicles_active_status_idx").on(table.isActive, table.status)
  ]
);

export const telemetry = pgTable(
  "telemetry",
  {
    id: uuid("id").primaryKey(),
    messageId: text("message_id").notNull(),
    vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    altitudeMeters: doublePrecision("altitude_meters").notNull(),
    speedKmh: doublePrecision("speed_kmh").notNull(),
    batteryLevel: doublePrecision("battery_level").notNull(),
    engineTemperature: doublePrecision("engine_temperature").notNull(),
    heading: doublePrecision("heading").notNull(),
    acceleration: doublePrecision("acceleration").notNull(),
    autonomousMode: boolean("autonomous_mode").notNull(),
    distanceDeltaKm: doublePrecision("distance_delta_km").notNull(),
    energyDeltaKwh: doublePrecision("energy_delta_kwh").notNull(),
    instantaneousPowerKw: doublePrecision("instantaneous_power_kw").notNull(),
    odometerKm: doublePrecision("odometer_km").notNull(),
    totalEnergyConsumedKwh: doublePrecision("total_energy_consumed_kwh").notNull(),
    instantaneousEfficiencyKwhPer100Km: doublePrecision("instantaneous_efficiency_kwh_per_100_km"),
    averageEfficiencyKwhPer100Km: doublePrecision("average_efficiency_kwh_per_100_km"),
    averageSpeedKmh: doublePrecision("average_speed_kmh"),
    intervalDistanceKm: doublePrecision("interval_distance_km").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull()
  },
  (table) => [
    uniqueIndex("telemetry_message_id_unique").on(table.messageId),
    index("telemetry_vehicle_timestamp_idx").on(table.vehicleId, table.timestamp),
    index("telemetry_vehicle_created_idx").on(table.vehicleId, table.createdAt),
    index("telemetry_vehicle_message_idx").on(table.vehicleId, table.messageId)
  ]
);

export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey(),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id),
    type: text("type").notNull(),
    severity: text("severity").notNull(),
    message: text("message").notNull(),
    isActive: boolean("is_active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true })
  },
  (table) => [
    index("alerts_vehicle_created_idx").on(table.vehicleId, table.createdAt),
    index("alerts_active_idx").on(table.isActive),
    index("alerts_created_idx").on(table.createdAt),
    index("alerts_severity_created_idx").on(table.severity, table.createdAt)
  ]
);

export const vehicleEvents = pgTable(
  "vehicle_events",
  {
    id: uuid("id").primaryKey(),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id),
    eventType: text("event_type").notNull(),
    message: text("message").notNull(),
    metadata: text("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull()
  },
  (table) => [
    index("vehicle_events_vehicle_created_idx").on(table.vehicleId, table.createdAt),
    index("vehicle_events_type_created_idx").on(table.eventType, table.createdAt)
  ]
);

export type VehicleRow = typeof vehicles.$inferSelect;
export type NewVehicleRow = typeof vehicles.$inferInsert;
