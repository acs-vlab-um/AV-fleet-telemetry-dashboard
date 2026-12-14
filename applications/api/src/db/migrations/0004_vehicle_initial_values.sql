ALTER TABLE vehicles
  ADD COLUMN initial_battery_level double precision,
  ADD COLUMN initial_odometer_km double precision;

UPDATE vehicles
SET
  initial_battery_level = battery_level,
  initial_odometer_km = odometer_km
WHERE initial_battery_level IS NULL
   OR initial_odometer_km IS NULL;

ALTER TABLE vehicles
  ALTER COLUMN initial_battery_level SET NOT NULL,
  ALTER COLUMN initial_odometer_km SET NOT NULL;
