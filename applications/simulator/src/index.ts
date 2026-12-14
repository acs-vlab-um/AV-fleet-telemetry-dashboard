import { getSimulatorConfig } from "./config.js";
import { FleetSimulator } from "./simulator.js";

const simulator = new FleetSimulator(getSimulatorConfig());

const shutdown = async () => {
  await simulator.stop();
};

process.once("SIGINT", () => {
  void shutdown().finally(() => {
    process.exit(0);
  });
});

process.once("SIGTERM", () => {
  void shutdown().finally(() => {
    process.exit(0);
  });
});

try {
  await simulator.start();
} catch (error) {
  console.error(error);
  await shutdown();
  process.exitCode = 1;
}
