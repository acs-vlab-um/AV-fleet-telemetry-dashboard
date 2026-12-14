export type TelemetryTopic =
  | {
      kind: "telemetry";
      code: string;
    }
  | {
      kind: "status";
      code: string;
    };

const vehicleTopicPattern = /^vehicles\/([A-Z0-9-]+)\/(telemetry|status)$/;

export const parseVehicleTopic = (topic: string): TelemetryTopic | null => {
  const match = vehicleTopicPattern.exec(topic);
  if (match === null) {
    return null;
  }

  const code = match[1];
  const suffix = match[2];
  if (code === undefined || suffix === undefined) {
    return null;
  }

  return {
    code,
    kind: suffix === "telemetry" ? "telemetry" : "status"
  };
};
