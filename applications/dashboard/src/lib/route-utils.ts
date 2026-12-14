import type { RoutePoint } from "$lib/api";

type Coordinate = {
  latitude: number;
  longitude: number;
};

const earthRadiusKm = 6371;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export const distanceKm = (from: Coordinate, to: Coordinate): number => {
  const deltaLatitude = toRadians(to.latitude - from.latitude);
  const deltaLongitude = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);

  const haversine =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(deltaLongitude / 2) ** 2;

  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

export const routeDistanceKm = (points: RoutePoint[]): number =>
  points.slice(1).reduce((total, point, index) => total + distanceKm(points[index], point), 0);

export const toDatetimeLocalValue = (date: Date): string => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};

export const datetimeLocalToIso = (value: string): string | undefined => {
  if (value === "") {
    return undefined;
  }

  return new Date(value).toISOString();
};
