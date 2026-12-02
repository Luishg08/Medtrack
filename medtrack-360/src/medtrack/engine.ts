// Live simulation & backend-live holder: per-frame state lives here, outside React.
import { api, type Medication } from "@/lib/api";
import { BELT_SPEED } from "./layout";
import {
  applyDeviceEvent,
  applyLiveState,
  createLiveScene,
  poseFromLiveScene,
  stagesOf,
  stepLiveScene,
  type LiveScene,
} from "./live/scene";
import { connectLiveStream } from "./live/stream";
import type { LiveState } from "./live/types";
import {
  createSim,
  makePlan,
  poseAt,
  start,
  step,
  type Pose,
  type SimState,
} from "./sim/simulation";
import { useMedtrack, type EngineMode } from "./store";

interface Engine {
  mode: EngineMode;
  sim: SimState;
  live: LiveScene;
  pose: Pose;
  beltOffset: number;
  dhtFlash: number; // seconds since last DHT reading
  lastDhtN: number;
}

export const engine: Engine = {
  mode: "sim",
  sim: createSim(),
  live: createLiveScene(),
  pose: poseAt(createSim().plan, 0, false),
  beltOffset: 0,
  dhtFlash: 99,
  lastDhtN: -1,
};

let uiClock = 0;
let audio: AudioContext | null = null;
let stopStream: (() => void) | null = null;

function ensureAudio() {
  if (typeof window === "undefined") return null;
  if (!audio) {
    try {
      audio = new AudioContext();
    } catch {
      return null;
    }
  }
  if (audio.state === "suspended") void audio.resume();
  return audio;
}

function beep(kind: "alarm" | "detect" = "alarm") {
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (kind === "detect") {
      // Pitido corto de confirmación al detectar el medicamento por RFID
      osc.type = "sine";
      osc.frequency.value = 1480;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else {
      osc.type = "square";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    }
  } catch {
    // Audio is a nice-to-have; never break the simulation for it.
  }
}

function publishSim() {
  const { sim, pose } = engine;
  useMedtrack.getState().setSnapshot({
    status: sim.status,
    stages: pose.stages,
    events: sim.events.slice(-40),
    ir: [...pose.ir] as [number, number],
    countdown: pose.countdown,
    buzzer: pose.buzzer,
    validation: pose.validation,
    temp: pose.validation?.temp ?? null,
    room: pose.room,
    pkgIndex: pose.pkgIndex,
    rfidSeen: pose.identified,
    delivered: [...sim.delivered] as [number, number],
    rejected: sim.rejected,
    requested: sim.requested,
    dht: sim.dht,
    elapsed: sim.elapsed,
  });
}

function publishLive() {
  const { live, pose } = engine;
  useMedtrack.getState().setSnapshot({
    status: !live.enabled || live.paused ? "paused" : live.visible ? "running" : "idle",
    stages: stagesOf(live),
    events: [],
    ir: [...pose.ir] as [number, number],
    countdown: pose.countdown,
    buzzer: pose.buzzer,
    validation: live.validation,
    temp: live.temp ?? live.env?.temperature ?? null,
    room: live.room,
    pkgIndex: pose.pkgIndex,
    rfidSeen: live.identified,
    delivered: [...live.delivered] as [number, number],
    rejected: live.review,
    requested: null,
    dht: live.env
      ? { n: 0, temperature: live.env.temperature, humidity: live.env.humidity }
      : null,
    elapsed: 0,
  });
}

function publish() {
  if (engine.mode === "live") publishLive();
  else publishSim();
}

export function syncLiveCatalog(meds: Medication[]) {
  engine.live.catalog.clear();
  for (const m of meds) {
    const tag = m.rfidTag.trim().toUpperCase().replace(/\s+/g, " ");
    engine.live.catalog.set(tag, {
      name: m.name,
      room: m.room,
      targetTempC: m.targetTempC,
      tempToleranceC: m.tempToleranceC,
    });
  }
}

export function setEngineMode(next: EngineMode) {
  if (engine.mode === next) return;
  engine.mode = next;
  useMedtrack.getState().setMode(next);

  if (next === "live") {
    ensureAudio();
    engine.live = createLiveScene();
    engine.pose = poseFromLiveScene(engine.live);
    publishLive();

    // Cargar catálogo e estado inicial del backend
    void api<Medication[]>("/medications")
      .then((meds) => {
        if (Array.isArray(meds)) syncLiveCatalog(meds);
      })
      .catch(() => {});

    void api<LiveState>("/device/state")
      .then((ls) => {
        if (engine.mode !== "live") return;
        const fx = applyLiveState(engine.live, ls);
        if (fx.beep) beep(fx.beepKind ?? "alarm");
        useMedtrack.getState().setLiveState(ls);
        engine.pose = poseFromLiveScene(engine.live);
        publishLive();
      })
      .catch(() => {});

    stopStream?.();
    stopStream = connectLiveStream({
      onStatusChange: (status) => {
        useMedtrack.getState().setStreamStatus(status);
      },
      onState: (ls) => {
        if (engine.mode !== "live") return;
        const fx = applyLiveState(engine.live, ls);
        if (fx.beep) beep(fx.beepKind ?? "alarm");
        useMedtrack.getState().setLiveState(ls);
        engine.pose = poseFromLiveScene(engine.live);
        publishLive();
      },
      onDeviceEvent: (ev) => {
        if (engine.mode !== "live") return;
        const fx = applyDeviceEvent(engine.live, ev);
        if (fx.beep) beep(fx.beepKind ?? "alarm");
        const prev = useMedtrack.getState().liveState;
        const name = ev.event ?? ev.type ?? "EVENT";
        const entry = { at: ev.at ?? new Date().toISOString(), event: name, data: ev.data };
        useMedtrack.getState().setLiveState({
          ...prev,
          recentEvents: [...prev.recentEvents.slice(-29), entry],
        });
        engine.pose = poseFromLiveScene(engine.live);
        publishLive();
      },
      onSettings: (settings) => {
        if (engine.mode !== "live") return;
        const prev = useMedtrack.getState().liveState;
        const nextLs: LiveState = {
          ...prev,
          systemEnabled: settings.systemEnabled ?? prev.systemEnabled,
          telegramEnabled: settings.telegramEnabled ?? prev.telegramEnabled,
        };
        if (settings.systemEnabled !== undefined) {
          engine.live.enabled = settings.systemEnabled;
          engine.live.paused = !settings.systemEnabled;
        }
        useMedtrack.getState().setLiveState(nextLs);
        publishLive();
      },
    });
  } else {
    stopStream?.();
    stopStream = null;
    useMedtrack.getState().setStreamStatus("idle");
    engine.pose = poseAt(engine.sim.plan, engine.sim.t, engine.sim.status !== "idle", engine.sim.delivered);
    publishSim();
  }
}

