import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { ApiError, getMe, type Role, type User } from "./api";

export const authQueryKey = ["auth", "me"] as const;

export async function fetchCurrentUser(): Promise<User | null> {
  try {
    return await getMe();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export const authQueryOptions = queryOptions({
  queryKey: authQueryKey,
  queryFn: fetchCurrentUser,
  staleTime: 5 * 60 * 1000, // 5 min; el root hook renueva cada 10 min
  retry: false,
});

/**
 * Guardia para `beforeLoad` de rutas protegidas.
 * En SSR no hay cookie del navegador, así que se valida en el cliente.
 */
export async function requireAuth(
  queryClient: QueryClient,
  opts?: { role?: Role },
): Promise<{ user: User | null }> {
  if (typeof window === "undefined") {
    return { user: null };
  }
  const user = await queryClient.ensureQueryData(authQueryOptions);
  if (!user) {
    throw redirect({ to: "/login" });
  }
  if (opts?.role && user.role !== opts.role) {
    throw redirect({ to: "/" });
  }
  return { user };
}
