// MEDTRACK 360 demonstrative simulation. Pure TypeScript: no React, no three.js.
//
// Physical flow (matches the prototype v2 without weight sensor):
//   1. The package is placed on the identification station (off the belt).
//   2. RC522 reads the RFID tag -> the medicine record is looked up in the database.
//   3. The DHT11 sensor measures ambient temperature (°C) and relative humidity (%).
//   4. Temperature and active request status are compared with the medicine record.
//      - PASS: the record says which room it goes to.
//      - FAIL: the package is rejected and must end in the review box.
//   5. Servo 1 pushes the package onto the belt (the belt never stops).
//   6. HC-SR04 at the end of the belt detects the package and triggers servo 2/3
//      for the assigned room, where the IR sensor (ir1 / ir2) confirms delivery.
//      Rejected packages pass straight through into the review box; when HC-SR04
//      detects them (< 8 cm), a 4-second countdown starts before sounding the buzzer.
import {
  BELT,
  BELT_SPEED,
  BIN,
  CHUTE,
  DIVERT_Z,
  FEED,
  GATES_X,
  PKG,
  PKG_Y,
  REVIEW,
  US_X,
} from "../layout";
import { DHT_PERIOD, dhtReading, type DhtReading } from "./dht11";

export type StageId =
  | "rfid"
  | "temperatura"
  | "validacion"
  | "alimentacion"
  | "ultrasonico"
  | "clasificacion"
  | "entrega";
export type StageStatus = "pending" | "active" | "done";
export type Room = 1 | 2;
export type SimStatus = "idle" | "running" | "paused";

export const STAGES: { id: StageId; label: string; detail: string }[] = [
  {
    id: "rfid",
    label: "Identificación RFID",
    detail: "RC522 lee la etiqueta en la estación de alimentación",
  },
  {
    id: "temperatura",
    label: "Termometría DHT11",
    detail: "Mide temperatura y humedad relativa del lote",
  },
  {
    id: "validacion",
    label: "Validación clínica",
    detail: "Verifica solicitud activa y rango térmico en la BD",
  },
  { id: "alimentacion", label: "Alimentación", detail: "Servo 1 empuja el paquete hacia la banda" },
  { id: "ultrasonico", label: "Detección ultrasónica", detail: "HC-SR04 al final de la banda" },
  {
    id: "clasificacion",
    label: "Clasificación",
    detail: "Servo 2 / Servo 3 · el rechazo sigue recto",
  },
  {
    id: "entrega",
    label: "Confirmación IR / Buzzer",
    detail: "Sensores IR Hab. 1/2 o Cuenta regresiva 4 s → Buzzer en Revisión",
  },
];

// ---- medicine database ----------------------------------------------------

export interface MedicineRecord {
  id: string;
  name: string;
  tag: "card" | "keyfob";
  tagLabel: string;
  uid: string;
  room: Room;
  tempMin: number; // °C
  tempMax: number; // °C
  color: string;
  colorName: string;
}

export const PACKAGES: readonly MedicineRecord[] = [
  {
    id: "PKG-01",
    name: "Loratadina 45g",
    tag: "card",
    tagLabel: "Rojo · 45g",
    uid: "D6 90 16 9E",
    room: 1,
    tempMin: 20,
    tempMax: 28,
    color: "#dc2626",
    colorName: "Rojo",
  },
  {
    id: "PKG-02",
    name: "Amoxicilina 25g",
    tag: "keyfob",
    tagLabel: "Verde · 25g",
    uid: "F7 9B 2E 00",
    room: 2,
    tempMin: 20,
    tempMax: 28,
    color: "#16a34a",
    colorName: "Verde",
  },
  {
    id: "PKG-03",
    name: "Acetaminofen 15g",
    tag: "card",
    tagLabel: "Morado · 15g",
    uid: "06 D6 F0 06",
    room: 1,
    tempMin: 20,
    tempMax: 28,
    color: "#7c3aed",
    colorName: "Morado",
  },
  {
    id: "PKG-04",
    name: "Ibuprofeno 35g",
    tag: "keyfob",
    tagLabel: "Rojo · 35g",
    uid: "FF 62 10 28",
    room: 2,
    tempMin: 20,
    tempMax: 28,
    color: "#dc2626",
    colorName: "Rojo",
  },
];

