import { browser } from "$app/environment";
import { writable } from "svelte/store";

import { apiBaseUrl, getHealth, type ApiConnectionState, type LiveEvent } from "$lib/api";

export type SseConnectionState = "idle" | "connecting" | "connected" | "disconnected";

export const apiConnection = writable<ApiConnectionState>("checking");
export const sseConnection = writable<SseConnectionState>("idle");
export const latestApiError = writable<string | null>(null);
export const recentLiveEvents = writable<LiveEvent[]>([]);

const liveEventTypes = [
  "telemetry.accepted",
  "telemetry.duplicate",
  "vehicle.status",
  "alert.created",
  "alert.acknowledged",
  "alert.resolved",
  "alert.auto_resolved"
] as const;

const subscribers = new Set<(event: LiveEvent) => void>();
let source: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let healthTimer: ReturnType<typeof setInterval> | null = null;

const rememberLiveEvent = (event: LiveEvent): void => {
  recentLiveEvents.update((events) => [event, ...events].slice(0, 8));
  for (const subscriber of subscribers) {
    subscriber(event);
  }
};

const parseEvent = (raw: MessageEvent<string>, fallbackType: string): LiveEvent | null => {
  try {
    const parsed = JSON.parse(raw.data) as unknown;
    if (typeof parsed === "object" && parsed !== null && "id" in parsed && "timestamp" in parsed) {
      return parsed as LiveEvent;
    }
  } catch {
    return null;
  }

  return {
    id: `${fallbackType}-${Date.now()}`,
    type: fallbackType,
    timestamp: new Date().toISOString(),
    payload: raw.data
  };
};

export const checkApiConnection = async (): Promise<void> => {
  apiConnection.set("checking");
  try {
    await getHealth();
    apiConnection.set("connected");
    latestApiError.set(null);
  } catch (error) {
    apiConnection.set("disconnected");
    latestApiError.set(error instanceof Error ? error.message : "Backend unreachable");
  }
};

export const startApiConnectionMonitor = (): (() => void) => {
  if (!browser) {
    return () => undefined;
  }

  void checkApiConnection();
  healthTimer ??= setInterval(() => {
    void checkApiConnection();
  }, 10_000);

  return () => {
    if (healthTimer !== null) {
      clearInterval(healthTimer);
      healthTimer = null;
    }
  };
};

export const startLiveEvents = (): (() => void) => {
  if (!browser || source !== null) {
    return () => undefined;
  }

  const connect = (): void => {
    sseConnection.set("connecting");
    source = new EventSource(`${apiBaseUrl}/api/live-events`);

    source.addEventListener("connected", () => {
      sseConnection.set("connected");
    });

    source.addEventListener("heartbeat", () => {
      sseConnection.set("connected");
    });

    for (const type of liveEventTypes) {
      source.addEventListener(type, (event) => {
        const parsed = parseEvent(event as MessageEvent<string>, type);
        if (parsed !== null) {
          rememberLiveEvent(parsed);
        }
      });
    }

    source.onerror = () => {
      sseConnection.set("disconnected");
      source?.close();
      source = null;
      reconnectTimer ??= setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, 3_000);
    };
  };

  connect();

  return () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    source?.close();
    source = null;
    sseConnection.set("idle");
  };
};

export const onLiveEvent = (handler: (event: LiveEvent) => void): (() => void) => {
  subscribers.add(handler);
  return () => {
    subscribers.delete(handler);
  };
};
