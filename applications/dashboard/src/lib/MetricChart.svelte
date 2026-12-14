<script lang="ts">
  import { onMount } from "svelte";
  import type { Chart, ChartConfiguration, ChartType } from "chart.js";

  import { formatNumber } from "$lib/api";

  type ChartSeries = {
    label: string;
    values: Array<number | null>;
    color?: string;
  };

  export let title: string;
  export let unit: string;
  export let intervalLabel: string;
  export let labels: string[] = [];
  export let series: ChartSeries[] = [];
  export let chartType: "line" | "bar" = "line";
  export let emptyMessage = "No data is available for the selected interval.";

  let canvasElement: HTMLCanvasElement;
  let chart: Chart | null = null;
  let chartConstructor: typeof Chart | null = null;

  const palette = ["#2563eb", "#059669", "#d97706", "#dc2626", "#7c3aed", "#0891b2"];

  $: hasData = series.some((item) => item.values.some((value) => value !== null));

  const buildConfig = (): ChartConfiguration => ({
    type: chartType as ChartType,
    data: {
      labels,
      datasets: series.map((item, index) => {
        const color = item.color ?? palette[index % palette.length];
        return {
          label: item.label,
          data: item.values,
          borderColor: color,
          backgroundColor: chartType === "bar" ? `${color}99` : `${color}24`,
          borderWidth: 2,
          pointRadius: chartType === "line" ? 2 : 0,
          pointHoverRadius: 4,
          spanGaps: false,
          tension: 0.25
        };
      })
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        intersect: false,
        mode: "index"
      },
      plugins: {
        legend: {
          display: series.length > 1,
          position: "bottom",
          labels: {
            boxWidth: 10,
            boxHeight: 10
          }
        },
        tooltip: {
          callbacks: {
            label: (context) => {
              const value = typeof context.parsed.y === "number" ? context.parsed.y : null;
              return `${context.dataset.label}: ${formatNumber(value, 2)} ${unit}`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 6
          },
          grid: {
            display: false
          }
        },
        y: {
          beginAtZero: chartType === "bar",
          ticks: {
            callback: (value) => `${value} ${unit}`
          }
        }
      }
    }
  });

  const updateChart = () => {
    if (chartConstructor === null || chart === null) {
      return;
    }

    chart.data.labels = labels;
    chart.data.datasets = buildConfig().data.datasets;
    chart.options = buildConfig().options ?? {};
    chart.update();
  };

  $: {
    labels;
    series;
    chartType;
    updateChart();
  }

  onMount(() => {
    let destroyed = false;

    void import("chart.js").then(
      ({
        BarController,
        BarElement,
        CategoryScale,
        Chart,
        Legend,
        LineController,
        LineElement,
        LinearScale,
        PointElement,
        Tooltip
      }) => {
        if (destroyed) {
          return;
        }

        Chart.register(
          CategoryScale,
          LinearScale,
          PointElement,
          LineElement,
          LineController,
          BarElement,
          BarController,
          Tooltip,
          Legend
        );
        chartConstructor = Chart;
        chart = new Chart(canvasElement, buildConfig());
      }
    );

    return () => {
      destroyed = true;
      chart?.destroy();
      chart = null;
      chartConstructor = null;
    };
  });
</script>

<article class="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
  <div class="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
    <div>
      <h3 class="text-base font-semibold text-slate-950">{title}</h3>
      <p class="mt-1 text-sm text-slate-500">{intervalLabel} · {unit}</p>
    </div>
  </div>

  <div class={`mt-4 h-72 ${hasData ? "" : "hidden"}`}>
    <canvas bind:this={canvasElement} aria-label={title}></canvas>
  </div>

  {#if !hasData}
    <div class="mt-4 flex h-72 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm text-slate-500">
      {emptyMessage}
    </div>
  {/if}
</article>
