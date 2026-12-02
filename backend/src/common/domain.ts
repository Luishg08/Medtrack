// Lógica pura (sin dependencias) compartida: tags, decisión, disponibilidad, protocolo.

export function normalizeTag(tag: unknown): string {
  if (tag === null || tag === undefined) return '';
  const raw = String(tag).trim().toUpperCase();
  if (!raw) return '';
  // Acepta "A1B2C3D4", "A1:B2:C3:D4", "a1-b2" y "A1  B2"
  const compact = raw.replace(/[\s:\-]+/g, '');
  if (/^[0-9A-F]+$/.test(compact) && compact.length % 2 === 0) {
    return compact.match(/.{2}/g).join(' ');
  }
  return raw.replace(/\s+/g, ' ');
}

export type InspectionReasonT =
  | 'TEMP_OUT_OF_RANGE'
  | 'UNKNOWN_TAG'
  | 'NOT_REQUESTED';

export interface MedSpec {
  targetTempC: number;
  tempToleranceC: number;
  room: number;
}

export interface Decision {
  status: 'DELIVERED' | 'REVIEW';
  reason: InspectionReasonT | null;
  room: number | null;
}

export function evaluateInspection(
  med: MedSpec | null | undefined,
  tempC: number,
  hasActiveRequest = true,
): Decision {
  if (!med) return { status: 'REVIEW', reason: 'UNKNOWN_TAG', room: null };
  if (!hasActiveRequest) return { status: 'REVIEW', reason: 'NOT_REQUESTED', room: med.room };
  const t = Math.abs(tempC - med.targetTempC) <= med.tempToleranceC;
  if (t) return { status: 'DELIVERED', reason: null, room: med.room };
  return { status: 'REVIEW', reason: 'TEMP_OUT_OF_RANGE', room: med.room };
}

export const RESERVING_STATUSES = ['PENDING', 'IN_TRANSIT'];

export function reservedQty(requests: { status: string; quantity: number }[]): number {
  return requests.filter((r) => RESERVING_STATUSES.includes(r.status)).reduce((s, r) => s + r.quantity, 0);
}

export function availableStock(stock: number, requests: { status: string; quantity: number }[]): number {
  return stock - reservedQty(requests);
}

export const LOW_STOCK_THRESHOLD = 3;

export const ALLOWED_COMMANDS = ['SET_TAG', 'CLEAR_TAGS', 'PAUSE', 'RESUME', 'PING', 'EXPECT'];

/** Parsea una línea serial; ignora lo que no empiece por '{'. */
export function parseLine(line: string): Record<string, any> | null {
  const s = (line ?? '').trim();
  if (!s.startsWith('{')) return null;
  try {
    const o = JSON.parse(s);
    return o && typeof o === 'object' && typeof o.type === 'string' ? o : null;
  } catch {
    return null;
  }
}

/** Serializa un comando backend → ESP32 (una línea terminada en \n). */
export function encodeCommand(cmd: Record<string, any>): string {
  return JSON.stringify(cmd) + '\n';
}
