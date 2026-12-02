import { Link } from "@tanstack/react-router";
import { ArrowRight, Droplets, PackageCheck, Thermometer } from "lucide-react";
import { cn } from "@/lib/utils";
import { controls } from "../engine";
import { EVENT_LABEL } from "../live/types";
import { DHT_HUM_RANGE, DHT_TEMP_RANGE } from "../sim/dht11";
import { packageFor, PACKAGES, STAGES, type SimEvent } from "../sim/simulation";
import { useMedtrack } from "../store";

const STATUS_TEXT = { pending: "Pendiente", active: "En curso", done: "Listo" } as const;

export function FlowPanel() {
  const stages = useMedtrack((s) => s.snapshot.stages);
  return (
    <section className="panel animate-panel-enter p-4">
      <h2 className="panel-title">Secuencia operativa</h2>
      <ol className="mt-3 space-y-1.5">
        {STAGES.map((st, i) => {
          const s = stages[st.id];
          return (
            <li
              key={st.id}
              className={cn(
                "flex items-center gap-3 rounded-[14px] border px-3 py-2 transition-[background-color,border-color] duration-200 ease-[var(--ease-out)]",
                s === "active" && "border-[#0A84FF]/45 bg-[#0A84FF]/15",
                s === "done" && "border-[#30D158]/30 bg-[#30D158]/10",
                s === "pending" && "border-[#F5F5F7]/10 bg-[#F5F5F7]/5",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold tabular-nums transition-colors duration-200 ease-[var(--ease-out)]",
                  s === "active" && "bg-[#0A84FF] text-[#F5F5F7]",
                  s === "done" && "bg-[#30D158]/25 text-[#30D158]",
                  s === "pending" && "bg-[#F5F5F7]/10 text-[#F5F5F7]/55",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium leading-tight text-[#F5F5F7]">{st.label}</p>
                <p className="truncate text-[0.7rem] text-[#F5F5F7]/55">{st.detail}</p>
              </div>
              <span
                className={cn(
                  "font-mono text-[0.68rem] font-medium",
                  s === "active"
                    ? "text-[#0A84FF]"
                    : s === "done"
                      ? "text-[#30D158]"
                      : "text-[#F5F5F7]/45",
                )}
              >
                {STATUS_TEXT[s]}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Tile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-md border border-border/70 bg-secondary/35 p-2.5">
      <p className="font-mono text-[0.68rem] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 truncate font-mono text-sm font-semibold tabular-nums",
          tone ?? "text-foreground",
        )}
      >
        {value}
      </p>
      {hint && <p className="truncate text-[0.68rem] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function EnvironmentIndicator() {
  const mode = useMedtrack((s) => s.mode);
  const dht = useMedtrack((s) => s.snapshot.dht);
  const liveDevice = useMedtrack((s) => s.liveState.device);
  const t = mode === "live" ? liveDevice.tempC : (dht?.temperature ?? null);
  const h = mode === "live" ? liveDevice.humidity : (dht?.humidity ?? null);
  const hasReading = mode === "live" ? liveDevice.tempC !== 0 || liveDevice.humidity !== 0 : Boolean(dht);
  const tScale = t === null ? 0 : Math.max(0, Math.min(1, t / 50));
  const R = 26;
  const circ = 2 * Math.PI * R;
  const hFrac = h === null ? 0 : Math.max(0, Math.min(1, h / 100));
  return (
    <div className="rounded-md border border-border/70 bg-secondary/35 p-3">
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-medium text-muted-foreground">
          Ambiente clínico · DHT11
        </p>
        <span
          className={cn(
            "size-2 rounded-full",
            hasReading ? "bg-success animate-pulse-dot" : "bg-muted-foreground",
          )}
        />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="flex items-center gap-3">
          <div className="relative h-14 w-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="absolute inset-0 origin-bottom rounded-full bg-temperature transition-transform duration-250 ease-[var(--ease-out)]"
              style={{ transform: `scaleY(${tScale})` }}
            />
          </div>
          <div>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Thermometer className="size-3.5 text-temperature" /> Temperatura
            </p>
            <p
              className="font-mono text-xl font-semibold tabular-nums text-temperature"
              aria-label="Temperatura"
            >
              {t === null ? "--" : t.toFixed(1)}
              <span className="text-xs"> °C</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 64 64" className="size-14 -rotate-90" aria-hidden>
            <circle cx="32" cy="32" r={R} className="fill-none stroke-muted" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r={R}
              className="fill-none stroke-humidity transition-[stroke-dasharray] duration-250 ease-[var(--ease-out)]"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${circ * hFrac} ${circ}`}
            />
          </svg>
          <div>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Droplets className="size-3.5 text-humidity" /> Humedad
            </p>
            <p
              className="font-mono text-xl font-semibold tabular-nums text-humidity"
              aria-label="Humedad relativa"
            >
              {h === null ? "--" : h.toFixed(0)}
              <span className="text-xs"> %HR</span>
            </p>
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-[0.68rem] leading-snug text-muted-foreground">
        {mode === "live"
          ? "Telemetría ambiental recibida desde el ESP32 vía backend."
          : dht
            ? `Rango operativo simulado: ${DHT_TEMP_RANGE[0]}–${DHT_TEMP_RANGE[1]} °C y ${DHT_HUM_RANGE[0]}–${DHT_HUM_RANGE[1]} %HR.`
            : "Inicia el ciclo para recibir telemetría ambiental en tiempo real."}
      </p>
    </div>
  );
}

export function MonitorPanel() {
  const mode = useMedtrack((s) => s.mode);
  const liveState = useMedtrack((s) => s.liveState);
  const snap = useMedtrack((s) => s.snapshot);
  const active = snap.status !== "idle";
  const pkg = packageFor(snap.pkgIndex);
  const v = snap.validation;
  const cp = liveState.currentPackage;

  const pkgValue = mode === "live" ? (cp?.medication ?? (cp ? "Desconocido" : "--")) : active ? pkg.id : "--";
  const pkgHint = mode === "live" ? (cp ? `Solicitud #${cp.requestId ?? "—"}` : "Sin paquete en estación") : active ? pkg.name : "Sin actividad";
  const rfidValue = mode === "live" ? (cp?.tag ?? liveState.device.tag ?? "--") : active && snap.rfidSeen ? pkg.uid : "--";
  const rfidHint = mode === "live" ? (cp?.tag ? "Leído por RC522" : "Esperando lectura") : active && snap.rfidSeen ? pkg.tagLabel : "Esperando lectura";
  const tempVal = mode === "live" ? (cp?.tempC ?? liveState.device.tempC) : snap.temp;

  const ir1On = mode === "live" ? Boolean(liveState.device.ir?.[0] || (cp?.irConfirmed && cp?.room === 1)) : snap.ir[0] > 0.1;
  const ir2On = mode === "live" ? Boolean(liveState.device.ir?.[1] || (cp?.irConfirmed && cp?.room === 2)) : snap.ir[1] > 0.1;
  const countdownSec =
    mode === "live"
      ? Math.max((liveState.device.countdownMs ?? 0) / 1000, snap.countdown)
      : snap.countdown;
  const buzzerOn = mode === "live" ? Boolean(liveState.device.buzzer) : snap.buzzer > 0.1;
  const irRevValue = buzzerOn
    ? "Revisión · BUZZER"
    : countdownSec > 0.05
      ? `Cuenta 4s · ${Math.ceil(countdownSec)} s`
      : ir1On
        ? "IR Hab. 01 · OK"
        : ir2On
          ? "IR Hab. 02 · OK"
          : "En espera";
  const irRevTone =
    buzzerOn || countdownSec > 0.05
      ? "text-destructive"
      : ir1On || ir2On
        ? "text-success"
        : "text-foreground";
  const irRevHint = buzzerOn
    ? "GPIO 16 → Buzzer activo"
    : countdownSec > 0.05
      ? "HC-SR04 (< 8 cm) → 4 s para Buzzer"
      : ir1On
        ? "GPIO 34 confirmó entrega"
        : ir2On
          ? "GPIO 35 confirmó entrega"
          : "IR Hab. 01/02 · Cuenta 4 s Revisión";

  const roomTone =
    snap.room === 1 ? "text-room-1" : snap.room === 2 ? "text-room-2" : "text-foreground";
  const resultTone = v === null ? "text-foreground" : v.ok ? "text-success" : "text-destructive";
  return (
    <section className="panel animate-panel-enter p-4">
      <h2 className="panel-title">Telemetría de sensores</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Tile label="Paquete" value={pkgValue} hint={pkgHint} />
        <Tile label="Lectura RFID" value={rfidValue} hint={rfidHint} />
        <Tile
          label="IR Hab. 01/02 · Revisión"
          value={irRevValue}
          tone={irRevTone}
          hint={irRevHint}
        />
        <Tile
          label="Termometría"
          value={tempVal === null ? "--" : `${tempVal.toFixed(1)} °C`}
          hint={mode === "live" ? "Sensor DHT11" : `Rango ${pkg.tempMin}–${pkg.tempMax} °C`}
        />
        <Tile
          label="Validación"
          value={
            v === null
              ? "--"
              : v.ok
                ? "Aprobado"
                : v.reason === "NOT_REQUESTED" || cp?.reason === "NOT_REQUESTED"
                  ? "No solicitado"
                  : "Rechazado"
          }
          tone={resultTone}
          hint={
            v === null
              ? "Pendiente de lectura"
              : v.ok
                ? "Solicitud y temp. OK"
                : v.reason === "NOT_REQUESTED" || cp?.reason === "NOT_REQUESTED"
                  ? "Sin pedido activo → Revisión"
                  : "Temperatura fuera de rango"
          }
        />
        <Tile
          label="Vía asignada"
          value={snap.room ? `Habitación 0${snap.room}` : v && !v.ok ? "Revisión" : "--"}
          tone={v && !v.ok ? "text-destructive" : roomTone}
          hint={
            snap.room
              ? `Compuerta Servo ${snap.room + 1}`
              : v && !v.ok
                ? "Fin de banda → Cuenta 4 s + Buzzer"
                : "Por decidir"
          }
        />
      </div>
      <div className="mt-2">
        <EnvironmentIndicator />
      </div>
    </section>
  );
}

export function TraceabilityPanel() {
  const mode = useMedtrack((s) => s.mode);
  const cp = useMedtrack((s) => s.liveState.currentPackage);
  const snap = useMedtrack((s) => s.snapshot);
  const select = useMedtrack((s) => s.select);
  const pkg = packageFor(snap.pkgIndex);
  const active = snap.status !== "idle";
  const stage = STAGES.find((s) => snap.stages[s.id] === "active");
  const done = STAGES.filter((s) => snap.stages[s.id] === "done").length;
  const v = snap.validation;
  const scaleX = Math.max(0, Math.min(1, done / STAGES.length));
  const tone = v === null ? "text-muted-foreground" : v.ok ? "text-success" : "text-destructive";
  return (
    <section className="panel animate-panel-enter p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="panel-title">Trazabilidad del lote</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Sincronizado con la pantalla al fondo de la banda
          </p>
        </div>
        <button
          onClick={() => select("pantalla", true)}
          className="interactive-row rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[0.68rem] font-medium text-accent hover:border-accent"
        >
          Ver pantalla 3D
        </button>
      </div>
      <div className="mt-3 rounded-md border border-border/70 bg-secondary/40 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-mono text-sm font-semibold tabular-nums">
              {mode === "live"
                ? cp
                  ? (cp.medication ?? "Paquete en estación")
                  : "Sin paquete en proceso"
                : active
                  ? `${pkg.id} · ${pkg.name}`
                  : "Sin paquete en proceso"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {mode === "live"
                ? cp
                  ? `Tag ${cp.tag}`
                  : "Esperando lectura RFID del backend"
                : active
                  ? `Tag ${pkg.uid} (${pkg.tagLabel})`
                  : "Inicia o solicita un medicamento"}
            </p>
          </div>
          <span className={cn("shrink-0 font-mono text-xs font-semibold", tone)}>
            {v === null ? "En verificación" : v.ok ? "Aprobado" : "Rechazado"}
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full w-full origin-left transition-[transform,background-color] duration-250 ease-[var(--ease-out)]",
              v && !v.ok ? "bg-destructive" : "bg-accent",
            )}
            style={{ transform: `scaleX(${scaleX})` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-muted-foreground">
            {stage ? `Etapa: ${stage.label}` : done === STAGES.length || active ? "Ciclo completado" : "En espera"}
          </span>
          <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
            {done}/{STAGES.length}
          </span>
        </div>
      </div>
      <dl className="mt-2.5 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-md border border-border/70 bg-secondary/25 p-2.5">
          <dt className="font-mono text-[0.68rem] text-muted-foreground">Sensores IR / Revisión</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
            {snap.buzzer > 0.1
              ? "Revisión · Buzzer"
              : snap.countdown > 0.05
                ? `Cuenta 4s (${Math.ceil(snap.countdown)}s)`
                : snap.ir[0] > 0.1
                  ? "IR Hab. 01 OK"
                  : snap.ir[1] > 0.1
                    ? "IR Hab. 02 OK"
                    : "En espera"}
          </dd>
          <dd className="text-[0.68rem] text-muted-foreground">
            {snap.buzzer > 0.1
              ? "Buzzer activado (GPIO 16)"
              : snap.countdown > 0.05
                ? "HC-SR04 (< 8 cm) → 4 s"
                : "Confirmación IR (GPIO 34/35)"}
          </dd>
        </div>
        <div className="rounded-md border border-border/70 bg-secondary/25 p-2.5">
          <dt className="font-mono text-[0.68rem] text-muted-foreground">Temperatura</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
            {snap.temp === null ? "--" : `${snap.temp} °C`}
          </dd>
          <dd className="text-[0.68rem] text-muted-foreground">
            {mode === "live" ? "Sensor DHT11" : `Límite ${pkg.tempMin}–${pkg.tempMax} °C`}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function OrderPanel() {
  const mode = useMedtrack((s) => s.mode);
  const requested = useMedtrack((s) => s.snapshot.requested);
  const pkgIndex = useMedtrack((s) => s.snapshot.pkgIndex);
  const status = useMedtrack((s) => s.snapshot.status);

  if (mode === "live") {
    return (
      <section className="panel animate-panel-enter p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="panel-title">Despacho de pedidos</h2>
          <PackageCheck className="size-4 text-accent" />
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          En modo EN VIVO las solicitudes de medicamentos se gestionan desde el catálogo hospitalario y el backend.
        </p>
        <Link
          to="/solicitudes"
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-md border border-accent/40 bg-accent/15 px-3 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/25"
        >
          Ir a Solicitudes
          <ArrowRight className="size-3.5" />
        </Link>
      </section>
    );
  }

  return (
    <section className="panel animate-panel-enter p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Despacho de pedidos</h2>
        <PackageCheck className="size-4 text-accent" />
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Programa el próximo lote que ingresará a la estación RFID.
      </p>
      <div className="mt-3 space-y-2">
        {PACKAGES.map((p, i) => {
          const queued = requested === i;
          const current = status !== "idle" && pkgIndex === i;
          return (
            <div
              key={p.id}
              className={cn(
                "flex w-full flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-left",
                queued
                  ? "border-success/60 bg-success/12"
                  : "border-border/75 bg-secondary/35",
              )}
            >
              <button
                type="button"
                onClick={() => controls.request(i)}
                className="min-w-[8rem] flex-1 text-left"
              >
                <span className="block truncate text-xs font-semibold text-foreground">
                  {p.name}
                </span>
                <span className="block truncate font-mono text-[0.7rem] tabular-nums text-muted-foreground">
                  {p.id} · Habitación 0{p.room} · {p.tempMin}–{p.tempMax} °C
                </span>
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => controls.request(i)}
                  className={cn(
                    "rounded px-2 py-0.5 font-mono text-[0.68rem] font-semibold",
                    queued
                      ? "bg-success/20 text-success"
                      : current
                        ? "bg-warning/20 text-warning"
                        : "bg-accent/15 text-accent hover:bg-accent/25",
                  )}
                >
                  {queued ? "En cola" : current ? "En banda" : "Solicitar"}
                </button>
                {(queued || current) && (
                  <button
                    type="button"
                    onClick={() => controls.cancelRequest(i)}
                    className="rounded border border-destructive/40 bg-destructive/15 px-2 py-0.5 font-mono text-[0.68rem] font-semibold text-destructive hover:bg-destructive/25"
                    title="Cancelar solicitud (si ya está en banda irá a la caja de revisión)"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => controls.scanUnrequested(i)}
                  className="rounded border border-warning/40 bg-warning/15 px-2 py-0.5 font-mono text-[0.65rem] font-semibold text-warning hover:bg-warning/25"
                  title="Simular que el RFID detecta este medicamento sin solicitud activa"
                >
                  RFID sin pedido
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const STAGE_TONE: Record<SimEvent["stage"], string> = {
  sistema: "text-primary",
  ambiente: "text-temperature",
  alimentacion: "text-accent",
  rfid: "text-accent",
  ultrasonico: "text-room-1",
  temperatura: "text-warning",
  validacion: "text-warning",
  clasificacion: "text-room-1",
  entrega: "text-success",
};

const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

export function EventsPanel() {
  const mode = useMedtrack((s) => s.mode);
  const events = useMedtrack((s) => s.snapshot.events);
  const liveEvents = useMedtrack((s) => s.liveState.recentEvents);

  if (mode === "live") {
    return (
      <section className="panel animate-panel-enter flex min-h-0 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="panel-title">Eventos en vivo</h2>
          <span className="font-mono text-[0.7rem] tabular-nums text-muted-foreground">
            {liveEvents.length} reg.
          </span>
        </div>
        <ul className="mt-2.5 max-h-64 min-h-24 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs tabular-nums">
          {liveEvents.length === 0 && (
            <li className="text-muted-foreground">
              Esperando eventos del dispositivo vía SSE…
            </li>
          )}
          {[...liveEvents].reverse().map((e, idx) => (
            <li key={`${e.at}-${idx}`} className="flex gap-2 leading-snug">
              <span className="shrink-0 text-muted-foreground">
                {new Date(e.at).toLocaleTimeString("es-CO", { hour12: false })}
              </span>
              <span className="break-words text-accent">
                {EVENT_LABEL[e.event] ?? e.event}
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section className="panel animate-panel-enter flex min-h-0 flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Bitácora de eventos</h2>
        <span className="font-mono text-[0.7rem] tabular-nums text-muted-foreground">
          {events.length} reg.
        </span>
      </div>
      <ul className="mt-2.5 max-h-64 min-h-24 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs tabular-nums">
        {events.length === 0 && (
          <li className="text-muted-foreground">
            Sin actividad registrada. Inicia un ciclo para auditar eventos.
          </li>
        )}
        {[...events].reverse().map((e) => (
          <li key={e.seq} className="flex gap-2 leading-snug">
            <span className="shrink-0 text-muted-foreground">{fmt(e.time)}</span>
            <span className={cn("break-words", STAGE_TONE[e.stage])}>{e.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
