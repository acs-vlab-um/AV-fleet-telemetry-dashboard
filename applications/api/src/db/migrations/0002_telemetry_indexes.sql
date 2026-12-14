CREATE INDEX IF NOT EXISTS telemetry_vehicle_created_idx ON telemetry(vehicle_id, created_at);
CREATE INDEX IF NOT EXISTS telemetry_vehicle_message_idx ON telemetry(vehicle_id, message_id);
CREATE INDEX IF NOT EXISTS vehicles_status_idx ON vehicles(status);
CREATE INDEX IF NOT EXISTS vehicles_active_status_idx ON vehicles(is_active, status);
CREATE INDEX IF NOT EXISTS vehicle_events_type_created_idx ON vehicle_events(event_type, created_at);
