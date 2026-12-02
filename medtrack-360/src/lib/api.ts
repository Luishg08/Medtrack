// Cliente HTTP del backend (mismo origen vía proxy de vite: /api → :3001).
// La sesión vive SÓLO en la cookie httpOnly `mt_sid`; aquí no se guarda nada.

export type Role = "ADMIN" | "NURSE";
export interface User {
  id: number;
  username: string;
  displayName: string;
  role: Role;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let onUnauthorized: (() => void) | null = null;
/** Registrado por la app: se invoca ante cualquier 401 fuera de login. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

const MESSAGES: Record<string, string> = {
  SYSTEM_DISABLED: "El sistema está desactivado por el administrador.",
  INSUFFICIENT_STOCK: "No hay disponibilidad suficiente.",
};

export async function api<T = unknown>(
  path: string,
  init: Omit<RequestInit, "body"> & { body?: unknown } = {},
): Promise<T> {
  const { body, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: "include",
      ...rest,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No se pudo conectar con el servidor.", "NETWORK");
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const d = (data ?? {}) as { message?: string | string[]; code?: string; error?: string };
    const raw = Array.isArray(d.message) ? d.message.join(", ") : d.message;
    const code = d.code ?? (typeof d.error === "string" && /^[A-Z_]+$/.test(d.error) ? d.error : undefined);
    if (res.status === 401 && !path.startsWith("/auth/login")) onUnauthorized?.();
    throw new ApiError(
      res.status,
      (code && MESSAGES[code]) ||
        raw ||
        (res.status === 401
          ? "Sesión no válida."
          : res.status === 403
            ? "No tienes permiso para esta acción."
            : res.status === 409
              ? "Conflicto: no hay disponibilidad suficiente."
              : `Error ${res.status}`),
      code,
    );
  }
  return data as T;
}

export const getMe = () => api<{ user: User }>("/auth/me").then((r) => r.user);
export const login = (username: string, password: string) =>
  api<{ user: User }>("/auth/login", { method: "POST", body: { username, password } });
export const logout = () => api("/auth/logout", { method: "POST" });

// ---- tipos de dominio ----
export interface Medication {
  id: number;
  name: string;
  rfidTag: string;
  targetTempC: number;
  tempToleranceC: number;
  room: 1 | 2;
  stock: number;
  active?: boolean;
  available?: number;
  reserved?: number;
}
export type RequestStatus = "PENDING" | "IN_TRANSIT" | "DELIVERED" | "REVIEW" | "CANCELLED";
export interface MedRequest {
  id: number;
  medicationId: number;
  medication?: { id: number; name: string; room?: number } | null;
  requestedBy?: { id: number; displayName?: string; username?: string } | null;
  quantity: number;
  room: number;
  status: RequestStatus;
  source?: "WEB" | "TELEGRAM";
  note?: string | null;
  createdAt: string;
  updatedAt?: string;
}
export interface Inspection {
  id: number;
  rfidTag: string;
  medication?: { name: string } | null;
  tempC: number;
  humidity?: number | null;
  room?: number | null;
  irConfirmed?: boolean;
  status: "DELIVERED" | "REVIEW";
  reason?: string | null;
  createdAt: string;
}
export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
}
export interface SerialPort {
  path: string;
  manufacturer?: string;
}

export const STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: "Pendiente",
  IN_TRANSIT: "En tránsito",
  DELIVERED: "Entregada",
  REVIEW: "En revisión",
  CANCELLED: "Cancelada",
};
export const REASON_LABEL: Record<string, string> = {
  TEMP_OUT_OF_RANGE: "Temperatura fuera de rango",
  UNKNOWN_TAG: "Etiqueta desconocida",
  NOT_REQUESTED: "No solicitado (enviado a caja de revisión)",
};
