import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "cultivation-idle-rpg",
    compatibilityDate: "2026-12-05",
    entrypoint: "./worker/index.ts",
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: true,
    },
    env: {
      ASSETS: bindings.assets(),
      GATE_PASSWORD: bindings.secret(),
    },
  },
});
