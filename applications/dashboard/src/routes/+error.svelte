<script lang="ts">
  import { page } from "$app/state";
</script>

<section class="mx-auto max-w-2xl py-20">
  <p class="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
    Error {page.status}
  </p>
  <h2 class="mt-3 text-3xl font-semibold text-slate-950">
    {#if page.status === 404}
      Page not found
    {:else}
      Something did not respond correctly
    {/if}
  </h2>
  <p class="mt-3 text-slate-600">
    {#if page.status === 404}
      The requested section does not exist in the base dashboard.
    {:else}
      {page.error?.message ?? "Unexpected dashboard error."}
    {/if}
  </p>
  <a
    class="focus-ring mt-6 inline-flex rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white"
    href="/"
  >
    Back to the overview
  </a>
</section>
