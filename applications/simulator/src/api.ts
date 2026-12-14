import type { VehicleDto } from "./types.js";

type VehicleListResponse = {
  data: VehicleDto[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

export const loadActiveVehicles = async (apiBaseUrl: string): Promise<VehicleDto[]> => {
  const vehicles: VehicleDto[] = [];
  const limit = 100;
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (offset < total) {
    const url = new URL("/api/vehicles", apiBaseUrl);
    url.searchParams.set("isActive", "true");
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(offset));

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Vehicle loading failed with HTTP ${response.status}`);
    }

    const body = (await response.json()) as VehicleListResponse;
    vehicles.push(...body.data);
    total = body.pagination.total;
    offset += body.pagination.limit;
  }

  return vehicles;
};
