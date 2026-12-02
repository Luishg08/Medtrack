import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "sonner";
import { setUnauthorizedHandler } from "@/lib/api";
import { authQueryKey, authQueryOptions } from "@/lib/auth";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="vision-ambient flex min-h-screen items-center justify-center px-4">
      <div className="vision-window max-w-md p-8 text-center">
        <h1 className="text-7xl font-bold tracking-tight text-[#E8D8B8]">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-[#E8D8B8]">Página no encontrada</h2>
        <p className="mt-2 text-sm text-[#E8D8B8]/65">
          La ruta que buscas no existe o fue movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-[#0A84FF] px-6 py-2.5 text-sm font-medium text-[#E8D8B8] shadow-[0_4px_14px_rgba(10,132,255,0.4)] transition-all hover:bg-[#0070E0] active:scale-[0.97]"
          >
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="vision-ambient flex min-h-screen items-center justify-center px-4">
      <div className="vision-window max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold tracking-tight text-[#E8D8B8]">
          No se pudo cargar esta página
        </h1>
        <p className="mt-2 text-sm text-[#E8D8B8]/65">
          Ocurrió un error inesperado. Puedes intentar recargar o volver al inicio.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-full bg-[#0A84FF] px-5 py-2 text-sm font-medium text-[#E8D8B8] shadow-[0_4px_14px_rgba(10,132,255,0.4)] transition-all hover:bg-[#0070E0] active:scale-[0.97]"
          >
            Reintentar
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-[#E8D8B8]/20 bg-[#E8D8B8]/10 px-5 py-2 text-sm font-medium text-[#E8D8B8] transition-all hover:bg-[#E8D8B8]/15 active:scale-[0.97]"
          >
            Ir al inicio
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { name: "theme-color", content: "#0c0e13" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { title: "MEDTRACK 360" },
      { name: "description", content: "Sistema IoT de trazabilidad y distribución automatizada de medicamentos." },
      { property: "og:title", content: "MEDTRACK 360" },
      { property: "og:description", content: "Sistema IoT de trazabilidad y distribución automatizada de medicamentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function SessionWatcher() {
  const router = useRouter();
  const { queryClient } = Route.useRouteContext();

  // Renovación periódica de la cookie de sesión (TTL 8h sliding)
  useQuery({
    ...authQueryOptions,
    refetchInterval: 10 * 60 * 1000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.setQueryData(authQueryKey, null);
      if (window.location.pathname !== "/login") {
        void router.navigate({ to: "/login" });
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient, router]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <SessionWatcher />
      <Outlet />
      <Toaster richColors position="top-right" theme="dark" />
    </QueryClientProvider>
  );
}
