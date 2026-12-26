// Vite injects the repository VERSION in every browser build. Native Node
// tests use the package baseline so version-gated plugin behavior stays real.
const injectedVersion = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "1.1.0";
const buildEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;

export const APP_VERSION = injectedVersion || "dev";

export const DOCS_URL = buildEnv?.VITE_DOC_URL || "https://docs.canvas.best";