export function tick(dt: number) {
  if (engine.mode === "live") {
    if (engine.live.enabled && !engine.live.paused) {
      engine.beltOffset += BELT_SPEED * dt;
    }
    const shouldBeep = stepLiveScene(engine.live, dt);
    if (shouldBeep) beep();
    engine.pose = poseFromLiveScene(engine.live);
    uiClock += dt;
    if (uiClock > 0.12) {
      uiClock = 0;
      publishLive();
    }
    return;
  }

  const { sim } = engine;
  if (sim.status === "paused") return;
  engine.beltOffset += BELT_SPEED * dt; // motor DC always on, belt never stops
  engine.dhtFlash += dt;
  const events = step(sim, dt);
  if (events.some((e) => e.alert === true)) beep("alarm");
  else if (events.some((e) => e.stage === "rfid")) beep("detect");
  if (sim.dht && sim.dht.n !== engine.lastDhtN) {
    engine.lastDhtN = sim.dht.n;
    engine.dhtFlash = 0;
  }
  engine.pose = poseAt(sim.plan, sim.t, sim.status !== "idle", sim.delivered);
  uiClock += dt;
  if (events.length || uiClock > 0.12) {
    uiClock = 0;
    publishSim();
  }
}

export const controls = {
  start() {
    ensureAudio();
    start(engine.sim);
    engine.pose = poseAt(engine.sim.plan, engine.sim.t, true, engine.sim.delivered);
    publish();
  },
  pause() {
    if (engine.sim.status === "running") engine.sim.status = "paused";
    publish();
  },
  resume() {
    if (engine.sim.status === "paused") engine.sim.status = "running";
    publish();
  },
  reset() {
    engine.sim = createSim();
    engine.pose = poseAt(engine.sim.plan, 0, false);
    engine.lastDhtN = -1;
    engine.dhtFlash = 99;
    publish();
  },
  /** Queue a medicine request. While idle it becomes the current package. */
  request(pkgIndex: number) {
    const sim = engine.sim;
    sim.requested = pkgIndex;
    if (sim.status === "idle") {
      ensureAudio();
      start(sim);
      sim.requested = null;
      sim.plan = makePlan(pkgIndex, sim.cycle, sim.dht?.temperature ?? 24, true);
      engine.pose = poseAt(sim.plan, 0, true, sim.delivered);
    }
    publish();
  },
  /** Cancel a queued or in-flight request; if in-flight before delivery, redirects to review box. */
  cancelRequest(pkgIndex?: number) {
    const sim = engine.sim;
    if (pkgIndex === undefined || sim.requested === pkgIndex) {
      sim.requested = null;
    }
    if (
      sim.status !== "idle" &&
      (pkgIndex === undefined || sim.plan.pkgIndex === pkgIndex) &&
      !sim.plan.unrequested
    ) {
      sim.plan.unrequested = true;
      sim.plan.validation = {
        ...sim.plan.validation,
        requestedOk: false,
        reason: "NOT_REQUESTED",
        ok: false,
        room: null,
      };
      sim.events.push({
        seq: ++sim.seq,
        time: sim.elapsed,
        stage: "validacion",
        message: "Solicitud cancelada → el paquete detectado por RFID se desvía a la caja de revisión",
        alert: true,
      });
      engine.pose = poseAt(sim.plan, sim.t, true, sim.delivered);
    }
    publish();
  },
  /** Simulate an unrequested package detected by RFID -> sent straight to the review box. */
  scanUnrequested(pkgIndex: number) {
    const sim = engine.sim;
    ensureAudio();
    if (sim.status === "idle") start(sim);
    sim.t = 0;
    sim.checked = false;
    sim.plan = makePlan(pkgIndex, sim.cycle, sim.dht?.temperature ?? 24, false);
    engine.pose = poseAt(sim.plan, 0, true, sim.delivered);
    publish();
  },
  /** Dev/testing helper: advance the simulation in fixed steps. */
  sim(seconds: number) {
    for (let i = 0; i < seconds * 30; i++) tick(1 / 30);
  },
};

if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as { __medtrack: unknown }).__medtrack = { engine, controls, setEngineMode };
}
