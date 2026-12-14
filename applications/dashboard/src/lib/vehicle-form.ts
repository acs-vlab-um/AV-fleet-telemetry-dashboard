import type { CreateVehiclePayload, UpdateVehiclePayload, Vehicle } from "$lib/api";

export type VehicleFormMode = "create" | "edit";

export type VehicleFormValues = {
  code: string;
  model: string;
  name: string;
  batteryCapacityKwh: string;
  initialBatteryLevel: string;
  initialOdometerKm: string;
  initialLatitude: string;
  initialLongitude: string;
  initialAltitudeMeters: string;
  autonomousMode: boolean;
  simulationEnabled: boolean;
};

export type VehicleFormErrors = Partial<Record<keyof VehicleFormValues, string>>;

export type VehicleFormValidationResult =
  | {
      ok: true;
      payload: CreateVehiclePayload | UpdateVehiclePayload;
    }
  | {
      ok: false;
      errors: VehicleFormErrors;
    };

export const emptyVehicleFormValues = (): VehicleFormValues => ({
  code: "",
  model: "",
  name: "",
  batteryCapacityKwh: "80",
  initialBatteryLevel: "100",
  initialOdometerKm: "0",
  initialLatitude: "45.4642",
  initialLongitude: "9.1900",
  initialAltitudeMeters: "120",
  autonomousMode: false,
  simulationEnabled: false
});

export const vehicleToFormValues = (vehicle: Vehicle): VehicleFormValues => ({
  code: vehicle.code,
  model: vehicle.model,
  name: vehicle.name,
  batteryCapacityKwh: String(vehicle.batteryCapacityKwh),
  initialBatteryLevel: String(vehicle.initialBatteryLevel ?? vehicle.batteryLevel),
  initialOdometerKm: String(vehicle.initialOdometerKm ?? vehicle.odometerKm),
  initialLatitude: String(vehicle.initialLatitude),
  initialLongitude: String(vehicle.initialLongitude),
  initialAltitudeMeters: String(vehicle.initialAltitudeMeters),
  autonomousMode: vehicle.autonomousMode,
  simulationEnabled: vehicle.simulationEnabled
});

const parseNumber = (
  value: string,
  field: keyof VehicleFormValues,
  errors: VehicleFormErrors,
  label: string
): number | null => {
  const normalized = value.trim().replace(",", ".");
  if (normalized === "") {
    errors[field] = `${label} is required.`;
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    errors[field] = `${label} must be a valid number.`;
    return null;
  }

  return parsed;
};

const requireText = (
  value: string,
  field: keyof VehicleFormValues,
  errors: VehicleFormErrors,
  label: string
): string => {
  const trimmed = value.trim();
  if (trimmed === "") {
    errors[field] = `${label} is required.`;
  }

  return trimmed;
};

export const validateVehicleForm = (
  values: VehicleFormValues,
  mode: VehicleFormMode
): VehicleFormValidationResult => {
  const errors: VehicleFormErrors = {};
  const code = requireText(values.code, "code", errors, "The code");
  const model = requireText(values.model, "model", errors, "The model");
  const name = requireText(values.name, "name", errors, "The name");

  if (code !== "" && !/^[A-Z0-9-]+$/.test(code)) {
    errors.code = "The code can contain only uppercase letters, numbers, and hyphens.";
  }

  const batteryCapacityKwh = parseNumber(
    values.batteryCapacityKwh,
    "batteryCapacityKwh",
    errors,
    "Battery capacity"
  );
  const initialBatteryLevel = parseNumber(
    values.initialBatteryLevel,
    "initialBatteryLevel",
    errors,
    "Initial battery"
  );
  const initialOdometerKm = parseNumber(
    values.initialOdometerKm,
    "initialOdometerKm",
    errors,
    "Initial odometer"
  );
  const initialLatitude = parseNumber(
    values.initialLatitude,
    "initialLatitude",
    errors,
    "Initial latitude"
  );
  const initialLongitude = parseNumber(
    values.initialLongitude,
    "initialLongitude",
    errors,
    "Initial longitude"
  );
  const initialAltitudeMeters = parseNumber(
    values.initialAltitudeMeters,
    "initialAltitudeMeters",
    errors,
    "Initial altitude"
  );

  if (batteryCapacityKwh !== null && batteryCapacityKwh <= 0) {
    errors.batteryCapacityKwh = "Battery capacity must be greater than zero.";
  }
  if (
    initialBatteryLevel !== null &&
    (initialBatteryLevel < 0 || initialBatteryLevel > 100)
  ) {
    errors.initialBatteryLevel = "Initial battery must be between 0 and 100.";
  }
  if (initialOdometerKm !== null && initialOdometerKm < 0) {
    errors.initialOdometerKm = "Initial odometer cannot be negative.";
  }
  if (initialLatitude !== null && (initialLatitude < -90 || initialLatitude > 90)) {
    errors.initialLatitude = "Latitude must be between -90 and 90.";
  }
  if (initialLongitude !== null && (initialLongitude < -180 || initialLongitude > 180)) {
    errors.initialLongitude = "Longitude must be between -180 and 180.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const payload = {
    model,
    name,
    batteryCapacityKwh: batteryCapacityKwh ?? 0,
    initialBatteryLevel: initialBatteryLevel ?? 0,
    initialOdometerKm: initialOdometerKm ?? 0,
    initialLatitude: initialLatitude ?? 0,
    initialLongitude: initialLongitude ?? 0,
    initialAltitudeMeters: initialAltitudeMeters ?? 0,
    autonomousMode: values.autonomousMode,
    simulationEnabled: values.simulationEnabled
  };

  if (mode === "create") {
    return {
      ok: true,
      payload: {
        code,
        ...payload
      }
    };
  }

  return { ok: true, payload };
};
