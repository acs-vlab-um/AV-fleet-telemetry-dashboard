<script lang="ts">
  import { onMount } from "svelte";

  import {
    buildVehiclesExportUrl,
    createVehicle,
    deactivateVehicle,
    formatDateTime,
    formatNumber,
    getVehicles,
    reactivateVehicle,
    startVehicleSimulation,
    stopVehicleSimulation,
    updateVehicle,
    type UpdateVehiclePayload,
    type Vehicle,
    type VehicleSortBy
  } from "$lib/api";
  import { onLiveEvent } from "$lib/live";
  import {
    emptyVehicleFormValues,
    validateVehicleForm,
    vehicleToFormValues,
    type VehicleFormErrors,
    type VehicleFormMode,
    type VehicleFormValues
  } from "$lib/vehicle-form";

  const pageSizes = [5, 10, 20, 50];
  const sortOptions: Array<{ value: VehicleSortBy; label: string }> = [
    { value: "createdAt", label: "Created" },
    { value: "code", label: "Code" },
    { value: "name", label: "Name" },
    { value: "model", label: "Model" },
    { value: "status", label: "Status" },
    { value: "batteryLevel", label: "Battery" },
    { value: "odometerKm", label: "Odometer" },
    { value: "lastSeenAt", label: "Last seen" }
  ];

  let loading = true;
  let saving = false;
  let actionVehicleId: string | null = null;
  let errorMessage: string | null = null;
  let successMessage: string | null = null;
  let vehicles: Vehicle[] = [];
  let total = 0;

  let search = "";
  let activeFilter: "all" | "active" | "inactive" = "all";
  let sortBy: VehicleSortBy = "createdAt";
  let order: "asc" | "desc" = "desc";
  let pageSize = 10;
  let page = 1;

  let formOpen = false;
  let formMode: VehicleFormMode = "create";
  let editingVehicle: Vehicle | null = null;
  let formValues: VehicleFormValues = emptyVehicleFormValues();
  let formErrors: VehicleFormErrors = {};

  $: maxPage = Math.max(1, Math.ceil(total / pageSize));
  $: visibleFrom = total === 0 ? 0 : (page - 1) * pageSize + 1;
  $: visibleTo = Math.min(total, page * pageSize);
  $: exportUrl = buildVehiclesExportUrl({
    limit: pageSize,
    offset: (page - 1) * pageSize,
    search,
    isActive: activeFilter === "all" ? undefined : activeFilter === "active",
    sortBy,
    order
  });

  const loadVehicles = async () => {
    errorMessage = null;
    try {
      const result = await getVehicles({
        limit: pageSize,
        offset: (page - 1) * pageSize,
        search,
        isActive:
          activeFilter === "all" ? undefined : activeFilter === "active",
        sortBy,
        order
      });
      vehicles = result.data;
      total = result.pagination.total ?? result.data.length;
      if (page > Math.max(1, Math.ceil(total / pageSize))) {
        page = Math.max(1, Math.ceil(total / pageSize));
        await loadVehicles();
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Error while loading";
    } finally {
      loading = false;
    }
  };

  const resetToFirstPageAndLoad = () => {
    page = 1;
    loading = true;
    void loadVehicles();
  };

  const openCreateForm = () => {
    formMode = "create";
    editingVehicle = null;
    formValues = emptyVehicleFormValues();
    formErrors = {};
    successMessage = null;
    errorMessage = null;
    formOpen = true;
  };

  const openEditForm = (vehicle: Vehicle) => {
    formMode = "edit";
    editingVehicle = vehicle;
    formValues = vehicleToFormValues(vehicle);
    formErrors = {};
    successMessage = null;
    errorMessage = null;
    formOpen = true;
  };

  const closeForm = () => {
    formOpen = false;
    formErrors = {};
    editingVehicle = null;
  };

  const submitForm = async () => {
    const result = validateVehicleForm(formValues, formMode);
    if (!result.ok) {
      formErrors = result.errors;
      errorMessage = "Fix the highlighted fields before saving.";
      return;
    }

    saving = true;
    errorMessage = null;
    successMessage = null;

    try {
      if (formMode === "create") {
        if (!("code" in result.payload)) {
          throw new Error("Invalid create payload.");
        }
        await createVehicle(result.payload);
        successMessage = `Vehicle ${formValues.code.trim()} created successfully.`;
      } else if (editingVehicle !== null) {
        if ("code" in result.payload) {
          throw new Error("The code cannot be modified.");
        }
        await updateVehicle(editingVehicle.id, result.payload as UpdateVehiclePayload);
        successMessage = `Vehicle ${editingVehicle.code} updated successfully.`;
      }
      closeForm();
      await loadVehicles();
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Operazione non riuscita";
    } finally {
      saving = false;
    }
  };

  const runVehicleAction = async (
    vehicle: Vehicle,
    action: "deactivate" | "reactivate" | "start" | "stop"
  ) => {
    if (action === "deactivate") {
      const confirmed = window.confirm(
        `Confirm deactivation of vehicle ${vehicle.code}? History will be preserved.`
      );
      if (!confirmed) {
        return;
      }
    }

    actionVehicleId = vehicle.id;
    errorMessage = null;
    successMessage = null;

    try {
      if (action === "deactivate") {
        await deactivateVehicle(vehicle.id);
        successMessage = `Vehicle ${vehicle.code} deactivated.`;
      } else if (action === "reactivate") {
        await reactivateVehicle(vehicle.id);
        successMessage = `Vehicle ${vehicle.code} reactivated.`;
      } else if (action === "start") {
        await startVehicleSimulation(vehicle.id);
        successMessage = `Simulation started for ${vehicle.code}.`;
      } else {
        await stopVehicleSimulation(vehicle.id);
        successMessage = `Simulation stopped for ${vehicle.code}.`;
      }
      await loadVehicles();
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Operazione non riuscita";
    } finally {
      actionVehicleId = null;
    }
  };

  const statusClass = (status: string) => {
    if (status === "online") {
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    }
    if (status === "critical") {
      return "bg-red-50 text-red-700 ring-red-200";
    }
    if (status === "warning") {
      return "bg-amber-50 text-amber-700 ring-amber-200";
    }
    if (status === "inactive") {
      return "bg-slate-100 text-slate-600 ring-slate-200";
    }
    return "bg-slate-50 text-slate-700 ring-slate-200";
  };

  onMount(() => {
    void loadVehicles();
    const unsubscribe = onLiveEvent(() => {
      void loadVehicles();
    });

    return unsubscribe;
  });
</script>

<section class="space-y-5">
  <div class="flex flex-col justify-between gap-3 xl:flex-row xl:items-end">
    <div>
      <p class="text-sm text-slate-500">Gestione reale da API development</p>
      <h2 class="text-2xl font-semibold text-slate-950">Vehicles ({total})</h2>
    </div>
    <div class="flex flex-wrap gap-2">
      <a
        class="focus-ring rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        href={exportUrl}
        download
      >
        Export selection
      </a>
      <button
        class="focus-ring rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        type="button"
        on:click={openCreateForm}
      >
        Add vehicle
      </button>
    </div>
  </div>

  {#if successMessage}
    <div class="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      {successMessage}
    </div>
  {/if}

  {#if errorMessage}
    <div class="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {errorMessage}
    </div>
  {/if}

  {#if formOpen}
    <section class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
      <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h3 class="text-lg font-semibold text-slate-950">
            {formMode === "create" ? "Add vehicle" : `Edit ${editingVehicle?.code ?? ""}`}
          </h3>
          <p class="mt-1 text-sm text-slate-500">
            {formMode === "create"
              ? "The code cannot be modified after creation."
              : "The vehicle code is locked after creation."}
          </p>
        </div>
        <button
          class="focus-ring rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
          type="button"
          on:click={closeForm}
        >
          Close
        </button>
      </div>

      <form class="mt-5 grid gap-4 xl:grid-cols-3" on:submit|preventDefault={submitForm}>
        <label class="block">
          <span class="text-sm font-medium text-slate-700">Code</span>
          <input
            class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            bind:value={formValues.code}
            disabled={formMode === "edit"}
            placeholder="VEH-004"
          />
          {#if formErrors.code}<span class="mt-1 block text-xs text-red-700">{formErrors.code}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Model</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.model} />
          {#if formErrors.model}<span class="mt-1 block text-xs text-red-700">{formErrors.model}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Name</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.name} />
          {#if formErrors.name}<span class="mt-1 block text-xs text-red-700">{formErrors.name}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Battery capacity (kWh)</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.batteryCapacityKwh} inputmode="decimal" />
          {#if formErrors.batteryCapacityKwh}<span class="mt-1 block text-xs text-red-700">{formErrors.batteryCapacityKwh}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Initial battery (%)</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.initialBatteryLevel} inputmode="decimal" />
          {#if formErrors.initialBatteryLevel}<span class="mt-1 block text-xs text-red-700">{formErrors.initialBatteryLevel}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Initial odometer (km)</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.initialOdometerKm} inputmode="decimal" />
          {#if formErrors.initialOdometerKm}<span class="mt-1 block text-xs text-red-700">{formErrors.initialOdometerKm}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Initial latitude</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.initialLatitude} inputmode="decimal" />
          {#if formErrors.initialLatitude}<span class="mt-1 block text-xs text-red-700">{formErrors.initialLatitude}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Initial longitude</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.initialLongitude} inputmode="decimal" />
          {#if formErrors.initialLongitude}<span class="mt-1 block text-xs text-red-700">{formErrors.initialLongitude}</span>{/if}
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700">Initial altitude (m)</span>
          <input class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={formValues.initialAltitudeMeters} inputmode="decimal" />
          {#if formErrors.initialAltitudeMeters}<span class="mt-1 block text-xs text-red-700">{formErrors.initialAltitudeMeters}</span>{/if}
        </label>

        <label class="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700">
          <input type="checkbox" bind:checked={formValues.autonomousMode} />
          Autonomous mode
        </label>

        <label class="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700">
          <input type="checkbox" bind:checked={formValues.simulationEnabled} />
          Simulation enabled
        </label>

        <div class="flex items-end gap-2">
          <button
            class="focus-ring rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-400"
            type="submit"
            disabled={saving}
          >
            {saving ? "Saving..." : "Save"}
          </button>
          <button
            class="focus-ring rounded-md border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
            type="button"
            on:click={closeForm}
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  {/if}

  <section class="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
    <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
      <label class="xl:col-span-2">
        <span class="text-sm font-medium text-slate-700">Search</span>
        <input
          class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          bind:value={search}
          placeholder="Code, name, or model"
          on:input={resetToFirstPageAndLoad}
        />
      </label>
      <label>
        <span class="text-sm font-medium text-slate-700">Record status</span>
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={activeFilter} on:change={resetToFirstPageAndLoad}>
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </label>
      <label>
        <span class="text-sm font-medium text-slate-700">Sort by</span>
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={sortBy} on:change={resetToFirstPageAndLoad}>
          {#each sortOptions as option}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
      <label>
        <span class="text-sm font-medium text-slate-700">Direction</span>
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={order} on:change={resetToFirstPageAndLoad}>
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
      </label>
      <label>
        <span class="text-sm font-medium text-slate-700">Rows</span>
        <select class="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" bind:value={pageSize} on:change={resetToFirstPageAndLoad}>
          {#each pageSizes as size}
            <option value={size}>{size}</option>
          {/each}
        </select>
      </label>
    </div>
  </section>

  {#if loading}
    <div class="rounded-md border border-slate-200 bg-white p-6 text-slate-600">Loading vehicles...</div>
  {:else}
    <section class="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-sm">
          <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th class="px-5 py-3">Code</th>
              <th class="px-5 py-3">Name</th>
              <th class="px-5 py-3">Model</th>
              <th class="px-5 py-3">Status</th>
              <th class="px-5 py-3 text-right">Battery</th>
              <th class="px-5 py-3 text-right">Km</th>
              <th class="px-5 py-3">Simulation</th>
              <th class="px-5 py-3">Last seen</th>
              <th class="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each vehicles as vehicle}
              <tr class="hover:bg-slate-50">
                <td class="px-5 py-3 font-semibold text-slate-950">
                  <a class="text-sky-700 hover:text-sky-900" href={`/vehicles/${vehicle.id}`}>
                    {vehicle.code}
                  </a>
                </td>
                <td class="px-5 py-3 text-slate-700">{vehicle.name}</td>
                <td class="px-5 py-3 text-slate-700">{vehicle.model}</td>
                <td class="px-5 py-3">
                  <span class={`rounded-full px-2 py-1 text-xs font-semibold ring-1 ${statusClass(vehicle.status)}`}>
                    {vehicle.status}
                  </span>
                </td>
                <td class="px-5 py-3 text-right text-slate-700">{formatNumber(vehicle.batteryLevel, 0)}%</td>
                <td class="px-5 py-3 text-right text-slate-700">{formatNumber(vehicle.odometerKm, 1)}</td>
                <td class="px-5 py-3 text-slate-700">{vehicle.simulationEnabled ? "active" : "stopped"}</td>
                <td class="px-5 py-3 text-slate-700">{formatDateTime(vehicle.lastSeenAt)}</td>
                <td class="px-5 py-3">
                  <div class="flex flex-wrap justify-end gap-2">
                    <button class="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700" type="button" on:click={() => openEditForm(vehicle)}>
                      Edit
                    </button>
                    {#if vehicle.isActive}
                      {#if vehicle.simulationEnabled}
                        <button class="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 disabled:opacity-50" type="button" disabled={actionVehicleId === vehicle.id} on:click={() => runVehicleAction(vehicle, "stop")}>
                          Stop
                        </button>
                      {:else}
                        <button class="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-700 disabled:opacity-50" type="button" disabled={actionVehicleId === vehicle.id} on:click={() => runVehicleAction(vehicle, "start")}>
                          Start
                        </button>
                      {/if}
                      <button class="rounded-md border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 disabled:opacity-50" type="button" disabled={actionVehicleId === vehicle.id} on:click={() => runVehicleAction(vehicle, "deactivate")}>
                        Deactivate
                      </button>
                    {:else}
                      <button class="rounded-md border border-sky-200 px-2 py-1 text-xs font-semibold text-sky-700 disabled:opacity-50" type="button" disabled={actionVehicleId === vehicle.id} on:click={() => runVehicleAction(vehicle, "reactivate")}>
                        Reactivate
                      </button>
                    {/if}
                  </div>
                </td>
              </tr>
            {:else}
              <tr>
                <td class="px-5 py-8 text-center text-slate-500" colspan="9">
                  No vehicles match the selected filters.
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="flex flex-col justify-between gap-3 border-t border-slate-200 px-5 py-4 text-sm text-slate-600 sm:flex-row sm:items-center">
        <p>Results {visibleFrom}-{visibleTo} of {total}</p>
        <div class="flex items-center gap-2">
          <button class="rounded-md border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50" type="button" disabled={page === 1} on:click={() => { page -= 1; void loadVehicles(); }}>
            Previous
          </button>
          <span>Page {page} of {maxPage}</span>
          <button class="rounded-md border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50" type="button" disabled={page >= maxPage} on:click={() => { page += 1; void loadVehicles(); }}>
            Next
          </button>
        </div>
      </div>
    </section>
  {/if}
</section>
