<script lang="ts">
  import { page } from "$app/state";
  import { onMount } from "svelte";

  import "../app.css";
  import {
    apiConnection,
    latestApiError,
    sseConnection,
    startApiConnectionMonitor,
    startLiveEvents
  } from "$lib/live";

  let mobileMenuOpen = false;

  const navItems = [
    { href: "/", label: "Home" },
    { href: "/vehicles", label: "Vehicles" },
    { href: "/alerts", label: "Alerts" },
    { href: "/events", label: "Event log" }
  ];

  $: pathname = page.url.pathname;
  $: pageTitle = navItems.find((item) => item.href === pathname)?.label ?? "Dashboard";

  const statusClasses = (state: string) => {
    if (state === "connected") {
      return "bg-emerald-500";
    }
    if (state === "checking" || state === "connecting") {
      return "bg-amber-400";
    }
    return "bg-red-500";
  };

  const statusLabel = (state: string) => {
    if (state === "connected") {
      return "connected";
    }
    if (state === "checking" || state === "connecting") {
      return "checking";
    }
    if (state === "idle") {
      return "idle";
    }
    return "unreachable";
  };

  onMount(() => {
    const stopApiMonitor = startApiConnectionMonitor();
    const stopLiveEvents = startLiveEvents();

    return () => {
      stopApiMonitor();
      stopLiveEvents();
    };
  });
</script>

<div class="min-h-screen bg-[#f6f7f9]">
  <aside
    class="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-slate-200 bg-[#151a22] text-white lg:block"
  >
    <div class="flex h-20 items-center border-b border-white/10 px-6">
      <div>
        <p class="text-xs font-semibold uppercase tracking-[0.18em] text-sky-200">SMTF</p>
        <p class="text-lg font-semibold">Fleet telemetry</p>
      </div>
    </div>
    <nav class="space-y-1 px-3 py-5" aria-label="Main navigation">
      {#each navItems as item}
        <a
          class={`block rounded-md px-3 py-2.5 text-sm font-medium transition ${
            pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href))
              ? "sidebar-link-active"
              : "text-slate-200 hover:bg-white/10 hover:text-white"
          }`}
          href={item.href}
        >
          {item.label}
        </a>
      {/each}
    </nav>
  </aside>

  {#if mobileMenuOpen}
    <div class="fixed inset-0 z-50 bg-black/45 lg:hidden" role="presentation">
      <div class="h-full w-72 bg-[#151a22] p-4 text-white shadow-xl">
        <div class="mb-6 flex items-center justify-between">
          <div>
            <p class="text-xs font-semibold uppercase tracking-[0.18em] text-sky-200">SMTF</p>
            <p class="text-lg font-semibold">Fleet telemetry</p>
          </div>
          <button
            class="focus-ring rounded-md px-3 py-2 text-sm font-semibold hover:bg-white/10"
            type="button"
            on:click={() => (mobileMenuOpen = false)}
          >
            Close
          </button>
        </div>
        <nav class="space-y-1" aria-label="Mobile navigation">
          {#each navItems as item}
            <a
              class={`block rounded-md px-3 py-2.5 text-sm font-medium ${
                pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href))
                  ? "sidebar-link-active"
                  : "text-slate-200"
              }`}
              href={item.href}
              on:click={() => (mobileMenuOpen = false)}
            >
              {item.label}
            </a>
          {/each}
        </nav>
      </div>
    </div>
  {/if}

  <div class="lg:pl-64">
    <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div class="flex min-h-20 flex-col gap-3 px-4 py-4 sm:px-6 lg:px-8">
        <div class="flex items-center justify-between gap-4">
          <div class="flex min-w-0 items-center gap-3">
            <button
              class="focus-ring rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 lg:hidden"
              type="button"
              on:click={() => (mobileMenuOpen = true)}
            >
              Menu
            </button>
            <div class="min-w-0">
              <p class="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                Development dashboard
              </p>
              <h1 class="truncate text-xl font-semibold text-slate-950 sm:text-2xl">{pageTitle}</h1>
            </div>
          </div>
          <div class="flex flex-wrap justify-end gap-2 text-xs font-semibold">
            <span class="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
              <span class={`status-dot ${statusClasses($apiConnection)}`}></span>
              API {statusLabel($apiConnection)}
            </span>
            <span class="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
              <span class={`status-dot ${statusClasses($sseConnection)}`}></span>
              SSE {statusLabel($sseConnection)}
            </span>
          </div>
        </div>
        {#if $latestApiError}
          <div class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            Backend unreachable: {$latestApiError}
          </div>
        {/if}
      </div>
    </header>

    <main class="px-4 py-6 sm:px-6 lg:px-8">
      <slot />
    </main>
  </div>
</div>
