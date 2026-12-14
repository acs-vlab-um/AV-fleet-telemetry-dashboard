import type { TelemetryPayload, VehicleDto } from "./types.js";

export type MovementState = {
  vehicle: VehicleDto;
  tick: number;
  startEpochMs: number;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  heading: number;
  speedKmh: number;
  batteryLevel: number;
  rng: () => number;
};

export type MovementOptions = {
  demoSeed: string;
  demoMode: boolean;
  demoEpochMs: number;
};

const earthRadiusKm = 6371;

const hashSeed = (input: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
};

const createRng = (seed: string): (() => number) => {
  let state = hashSeed(seed);

  return () => {
    state = Math.imul(1664525, state) + 1013904223;
    return (state >>> 0) / 4294967296;
  };
};

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

const lastSeenEpoch = (vehicle: VehicleDto, options: MovementOptions): number => {
  if (!options.demoMode || vehicle.lastSeenAt === null) {
    return options.demoEpochMs;
  }

  const parsed = Date.parse(vehicle.lastSeenAt);
  if (!Number.isFinite(parsed)) {
    return options.demoEpochMs;
  }

  return Math.max(options.demoEpochMs, parsed);
};

export const createMovementState = (
  vehicle: VehicleDto,
  options: MovementOptions
): MovementState => {
  const lifecycleSeed = vehicle.lastSeenAt ?? vehicle.updatedAt;
  const rng = createRng(`${options.demoSeed}:${vehicle.id}:${vehicle.code}:${lifecycleSeed}`);

  return {
    vehicle,
    tick: 0,
    startEpochMs: lastSeenEpoch(vehicle, options),
    latitude: vehicle.initialLatitude,
    longitude: vehicle.initialLongitude,
    altitudeMeters: vehicle.initialAltitudeMeters,
    heading: Math.floor(rng() * 360),
    speedKmh: 20 + rng() * 25,
    batteryLevel: vehicle.batteryLevel,
    rng
  };
};

export const nextTelemetry = (
  state: MovementState,
  options: MovementOptions,
  stepSeconds: number
): TelemetryPayload => {
  const previousSpeedKmh = state.speedKmh;
  state.tick += 1;

  // Simple model: small deterministic variations in direction and speed.
  const headingDelta = (state.rng() - 0.5) * 16;
  const speedDelta = (state.rng() - 0.45) * 6;
  state.heading = (state.heading + headingDelta + 360) % 360;
  state.speedKmh = Math.max(0, Math.min(95, state.speedKmh + speedDelta));

  const distanceDeltaKm = (state.speedKmh * stepSeconds) / 3600;
  const headingRadians = (state.heading * Math.PI) / 180;
  const latitudeRadians = (state.latitude * Math.PI) / 180;

  const deltaLatitude = (distanceDeltaKm * Math.cos(headingRadians)) / earthRadiusKm;
  const deltaLongitude =
    (distanceDeltaKm * Math.sin(headingRadians)) /
    (earthRadiusKm * Math.cos(latitudeRadians));

  state.latitude += (deltaLatitude * 180) / Math.PI;
  state.longitude += (deltaLongitude * 180) / Math.PI;
  state.altitudeMeters += (state.rng() - 0.5) * 1.8;

  const acceleration = ((state.speedKmh - previousSpeedKmh) * 1000) / 3600 / stepSeconds;
  const instantaneousPowerKw =
    state.speedKmh === 0 ? 0.4 : 6 + state.speedKmh * 0.21 + Math.max(0, acceleration) * 4;
  const energyDeltaKwh = (instantaneousPowerKw * stepSeconds) / 3600;
  state.batteryLevel = Math.max(
    0,
    state.batteryLevel - (energyDeltaKwh / state.vehicle.batteryCapacityKwh) * 100
  );

  const timestamp = options.demoMode
    ? new Date(state.startEpochMs + state.tick * stepSeconds * 1000).toISOString()
    : new Date().toISOString();

  return {
    messageId: `${state.vehicle.id}-${state.tick}-${Math.floor(state.rng() * 1_000_000_000)}`,
    vehicleId: state.vehicle.id,
    timestamp,
    latitude: round(state.latitude, 6),
    longitude: round(state.longitude, 6),
    altitudeMeters: round(state.altitudeMeters, 2),
    speedKmh: round(state.speedKmh, 2),
    batteryLevel: round(state.batteryLevel, 4),
    engineTemperature: round(36 + state.speedKmh * 0.35 + state.rng() * 4, 2),
    heading: round(state.heading, 2),
    acceleration: round(acceleration, 4),
    autonomousMode: state.vehicle.autonomousMode,
    distanceDeltaKm: round(distanceDeltaKm, 6),
    energyDeltaKwh: round(energyDeltaKwh, 6),
    instantaneousPowerKw: round(instantaneousPowerKw, 3)
  };
};
