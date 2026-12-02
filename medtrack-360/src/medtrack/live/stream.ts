import type { Inspection, MedRequest } from "@/lib/api";
import type { DeviceEvent, LiveState } from "./types";

export type StreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "paused" | "error";

export interface StreamHandlers {
  onState?: (state: LiveState) => void;
  onDeviceEvent?: (ev: DeviceEvent) => void;
  onInspection?: (inspection: Inspection) => void;
  onRequest?: (req: MedRequest) => void;
  onSettings?: (settings: { systemEnabled?: boolean; telegramEnabled?: boolean }) => void;
  onStatusChange?: (status: StreamStatus) => void;
}

const MIN_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 15000;

function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Conecta a GET /api/stream (SSE) con reconexión exponencial y pausa
 * automática cuando la pestaña del navegador está oculta.
 */
export function connectLiveStream(handlers: StreamHandlers): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return () => {};
  }

  let es: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let backoff = MIN_BACKOFF_MS;

  const setStatus = (s: StreamStatus) => {
    handlers.onStatusChange?.(s);
  };

  const cleanupEs = () => {
    if (es) {
      es.close();
      es = null;
    }
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const open = () => {
    if (closed) return;
    if (typeof document !== "undefined" && document.hidden) {
      setStatus("paused");
      return;
    }
    cleanupEs();
    clearTimer();
    setStatus(backoff > MIN_BACKOFF_MS ? "reconnecting" : "connecting");

    const source = new EventSource("/api/stream", { withCredentials: true });
    es = source;

    source.onopen = () => {
      backoff = MIN_BACKOFF_MS;
      setStatus("open");
    };

    source.addEventListener("state", (e) => {
      const data = parseJson<LiveState>((e as MessageEvent).data);
      if (data) handlers.onState?.(data);
    });

    source.addEventListener("device-event", (e) => {
      const data = parseJson<DeviceEvent>((e as MessageEvent).data);
      if (data) handlers.onDeviceEvent?.(data);
    });

    source.addEventListener("inspection", (e) => {
      const data = parseJson<Inspection>((e as MessageEvent).data);
      if (data) handlers.onInspection?.(data);
    });

    source.addEventListener("request", (e) => {
      const data = parseJson<MedRequest>((e as MessageEvent).data);
      if (data) handlers.onRequest?.(data);
    });

    source.addEventListener("settings", (e) => {
      const data = parseJson<{ systemEnabled?: boolean; telegramEnabled?: boolean }>(
        (e as MessageEvent).data,
      );
      if (data) handlers.onSettings?.(data);
    });

    source.onerror = () => {
      cleanupEs();
      if (closed) return;
      if (typeof document !== "undefined" && document.hidden) {
        setStatus("paused");
        return;
      }
      setStatus("reconnecting");
      const delay = backoff;
      backoff = Math.min(MAX_BACKOFF_MS, backoff * 2);
      timer = setTimeout(open, delay);
    };
  };

  const onVisibility = () => {
    if (closed) return;
    if (document.hidden) {
      clearTimer();
      cleanupEs();
      setStatus("paused");
    } else {
      backoff = MIN_BACKOFF_MS;
      open();
    }
  };

  document.addEventListener("visibilitychange", onVisibility);
  open();

  return () => {
    closed = true;
    document.removeEventListener("visibilitychange", onVisibility);
    clearTimer();
    cleanupEs();
    setStatus("idle");
  };
}
