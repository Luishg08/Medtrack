import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Activity, Lock, Shield, User as UserIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, login } from "@/lib/api";
import { authQueryKey, authQueryOptions } from "@/lib/auth";

export const Route = createFileRoute("/login")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    if (typeof window === "undefined") return;
    const user = await context.queryClient.ensureQueryData(authQueryOptions);
    if (user) {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({
    meta: [{ title: "Iniciar sesión · MEDTRACK 360" }],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submitLogin = async (u: string, p: string) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const { user } = await login(u.trim(), p);
      queryClient.setQueryData(authQueryKey, user);
      toast.success(`Bienvenido, ${user.displayName}`);
      await navigate({ to: "/" });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo iniciar sesión. Verifica tus credenciales.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setErrorMsg("Ingresa usuario y contraseña.");
      return;
    }
    void submitLogin(username, password);
  };

  const quickFill = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    void submitLogin(u, p);
  };

  return (
    <div className="vision-ambient flex min-h-screen items-center justify-center px-4 py-8">
      <div className="vision-window w-full max-w-md p-7 sm:p-9">
        <div className="text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-[#F5F5F7]/20 bg-[#0A84FF]/20 text-[#0A84FF] shadow-[0_4px_20px_rgba(10,132,255,0.35)]">
            <Activity className="size-7" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#F5F5F7]">
            MEDTRACK 360
          </h1>
          <p className="mt-1 text-xs text-[#F5F5F7]/55">
            Plataforma hospitalaria de trazabilidad y despacho farmacéutico
          </p>
        </div>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="username" className="text-xs text-[#F5F5F7]/75">
              Usuario
            </Label>
            <div className="relative">
              <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#F5F5F7]/45" />
              <Input
                id="username"
                type="text"
                autoComplete="username"
                placeholder="ej. admin o enfermera1"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="rounded-2xl border-[#F5F5F7]/15 bg-black/30 pl-10 text-[#F5F5F7] placeholder:text-[#F5F5F7]/35"
                disabled={loading}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-xs text-[#F5F5F7]/75">
              Contraseña
            </Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#F5F5F7]/45" />
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-2xl border-[#F5F5F7]/15 bg-black/30 pl-10 text-[#F5F5F7] placeholder:text-[#F5F5F7]/35"
                disabled={loading}
              />
            </div>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/15 px-3.5 py-2 text-xs font-medium text-[#FF453A]"
            >
              {errorMsg}
            </p>
          )}

          <Button type="submit" variant="hero" className="w-full" disabled={loading}>
            {loading ? "Validando sesión…" : "Iniciar sesión"}
          </Button>
        </form>

        <div className="mt-6 border-t border-[#F5F5F7]/10 pt-4">
          <p className="mb-2.5 flex items-center gap-1.5 font-mono text-[0.7rem] uppercase tracking-wider text-[#F5F5F7]/50">
            <Shield className="size-3.5 text-[#0A84FF]" />
            Acceso rápido de demostración
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="console"
              size="sm"
              disabled={loading}
              onClick={() => quickFill("admin", "admin123")}
            >
              Admin (admin)
            </Button>
            <Button
              type="button"
              variant="console"
              size="sm"
              disabled={loading}
              onClick={() => quickFill("enfermera1", "enfermera123")}
            >
              Enfermería (enf. 1)
            </Button>
          </div>
          <p className="mt-2.5 text-center text-[0.68rem] text-[#F5F5F7]/45">
            La sesión se valida mediante cookie httpOnly en el servidor.
          </p>
        </div>
      </div>
    </div>
  );
}
