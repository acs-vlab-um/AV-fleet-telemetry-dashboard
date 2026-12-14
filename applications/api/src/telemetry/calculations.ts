export type GeoPoint = {
  latitude: number;
  longitude: number;
};

const earthRadiusKm = 6371;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

export const haversineDistanceKm = (from: GeoPoint, to: GeoPoint): number => {
  const deltaLatitude = toRadians(to.latitude - from.latitude);
  const deltaLongitude = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);

  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(deltaLongitude / 2) ** 2;

  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const calculateEfficiencyKwhPer100Km = (
  energyDeltaKwh: number,
  distanceKm: number
): number | null => {
  if (distanceKm <= 0) {
    return null;
  }

  return (energyDeltaKwh / distanceKm) * 100;
};
