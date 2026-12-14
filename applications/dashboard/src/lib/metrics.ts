import type {
  AlertMetricBucket,
  ErrorMetricBucket,
  MetricsQueryOptions,
  MetricsRangePreset
} from "$lib/api";

export type RangeSelection = {
  preset: MetricsRangePreset;
  fromValue: string;
  toValue: string;
};

export type ResolvedMetricsRange = MetricsQueryOptions & {
  label: string;
};

export type MetricSeries = {
  label: string;
  unit: string;
  values: Array<number | null>;
};

const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;

const presetSeconds: Record<Exclude<MetricsRangePreset, "custom">, number> = {
  "1h": hour,
  "6h": 6 * hour,
  "24h": day,
  "7d": 7 * day,
  "30d": 30 * day
};

const presetLabels: Record<MetricsRangePreset, string> = {
  "1h": "Last hour",
  "6h": "Last 6 hours",
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  custom: "Custom interval"
};

export const bucketSecondsForRange = (preset: MetricsRangePreset): number => {
  if (preset === "1h") {
    return 60;
  }
  if (preset === "6h") {
    return 5 * minute;
  }
  if (preset === "24h") {
    return 15 * minute;
  }
  if (preset === "7d") {
    return hour;
  }
  if (preset === "30d") {
    return 6 * hour;
  }

  return 15 * minute;
};

export const toDatetimeLocalValue = (date: Date): string => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};

export const datetimeLocalToIso = (value: string): string | undefined => {
  if (value.trim() === "") {
    return undefined;
  }

  return new Date(value).toISOString();
};

export const resolveMetricsRange = (
  selection: RangeSelection,
  now = new Date()
): ResolvedMetricsRange => {
  const bucketSeconds = bucketSecondsForRange(selection.preset);

  if (selection.preset === "custom") {
    const from = datetimeLocalToIso(selection.fromValue);
    const to = datetimeLocalToIso(selection.toValue);
    return {
      from,
      to,
      bucketSeconds,
      label:
        from === undefined && to === undefined
          ? "All available history"
          : presetLabels.custom
    };
  }

  const seconds = presetSeconds[selection.preset];
  return {
    from: new Date(now.getTime() - seconds * 1000).toISOString(),
    to: now.toISOString(),
    bucketSeconds,
    label: presetLabels[selection.preset]
  };
};

export const rangePresetOptions: Array<{ label: string; value: MetricsRangePreset }> = [
  { label: "1 hour", value: "1h" },
  { label: "6 hours", value: "6h" },
  { label: "24 hours", value: "24h" },
  { label: "7 days", value: "7d" },
  { label: "30 days", value: "30d" },
  { label: "Custom", value: "custom" }
];

export const safeMetricValue = (value: number | null | undefined): number | null => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }

  return value;
};

export const sumMetricValues = (values: Array<number | null | undefined>): number =>
  values.reduce<number>((total, value) => total + (safeMetricValue(value) ?? 0), 0);

export const groupCountsByLabel = (
  rows: Array<ErrorMetricBucket | AlertMetricBucket>,
  labelKey: "type" | "severity"
): Map<string, number> => {
  const grouped = new Map<string, number>();

  for (const row of rows) {
    const rawLabel = String(labelKey === "type" && "type" in row ? row.type : row.severity);
    grouped.set(rawLabel, (grouped.get(rawLabel) ?? 0) + row.count);
  }

  return grouped;
};
