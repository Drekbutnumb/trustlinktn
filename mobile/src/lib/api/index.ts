/**
 * `@/lib/api`: the same names as the website's barrel (frontend/src/lib/api/index.ts), so feature
 * code reads the same on both. Most modules are synced from the website (scripts/sync-shared.mjs);
 * client.ts, refresh.ts and uploads.ts are the phone's own (tokens, files from the phone).
 */
export * from "./auth";
export * from "./client";
export * from "./dev";
export * from "./errors";
export * from "./frame";
export * from "./hooks";
export * from "./lookup";
export * from "./reference";
export {
  CLIENT_TYPE_APP,
  CLIENT_TYPE_HEADER,
  forgetRefreshToken,
  REFRESH_PATH,
  refreshSession,
  saveRefreshToken,
  storedRefreshToken,
  type RefreshOptions,
} from "./refresh";
export * from "./resource";
export type { components, operations, paths } from "./schema";
export * from "./files";
export * from "./uploads";
