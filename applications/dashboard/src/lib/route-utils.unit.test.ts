import { describe, expect, it } from "vitest";

import type { RoutePoint } from "./api.js";
import { datetimeLocalToIso, distanceKm, routeDistanceKm, toDatetimeLocalValue } from "./route-utils.js";

describe("route-utils", () => {
  it("calculates distance between two coordinates", () => {
    const result = distanceKm(
      { latitude: 45.4642, longitude: 9.19 },
      { latitude: 45.4685, longitude: 9.1824 }
    );

    expect(result).toBeGreaterThan(0.7);
    expect(result).toBeLessThan(0.8);
  });

  it("sums distance across a sampled route", () => {
    const points: RoutePoint[] = [
      {
        timestamp: "2026-01-01T00:00:00.000Z",
        latitude: 45.4642,
        longitude: 9.19,
        altitudeMeters: 120,
        speedKmh: 25
      },
      {
        timestamp: "2026-01-01T00:01:00.000Z",
        latitude: 45.4652,
        longitude: 9.191,
        altitudeMeters: 121,
        speedKmh: 26
      },
      {
        timestamp: "2026-01-01T00:02:00.000Z",
        latitude: 45.4662,
        longitude: 9.192,
        altitudeMeters: 122,
        speedKmh: 27
      }
    ];

    expect(routeDistanceKm(points)).toBeGreaterThan(0.2);
  });

  it("converts datetime-local values explicitly", () => {
    const local = toDatetimeLocalValue(new Date("2026-01-01T10:15:00.000Z"));

    expect(local).toMatch(/2026-01-01T/);
    expect(datetimeLocalToIso("")).toBeUndefined();
    expect(datetimeLocalToIso("2026-01-01T10:15")).toMatch(/2026-01-01T/);
  });
});
