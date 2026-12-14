ALTER TABLE alerts
ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;

CREATE INDEX IF NOT EXISTS alerts_created_idx ON alerts(created_at);
CREATE INDEX IF NOT EXISTS alerts_severity_created_idx ON alerts(severity, created_at);
