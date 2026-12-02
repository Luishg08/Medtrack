// Mapeo LiveState / device-event → escena 3D. TypeScript puro (sin React ni three).
// Estado por frame fuera de React: el engine llama a stepLiveScene(dt) y luego
// poseFromLiveScene() para escribir en engine.pose, que ya leen las piezas 3D.
import { BELT, BIN, DIVERT_Z, FEED, GATES_X, PKG, PKG_Y, REVIEW } from "../layout";
import {
  STAGES,
  type Pose,
  type Room,
  type StageId,
  type StageStatus,
  type Validation,
} from "../sim/simulation";
import type { DeviceEvent, LiveState } from "./types";

export interface CatalogEntry {
  name: string;
  room: Room;
  targetTempC: number;
  tempToleranceC: number;
}

interface Waypoint {
  x: number;
  y: number;
  z: number;
  stage: number; // índice (0..6) de STAGES que se considera activo mientras viaja
}

export interface LiveScene {
  visible: boolean;
  x: number;
  y: number;
  z: number;
  wps: Waypoint[];
  stageIdx: number; // 0..6 activo, 7 = ciclo completo
  hold: number; // s restantes antes de ocultar el paquete terminado
  resolved: boolean;
  identified: boolean;
  tag: string | null;
  medication: string | null;
  requestId: number | null;
  temp: number | null;
  humidity: number | null;
  room: Room | null;
  validation: Validation | null;
  rfidT: number;
  usT: number;
  ir: [boolean, boolean];
  irT: [number, number];
  countdown: number; // segundos restantes de cuenta regresiva (0..4) antes del buzzer
  servoTarget: [number, number, number]; // orden 3D: [empuje, compuerta H1, compuerta H2]
  servo: [number, number, number];
  buzzerOn: boolean;
  buzzer: number;
  beepClock: number;
  delivered: [number, number];
  review: number;
  lastReviewPkg: number;
  paused: boolean;
  enabled: boolean;
  connected: boolean;
  env: { temperature: number; humidity: number } | null;
  catalog: Map<string, CatalogEntry>;
}

