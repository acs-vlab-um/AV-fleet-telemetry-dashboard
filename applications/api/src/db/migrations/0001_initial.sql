CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id uuid PRIMARY KEY,
  code text NOT NULL,
  model text NOT NULL,
  name text NOT NULL,
  status text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  simulation_enabled boolean NOT NULL DEFAULT false,
  autonomous_mode boolean NOT NULL DEFAULT false,
  battery_capacity_kwh double precision NOT NULL,
  battery_level double precision NOT NULL DEFAULT 100,
  odometer_km double precision NOT NULL DEFAULT 0,
  total_energy_consumed_kwh double precision NOT NULL DEFAULT 0,
  initial_latitude double precision NOT NULL,
  initial_longitude double precision NOT NULL,
  initial_altitude_meters double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  CONSTRAINT vehicles_code_unique UNIQUE (code),
  CONSTRAINT vehicles_battery_capacity_positive CHECK (battery_capacity_kwh > 0),
  CONSTRAINT vehicles_battery_level_range CHECK (battery_level >= 0 AND battery_level <= 100),
  CONSTRAINT vehicles_latitude_range CHECK (initial_latitude >= -90 AND initial_latitude <= 90),
  CONSTRAINT vehicles_longitude_range CHECK (initial_longitude >= -180 AND initial_longitude <= 180),
  CONSTRAINT vehicles_odometer_non_negative CHECK (odometer_km >= 0),
  CONSTRAINT vehicles_energy_non_negative CHECK (total_energy_consumed_kwh >= 0)
);

CREATE TABLE IF NOT EXISTS telemetry (
  id uuid PRIMARY KEY,
  message_id text NOT NULL,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  timestamp timestamptz NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  altitude_meters double precision NOT NULL,
  speed_kmh double precision NOT NULL,
  battery_level double precision NOT NULL,
  engine_temperature double precision NOT NULL,
  heading double precision NOT NULL,
  acceleration double precision NOT NULL,
  autonomous_mode boolean NOT NULL,
  distance_delta_km double precision NOT NULL,
  energy_delta_kwh double precision NOT NULL,
  instantaneous_power_kw double precision NOT NULL,
  odometer_km double precision NOT NULL,
  total_energy_consumed_kwh double precision NOT NULL,
  instantaneous_efficiency_kwh_per_100_km double precision,
  average_efficiency_kwh_per_100_km double precision,
  average_speed_kmh double precision,
  interval_distance_km double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telemetry_message_id_unique UNIQUE (message_id),
  CONSTRAINT telemetry_latitude_range CHECK (latitude >= -90 AND latitude <= 90),
  CONSTRAINT telemetry_longitude_range CHECK (longitude >= -180 AND longitude <= 180),
  CONSTRAINT telemetry_battery_level_range CHECK (battery_level >= 0 AND battery_level <= 100)
);

CREATE INDEX IF NOT EXISTS telemetry_vehicle_timestamp_idx ON telemetry(vehicle_id, timestamp);

CREATE TABLE IF NOT EXISTS alerts (
  id uuid PRIMARY KEY,
  vehicle_id uuid REFERENCES vehicles(id),
  type text NOT NULL,
  severity text NOT NULL,
  message text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS alerts_vehicle_created_idx ON alerts(vehicle_id, created_at);
CREATE INDEX IF NOT EXISTS alerts_active_idx ON alerts(is_active);

CREATE TABLE IF NOT EXISTS vehicle_events (
  id uuid PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  event_type text NOT NULL,
  message text NOT NULL,
  metadata text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vehicle_events_vehicle_created_idx ON vehicle_events(vehicle_id, created_at);

