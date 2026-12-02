import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  BellRing,
  Cpu,
  Droplets,
  Package,
  PlugZap,
  Radio,
  Thermometer,
  Wifi,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { api, REASON_LABEL, type Inspection } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { connectLiveStream, type StreamStatus } from "@/medtrack/live/stream";
import { EMPTY_LIVE, EVENT_LABEL, type LiveState } from "@/medtrack/live/types";
import { VisionShell } from "@/medtrack/ui/SwissShell";

export const Route = createFileRoute("/estado")({
  ssr: false,
  beforeLoad: ({ context }) => requireAuth(context.queryClient),
  head: () => ({
    meta: [{ title: "Estado en vivo · MEDTRACK 360" }],
  }),
  component: EstadoPage,
});

const MODE_LABEL: Record<LiveState["connection"]["mode"], string> = {
  serial: "Serial USB",
  wifi: "Wi-Fi HTTP",
  sim: "Simulador Backend",
  none: "Sin conexión",
};

const STREAM_BADGE: Record<StreamStatus, { label: string; tone: string }> = {
  idle: { label: "Inactivo", tone: "border-[#F5F5F7]/15 text-[#F5F5F7]/60" },
  connecting: { label: "Conectando SSE…", tone: "border-[#FF9F0A]/40 text-[#FF9F0A]" },
  open: { label: "SSE en vivo", tone: "border-[#30D158]/40 text-[#30D158] bg-[#30D158]/15" },
  reconnecting: { label: "Reconectando…", tone: "border-[#FF9F0A]/40 text-[#FF9F0A]" },
  paused: { label: "Pausado", tone: "border-[#F5F5F7]/15 text-[#F5F5F7]/60" },
  error: { label: "Error SSE", tone: "border-[#FF453A]/40 text-[#FF453A] bg-[#FF453A]/15" },
};

