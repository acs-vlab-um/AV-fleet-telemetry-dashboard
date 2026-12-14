import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import mqtt from "mqtt";

const apiBaseUrl = process.env.PUBLIC_API_BASE_URL ?? process.env.SMTF_API_BASE_URL ?? "http://127.0.0.1:3000";
const dashboardBaseUrl = process.env.SMTF_DASHBOARD_URL ?? "http://127.0.0.1:5173";
const mqttUrl = process.env.SMTF_MQTT_URL ?? "mqtt://127.0.0.1:1883";

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const requestJson = async (url) => {
  const response = await fetch(url);
  assert(response.ok, `${url} ha risposto ${response.status}`);
  return response.json();
};

const checkSse = async () => {
  const controller = new AbortController();
  const response = await fetch(`${apiBaseUrl}/api/live-events`, { signal: controller.signal });
  assert(response.ok, "SSE unreachable");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const until = Date.now() + 3_000;

  while (Date.now() < until) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    text += decoder.decode(chunk.value);
    if (text.includes("event: connected")) {
      controller.abort();
      return;
    }
  }

  controller.abort();
  throw new Error("SSE did not send the connected event");
};

const checkMqtt = async () => {
  const topic = `smtf/smoke/${Date.now()}`;
  const payload = "ok";
  const mqttOptions = {
    clientId: `smtf-smoke-${Date.now()}`,
    username: process.env.SMTF_MQTT_USERNAME,
    password: process.env.SMTF_MQTT_PASSWORD
  };

  if (process.env.SMTF_MQTT_CA_CERT_PATH !== undefined && process.env.SMTF_MQTT_CA_CERT_PATH !== "") {
    mqttOptions.ca = readFileSync(resolve(process.env.SMTF_MQTT_CA_CERT_PATH));
  }

  const client = await new Promise((resolve, reject) => {
    const instance = mqtt.connect(mqttUrl, mqttOptions);
    instance.once("connect", () => resolve(instance));
    instance.once("error", reject);
  });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timeout MQTT smoke")), 5_000);
    client.subscribe(topic, { qos: 1 }, (subscribeError) => {
      if (subscribeError !== null) {
        clearTimeout(timeout);
        reject(subscribeError);
        return;
      }

      client.once("message", (receivedTopic, receivedPayload) => {
        clearTimeout(timeout);
        try {
          assert(receivedTopic === topic, "Topic MQTT inatteso");
          assert(receivedPayload.toString("utf8") === payload, "Payload MQTT inatteso");
          resolve(undefined);
        } catch (error) {
          reject(error);
        }
      });

      client.publish(topic, payload, { qos: 1 });
    });
  });

  await new Promise((resolve) => client.end(false, {}, resolve));
};

await requestJson(`${apiBaseUrl}/health`);
await requestJson(`${apiBaseUrl}/api/dashboard/summary`);
await checkSse();

const dashboard = await fetch(dashboardBaseUrl);
assert(dashboard.ok, `Dashboard non raggiungibile: ${dashboard.status}`);
await checkMqtt();

console.log("Smoke test passed.");
