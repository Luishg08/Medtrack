// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { PluginOption } from "vite";

const baseConfig = defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});

export default async function config(env: Parameters<typeof baseConfig>[0]) {
  const config = await baseConfig(env);

  // TanStack devtools injects a `data-tsd-source` attribute into every JSX element
  // during development. React Three Fiber interprets unknown dashed props as nested
  // property paths and throws `R3F: Cannot set "data-tsd-source"`, which crashes the
  // 3D canvas and the route error boundary. Drop the injection plugin (dev-only
  // "open in editor" helper) so the scene stays stable.
  const plugins = (config.plugins ?? []) as unknown[];
  config.plugins = plugins
    .flat(Infinity)
    .filter(
      (plugin) =>
        !plugin ||
        typeof plugin !== "object" ||
        !String((plugin as { name?: string }).name ?? "").includes("inject-source"),
    ) as PluginOption[];

  config.server = {
    ...config.server,
    proxy: {
      ...config.server?.proxy,
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  };

  return config;
}