// Deterministic temperature override on cycle 2 / 5 so the reject path (4s countdown + Buzzer)
// is visible during the continuous demo.
const DEMO_CYCLE_TEMPS: readonly (number | null)[] = [null, null, 31, null, null, 31];

export const packageFor = (pkgIndex: number): MedicineRecord =>
  PACKAGES[pkgIndex % PACKAGES.length] ?? (PACKAGES[0] as MedicineRecord);

/** The room is decided by the database record of the RFID tag. */
export const roomForTag = (tag: MedicineRecord["tag"]): Room => (tag === "card" ? 1 : 2);

export interface Validation {
  tempOk: boolean;
  requestedOk?: boolean;
  reason?: string | null;
  ok: boolean;
  room: Room | null;
  temp: number;
}

export function validate(pkgIndex: number, temp: number, requested = true): Validation {
  const pkg = packageFor(pkgIndex);
  const tempOk = temp >= pkg.tempMin && temp <= pkg.tempMax;
  const requestedOk = requested;
  const ok = requestedOk && tempOk;
  const reason = !requestedOk ? "NOT_REQUESTED" : !tempOk ? "TEMP_OUT_OF_RANGE" : null;
  return { tempOk, requestedOk, reason, ok, room: ok ? pkg.room : null, temp };
}

// ---- timeline -------------------------------------------------------------

const D_PLACE = 0.7; // package slides onto the identification station
const D_RFID = 0.25;
const D_TEMP = 0.8;
const D_CHECK = 0.35;
const D_PUSH = 1.1;
const D_DIVERT = 0.9;
const D_SLIDE = 1.1;
const D_FALL = 0.8;
const D_COUNTDOWN = 4.0; // 4-second countdown after HC-SR04 detects a rejected package
const D_SETTLE = 0.7;
const WINDOW = 0.45; // sensor activity half-window (s)

export interface CyclePlan {
  pkgIndex: number;
  validation: Validation;
  unrequested?: boolean;
}

export function makePlan(pkgIndex: number, cycle: number, temp: number, requested = true): CyclePlan {
  const demoOverride = DEMO_CYCLE_TEMPS[cycle % DEMO_CYCLE_TEMPS.length];
  const effectiveTemp =
    demoOverride !== null && demoOverride !== undefined && temp >= 20 && temp <= 28
      ? demoOverride
      : temp;
  return {
    pkgIndex,
    validation: validate(pkgIndex, effectiveTemp, requested),
    unrequested: !requested,
  };
}

export interface Timeline {
  placeEnd: number;
  rfidAt: number;
  tempStart: number;
  tempEnd: number;
  checkAt: number;
  pushStart: number;
  pushEnd: number;
  usAt: number;
  gateX: number | null;
  divertStart: number | null;
  divertEnd: number | null;
  slideEnd: number | null;
  fallStart: number;
  fallEnd: number;
  end: number;
  room: Room | null;
  approved: boolean;
}

export function timeline(plan: CyclePlan): Timeline {
  const approved = plan.validation.ok;
  const room = plan.validation.room;
  const placeEnd = D_PLACE;
  const rfidAt = placeEnd + D_RFID;
  const tempStart = placeEnd + D_RFID + 0.15;
  const tempEnd = tempStart + D_TEMP;
  const checkAt = tempEnd + 0.05;
  const pushStart = checkAt + D_CHECK;
  const pushEnd = pushStart + D_PUSH;
  const usAt = pushEnd + (US_X - FEED.x) / BELT_SPEED;
  const gateX = approved && room !== null ? (GATES_X[room - 1] ?? null) : null;
  const divertStart = gateX !== null ? pushEnd + (gateX - FEED.x) / BELT_SPEED : null;
  const divertEnd = divertStart !== null ? divertStart + D_DIVERT : null;
  const slideEnd = divertEnd !== null ? divertEnd + D_SLIDE : null;
  const fallStart = pushEnd + (BELT.xMax - FEED.x) / BELT_SPEED;
  const fallEnd = fallStart + D_FALL;
  const end =
    slideEnd !== null
      ? slideEnd + D_SETTLE
      : Math.max(fallEnd, usAt + D_COUNTDOWN + 0.9) + D_SETTLE;
  return {
    placeEnd,
    rfidAt,
    tempStart,
    tempEnd,
    checkAt,
    pushStart,
    pushEnd,
    usAt,
    gateX,
    divertStart,
    divertEnd,
    slideEnd,
    fallStart,
    fallEnd,
    end,
    room,
    approved,
  };
}

