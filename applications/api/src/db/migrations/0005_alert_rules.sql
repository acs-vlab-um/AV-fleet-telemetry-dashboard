ALTER TABLE vehicle_events
  ALTER COLUMN vehicle_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS alerts_type_created_idx ON alerts(type, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS alerts_unresolved_vehicle_type_unique
  ON alerts(vehicle_id, type)
  WHERE vehicle_id IS NOT NULL
    AND resolved_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS alerts_unresolved_global_type_unique
  ON alerts(type)
  WHERE vehicle_id IS NULL
    AND resolved_at IS NULL;
