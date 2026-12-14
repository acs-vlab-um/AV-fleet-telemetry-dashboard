import { randomUUID } from "node:crypto";

import { and, asc, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";

import { HttpError } from "../errors.js";
import { vehicleEvents, vehicles, type VehicleRow } from "../db/schema.js";
import type { SimulatorCommandPublisher, SimulatorCommandType } from "../mqtt/commands.js";
import { toVehicleDto } from "./mapper.js";
import type {
  CreateVehicleInput,
  ListVehiclesQuery,
  UpdateVehicleInput
} from "./schemas.js";
import { createVehicleSchema } from "./schemas.js";

export type VehicleListResult = {
  data: VehicleRow[];
  total: number;
  limit: number;
  offset: number;
};

export type VehicleService = ReturnType<typeof createVehicleService>;

const duplicateCode = "23505";

const getErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const record = error as Record<string, unknown>;
  if (typeof record.code === "string") {
    return record.code;
  }

  for (const nestedKey of ["cause", "driverError", "originalError"]) {
    const nested = record[nestedKey];
    const nestedCode = getErrorCode(nested);
    if (nestedCode !== undefined) {
      return nestedCode;
    }
  }

  return undefined;
};

export const createVehicleService = (
  pool: pg.Pool,
  commandPublisher?: SimulatorCommandPublisher
) => {
  const db = drizzle(pool);

  const publishCommand = async (
    type: SimulatorCommandType,
    vehicle: VehicleRow
  ): Promise<void> => {
    if (commandPublisher === undefined) {
      return;
    }

    await commandPublisher.publish({
      messageId: randomUUID(),
      type,
      timestamp: new Date().toISOString(),
      vehicle: toVehicleDto(vehicle)
    });
  };

  const sortColumns = {
    code: vehicles.code,
    model: vehicles.model,
    name: vehicles.name,
    status: vehicles.status,
    batteryLevel: vehicles.batteryLevel,
    odometerKm: vehicles.odometerKm,
    createdAt: vehicles.createdAt,
    updatedAt: vehicles.updatedAt,
    lastSeenAt: vehicles.lastSeenAt
  } as const;

  const addEvent = async (
    vehicleId: string,
    eventType: string,
    message: string,
    metadata?: Record<string, unknown>
  ): Promise<void> => {
    await db.insert(vehicleEvents).values({
      id: randomUUID(),
      vehicleId,
      eventType,
      message,
      metadata: metadata === undefined ? null : JSON.stringify(metadata),
      createdAt: new Date()
    });
  };

  const getById = async (vehicleId: string): Promise<VehicleRow> => {
    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, vehicleId))
      .limit(1);

    if (vehicle === undefined) {
      throw new HttpError(404, "VEHICLE_NOT_FOUND", "Vehicle not found");
    }

    return vehicle;
  };

  const findByCode = async (code: string): Promise<VehicleRow | null> => {
    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.code, code))
      .limit(1);

    return vehicle ?? null;
  };

  const create = async (input: CreateVehicleInput): Promise<VehicleRow> => {
    const value = createVehicleSchema.parse(input);
    const now = new Date();
    const existing = await findByCode(value.code);
    if (existing !== null) {
      throw new HttpError(409, "VEHICLE_CODE_DUPLICATE", "Vehicle code already exists");
    }

    try {
      const [vehicle] = await db
        .insert(vehicles)
        .values({
          id: randomUUID(),
          code: value.code,
          model: value.model,
          name: value.name,
          status: value.status,
          isActive: true,
          simulationEnabled: value.simulationEnabled,
          autonomousMode: value.autonomousMode,
          batteryCapacityKwh: value.batteryCapacityKwh,
          initialBatteryLevel: value.initialBatteryLevel,
          batteryLevel: value.batteryLevel,
          initialOdometerKm: value.initialOdometerKm,
          odometerKm: value.initialOdometerKm,
          totalEnergyConsumedKwh: 0,
          initialLatitude: value.initialLatitude,
          initialLongitude: value.initialLongitude,
          initialAltitudeMeters: value.initialAltitudeMeters,
          createdAt: now,
          updatedAt: now,
          lastSeenAt: null
        })
        .returning();

      if (vehicle === undefined) {
        throw new HttpError(500, "VEHICLE_CREATE_FAILED", "Vehicle was not created");
      }

      await addEvent(vehicle.id, "vehicle.created", "Vehicle created", {
        code: vehicle.code
      });
      await publishCommand("VEHICLE_CREATED", vehicle);

      return vehicle;
    } catch (error) {
      if (getErrorCode(error) === duplicateCode) {
        throw new HttpError(409, "VEHICLE_CODE_DUPLICATE", "Vehicle code already exists");
      }

      throw error;
    }
  };

  const list = async (query: ListVehiclesQuery): Promise<VehicleListResult> => {
    const filters: SQL[] = [];

    if (query.isActive !== undefined) {
      filters.push(eq(vehicles.isActive, query.isActive));
    }

    if (query.search !== undefined) {
      filters.push(
        or(
          ilike(vehicles.code, `%${query.search}%`),
          ilike(vehicles.model, `%${query.search}%`),
          ilike(vehicles.name, `%${query.search}%`)
        ) as SQL
      );
    }

    const whereClause = filters.length > 0 ? and(...filters) : undefined;

    const sortColumn = sortColumns[query.sortBy];
    const orderBy = query.order === "asc" ? asc(sortColumn) : desc(sortColumn);

    const data = await db
      .select()
      .from(vehicles)
      .where(whereClause)
      .orderBy(orderBy, desc(vehicles.createdAt))
      .limit(query.limit)
      .offset(query.offset);

    const [countRow] = await db
      .select({ total: count() })
      .from(vehicles)
      .where(whereClause);

    return {
      data,
      total: countRow?.total ?? 0,
      limit: query.limit,
      offset: query.offset
    };
  };

  const update = async (
    vehicleId: string,
    input: UpdateVehicleInput
  ): Promise<VehicleRow> => {
    const existing = await getById(vehicleId);
    const now = new Date();
    const nextInput = {
      ...input,
      ...(input.initialBatteryLevel === undefined
        ? {}
        : { batteryLevel: input.initialBatteryLevel }),
      ...(input.initialOdometerKm === undefined ? {} : { odometerKm: input.initialOdometerKm })
    };

    const [vehicle] = await db
      .update(vehicles)
      .set({
        ...nextInput,
        updatedAt: now
      })
      .where(eq(vehicles.id, existing.id))
      .returning();

    if (vehicle === undefined) {
      throw new HttpError(500, "VEHICLE_UPDATE_FAILED", "Vehicle was not updated");
    }

    await addEvent(vehicle.id, "vehicle.updated", "Vehicle updated", {
      fields: Object.keys(nextInput)
    });
    await publishCommand("VEHICLE_UPDATED", vehicle);

    return vehicle;
  };

  const deactivate = async (vehicleId: string): Promise<VehicleRow> => {
    await getById(vehicleId);
    const now = new Date();

    const [vehicle] = await db
      .update(vehicles)
      .set({
        isActive: false,
        simulationEnabled: false,
        status: "inactive",
        updatedAt: now
      })
      .where(eq(vehicles.id, vehicleId))
      .returning();

    if (vehicle === undefined) {
      throw new HttpError(500, "VEHICLE_DEACTIVATE_FAILED", "Vehicle was not deactivated");
    }

    await addEvent(vehicle.id, "vehicle.deactivated", "Vehicle deactivated");
    await publishCommand("VEHICLE_DEACTIVATED", vehicle);
    return vehicle;
  };

  const reactivate = async (vehicleId: string): Promise<VehicleRow> => {
    await getById(vehicleId);
    const now = new Date();

    const [vehicle] = await db
      .update(vehicles)
      .set({
        isActive: true,
        status: "offline",
        updatedAt: now
      })
      .where(eq(vehicles.id, vehicleId))
      .returning();

    if (vehicle === undefined) {
      throw new HttpError(500, "VEHICLE_REACTIVATE_FAILED", "Vehicle was not reactivated");
    }

    await addEvent(vehicle.id, "vehicle.reactivated", "Vehicle reactivated");
    await publishCommand("VEHICLE_REACTIVATED", vehicle);
    return vehicle;
  };

  const startSimulation = async (vehicleId: string): Promise<VehicleRow> => {
    const existing = await getById(vehicleId);
    if (!existing.isActive) {
      throw new HttpError(
        409,
        "VEHICLE_INACTIVE",
        "Inactive vehicles cannot start simulation"
      );
    }

    const [vehicle] = await db
      .update(vehicles)
      .set({
        simulationEnabled: true,
        updatedAt: new Date()
      })
      .where(eq(vehicles.id, vehicleId))
      .returning();

    if (vehicle === undefined) {
      throw new HttpError(500, "SIMULATION_START_FAILED", "Simulation was not started");
    }

    await addEvent(vehicle.id, "simulation.started", "Vehicle simulation started");
    await publishCommand("SIMULATION_STARTED", vehicle);
    return vehicle;
  };

  const stopSimulation = async (vehicleId: string): Promise<VehicleRow> => {
    await getById(vehicleId);

    const [vehicle] = await db
      .update(vehicles)
      .set({
        simulationEnabled: false,
        updatedAt: new Date()
      })
      .where(eq(vehicles.id, vehicleId))
      .returning();

    if (vehicle === undefined) {
      throw new HttpError(500, "SIMULATION_STOP_FAILED", "Simulation was not stopped");
    }

    await addEvent(vehicle.id, "simulation.stopped", "Vehicle simulation stopped");
    await publishCommand("SIMULATION_STOPPED", vehicle);
    return vehicle;
  };

  return {
    create,
    list,
    getById,
    findByCode,
    update,
    deactivate,
    reactivate,
    startSimulation,
    stopSimulation
  };
};