function EstadoPage() {
  const queryClient = useQueryClient();
  const [live, setLive] = useState<LiveState>(EMPTY_LIVE);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>("connecting");

  const { data: initialState, isLoading: loadingState } = useQuery({
    queryKey: ["device", "state"],
    queryFn: () => api<LiveState>("/device/state"),
  });

  const {
    data: inspections = [],
    isLoading: loadingInspections,
    isError: errorInspections,
  } = useQuery({
    queryKey: ["inspections", 15],
    queryFn: () => api<Inspection[]>("/inspections?limit=15"),
  });

  useEffect(() => {
    if (initialState) setLive(initialState);
  }, [initialState]);

  useEffect(() => {
    return connectLiveStream({
      onStatusChange: setStreamStatus,
      onState: (next) => setLive(next),
      onDeviceEvent: (ev) => {
        const name = ev.event ?? ev.type ?? "EVENT";
        const entry = { at: ev.at ?? new Date().toISOString(), event: name, data: ev.data };
        setLive((prev) => ({
          ...prev,
          recentEvents: [...prev.recentEvents.slice(-29), entry],
        }));
      },
      onInspection: (ins) => {
        queryClient.setQueryData<Inspection[]>(["inspections", 15], (prev = []) => [
          ins,
          ...prev.filter((i) => i.id !== ins.id).slice(0, 14),
        ]);
      },
      onSettings: (settings) => {
        setLive((prev) => ({
          ...prev,
          systemEnabled: settings.systemEnabled ?? prev.systemEnabled,
          telegramEnabled: settings.telegramEnabled ?? prev.telegramEnabled,
        }));
      },
    });
  }, [queryClient]);

  const cp = live.currentPackage;
  const dev = live.device;
  const conn = live.connection;
  const streamMeta = STREAM_BADGE[streamStatus];
  const totalDelivered = Math.max(1, live.counters.room1 + live.counters.room2 + live.counters.review);

  return (
    <VisionShell
      heroTitle="Monitor en Vivo"
      heroSubtitle={`${MODE_LABEL[conn.mode]} · Puerto ${conn.path ?? "—"} · ${streamMeta.label}`}
      systemPausedBanner={!live.systemEnabled}
    >
      {/* Top Bento Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="vision-card p-5">
          <div className="flex items-center justify-between text-xs text-[#F5F5F7]/55">
            <span className="font-medium">Conexión Dispositivo</span>
            {conn.mode === "wifi" ? (
              <Wifi className="size-4 text-[#0A84FF]" />
            ) : (
              <PlugZap className="size-4 text-[#0A84FF]" />
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className={cn(
                "size-2.5 rounded-full",
                conn.connected ? "bg-[#30D158] animate-pulse-dot" : "bg-[#F5F5F7]/40",
              )}
            />
            <span className="text-lg font-semibold text-[#F5F5F7]">
              {loadingState ? "Cargando…" : MODE_LABEL[conn.mode]}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 font-mono text-xs text-[#F5F5F7]/55">
            <span>Puerto: {conn.path ?? "—"}</span>
            <span className={cn("rounded-full border px-2 py-0.5 text-[0.65rem]", streamMeta.tone)}>
              {streamMeta.label}
            </span>
          </div>
        </div>

        <div className="vision-card p-5">
          <div className="flex items-center justify-between text-xs text-[#F5F5F7]/55">
            <span className="font-medium">Estado del Sistema</span>
            <Cpu className="size-4 text-[#0A84FF]" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge variant={live.systemEnabled ? "default" : "destructive"}>
              {live.systemEnabled ? "ACTIVO" : "PAUSADO"}
            </Badge>
            <Badge variant="outline" className="font-mono text-xs">
              FSM: {dev.state}
            </Badge>
          </div>
          <p className="mt-2 font-mono text-xs text-[#F5F5F7]/55">
            Telegram: {live.telegramEnabled ? "Habilitado" : "Deshabilitado"}
          </p>
        </div>

        <div className="vision-card p-5">
          <div className="flex items-center justify-between text-xs text-[#F5F5F7]/55">
            <span className="font-medium">Entregas por Habitación</span>
            <Package className="size-4 text-[#30D158]" />
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="w-12 font-mono text-[#F5F5F7]/60">H01</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#F5F5F7]/10">
                <div
                  className="h-full rounded-full bg-[#30D158]"
                  style={{ width: `${Math.max(10, (live.counters.room1 / totalDelivered) * 100)}%` }}
                />
              </div>
              <span className="font-mono text-base font-semibold text-[#30D158]">
                <SlidingNumber number={live.counters.room1} />
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="w-12 font-mono text-[#F5F5F7]/60">H02</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#F5F5F7]/10">
                <div
                  className="h-full rounded-full bg-[#0A84FF]"
                  style={{ width: `${Math.max(10, (live.counters.room2 / totalDelivered) * 100)}%` }}
                />
              </div>
              <span className="font-mono text-base font-semibold text-[#64D2FF]">
                <SlidingNumber number={live.counters.room2} />
              </span>
            </div>
          </div>
        </div>

        <div className="vision-card p-5">
          <div className="flex items-center justify-between text-xs text-[#F5F5F7]/55">
            <span className="font-medium">Revisión y Alarma</span>
            <BellRing
              className={cn(
                "size-4",
                dev.buzzer ? "text-[#FF453A] animate-pulse" : "text-[#F5F5F7]/45",
              )}
            />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <div>
              <p className="font-mono text-3xl font-semibold tabular-nums text-[#FF453A]">
                <SlidingNumber number={live.counters.review} padStart />
              </p>
              <p className="text-[0.7rem] text-[#F5F5F7]/55">En buzón de revisión</p>
            </div>
            <Badge variant={dev.buzzer ? "destructive" : "secondary"}>
              {dev.buzzer ? "BUZZER ACTIVO" : "Silencio"}
            </Badge>
          </div>
        </div>
      </section>

      {/* Middle Bento Row */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="vision-card p-5">
          <h2 className="panel-title">Paquete actual en estación</h2>
          <div className="mt-3 space-y-3">
            {cp ? (
              <>
                <div className="flex items-start justify-between gap-2 rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-[#F5F5F7]">
                      {cp.medication ?? "Etiqueta desconocida"}
                    </p>
                    <p className="font-mono text-xs text-[#F5F5F7]/55">RFID: {cp.tag}</p>
                  </div>
                  <Badge
                    variant={
                      cp.status === "DELIVERED"
                        ? "default"
                        : cp.status === "REVIEW"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {cp.status === "DELIVERED"
                      ? "Entregado"
                      : cp.status === "REVIEW"
                        ? "Revisión"
                        : "En proceso"}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                  <div className="rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-2.5">
                    <span className="text-[#F5F5F7]/55">IR / Revisión:</span>{" "}
                    <strong className="text-[#F5F5F7]">
                      {cp.status === "REVIEW"
                        ? (cp.countdownMs ?? dev.countdownMs ?? 0) > 0
                          ? `Cuenta ${Math.ceil((cp.countdownMs ?? dev.countdownMs ?? 0) / 1000)}s`
                          : "Caja Revisión (Buzzer)"
                        : cp.irConfirmed
                          ? `IR Hab. 0${cp.room ?? 1} OK`
                          : "Pendiente"}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-2.5">
                    <span className="text-[#F5F5F7]/55">Temp:</span>{" "}
                    <strong className="text-[#F5F5F7]">
                      {cp.tempC !== null ? `${cp.tempC.toFixed(1)} °C` : "--"}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-2.5">
                    <span className="text-[#F5F5F7]/55">Habitación:</span>{" "}
                    <strong className="text-[#F5F5F7]">{cp.room ? `Hab. 0${cp.room}` : "--"}</strong>
                  </div>
                  <div className="rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-2.5">
                    <span className="text-[#F5F5F7]/55">Solicitud:</span>{" "}
                    <strong className="text-[#F5F5F7]">{cp.requestId ? `#${cp.requestId}` : "--"}</strong>
                  </div>
                </div>
                {cp.reason && (
                  <p className="rounded-xl border border-[#FF453A]/30 bg-[#FF453A]/15 px-3 py-2 text-xs text-[#FF453A]">
                    Motivo: {REASON_LABEL[cp.reason] ?? cp.reason}
                  </p>
                )}
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#F5F5F7]/15 p-6 text-center text-sm text-[#F5F5F7]/55">
                Sin paquete en la banda. Esperando detección ultrasónica o lectura RFID.
              </div>
            )}
          </div>
        </div>

        <div className="vision-card p-5">
          <h2 className="panel-title">Sensores en tiempo real</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 font-mono">
            <div className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#F5F5F7]/55">
                <Radio className="size-3.5 text-[#30D158]" /> IR Hab. 01 / 02
              </p>
              <p className="mt-1.5 text-sm font-semibold tabular-nums text-[#F5F5F7]">
                <span className={dev.ir?.[0] ? "text-[#30D158]" : "text-[#F5F5F7]/65"}>
                  H01: {dev.ir?.[0] ? "DETECTADO" : "Libre"}
                </span>
                <span className="mx-1.5 text-[#F5F5F7]/25">·</span>
                <span className={dev.ir?.[1] ? "text-[#30D158]" : "text-[#F5F5F7]/65"}>
                  H02: {dev.ir?.[1] ? "DETECTADO" : "Libre"}
                </span>
              </p>
            </div>
            <div className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#F5F5F7]/55">
                <Activity className="size-3.5 text-[#FF453A]" /> Revisión (4 s → Buzzer)
              </p>
              <p
                className={cn(
                  "mt-1.5 text-sm font-semibold tabular-nums",
                  (dev.countdownMs ?? 0) > 0 || dev.buzzer ? "text-[#FF453A]" : "text-[#F5F5F7]/75",
                )}
              >
                {dev.buzzer
                  ? "BUZZER ACTIVO"
                  : (dev.countdownMs ?? 0) > 0
                    ? `CUENTA ${Math.ceil((dev.countdownMs ?? 0) / 1000)}s → BUZZER`
                    : "En espera"}
              </p>
            </div>
            <div className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#F5F5F7]/55">
                <Thermometer className="size-3.5 text-[#FF9F0A]" /> DHT11 Temp / Hum
              </p>
              <p className="mt-1.5 text-lg font-semibold tabular-nums text-[#FF9F0A]">
                {dev.tempC.toFixed(1)} <span className="text-xs font-normal text-[#F5F5F7]/55">°C</span>
                <span className="mx-1.5 text-[#F5F5F7]/25">·</span>
                <span className="text-[#64D2FF]">{dev.humidity.toFixed(0)}%</span>
              </p>
            </div>
            <div className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#F5F5F7]/55">
                <Droplets className="size-3.5 text-[#64D2FF]" /> HC-SR04 Dist.
              </p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums text-[#F5F5F7]">
                {dev.distanceCm.toFixed(1)} <span className="text-xs font-normal text-[#F5F5F7]/55">cm</span>
              </p>
            </div>
          </div>
        </div>

        <div className="vision-card p-5">
          <h2 className="panel-title">Actuadores (Servos 1–3)</h2>
          <div className="mt-4 space-y-4 font-mono text-xs">
            {[
              { label: "Servo 1 · Empujador a Banda (GPIO 25)", angle: dev.servos[0] ?? 120, rest: 120, open: 0, color: "bg-[#FF9F0A]" },
              { label: "Servo 2 · Compuerta Hab. 1 (GPIO 26)", angle: dev.servos[1] ?? 50, rest: 50, open: 15, color: "bg-[#30D158]" },
              { label: "Servo 3 · Compuerta Hab. 2 (GPIO 27)", angle: dev.servos[2] ?? 50, rest: 50, open: 15, color: "bg-[#0A84FF]" },
            ].map((s) => {
              const openPct = Math.max(0, Math.min(100, ((s.rest - s.angle) / Math.max(1, s.rest - s.open)) * 100));
              const stateLabel = s.angle <= s.open + 2 ? "Abierto" : "Reposo";
              return (
                <div key={s.label} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#F5F5F7]/65">{s.label}</span>
                    <span className="font-semibold text-[#F5F5F7]">
                      {s.angle}° <span className="font-normal text-[#F5F5F7]/50">({stateLabel})</span>
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#F5F5F7]/10">
                    <div
                      className={cn("h-full rounded-full transition-[width] duration-200", s.color)}
                      style={{ width: `${openPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Bento Row: Recent Inspections + SSE Events */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="vision-card p-5 lg:col-span-2">
          <h2 className="panel-title">Últimas inspecciones</h2>
          <div className="mt-3">
            {loadingInspections ? (
              <p className="text-sm text-[#F5F5F7]/55">Cargando inspecciones…</p>
            ) : errorInspections ? (
              <p className="text-sm text-[#FF453A]">
                No se pudieron cargar las inspecciones recientes.
              </p>
            ) : inspections.length === 0 ? (
              <p className="text-sm text-[#F5F5F7]/55">Aún no hay inspecciones registradas.</p>
            ) : (
              <>
                {/* Mobile cards */}
                <div className="space-y-2.5 sm:hidden">
                  {inspections.map((ins) => (
                    <div
                      key={ins.id}
                      className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#F5F5F7]">
                            {ins.medication?.name ?? "Desconocido"}
                          </p>
                          <p className="font-mono text-[11px] text-[#F5F5F7]/50">{ins.rfidTag}</p>
                        </div>
                        <Badge variant={ins.status === "DELIVERED" ? "default" : "destructive"}>
                          {ins.status === "DELIVERED" ? "Entregado" : "Revisión"}
                        </Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#F5F5F7]/75">
                        <span>
                          {ins.tempC.toFixed(1)} °C · {ins.room ? `H0${ins.room}` : "—"} ·{" "}
                          {ins.status === "DELIVERED"
                            ? ins.irConfirmed
                              ? `IR H0${ins.room ?? 1} OK`
                              : "IR Hab."
                            : "4s → Buzzer"}
                        </span>
                        <span className="text-[#F5F5F7]/50">
                          {new Date(ins.createdAt).toLocaleTimeString("es-CO", { hour12: false })}
                        </span>
                      </div>
                      {ins.reason && (
                        <p className="mt-1.5 font-mono text-[11px] text-[#FF453A]">
                          {REASON_LABEL[ins.reason] ?? ins.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Tablet / Desktop table */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#F5F5F7]/10 font-mono text-[#F5F5F7]/50">
                      <tr>
                        <th className="py-2 pr-3">Hora</th>
                        <th className="py-2 pr-3">Medicamento / RFID</th>
                        <th className="py-2 pr-3">Temp</th>
                        <th className="py-2 pr-3">Hab.</th>
                        <th className="py-2 pr-3">Confirmación IR / Buzzer</th>
                        <th className="py-2">Resultado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 font-mono">
                      {inspections.map((ins) => (
                        <tr key={ins.id}>
                          <td className="py-2.5 pr-3 text-[#F5F5F7]/55">
                            {new Date(ins.createdAt).toLocaleTimeString("es-CO", { hour12: false })}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="font-sans font-medium text-[#F5F5F7]">
                              {ins.medication?.name ?? "Desconocido"}
                            </span>
                            <span className="block text-[0.68rem] text-[#F5F5F7]/50">{ins.rfidTag}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-[#F5F5F7]/85">{ins.tempC.toFixed(1)} °C</td>
                          <td className="py-2.5 pr-3 text-[#F5F5F7]/85">
                            {ins.room ? `H0${ins.room}` : "—"}
                          </td>
                          <td className="py-2.5 pr-3">
                            {ins.status === "DELIVERED" ? (
                              <span className="text-[#30D158]">
                                {ins.irConfirmed
                                  ? `IR Hab. 0${ins.room ?? 1} confirmado`
                                  : `IR Hab. 0${ins.room ?? 1}`}
                              </span>
                            ) : (
                              <span className="text-[#FF453A]">
                                Cuenta 4 s → Buzzer
                              </span>
                            )}
                          </td>
                          <td className="py-2.5">
                            <Badge variant={ins.status === "DELIVERED" ? "default" : "destructive"}>
                              {ins.status === "DELIVERED" ? "Entregado" : "Revisión"}
                            </Badge>
                            {ins.reason && (
                              <span className="mt-0.5 block text-[0.65rem] text-[#FF453A]">
                                {REASON_LABEL[ins.reason] ?? ins.reason}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="vision-card p-5">
          <h2 className="panel-title">Eventos recientes (SSE)</h2>
          <div className="mt-3">
            {live.recentEvents.length === 0 ? (
              <p className="text-sm text-[#F5F5F7]/55">Esperando eventos del dispositivo…</p>
            ) : (
              <ul className="max-h-80 space-y-2 overflow-y-auto pr-1 font-mono text-xs">
                {[...live.recentEvents].reverse().map((e, i) => (
                  <li
                    key={`${e.at}-${i}`}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 px-3 py-2"
                  >
                    <span className="text-[#64D2FF]">{EVENT_LABEL[e.event] ?? e.event}</span>
                    <span className="shrink-0 text-[#F5F5F7]/50">
                      {new Date(e.at).toLocaleTimeString("es-CO", { hour12: false })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </VisionShell>
  );
}
