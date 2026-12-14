export const simulatorCommandTopic = "fleet/simulator/commands";
export const simulatorStatusTopic = "fleet/simulator/status";

export const vehicleTelemetryTopic = (code: string): string => `vehicles/${code}/telemetry`;

export const vehicleStatusTopic = (code: string): string => `vehicles/${code}/status`;