// ---- pose -----------------------------------------------------------------

export interface Pose {
  pkgIndex: number;
  pkg: { x: number; y: number; z: number; rx: number; visible: boolean };
  waiting: { x: number; y: number; z: number };
  servo: [number, number, number]; // activation 0..1
  rfid: number;
  ultrasonic: number;
  ir: [number, number]; // activation 0..1 of IR sensors in Room 1 and Room 2 boxes
  countdown: number; // remaining seconds (0..4) of review countdown before buzzer
  validation: Validation | null;
  identified: boolean;
  rejected: boolean;
  buzzer: number;
  room: Room | null;
  stages: Record<StageId, StageStatus>;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pulse = (t: number, at: number, window = WINDOW) => clamp01(1 - Math.abs(t - at) / window);
/** Up then back down over [start, start+up+hold+down]. */
const swing = (t: number, start: number, up: number, hold: number, down: number) => {
  if (t < start) return 0;
  if (t < start + up) return smooth((t - start) / up);
  if (t < start + up + hold) return 1;
  return 1 - smooth((t - start - up - hold) / down);
};

const SLOPE = Math.atan2(CHUTE.yStart - CHUTE.yEnd, CHUTE.zEnd - CHUTE.zStart);
const BIN_Z = (BIN.zMin + BIN.zMax) / 2;

export function poseAt(
  plan: CyclePlan,
  t: number,
  active: boolean,
  stack: readonly [number, number] = [0, 0],
): Pose {
  const tl = timeline(plan);
  const pkgIndex = plan.pkgIndex;
  const room = plan.validation.room;
  const stackIndex = (room ?? 1) - 1;
  const landY = BIN.floor + PKG.ly / 2 + Math.min(stack[stackIndex] ?? 0, 1) * PKG.ly;
  const reviewY = REVIEW.floor + PKG.ly / 2;
  let x: number = FEED.stagingX;
  let y: number = PKG_Y;
  let z: number = FEED.z;
  let rx = 0;

  if (active && t < tl.placeEnd) {
    x = lerp(FEED.stagingX, FEED.x, smooth(t / D_PLACE));
  } else if (active && t < tl.pushStart) {
    x = FEED.x;
    z = FEED.z;
  } else if (active && t < tl.pushEnd) {
    x = FEED.x;
    z = lerp(FEED.z, 0, smooth((t - tl.pushStart) / D_PUSH));
  } else if (
    active &&
    plan.validation.ok &&
    tl.divertStart !== null &&
    tl.divertEnd !== null &&
    tl.slideEnd !== null
  ) {
    if (t < tl.divertStart) {
      x = FEED.x + (t - tl.pushEnd) * BELT_SPEED;
      z = 0;
    } else if (t < tl.divertEnd) {
      x = tl.gateX ?? FEED.x;
      z = lerp(0, DIVERT_Z, smooth((t - tl.divertStart) / D_DIVERT));
    } else if (t < tl.slideEnd) {
      const k = (t - tl.divertEnd) / D_SLIDE;
      x = tl.gateX ?? FEED.x;
      z = lerp(DIVERT_Z, BIN_Z, smooth(k));
      y = lerp(PKG_Y, landY, smooth(k));
      rx = SLOPE * Math.sin(Math.PI * clamp01(k));
    } else {
      x = tl.gateX ?? FEED.x;
      z = BIN_Z;
      y = landY;
    }
  } else if (active) {
    // Rejected: the belt keeps running and the package goes straight to the end.
    if (t < tl.fallStart) {
      x = FEED.x + (t - tl.pushEnd) * BELT_SPEED;
      z = 0;
    } else if (t < tl.fallEnd) {
      const k = clamp01((t - tl.fallStart) / D_FALL);
      x = lerp(BELT.xMax, REVIEW.x, smooth(k));
      y = lerp(PKG_Y, reviewY, k * k);
      z = lerp(0, REVIEW.z, smooth(k));
      rx = -0.9 * Math.sin(Math.PI * k);
    } else {
      x = REVIEW.x;
      y = reviewY;
      z = REVIEW.z;
    }
  }

  const servo1 = active ? swing(t, tl.pushStart, D_PUSH, 0.1, 0.8) : 0;
  const gate =
    active && plan.validation.ok && tl.divertStart !== null
      ? swing(t, tl.divertStart - 0.15, D_DIVERT, 0.2, 0.8)
      : 0;
  const servo: [number, number, number] = [servo1, room === 1 ? gate : 0, room === 2 ? gate : 0];

  const ends: [StageId, number][] = [
    ["rfid", tl.rfidAt + WINDOW],
    ["temperatura", tl.tempEnd],
    ["validacion", tl.checkAt + 0.2],
    ["alimentacion", tl.pushEnd],
    ["ultrasonico", tl.usAt + WINDOW],
    ["clasificacion", plan.validation.ok && tl.divertEnd !== null ? tl.divertEnd : tl.fallStart],
    ["entrega", tl.end],
  ];
  const stages = {} as Record<StageId, StageStatus>;
  let found = false;
  for (const [id, end] of ends) {
    if (!active) stages[id] = "pending";
    else if (found) stages[id] = "pending";
    else if (t < end) {
      stages[id] = "active";
      found = true;
    } else stages[id] = "done";
  }

  const validation = active && t >= tl.checkAt ? plan.validation : null;
  const rejected = validation !== null && !validation.ok;

  // IR sensors trigger when package lands in Room 1 or Room 2 box
  const irPulse =
    active && plan.validation.ok && tl.slideEnd !== null && t >= tl.slideEnd - 0.15
      ? pulse(t, tl.slideEnd, 0.85)
      : 0;
  const ir: [number, number] = [room === 1 ? irPulse : 0, room === 2 ? irPulse : 0];

  // Rejected packages: 4-second countdown starts when HC-SR04 detects the package (usAt), then buzzer sounds
  const countdown =
    active && rejected && t >= tl.usAt && t < tl.usAt + D_COUNTDOWN
      ? Math.max(0, tl.usAt + D_COUNTDOWN - t)
      : 0;
  const buzzer =
    active && rejected && t >= tl.usAt + D_COUNTDOWN - 0.05
      ? pulse(t, tl.usAt + D_COUNTDOWN + 0.35, 0.9)
      : 0;

  return {
    pkgIndex,
    pkg: { x, y, z, rx, visible: true },
    waiting: { x: FEED.stagingX, y: PKG_Y, z: FEED.z },
    servo,
    rfid: active ? pulse(t, tl.rfidAt) : 0,
    ultrasonic: active ? pulse(t, tl.usAt) : 0,
    ir,
    countdown,
    validation,
    identified: active && t >= tl.rfidAt,
    rejected,
    buzzer,
    room: validation?.room ?? null,
    stages,
  };
}

// ---- events ---------------------------------------------------------------

export interface SimEvent {
  seq: number;
  time: number; // seconds since start
  stage: StageId | "sistema" | "ambiente";
  message: string;
  alert?: boolean;
}

interface Mark {
  t: number;
  stage: SimEvent["stage"];
  message: string;
  alert?: boolean;
}

const roomName = (r: Room) => `HABITACIÓN 0${r}`;

export function marksFor(plan: CyclePlan): Mark[] {
  const tl = timeline(plan);
  const pkg = packageFor(plan.pkgIndex);
  const tagWord = pkg.tag === "card" ? "tarjeta" : "llavero";
  const room = plan.validation.room;
  const marks: Mark[] = [
    {
      t: 0.001,
      stage: "alimentacion",
      message: `${pkg.id} colocado en la estación de identificación`,
    },
    {
      t: tl.rfidAt,
      stage: "rfid",
      message: `RC522 leyó ${tagWord} UID ${pkg.uid} → ${pkg.id} · ${pkg.name}`,
    },
    {
      t: tl.tempStart,
      stage: "temperatura",
      message: "Sensor DHT11 midiendo temperatura del paquete en estación",
    },
    {
      t: tl.tempEnd,
      stage: "temperatura",
      message: `DHT11: ${plan.validation.temp} °C (rango objetivo ${pkg.tempMin}–${pkg.tempMax} °C)`,
    },
    { t: tl.pushStart, stage: "alimentacion", message: "Servo 1 empuja el paquete hacia la banda" },
    {
      t: tl.usAt,
      stage: "ultrasonico",
      message: plan.validation.ok
        ? `HC-SR04 detectó presencia (< 8 cm) → Servo ${(room ?? 1) + 1} accionado`
        : "HC-SR04 detectó paquete rechazado (< 8 cm) → inicia cuenta regresiva de 4 s",
    },
  ];
  if (plan.validation.ok && room !== null && tl.divertStart !== null && tl.slideEnd !== null) {
    marks.push({
      t: tl.divertStart,
      stage: "clasificacion",
      message: `Servo ${room + 1} desvía el paquete hacia ${roomName(room)}`,
    });
    marks.push({
      t: tl.slideEnd,
      stage: "entrega",
      message: `Sensor IR Hab. 0${room} (GPIO ${room === 1 ? 34 : 35}) confirmó entrega de ${pkg.id} en ${roomName(room)}`,
    });
  } else {
    marks.push({
      t: tl.fallStart,
      stage: "clasificacion",
      message: "Paquete rechazado: cae al final de la banda en la caja de revisión",
    });
    marks.push({
      t: tl.usAt + D_COUNTDOWN,
      stage: "entrega",
      message: "Cuenta regresiva (4 s) finalizada en caja de revisión → Buzzer activado",
      alert: true,
    });
  }
  return marks;
}

// ---- state machine --------------------------------------------------------

export interface SimState {
  status: SimStatus;
  cycle: number;
  t: number;
  elapsed: number;
  delivered: [number, number];
  rejected: number;
  reviewPkg: number;
  dht: DhtReading | null;
  dhtClock: number;
  dhtCount: number;
  seq: number;
  events: SimEvent[];
  plan: CyclePlan;
  requested: number | null;
  checked: boolean;
}

export const MAX_EVENTS = 80;

export function createSim(): SimState {
  return {
    status: "idle",
    cycle: 0,
    t: 0,
    elapsed: 0,
    delivered: [0, 0],
    rejected: 0,
    reviewPkg: 0,
    dht: null,
    dhtClock: 0,
    dhtCount: 0,
    seq: 0,
    events: [],
    plan: makePlan(0, 0, 24),
    requested: null,
    checked: false,
  };
}

function push(
  s: SimState,
  stage: SimEvent["stage"],
  message: string,
  out: SimEvent[],
  alert = false,
) {
  const ev: SimEvent = alert
    ? { seq: ++s.seq, time: s.elapsed, stage, message, alert: true }
    : { seq: ++s.seq, time: s.elapsed, stage, message };
  s.events.push(ev);
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
  out.push(ev);
}

function readDht(s: SimState, out: SimEvent[], log: boolean) {
  s.dht = dhtReading(s.dhtCount++);
  if (log) {
    push(
      s,
      "ambiente",
      `DHT11: ${s.dht.temperature} °C · ${s.dht.humidity} %HR (demostrativo)`,
      out,
    );
  }
}

function applyCheck(s: SimState, out: SimEvent[]) {
  const plan = s.plan;
  const requested = !plan.unrequested;
  const demoOverride = DEMO_CYCLE_TEMPS[s.cycle % DEMO_CYCLE_TEMPS.length];
  const baseTemp = s.dht?.temperature ?? plan.validation.temp;
  const temp = demoOverride ?? baseTemp;
  plan.validation = validate(plan.pkgIndex, temp, requested);
  const pkg = packageFor(plan.pkgIndex);
  const v = plan.validation;
  if (!requested) {
    push(
      s,
      "validacion",
      `Validación RFID: ${pkg.id} (${pkg.name}) NO ESTÁ SOLICITADO → desvío obligatorio a caja de revisión`,
      out,
      true,
    );
  } else {
    push(
      s,
      "validacion",
      `Validación térmica: temperatura ${v.tempOk ? "OK" : "FUERA DE RANGO"} (${temp} °C, rango ${pkg.tempMin}–${pkg.tempMax} °C)`,
      out,
      !v.tempOk,
    );
  }
  push(
    s,
    "validacion",
    v.ok
      ? `BD: ${pkg.id} → ${roomName(pkg.room)}`
      : !requested
        ? `BD: ${pkg.id} sin solicitud activa → caja de revisión`
        : `BD: ${pkg.id} fuera de rango térmico → caja de revisión`,
    out,
  );
}

function nextPkgIndex(s: SimState): number {
  const requested = s.requested;
  s.requested = null;
  return requested ?? s.cycle % PACKAGES.length;
}

function finishCycle(s: SimState, out: SimEvent[]) {
  const plan = s.plan;
  const v = plan.validation;
  if (v.ok && v.room !== null) {
    s.delivered[v.room - 1] = (s.delivered[v.room - 1] ?? 0) + 1;
  } else {
    s.rejected += 1;
    s.reviewPkg = plan.pkgIndex;
  }
  s.cycle += 1;
  s.t = 0;
  s.checked = false;
  s.plan = makePlan(nextPkgIndex(s), s.cycle, s.dht?.temperature ?? 24);
  if (s.dht)
    push(
      s,
      "ambiente",
      `DHT11: ${s.dht.temperature} °C · ${s.dht.humidity} %HR (demostrativo)`,
      out,
    );
}

export function start(s: SimState): SimEvent[] {
  const out: SimEvent[] = [];
  if (s.status !== "idle") return out;
  s.status = "running";
  push(
    s,
    "sistema",
    "Simulación iniciada · banda en marcha continua (motor DC sin control de velocidad)",
    out,
  );
  readDht(s, out, true);
  s.plan = makePlan(s.plan.pkgIndex, s.cycle, s.dht?.temperature ?? 24);
  return out;
}

export function step(s: SimState, dt: number): SimEvent[] {
  const out: SimEvent[] = [];
  if (s.status !== "running" || dt <= 0) return out;
  let remaining = dt;
  let guard = 0;
  while (remaining > 1e-9 && guard++ < 10000) {
    const tl = timeline(s.plan);
    if (s.t >= tl.end - 1e-9) {
      finishCycle(s, out);
      continue;
    }
    let stop = tl.end;
    if (!s.checked && tl.checkAt > s.t + 1e-9) stop = Math.min(stop, tl.checkAt);
    const slice = Math.min(remaining, stop - s.t);
    if (slice <= 1e-9) {
      if (!s.checked) {
        s.checked = true;
        applyCheck(s, out);
      }
      continue;
    }
    const t0 = s.t;
    const t1 = s.t + slice;
    s.elapsed += slice;
    s.t = t1;
    s.dhtClock += slice;
    for (const m of marksFor(s.plan)) {
      if (m.t > t0 && m.t <= t1) push(s, m.stage, m.message, out, m.alert === true);
    }
    while (s.dhtClock >= DHT_PERIOD) {
      s.dhtClock -= DHT_PERIOD;
      readDht(s, out, false);
    }
    if (!s.checked && t1 >= tl.checkAt - 1e-9) {
      s.checked = true;
      applyCheck(s, out);
    }
    remaining -= slice;
  }
  return out;
}
