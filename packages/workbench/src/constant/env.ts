// Vite replaces these values in browser builds. Keep the module importable in
// the native Node test runner as well, where neither global is injected.
const injectedVersion = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const buildEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;

export const APP_VERSION = injectedVersion || "dev";

export const DOCS_URL = buildEnv?.VITE_DOC_URL || "https://docs.canvas.best";
