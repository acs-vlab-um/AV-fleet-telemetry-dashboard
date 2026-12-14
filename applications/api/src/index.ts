import { getApiConfig, getMqttConfig, getTelemetryMqttConfig } from "./config.js";
import { createApp } from "./app.js";
import { createAlertService } from "./alerts/service.js";
import { createPool } from "./db/client.js";
import { createMqttSimulatorCommandPublisher } from "./mqtt/commands.js";
import { createMqttTelemetryConsumer } from "./mqtt/telemetry.js";
import { createTelemetryService } from "./telemetry/service.js";
import { createLiveEventBus } from "./live/event-bus.js";

const pool = createPool();
const config = getApiConfig();
const liveEventBus = createLiveEventBus();
const commandPublisher = await createMqttSimulatorCommandPublisher(getMqttConfig());
const alertService = createAlertService(pool, liveEventBus);
const telemetryService = createTelemetryService(pool, liveEventBus);
const telemetryConsumer = await createMqttTelemetryConsumer(
  getTelemetryMqttConfig(),
  telemetryService,
  alertService
);
const app = await createApp({ pool, commandPublisher, telemetryConsumer, liveEventBus, https: config.https });

try {
  await app.listen({
    host: config.host,
    port: config.port
  });

  console.log(`SMTF API listening on ${config.https === undefined ? "http" : "https"}://${config.host}:${config.port}`);
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
