// Tipos del contrato (v3: sin peso ni PIR; con 2 sensores IR y cuenta regresiva de 4s para el Buzzer): LiveState y eventos de dispositivo.
export interface LiveState {
  connection: {
    mode: "serial" | "wifi" | "sim" | "none";
    path?: string | null;
    connected: boolean;
    lastSeen?: string | null;
  };
  systemEnabled: boolean;
  telegramEnabled: boolean;
  device: {
    state: string;
    distanceCm: number;
    tempC: number;
    humidity: number;
    ir: [boolean, boolean];
    countdownMs?: number;
    tag: string | null;
    servos: [number, number, number] | number[];
    buzzer: boolean;
    paused: boolean;
  };
  currentPackage: {
    tag: string;
    medication: string | null;
    requestId: number | null;
    tempC: number | null;
    humidity: number | null;
    room: number | null;
    irConfirmed?: boolean;
    countdownMs?: number;
    status: "IN_PROGRESS" | "DELIVERED" | "REVIEW";
    reason: string | null;
  } | null;
  counters: { room1: number; room2: number; review: number };
  recentEvents: { at: string; event: string; data?: Record<string, unknown> }[];
}

export interface DeviceEvent {
  at?: string;
  event: string;
  data?: Record<string, unknown>;
  // el backend podría usar `type` en lugar de `event`
  type?: string;
}

export const EMPTY_LIVE: LiveState = {
  connection: { mode: "none", path: null, connected: false, lastSeen: null },
  systemEnabled: true,
  telegramEnabled: true,
  device: {
    state: "IDLE",
    distanceCm: 0,
    tempC: 0,
    humidity: 0,
    ir: [false, false],
    countdownMs: 0,
    tag: null,
    servos: [120, 45, 45],
    buzzer: false,
    paused: false,
  },
  currentPackage: null,
  counters: { room1: 0, room2: 0, review: 0 },
  recentEvents: [],
};

export const EVENT_LABEL: Record<string, string> = {
  BOOT: "Dispositivo iniciado",
  PACKAGE_DETECTED: "Paquete detectado (HC-SR04)",
  RFID_READ: "Lectura RFID",
  TEMP_MEASURED: "Temperatura medida (DHT11)",
  INSPECTION_RESULT: "Resultado de inspección",
  SERVO_MOVED: "Servo movido",
  IR_TRIGGERED: "Confirmación IR en habitación",
  REVIEW_COUNTDOWN: "Cuenta regresiva revisión (4 s → Buzzer)",
  BUZZER: "Buzzer de alarma",
  STATE_CHANGED: "Cambio de estado",
  PAUSED: "Pausa",
  ERROR: "Error",
  PONG: "Respuesta del dispositivo",
};
