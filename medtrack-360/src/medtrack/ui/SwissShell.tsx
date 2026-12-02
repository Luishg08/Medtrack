import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Box,
  Calendar,
  ClipboardList,
  LogOut,
  MonitorDot,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { type ReactNode } from "react";
import { toast } from "sonner";
import { logout } from "@/lib/api";
import { authQueryKey, authQueryOptions } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { setEngineMode } from "../engine";
import { useMedtrack } from "../store";

export interface PastelCardItem {
  id: string;
  bgClass?: string;
  tag: string;
  title: string;
  description: string;
  onClick?: () => void;
  to?: "/" | "/estado" | "/solicitudes" | "/admin";
}

interface VisionShellProps {
  heroTitle?: string;
  heroSubtitle?: string;
  systemPausedBanner?: boolean;
  children: ReactNode;
  // Optional legacy props kept for compatibility
  kpi1Label?: string;
  kpi1Value?: number;
  kpi2Label?: string;
  kpi2Unit?: string;
  kpi2Value?: number;
  cards?: PastelCardItem[];
  onPlusClick?: () => void;
  plusTitle?: string;
  seeAllTo?: "/" | "/estado" | "/solicitudes" | "/admin";
  seeAllLabel?: string;
}

export function VisionShell({
  heroTitle,
  heroSubtitle,
  systemPausedBanner,
  children,
}: VisionShellProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useQuery(authQueryOptions);

  const mode = useMedtrack((s) => s.mode);
  const liveState = useMedtrack((s) => s.liveState);
  const snap = useMedtrack((s) => s.snapshot);

  const showPaused = systemPausedBanner ?? (mode === "live" && !liveState.systemEnabled);

  const resolvedTitle = heroTitle ?? (user?.displayName || "MEDTRACK 360");
  const dateLabel = new Date().toLocaleDateString("es-CO", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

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

  const toggleMode = () => {
    const next = mode === "sim" ? "live" : "sim";
    setEngineMode(next);
    toast.success(
      next === "live" ? "Cambiado a modo EN VIVO (backend)" : "Cambiado a SIMULACIÓN local",
    );
  };

  const initials = (user?.displayName || "MT")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="vision-ambient flex min-h-dvh w-full flex-col items-center justify-between px-2.5 pb-24 pt-3 sm:px-5 sm:pb-6 sm:pt-5 lg:px-6">
      {showPaused && (
        <div
          role="alert"
          className="mb-3 flex w-full max-w-[1400px] items-center justify-center gap-2 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/15 px-4 py-2 text-center text-xs font-medium text-[#FF453A] backdrop-blur-xl sm:rounded-full sm:px-5"
        >
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Sistema pausado por el administrador: los eventos del ESP32 y nuevas solicitudes están deshabilitados.
          </span>
        </div>
      )}

      {/* Center Stage: Left Floating Ornament Pill + Main visionOS Window */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 items-start justify-center gap-4 lg:items-center">
        {/* Left Vertical Floating Pill Ornament */}
        <aside
          aria-label="Accesos rápidos espaciales"
          className="hidden shrink-0 flex-col items-center gap-2.5 rounded-full border border-[#F5F5F7]/15 bg-[#F5F5F7]/10 p-2 shadow-2xl backdrop-blur-2xl lg:flex"
        >
          <Link
            to="/"
            activeOptions={{ exact: true }}
            title="Gemelo 3D"
            aria-label="Gemelo 3D"
            className="grid size-10 place-items-center rounded-full text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/15 hover:text-[#F5F5F7] active:scale-95"
            activeProps={{
              className:
                "grid size-10 place-items-center rounded-full bg-[#0A84FF] text-[#F5F5F7] shadow-[0_4px_14px_rgba(10,132,255,0.45)]",
            }}
          >
            <Box className="size-4" />
          </Link>
          <Link
            to="/estado"
            title="Monitor en Vivo"
            aria-label="Monitor en Vivo"
            className="grid size-10 place-items-center rounded-full text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/15 hover:text-[#F5F5F7] active:scale-95"
            activeProps={{
              className:
                "grid size-10 place-items-center rounded-full bg-[#0A84FF] text-[#F5F5F7] shadow-[0_4px_14px_rgba(10,132,255,0.45)]",
            }}
          >
            <MonitorDot className="size-4" />
          </Link>
          <Link
            to="/solicitudes"
            title="Solicitudes"
            aria-label="Solicitudes"
            className="grid size-10 place-items-center rounded-full text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/15 hover:text-[#F5F5F7] active:scale-95"
            activeProps={{
              className:
                "grid size-10 place-items-center rounded-full bg-[#0A84FF] text-[#F5F5F7] shadow-[0_4px_14px_rgba(10,132,255,0.45)]",
            }}
          >
            <ClipboardList className="size-4" />
          </Link>
          {user?.role === "ADMIN" && (
            <Link
              to="/admin"
              title="Administración"
              aria-label="Administración"
              className="grid size-10 place-items-center rounded-full text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/15 hover:text-[#F5F5F7] active:scale-95"
              activeProps={{
                className:
                  "grid size-10 place-items-center rounded-full bg-[#0A84FF] text-[#F5F5F7] shadow-[0_4px_14px_rgba(10,132,255,0.45)]",
              }}
            >
              <ShieldCheck className="size-4" />
            </Link>
          )}

          <div className="my-0.5 h-px w-6 bg-[#F5F5F7]/15" />

          <button
            type="button"
            onClick={toggleMode}
            title={mode === "live" ? "Cambiar a Simulación" : "Cambiar a En Vivo"}
            aria-label="Alternar modo Simulación o En Vivo"
            className={cn(
              "grid size-10 place-items-center rounded-full transition-all active:scale-95",
              mode === "live"
                ? "border border-[#30D158]/40 bg-[#30D158]/20 text-[#30D158]"
                : "text-[#F5F5F7]/65 hover:bg-[#F5F5F7]/15 hover:text-[#F5F5F7]",
            )}
          >
            <Radio className="size-4" />
          </button>

          {user && (
            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="grid size-10 place-items-center rounded-full text-[#F5F5F7]/65 transition-all hover:bg-[#FF453A]/20 hover:text-[#FF453A] active:scale-95"
            >
              <LogOut className="size-4" />
            </button>
          )}
        </aside>

        {/* Main visionOS Frosted Glass Window */}
        <div className="vision-window flex min-w-0 w-full flex-col gap-4 p-3.5 sm:gap-5 sm:p-6 lg:p-7">
          {/* Internal Header */}
          <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#F5F5F7]/55 sm:text-sm">Bienvenido de nuevo,</p>
                <h1 className="mt-0.5 truncate text-xl font-semibold tracking-[-0.02em] text-[#F5F5F7] sm:text-3xl">
                  {resolvedTitle}
                </h1>
                {heroSubtitle && (
                  <p className="mt-1 truncate font-mono text-[11px] text-[#F5F5F7]/55 sm:text-xs">
                    {heroSubtitle}
                  </p>
                )}
              </div>

              {/* Mobile Avatar + Logout (shown on top-right in small screens) */}
              {user && (
                <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                  <div
                    title={`${user.displayName} (${user.role === "ADMIN" ? "Administrador" : "Enfermería"})`}
                    className="relative grid size-8 place-items-center rounded-full border border-[#F5F5F7]/20 bg-[#F5F5F7]/12 text-[11px] font-semibold text-[#F5F5F7]"
                  >
                    {initials}
                    <span className="absolute bottom-0 right-0 size-2 rounded-full border border-[#1c1e24] bg-[#30D158]" />
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                    className="grid size-8 place-items-center rounded-full border border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/70 transition-all hover:bg-[#FF453A]/20 hover:text-[#FF453A] active:scale-95"
                  >
                    <LogOut className="size-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Right translucent pill controls + avatar */}
            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-2.5">
              <div className="inline-flex items-center rounded-full border border-[#F5F5F7]/10 bg-black/25 p-1 backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => setEngineMode("sim")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-all active:scale-[0.97] sm:px-3.5 sm:py-1.5",
                    mode === "sim"
                      ? "bg-[#F5F5F7]/15 text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                      : "text-[#F5F5F7]/55 hover:text-[#F5F5F7]",
                  )}
                >
                  Simulación
                </button>
                <button
                  type="button"
                  onClick={() => setEngineMode("live")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all active:scale-[0.97] sm:px-3.5 sm:py-1.5",
                    mode === "live"
                      ? "bg-[#30D158]/25 text-[#30D158] shadow-[inset_0_1px_0_rgba(48,209,88,0.3)]"
                      : "text-[#F5F5F7]/55 hover:text-[#F5F5F7]",
                  )}
                >
                  <Radio className="size-3" />
                  En Vivo
                </button>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F5F5F7]/10 bg-black/25 px-3 py-1 font-mono text-[11px] text-[#F5F5F7]/75 backdrop-blur-xl sm:px-3.5 sm:py-1.5 sm:text-xs">
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    mode === "live"
                      ? liveState.connection.connected
                        ? "bg-[#30D158] animate-pulse-dot"
                        : "bg-[#FF9F0A]"
                      : snap.status === "running"
                        ? "bg-[#30D158] animate-pulse-dot"
                        : "bg-[#F5F5F7]/40",
                  )}
                />
                <span className="truncate">
                  {mode === "live"
                    ? `Puerto ${liveState.connection.path ?? "SIM"}`
                    : snap.status === "running"
                      ? "Ciclo activo"
                      : "En espera"}
                </span>
              </div>

              <div className="hidden items-center gap-1.5 rounded-full border border-[#F5F5F7]/10 bg-black/25 px-3.5 py-1.5 text-xs text-[#F5F5F7]/75 backdrop-blur-xl md:inline-flex">
                <Calendar className="size-3.5 text-[#F5F5F7]/55" />
                <span className="capitalize">{dateLabel}</span>
              </div>

              {user && (
                <div className="hidden items-center gap-2 sm:flex">
                  <div
                    title={`${user.displayName} (${user.role === "ADMIN" ? "Administrador" : "Enfermería"})`}
                    className="relative grid size-9 place-items-center rounded-full border border-[#F5F5F7]/20 bg-[#F5F5F7]/12 text-xs font-semibold text-[#F5F5F7]"
                  >
                    {initials}
                    <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-[#1c1e24] bg-[#30D158]" />
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                    className="grid size-9 place-items-center rounded-full border border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/70 transition-all hover:bg-[#FF453A]/20 hover:text-[#FF453A] active:scale-95 lg:hidden"
                  >
                    <LogOut className="size-4" />
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Page Content */}
          <main className="flex min-w-0 flex-col gap-4">{children}</main>
        </div>
      </div>

      {/* Bottom Floating Dock / Tabbar Pill (pinned on mobile, floating on desktop) */}
      <nav
        aria-label="Navegación principal"
        style={{ paddingBottom: "max(0.45rem, env(safe-area-inset-bottom, 0px))" }}
        className="fixed bottom-2.5 inset-x-2.5 z-40 mx-auto flex max-w-md items-center justify-around gap-1 rounded-full border border-[#F5F5F7]/20 bg-neutral-900/85 px-2 pt-2 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:static sm:mt-5 sm:max-w-none sm:justify-center sm:gap-1.5 sm:bg-neutral-900/65 sm:px-3 sm:py-2"
      >
        <Link
          to="/"
          activeOptions={{ exact: true }}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/10 hover:text-[#F5F5F7] active:scale-[0.97] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs"
          activeProps={{
            className:
              "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs",
          }}
        >
          <Box className="size-3.5 shrink-0" />
          <span className="truncate">Gemelo 3D</span>
        </Link>
        <Link
          to="/estado"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/10 hover:text-[#F5F5F7] active:scale-[0.97] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs"
          activeProps={{
            className:
              "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs",
          }}
        >
          <MonitorDot className="size-3.5 shrink-0" />
          <span className="truncate">Estado</span>
        </Link>
        <Link
          to="/solicitudes"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/10 hover:text-[#F5F5F7] active:scale-[0.97] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs"
          activeProps={{
            className:
              "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs",
          }}
        >
          <ClipboardList className="size-3.5 shrink-0" />
          <span className="truncate">Solicitudes</span>
        </Link>
        {user?.role === "ADMIN" && (
          <Link
            to="/admin"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-[#F5F5F7]/65 transition-all hover:bg-[#F5F5F7]/10 hover:text-[#F5F5F7] active:scale-[0.97] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs"
            activeProps={{
              className:
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs",
            }}
          >
            <ShieldCheck className="size-3.5 shrink-0" />
            <span className="truncate">Admin</span>
          </Link>
        )}
      </nav>
    </div>
  );
}

export const SwissShell = VisionShell;