export function createLiveScene(): LiveScene {
  return {
    visible: false,
    x: FEED.stagingX,
    y: PKG_Y,
    z: FEED.z,
    wps: [],
    stageIdx: 7,
    hold: 0,
    resolved: false,
    identified: false,
    tag: null,
    medication: null,
    requestId: null,
    temp: null,
    humidity: null,
    room: null,
    validation: null,
    rfidT: 0,
    usT: 0,
    ir: [false, false],
    irT: [0, 0],
    countdown: 0,
    servoTarget: [0, 0, 0],
    servo: [0, 0, 0],
    buzzerOn: false,
    buzzer: 0,
    beepClock: 0,
    delivered: [0, 0],
    review: 0,
    lastReviewPkg: 0,
    paused: false,
    enabled: true,
    connected: false,
    env: null,
    catalog: new Map(),
  };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
// Reposo por servo: S1=120°, S2=50° (o 45°), S3=50° (o 45°). Abierto: S1=0°, S2/S3=0°..15°.
export const SERVO_REST_DEGS: readonly [number, number, number] = [120, 50, 50];
export const SERVO_OPEN_DEGS: readonly [number, number, number] = [0, 15, 15];

function angleToActivation(slot: 0 | 1 | 2, deg: unknown): number {
  const rest = SERVO_REST_DEGS[slot];
  const open = SERVO_OPEN_DEGS[slot];
  const n = typeof deg === "number" && Number.isFinite(deg) ? deg : rest;
  if (n <= open) return 1;
  if (n >= 45 && slot > 0) return 0; // Trata 45°..50° como reposo completo (0)
  return clamp01((rest - n) / (rest - open));
}

/** Servos del contrato [S1 empuje (120°->0°), S2 hab1 (45°->0°), S3 hab2 (45°->0°)] → orden 3D [empuje, H1, H2]. */
export function servoActivation(servos: readonly number[] | undefined): [number, number, number] {
  return [
    angleToActivation(0, servos?.[0]),
    angleToActivation(1, servos?.[1]),
    angleToActivation(2, servos?.[2]),
  ];
}

const norm = (t: string | null | undefined) =>
  t ? t.trim().toUpperCase().replace(/\s+/g, " ") : null;

const toRoom = (r: unknown): Room | null => (r === 1 || r === 2 ? r : null);

const OFFICIAL_TAG_INDEX: Record<string, number> = {
  "D6 90 16 9E": 0, // Loratadina 45g (Rojo)
  "F7 9B 2E 00": 1, // Amoxicilina 25g (Verde)
  "06 D6 F0 06": 2, // Acetaminofen 15g (Morado)
  "FF 62 10 28": 3, // Ibuprofeno 35g (Rojo)
};

export function pkgIndexOf(s: LiveScene): number {
  if (s.tag && OFFICIAL_TAG_INDEX[s.tag] !== undefined) {
    return OFFICIAL_TAG_INDEX[s.tag]!;
  }
  const r = s.room ?? (s.tag ? s.catalog.get(s.tag)?.room : null) ?? null;
  return r === 2 ? 1 : 0;
}

function spawn(s: LiveScene, tag: string | null) {
  s.visible = true;
  s.x = FEED.stagingX;
  s.y = PKG_Y;
  s.z = FEED.z;
  s.wps = [{ x: FEED.x, y: PKG_Y, z: FEED.z, stage: 0 }];
  s.stageIdx = 0;
  s.hold = 0;
  s.resolved = false;
  s.identified = false;
  s.tag = tag;
  const c = tag ? s.catalog.get(tag) : undefined;
  s.medication = c?.name ?? null;
  s.requestId = null;
  s.temp = null;
  s.humidity = null;
  s.room = c?.room ?? null;
  s.validation = null;
  s.ir = [false, false];
  s.irT = [0, 0];
  s.countdown = 0;
}

function reasonFlags(reason: string | null | undefined) {
  const r = reason ?? "";
  return {
    tempOk: !(r === "TEMP_OUT_OF_RANGE" || r === "UNKNOWN_TAG"),
    requestedOk: r !== "NOT_REQUESTED",
    reason: r || null,
  };
}

function resolve(
  s: LiveScene,
  status: "DELIVERED" | "REVIEW",
  room: Room | null,
  reason: string | null | undefined,
) {
  if (s.resolved) return;
  s.resolved = true;
  s.visible = true;
  const ok = status === "DELIVERED" && room !== null;
  const flags = ok ? { tempOk: true, requestedOk: true, reason: null } : reasonFlags(reason);
  s.room = ok ? room : s.room;
  s.validation = {
    ...flags,
    ok,
    room: ok ? room : null,
    temp: s.temp ?? s.env?.temperature ?? 0,
  };
  if (ok && room) {
    const gx = GATES_X[room - 1] ?? GATES_X[0];
    const landY = BIN.floor + PKG.ly / 2;
    s.wps = [
      { x: FEED.x, y: PKG_Y, z: 0, stage: 3 },
      { x: gx, y: PKG_Y, z: 0, stage: 4 },
      { x: gx, y: PKG_Y, z: DIVERT_Z, stage: 5 },
      { x: gx, y: landY, z: (BIN.zMin + BIN.zMax) / 2, stage: 6 },
    ];
  } else {
    s.lastReviewPkg = pkgIndexOf(s);
    s.wps = [
      { x: FEED.x, y: PKG_Y, z: 0, stage: 3 },
      { x: BELT.xMax - 0.3, y: PKG_Y, z: 0, stage: 4 },
      { x: REVIEW.x, y: REVIEW.floor + PKG.ly / 2, z: REVIEW.z, stage: 5 },
    ];
  }
  s.stageIdx = 3;
}

export interface Effects {
  beep: boolean;
  beepKind?: "alarm" | "detect";
}

/** Estado completo (SSE `state`): línea base. Idempotente. */
export function applyLiveState(s: LiveScene, ls: LiveState): Effects {
  const fx: Effects = { beep: false };
  s.connected = ls.connection.connected;
  s.enabled = ls.systemEnabled;
  s.paused = ls.device.paused || !ls.systemEnabled;
  s.delivered = [ls.counters.room1, ls.counters.room2];
  s.review = ls.counters.review;
  s.servoTarget = servoActivation(ls.device.servos);
  if (Array.isArray(ls.device.ir)) {
    s.ir = [Boolean(ls.device.ir[0]), Boolean(ls.device.ir[1])];
    if (s.ir[0]) s.irT[0] = Math.max(s.irT[0], 0.9);
    if (s.ir[1]) s.irT[1] = Math.max(s.irT[1], 0.9);
  }
  if (typeof ls.device.countdownMs === "number") {
    s.countdown = Math.max(0, ls.device.countdownMs / 1000);
  }
  if (ls.device.buzzer && !s.buzzerOn) {
    fx.beep = true;
    s.beepClock = 0;
  }
  s.buzzerOn = ls.device.buzzer && ls.systemEnabled;
  s.env = { temperature: ls.device.tempC, humidity: ls.device.humidity };

  const cp = ls.currentPackage;
  if (cp) {
    const tag = norm(cp.tag);
    if (cp.status === "IN_PROGRESS") {
      if (!s.visible || s.resolved || s.tag !== tag) {
        spawn(s, tag);
        s.identified = true;
        s.x = FEED.x; // llegó a la página con el paquete ya en estación
      }
      s.stageIdx = Math.max(s.stageIdx, cp.tempC !== null ? 2 : 1);
    } else if (s.visible && !s.resolved && s.tag === tag) {
      resolve(s, cp.status, toRoom(cp.room), cp.reason);
    }
    if (s.tag === tag) {
      s.medication = cp.medication ?? s.medication;
      s.requestId = cp.requestId ?? s.requestId;
      if (cp.tempC !== null) s.temp = cp.tempC;
      if (cp.humidity !== null) s.humidity = cp.humidity;
      s.room = toRoom(cp.room) ?? s.room;
      if (cp.irConfirmed && s.room) {
        s.ir[s.room - 1] = true;
        s.irT[s.room - 1] = Math.max(s.irT[s.room - 1], 1.1);
        if (s.resolved) {
          const lastWp = s.wps.at(-1);
          if (lastWp) {
            s.x = lastWp.x;
            s.y = lastWp.y;
            s.z = lastWp.z;
          }
          s.wps = [];
          s.stageIdx = 7;
          if (s.hold <= 0) s.hold = 3;
        }
      }
      if (typeof cp.countdownMs === "number" && cp.countdownMs > 0) {
        s.countdown = Math.max(s.countdown, cp.countdownMs / 1000);
      }
    }
  }
  return fx;
}

/** Evento de dispositivo (SSE `device-event`). */
export function applyDeviceEvent(s: LiveScene, ev: DeviceEvent): Effects {
  const fx: Effects = { beep: false };
  if (!s.enabled) return fx;
  const name = ev.event ?? ev.type ?? "";
  const d = (ev.data ?? {}) as Record<string, unknown>;
  const tag = norm(typeof d.tag === "string" ? d.tag : null);
  switch (name) {
    case "RFID_READ":
      spawn(s, tag);
      s.identified = true;
      s.rfidT = 0.9;
      fx.beep = true;
      fx.beepKind = "detect";
      if (d.known === false) s.medication = null;
      break;
    case "PACKAGE_DETECTED":
      s.usT = 0.8;
      break;
    case "TEMP_MEASURED":
      if (!s.visible || s.resolved) spawn(s, tag);
      s.temp = Number(d.tempC);
      if (d.humidity !== undefined) s.humidity = Number(d.humidity);
      s.stageIdx = Math.max(s.stageIdx, 2);
      break;
    case "SERVO_MOVED": {
      const idx = Number(d.servo);
      // contrato: 1=empuje, 2=H1, 3=H2 → 3D [empuje, H1, H2]
      const slot = idx === 1 ? 0 : idx === 2 ? 1 : idx === 3 ? 2 : -1;
      if (slot === 0 || slot === 1 || slot === 2) {
        s.servoTarget[slot] = angleToActivation(slot, Number(d.angle));
      }
      break;
    }
    case "IR_TRIGGERED": {
      const r = toRoom(Number(d.room));
      const detected = d.detected !== false;
      if (r) {
        s.ir[r - 1] = detected;
        if (detected) {
          s.irT[r - 1] = 1.2;
          const lastWp = s.wps.at(-1);
          if (lastWp) {
            s.x = lastWp.x;
            s.y = lastWp.y;
            s.z = lastWp.z;
          }
          s.wps = [];
          s.stageIdx = 7;
          s.hold = 3;
        }
      }
      break;
    }
    case "REVIEW_COUNTDOWN": {
      const ms = Number(d.ms);
      s.countdown = (Number.isFinite(ms) && ms > 0 ? ms : 4000) / 1000;
      s.usT = 0.8;
      s.stageIdx = Math.max(s.stageIdx, 5);
      break;
    }
    case "BUZZER":
      if (d.on === true) {
        s.countdown = 0;
        s.buzzerOn = true;
        s.beepClock = 0;
        fx.beep = true;
        fx.beepKind = "alarm";
        s.stageIdx = Math.max(s.stageIdx, 6);
      } else if (d.on === false) {
        s.buzzerOn = false;
        if (s.resolved && s.validation && !s.validation.ok) {
          s.wps = [];
          s.stageIdx = 7;
          if (s.hold <= 0) s.hold = 3;
        }
      }
      break;
    case "INSPECTION_RESULT": {
      if (!s.visible || s.tag !== tag) spawn(s, tag);
      s.identified = true;
      if (d.tempC !== undefined) s.temp = Number(d.tempC);
      if (d.humidity !== undefined) s.humidity = Number(d.humidity);
      s.resolved = false;
      resolve(
        s,
        d.status === "DELIVERED" ? "DELIVERED" : "REVIEW",
        toRoom(d.room),
        String(d.reason ?? ""),
      );
      break;
    }
    case "PAUSED":
      s.paused = d.paused === true;
      break;
    default:
      break;
  }
  return fx;
}

/** Avanza la escena dt segundos con amortiguación. Devuelve true si debe sonar el beep. */
export function stepLiveScene(s: LiveScene, dt: number): boolean {
  let beep = false;
  s.rfidT = Math.max(0, s.rfidT - dt);
  s.usT = Math.max(0, s.usT - dt);
  s.irT[0] = Math.max(0, s.irT[0] - dt);
  s.irT[1] = Math.max(0, s.irT[1] - dt);
  if (!s.paused && s.countdown > 0) {
    s.countdown = Math.max(0, s.countdown - dt);
  }

  // servos y baliza: amortiguación exponencial hacia el último estado
  const ks = 1 - Math.exp(-dt * 10);
  for (let i = 0; i < 3; i++)
    s.servo[i] = (s.servo[i] ?? 0) + ((s.servoTarget[i] ?? 0) - (s.servo[i] ?? 0)) * ks;
  const buzzerActive = s.buzzerOn;
  s.buzzer += ((buzzerActive ? 1 : 0) - s.buzzer) * (1 - Math.exp(-dt * 12));
  if (buzzerActive) {
    s.beepClock += dt;
    if (s.beepClock >= 1.2) {
      s.beepClock = 0;
      beep = true;
    }
  }

  // paquete
  const wp = s.wps[0];
  if (s.visible && wp && !s.paused) {
    s.stageIdx = Math.max(s.stageIdx, wp.stage);
    const dx = wp.x - s.x;
    const dy = wp.y - s.y;
    const dz = wp.z - s.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.04) {
      s.x = wp.x;
      s.y = wp.y;
      s.z = wp.z;
      s.wps.shift();
      if (wp.stage === 4) s.usT = 0.8;
      if (s.wps.length === 0 && s.resolved) {
        if (s.validation?.ok && s.room && s.ir[s.room - 1]) {
          s.stageIdx = 7;
          s.hold = 3;
        }
      }
    } else {
      const k = 1 - Math.exp(-dt * 5);
      const step = Math.min(dist, Math.max(dist * k, 1.6 * dt));
      s.x += (dx / dist) * step;
      s.y += (dy / dist) * step;
      s.z += (dz / dist) * step;
    }
  } else if (s.visible && s.wps.length === 0 && s.resolved && s.hold > 0) {
    s.hold -= dt;
    if (s.hold <= 0) {
      s.visible = false;
      s.stageIdx = 7;
    }
  }
  if (s.visible && s.resolved && s.wps.length === 0 && s.hold > 0 && !s.paused) {
    s.hold -= dt;
    if (s.hold <= 0) s.visible = false;
  }
  return beep;
}

