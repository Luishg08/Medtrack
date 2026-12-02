import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ClipboardList,
  LogOut,
  MonitorDot,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Box,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/api";
import { authQueryKey, authQueryOptions } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { controls, setEngineMode } from "../engine";
import { useMedtrack } from "../store";

const STATUS_LABEL = {
  idle: "Línea en espera",
  running: "Ciclo activo",
  paused: "Ciclo en pausa",
} as const;

const STREAM_LABEL = {
  idle: "Inactivo",
  connecting: "Conectando…",
  open: "SSE conectado",
  reconnecting: "Reconectando…",
  paused: "Pestaña oculta",
  error: "Error de stream",
} as const;

export function Header({ showTwinControls = false }: { showTwinControls?: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useQuery(authQueryOptions);

  const mode = useMedtrack((s) => s.mode);
  const streamStatus = useMedtrack((s) => s.streamStatus);
  const liveState = useMedtrack((s) => s.liveState);
  const status = useMedtrack((s) => s.snapshot.status);
  const delivered = useMedtrack((s) => s.snapshot.delivered);
  const rejected = useMedtrack((s) => s.snapshot.rejected);

  const counters =
    mode === "live"
      ? {
          room1: liveState.counters.room1,
          room2: liveState.counters.room2,
          review: liveState.counters.review,
        }
      : { room1: delivered[0], room2: delivered[1], review: rejected };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Ignorar si ya expiró
    }
    setEngineMode("sim");
    queryClient.setQueryData(authQueryKey, null);
    toast.success("Sesión cerrada.");
    await navigate({ to: "/login" });
  };

  return (
    <header className="flex flex-col gap-3 border-b border-border bg-card/80 px-4 py-3 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between lg:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-accent/45 bg-accent/10 text-accent shadow-glow">
            <Activity className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl">
                MEDTRACK <span className="text-accent">360</span>
              </h1>
              <span className="hidden rounded border border-border bg-secondary/80 px-2 py-0.5 font-mono text-[0.68rem] text-muted-foreground sm:inline-block">
                ESP32 · RFID · HX711 · DHT11
              </span>
            </div>
            <nav className="mt-1 flex flex-wrap items-center gap-1" aria-label="Navegación principal">
              <Link
                to="/"
                activeOptions={{ exact: true }}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                activeProps={{
                  className:
                    "inline-flex items-center gap-1.5 rounded-md bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent border border-accent/40",
                }}
              >
                <Box className="size-3.5" />
                Gemelo 3D
              </Link>
              <Link
                to="/estado"
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                activeProps={{
                  className:
                    "inline-flex items-center gap-1.5 rounded-md bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent border border-accent/40",
                }}
              >
                <MonitorDot className="size-3.5" />
                Estado
              </Link>
              <Link
                to="/solicitudes"
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                activeProps={{
                  className:
                    "inline-flex items-center gap-1.5 rounded-md bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent border border-accent/40",
                }}
              >
                <ClipboardList className="size-3.5" />
                Solicitudes
              </Link>
              {user?.role === "ADMIN" && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  activeProps={{
                    className:
                      "inline-flex items-center gap-1.5 rounded-md bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent border border-accent/40",
                  }}
                >
                  <ShieldCheck className="size-3.5" />
                  Admin
                </Link>
              )}
            </nav>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showTwinControls && (
          <>
            {/* Selector Modo SIMULACIÓN local | EN VIVO (backend) */}
            <div
              className="inline-flex items-center rounded-md border border-border bg-secondary/70 p-0.5"
              role="group"
              aria-label="Modo del gemelo digital"
            >
              <button
                type="button"
                onClick={() => setEngineMode("sim")}
                className={cn(
                  "rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors",
                  mode === "sim"
                    ? "bg-accent text-accent-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                SIMULACIÓN local
              </button>
              <button
                type="button"
                onClick={() => setEngineMode("live")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors",
                  mode === "live"
                    ? "bg-success text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Radio className="size-3" />
                EN VIVO (backend)
              </button>
            </div>

            <div className="hidden items-center gap-3 rounded-md border border-border/80 bg-secondary/50 px-3 py-1.5 font-mono text-xs tabular-nums xl:flex">
              <span className="text-muted-foreground">
                H01 <strong className="text-room-1">{counters.room1}</strong>
              </span>
              <span className="text-border">·</span>
              <span className="text-muted-foreground">
                H02 <strong className="text-room-2">{counters.room2}</strong>
              </span>
              <span className="text-border">·</span>
              <span className="text-muted-foreground">
                Rev{" "}
                <strong className={counters.review > 0 ? "text-destructive" : "text-foreground"}>
                  {counters.review}
                </strong>
              </span>
            </div>

            {mode === "sim" ? (
              <>
                <span className="inline-flex items-center gap-2 rounded-md border border-border bg-secondary/60 px-2.5 py-1.5 font-mono text-xs text-foreground">
                  <span
                    className={
                      status === "running"
                        ? "size-2 rounded-full bg-success animate-pulse-dot"
                        : status === "paused"
                          ? "size-2 rounded-full bg-warning"
                          : "size-2 rounded-full bg-muted-foreground"
                    }
                  />
                  {STATUS_LABEL[status]}
                </span>

                {status === "idle" && (
                  <Button variant="hero" size="sm" onClick={() => controls.start()}>
                    <Play /> Iniciar
                  </Button>
                )}
                {status === "running" && (
                  <Button variant="console" size="sm" onClick={() => controls.pause()}>
                    <Pause /> Pausar
                  </Button>
                )}
                {status === "paused" && (
                  <Button variant="hero" size="sm" onClick={() => controls.resume()}>
                    <Play /> Reanudar
                  </Button>
                )}
                <Button
                  variant="console"
                  size="sm"
                  onClick={() => controls.reset()}
                  disabled={status === "idle"}
                >
                  <RotateCcw /> Reiniciar
                </Button>
              </>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-md border border-border bg-secondary/60 px-2.5 py-1.5 font-mono text-xs text-foreground">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    streamStatus === "open"
                      ? "bg-success animate-pulse-dot"
                      : streamStatus === "reconnecting" || streamStatus === "connecting"
                        ? "bg-warning"
                        : "bg-muted-foreground",
                  )}
                />
                {STREAM_LABEL[streamStatus]}
              </span>
            )}
          </>
        )}

        {user && (
          <div className="flex items-center gap-2 border-l border-border/70 pl-2">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-medium leading-none text-foreground">{user.displayName}</p>
              <p className="mt-0.5 font-mono text-[0.65rem] text-muted-foreground">
                {user.role === "ADMIN" ? "Administrador" : "Enfermería"}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut className="size-4" />
              <span className="hidden md:inline">Salir</span>
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
