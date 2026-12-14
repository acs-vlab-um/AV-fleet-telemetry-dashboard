import { randomUUID } from "node:crypto";

export type LiveEvent = {
  id: string;
  type: string;
  timestamp: string;
  payload: unknown;
};

export type LiveEventHandler = (event: LiveEvent) => void;

export type LiveEventBus = {
  publish(type: string, payload: unknown): LiveEvent;
  subscribe(handler: LiveEventHandler): () => void;
};

export const createLiveEventBus = (): LiveEventBus => {
  const handlers = new Set<LiveEventHandler>();

  return {
    publish(type, payload) {
      const event = {
        id: randomUUID(),
        type,
        timestamp: new Date().toISOString(),
        payload
      };

      for (const handler of handlers) {
        handler(event);
      }

      return event;
    },
    subscribe(handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    }
  };
};