const smooth01 = clamp01;

export function stagesOf(s: LiveScene): Record<StageId, StageStatus> {
  const out = {} as Record<StageId, StageStatus>;
  const hasPkg = s.visible || s.stageIdx < 7 || s.resolved;
  STAGES.forEach((st, i) => {
    if (!hasPkg) out[st.id] = "pending";
    else if (s.stageIdx >= 7) out[st.id] = "done";
    else if (i < s.stageIdx) out[st.id] = "done";
    else if (i === s.stageIdx) out[st.id] = "active";
    else out[st.id] = "pending";
  });
  return out;
}

export function poseFromLiveScene(s: LiveScene): Pose {
  const rejected = s.validation !== null && !s.validation.ok;
  const ir0 = s.ir[0] ? 1 : smooth01(s.irT[0] / 1.2);
  const ir1 = s.ir[1] ? 1 : smooth01(s.irT[1] / 1.2);
  return {
    pkgIndex: pkgIndexOf(s),
    pkg: { x: s.x, y: s.y, z: s.z, rx: 0, visible: s.visible },
    waiting: { x: FEED.stagingX, y: PKG_Y, z: FEED.z },
    servo: [s.servo[0], s.servo[1], s.servo[2]],
    rfid: smooth01(s.rfidT / 0.9),
    ultrasonic: smooth01(s.usT / 0.8),
    ir: [ir0, ir1],
    countdown: s.countdown,
    validation: s.validation,
    identified: s.identified && s.visible,
    rejected,
    buzzer: s.buzzer,
    room: s.validation?.room ?? null,
    stages: stagesOf(s),
  };
}
