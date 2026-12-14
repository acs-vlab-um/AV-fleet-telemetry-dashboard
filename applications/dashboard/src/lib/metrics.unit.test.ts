import { describe, expect, it } from "vitest";

import {
  bucketSecondsForRange,
  groupCountsByLabel,
  resolveMetricsRange,
  safeMetricValue,
  sumMetricValues
} from "./metrics.js";

describe("metrics utilities", () => {
  it("resolves time presets and consistent buckets", () => {
    const now = new Date("2026-01-02T00:00:00.000Z");
    const range = resolveMetricsRange({ preset: "6h", fromValue: "", toValue: "" }, now);

    expect(range.bucketSeconds).toBe(300);
    expect(range.to).toBe("2026-01-02T00:00:00.000Z");
    expect(range.from).toBe("2026-01-01T18:00:00.000Z");
    expect(bucketSecondsForRange("30d")).toBe(21_600);
  });

  it("preserves nulls and invalid values outside numeric datasets", () => {
    expect(safeMetricValue(null)).toBeNull();
    expect(safeMetricValue(Number.NaN)).toBeNull();
    expect(safeMetricValue(Number.POSITIVE_INFINITY)).toBeNull();
    expect(safeMetricValue(12.5)).toBe(12.5);
    expect(sumMetricValues([1, null, Number.NaN, 2])).toBe(3);
  });

  it("aggregates errors and alerts by label", () => {
    const grouped = groupCountsByLabel(
      [
        { bucketStart: "2026-01-01T00:00:00.000Z", type: "telemetry.invalid_payload", severity: "warning", count: 2 },
        { bucketStart: "2026-01-01T00:05:00.000Z", type: "telemetry.invalid_payload", severity: "warning", count: 3 },
        { bucketStart: "2026-01-01T00:10:00.000Z", type: "telemetry.impossible_jump", severity: "critical", count: 1 }
      ],
      "type"
    );

    expect(grouped.get("telemetry.invalid_payload")).toBe(5);
    expect(grouped.get("telemetry.impossible_jump")).toBe(1);
  });
});
