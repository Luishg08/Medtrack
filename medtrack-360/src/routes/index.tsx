import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Thermometer,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { requireAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { controls } from "@/medtrack/engine";
import { IO_GROUPS } from "@/medtrack/inventory";
import { packageFor, PACKAGES, STAGES } from "@/medtrack/sim/simulation";
import { useMedtrack } from "@/medtrack/store";
import { ComponentsPanel } from "@/medtrack/ui/ComponentsPanel";
import {
  EventsPanel,
  FlowPanel,
  MonitorPanel,
  OrderPanel,
  TraceabilityPanel,
} from "@/medtrack/ui/StatusPanels";
import { VisionShell } from "@/medtrack/ui/SwissShell";

const Scene = lazy(() => import("@/medtrack/scene/Scene"));

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: ({ context }) => requireAuth(context.queryClient),
  head: () => ({
    meta: [
      { title: "MEDTRACK 360 · Simulación 3D y Telemetría Hospitalaria" },
      {
        name: "description",
        content:
          "Modelo 3D interactivo de MEDTRACK 360: banda transportadora, pantalla de trazabilidad al fondo, ESP32, RFID, DHT11, sensores infrarrojos en Hab. 1/2 y cuenta regresiva de 4 s con ultrasónico para el Buzzer en Revisión.",
      },
      { property: "og:title", content: "MEDTRACK 360 · Simulación 3D y Telemetría Hospitalaria" },
      {
        property: "og:description",
        content:
          "Explora y simula el sistema IoT de trazabilidad y distribución automatizada de medicamentos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const resetView = useMedtrack((s) => s.resetView);
  const select = useMedtrack((s) => s.select);
  const ioFilter = useMedtrack((s) => s.ioFilter);
  const toggleIoFilter = useMedtrack((s) => s.toggleIoFilter);
  const mode = useMedtrack((s) => s.mode);
  const liveState = useMedtrack((s) => s.liveState);
  const snap = useMedtrack((s) => s.snapshot);
  const viewportRef = useRef<HTMLElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(async () => {
    const el = viewportRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement && !isFullscreen) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, [isFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      if (document.fullscreenElement) {
        setIsFullscreen(true);
      } else {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape" && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen]);

  const active = snap.status !== "idle";
  const pkg = packageFor(snap.pkgIndex);
  const stage = STAGES.find((s) => snap.stages[s.id] === "active");
  const v = snap.validation;
  const badgeTitle =
    mode === "live"
      ? (liveState.currentPackage?.medication ??
        (liveState.currentPackage?.tag ? `RFID ${liveState.currentPackage.tag}` : "En espera"))
      : active
        ? `${pkg.id} (${stage ? stage.label : "Ciclo listo"})`
        : "En espera";

  const room1Count = mode === "live" ? liveState.counters.room1 : snap.delivered[0];
  const room2Count = mode === "live" ? liveState.counters.room2 : snap.delivered[1];
  const reviewCount = mode === "live" ? liveState.counters.review : snap.rejected;
  const totalCount = Math.max(1, room1Count + room2Count + reviewCount);

  const tempVal = mode === "live" ? liveState.device.tempC : (snap.dht?.temperature ?? 23.4);
  const ir1On =
    mode === "live"
      ? Boolean(
          liveState.device.ir?.[0] ||
            (liveState.currentPackage?.irConfirmed && liveState.currentPackage?.room === 1),
        )
      : snap.ir[0] > 0.1;
  const ir2On =
    mode === "live"
      ? Boolean(
          liveState.device.ir?.[1] ||
            (liveState.currentPackage?.irConfirmed && liveState.currentPackage?.room === 2),
        )
      : snap.ir[1] > 0.1;
  const countdownSec =
    mode === "live"
      ? Math.max((liveState.device.countdownMs ?? 0) / 1000, snap.countdown)
      : snap.countdown;
  const buzzerOn =
    mode === "live" ? Boolean(liveState.device.buzzer) : snap.buzzer > 0.1;
  const reviewAlertOn = buzzerOn || countdownSec > 0.05;

  return (
    <VisionShell>
      {/* Top Bento Row */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Bento 1: Station Controls */}
        <div className="vision-card flex flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#F5F5F7]">
                Estación de Clasificación
              </h2>
              <p className="mt-0.5 font-mono text-xs text-[#F5F5F7]/55">{badgeTitle}</p>
            </div>
            <Link
              to="/estado"
              title="Ver monitor en vivo"
              className="grid size-7 place-items-center rounded-full border border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/75 transition-colors hover:bg-[#F5F5F7]/20 hover:text-[#F5F5F7]"
            >
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {mode === "sim" ? (
              <>
                {snap.status === "idle" && (
                  <Button variant="hero" size="sm" onClick={() => controls.start()}>
                    <Play /> Iniciar Ciclo
                  </Button>
                )}
                {snap.status === "running" && (
                  <Button variant="console" size="sm" onClick={() => controls.pause()}>
                    <Pause /> Pausar
                  </Button>
                )}
                {snap.status === "paused" && (
                  <Button variant="hero" size="sm" onClick={() => controls.resume()}>
                    <Play /> Reanudar
                  </Button>
                )}
                <Button
                  variant="console"
                  size="sm"
                  onClick={() => controls.reset()}
                  disabled={snap.status === "idle"}
                >
                  <RotateCcw /> Reiniciar
                </Button>
              </>
            ) : (
              <Link to="/solicitudes">
                <Button variant="hero" size="sm">
                  Gestionar Solicitudes
                </Button>
              </Link>
            )}

            <button
              type="button"
              onClick={() => toggleIoFilter("entradas")}
              aria-pressed={ioFilter === "entradas"}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-[0.97]",
                ioFilter === "entradas"
                  ? "border-[#0A84FF] bg-[#0A84FF] text-[#F5F5F7]"
                  : "border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/80 hover:bg-[#F5F5F7]/15",
              )}
            >
              <ArrowDownLeft className="size-3.5" />
              Entradas
            </button>
            <button
              type="button"
              onClick={() => toggleIoFilter("salidas")}
              aria-pressed={ioFilter === "salidas"}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-[0.97]",
                ioFilter === "salidas"
                  ? "border-[#FF9F0A] bg-[#FF9F0A] text-black"
                  : "border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/80 hover:bg-[#F5F5F7]/15",
              )}
            >
              <ArrowUpRight className="size-3.5" />
              Salidas
            </button>
          </div>
        </div>

        {/* Bento 2: Delivery Summary Bars (visionOS style) */}
        <div className="vision-card flex flex-col justify-between p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#F5F5F7]">
                Resumen de Entregas
              </h2>
              <p className="mt-0.5 text-xs text-[#F5F5F7]/55">Distribución por vía</p>
            </div>
            <span className="font-mono text-2xl font-semibold tabular-nums text-[#F5F5F7]">
              <SlidingNumber number={room1Count + room2Count + reviewCount} padStart />
            </span>
          </div>

          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="w-16 font-mono text-[#F5F5F7]/65">Hab. 01</span>
              <div className="h-5 flex-1 overflow-hidden rounded-full bg-[#F5F5F7]/10 p-0.5">
                <div
                  className="h-full rounded-full bg-[#30D158] transition-all duration-300"
                  style={{ width: `${Math.max(8, (room1Count / totalCount) * 100)}%` }}
                />
              </div>
              <span className="w-6 text-right font-mono font-semibold text-[#30D158] tabular-nums">
                {room1Count}
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <span className="w-16 font-mono text-[#F5F5F7]/65">Hab. 02</span>
              <div className="h-5 flex-1 overflow-hidden rounded-full bg-[#F5F5F7]/10 p-0.5">
                <div
                  className="h-full rounded-full bg-[#0A84FF] transition-all duration-300"
                  style={{ width: `${Math.max(8, (room2Count / totalCount) * 100)}%` }}
                />
              </div>
              <span className="w-6 text-right font-mono font-semibold text-[#64D2FF] tabular-nums">
                {room2Count}
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <span className="w-16 font-mono text-[#F5F5F7]/65">Revisión</span>
              <div className="h-5 flex-1 overflow-hidden rounded-full bg-[#F5F5F7]/10 p-0.5">
                <div
                  className="h-full rounded-full bg-[#FF453A] transition-all duration-300"
                  style={{ width: `${Math.max(8, (reviewCount / totalCount) * 100)}%` }}
                />
              </div>
              <span className="w-6 text-right font-mono font-semibold text-[#FF453A] tabular-nums">
                {reviewCount}
              </span>
            </div>
          </div>
        </div>

        {/* Bento 3: Live Sensors */}
        <div className="vision-card flex flex-col justify-between p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#F5F5F7]">
                Telemetría Espacial
              </h2>
              <p className="mt-0.5 text-xs text-[#F5F5F7]/55">IR Hab. 01/02 · HC-SR04 4s · DHT11</p>
            </div>
            <button
              type="button"
              onClick={() => select("hcsr04", true)}
              title="Enfocar sensor ultrasónico HC-SR04 en 3D"
              className="grid size-7 place-items-center rounded-full border border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/75 transition-colors hover:bg-[#F5F5F7]/20 hover:text-[#F5F5F7]"
            >
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => select(ir2On ? "ir2" : "ir1", true)}
              className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3 text-left transition-colors hover:bg-[#F5F5F7]/10"
            >
              <p className="flex items-center gap-1 text-[0.7rem] text-[#F5F5F7]/55">
                <Radio className="size-3 text-[#30D158]" /> IR Hab. 1/2
              </p>
              <p
                className={cn(
                  "mt-1 font-mono text-sm font-semibold tabular-nums",
                  ir1On || ir2On ? "text-[#30D158]" : "text-[#F5F5F7]",
                )}
              >
                {ir1On ? "H01 OK" : ir2On ? "H02 OK" : "LISTOS"}
              </p>
            </button>
            <button
              type="button"
              onClick={() => select("buzzer", true)}
              className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3 text-left transition-colors hover:bg-[#F5F5F7]/10"
            >
              <p className="flex items-center gap-1 text-[0.7rem] text-[#F5F5F7]/55">
                {reviewAlertOn ? (
                  <BellRing className="size-3 text-[#FF453A] animate-pulse" />
                ) : (
                  <Activity className="size-3 text-[#FF9F0A]" />
                )}
                Revisión 4s
              </p>
              <p
                className={cn(
                  "mt-1 font-mono text-sm font-semibold tabular-nums",
                  reviewAlertOn ? "text-[#FF453A]" : "text-[#F5F5F7]",
                )}
              >
                {buzzerOn
                  ? "BUZZER"
                  : countdownSec > 0.05
                    ? `CUENTA ${Math.ceil(countdownSec)}s`
                    : "EN ESPERA"}
              </p>
            </button>
            <button
              type="button"
              onClick={() => select("dht11", true)}
              className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3 text-left transition-colors hover:bg-[#F5F5F7]/10"
            >
              <p className="flex items-center gap-1 text-[0.7rem] text-[#F5F5F7]/55">
                <Thermometer className="size-3 text-[#FF9F0A]" /> Temp
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F5F5F7]">
                {tempVal.toFixed(1)}
                <span className="ml-0.5 text-[0.68rem] text-[#F5F5F7]/55">°C</span>
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* 3-Column Digital Twin + Side Bento Panels */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[17.5rem_minmax(0,1fr)_21rem]">
        <aside className="order-2 flex min-w-0 flex-col gap-3.5 xl:order-1 xl:max-h-[640px] xl:overflow-y-auto xl:pr-1">
          <ComponentsPanel />
          <OrderPanel />
        </aside>

        <section
          ref={viewportRef}
          className={cn(
            "relative order-1 min-w-0 touch-none overflow-hidden rounded-[22px] border border-[#F5F5F7]/15 bg-[#0A0D14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] sm:rounded-[24px] xl:order-2",
            isFullscreen
              ? "fixed inset-0 z-50 h-dvh w-screen rounded-none border-0"
              : "h-[46svh] min-h-[300px] sm:h-[56vh] sm:min-h-[420px] xl:h-[640px]",
          )}
        >
          <Suspense
            fallback={
              <div className="absolute inset-0 grid place-items-center font-mono text-sm text-[#F5F5F7]/55">
                Inicializando escena 3D…
              </div>
            }
          >
            <Scene />
          </Suspense>

          {/* Top overlay bar: responsive flex so left pill and right controls never overlap on mobile */}
          <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-2 sm:inset-x-3.5 sm:top-3.5">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#F5F5F7]/15 bg-neutral-900/70 px-3 py-1 font-mono text-[11px] text-[#F5F5F7] backdrop-blur-xl sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs">
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    snap.status === "running"
                      ? "bg-[#30D158] animate-pulse-dot"
                      : snap.status === "paused"
                        ? "bg-[#FF9F0A]"
                        : "bg-[#F5F5F7]/40",
                  )}
                />
                <span className="shrink-0 font-semibold">3D</span>
                <span className="text-[#F5F5F7]/25">·</span>
                <span className="truncate text-[#F5F5F7]/70">{badgeTitle}</span>
              </div>

              {ioFilter && (
                <div className="inline-flex max-w-full items-center gap-1.5 self-start rounded-full border border-[#F5F5F7]/15 bg-neutral-900/75 px-2.5 py-1 font-mono text-[0.68rem] text-[#F5F5F7] backdrop-blur-xl">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: IO_GROUPS[ioFilter].color }}
                  />
                  <strong className="shrink-0 uppercase">{IO_GROUPS[ioFilter].label}</strong>
                  <span className="hidden truncate text-[#F5F5F7]/65 sm:inline">
                    {IO_GROUPS[ioFilter].subtitle}
                  </span>
                </div>
              )}

              {isFullscreen && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#F5F5F7]/15 bg-neutral-900/80 p-1.5 backdrop-blur-xl sm:rounded-full sm:p-2">
                  {snap.status === "idle" && (
                    <Button variant="hero" size="sm" onClick={() => controls.start()}>
                      <Play /> Iniciar
                    </Button>
                  )}
                  {snap.status === "running" && (
                    <Button variant="console" size="sm" onClick={() => controls.pause()}>
                      <Pause /> Pausar
                    </Button>
                  )}
                  {snap.status === "paused" && (
                    <Button variant="hero" size="sm" onClick={() => controls.resume()}>
                      <Play /> Reanudar
                    </Button>
                  )}
                  <Button
                    variant="console"
                    size="sm"
                    onClick={() => controls.reset()}
                    disabled={snap.status === "idle"}
                  >
                    <RotateCcw /> Reiniciar
                  </Button>
                  <div className="hidden h-4 w-px bg-[#F5F5F7]/15 sm:block" />
                  {PACKAGES.map((p, i) => (
                    <button
                      key={p.id}
                      onClick={() => controls.request(i)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 font-mono text-[0.7rem] font-medium",
                        snap.requested === i
                          ? "border-[#30D158]/50 bg-[#30D158]/20 text-[#30D158]"
                          : "border-[#F5F5F7]/15 bg-[#F5F5F7]/10 text-[#F5F5F7] hover:bg-[#F5F5F7]/20",
                      )}
                    >
                      Pedir {p.id}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Top-right floating glass controls */}
            <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
              <Button
                variant="console"
                size="sm"
                className="bg-neutral-900/70 px-2.5 backdrop-blur-xl sm:px-3"
                onClick={() => select("pantalla", true)}
                title="Enfocar la pantalla de trazabilidad al fondo de la banda"
              >
                <Monitor />
                <span className="hidden sm:inline">Trazabilidad</span>
              </Button>
              <Button
                variant="console"
                size="sm"
                className="bg-neutral-900/70 px-2.5 backdrop-blur-xl sm:px-3"
                onClick={resetView}
                title="Restablecer cámara"
              >
                <RotateCcw />
                <span className="hidden sm:inline">Restablecer</span>
              </Button>
              <Button
                variant="hero"
                size="sm"
                className="px-2.5 sm:px-3"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
              >
                {isFullscreen ? <Minimize2 /> : <Maximize2 />}
                <span className="hidden sm:inline">
                  {isFullscreen ? "Salir" : "Pantalla completa"}
                </span>
              </Button>
            </div>
          </div>

          {isFullscreen && (
            <div className="pointer-events-none absolute bottom-12 right-2.5 flex flex-wrap items-center gap-2 rounded-full border border-[#F5F5F7]/15 bg-neutral-900/80 px-3 py-1.5 font-mono text-[11px] tabular-nums backdrop-blur-xl sm:bottom-3.5 sm:right-3.5 sm:gap-4 sm:px-4 sm:py-2 sm:text-xs">
              <span>
                IR/REV:{" "}
                <strong
                  className={
                    reviewAlertOn ? "text-[#FF453A]" : ir1On || ir2On ? "text-[#30D158]" : "text-[#FF9F0A]"
                  }
                >
                  {buzzerOn
                    ? "BUZZER"
                    : countdownSec > 0.05
                      ? `CUENTA ${Math.ceil(countdownSec)}s`
                      : ir1On
                        ? "IR H01 OK"
                        : ir2On
                          ? "IR H02 OK"
                          : "EN ESPERA"}
                </strong>
              </span>
              <span className="text-[#F5F5F7]/20">·</span>
              <span>
                TEMP:{" "}
                <strong className="text-[#FF9F0A]">
                  {snap.temp === null ? "--" : `${snap.temp} °C`}
                </strong>
              </span>
              <span className="text-[#F5F5F7]/20">·</span>
              <span>
                ESTADO:{" "}
                <strong
                  className={
                    v === null ? "text-[#F5F5F7]/60" : v.ok ? "text-[#30D158]" : "text-[#FF453A]"
                  }
                >
                  {v === null ? "PENDIENTE" : v.ok ? "APROBADO" : "RECHAZADO"}
                </strong>
              </span>
            </div>
          )}

          <p className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 truncate rounded-full border border-[#F5F5F7]/10 bg-neutral-900/70 px-3 py-1 text-center text-[11px] text-[#F5F5F7]/65 backdrop-blur-xl sm:bottom-3.5 sm:left-3.5 sm:right-auto sm:px-3.5 sm:py-1.5 sm:text-left sm:text-xs">
            <span className="sm:hidden">1 dedo: girar · 2 dedos: zoom · Toca una pieza</span>
            <span className="hidden sm:inline">
              Arrastra para girar · Rueda para zoom · Clic derecho para desplazar · Clic en una pieza para inspeccionarla
            </span>
          </p>
        </section>

        <aside className="order-3 flex min-w-0 flex-col gap-3.5 xl:max-h-[640px] xl:overflow-y-auto xl:pl-1">
          <TraceabilityPanel />
          <FlowPanel />
          <MonitorPanel />
          <EventsPanel />
        </aside>
      </div>
    </VisionShell>
  );
}
